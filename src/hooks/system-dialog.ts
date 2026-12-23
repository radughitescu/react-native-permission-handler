import { Platform } from "react-native";
import { hasAccess } from "../core/access";
import { PermissionTimeoutError, withTimeout } from "../core/with-timeout";
import { startDialogTimer } from "../engines/dialog-timer";
import type { PermissionEngine, PermissionStatus } from "../types";
import { startForegroundCountdown } from "./foreground";
import { nextMoment, publishStatus } from "./shared-status";

const LONGEST_CHECK_MS = 5_000;
const LONGEST_SILENCE_MS = 5_000;

export interface SystemAnswer {
  status: PermissionStatus;
  justDenied: boolean;
}

export interface SystemRequest {
  answer: Promise<SystemAnswer | null>;
  isOverdue(): boolean;
  leave(): void;
}

interface Question {
  statusBefore: PermissionStatus | null;
  timeoutMs: number | undefined;
}

interface QueuedRequest extends Question {
  answer: Promise<SystemAnswer | null>;
  resolve(answer: SystemAnswer | null): void;
  reject(error: unknown): void;
  waiting: number;
  phase: "pending" | "overdue" | "settled";
  askedAt: number;
  open(): void;
  stopTimeout(): void;
}

interface DialogQueue {
  isOpen: boolean;
  next: QueuedRequest[];
  requests: Map<string, QueuedRequest>;
  answers: Map<string, { status: PermissionStatus; at: number }>;
  settingsOnly: Set<string>;
}

const queues = new WeakMap<PermissionEngine, DialogQueue>();

function queueFor(engine: PermissionEngine): DialogQueue {
  const queue = queues.get(engine) ?? {
    isOpen: false,
    next: [],
    requests: new Map(),
    answers: new Map(),
    settingsOnly: new Set(),
  };
  queues.set(engine, queue);
  return queue;
}

function recordAnswer(
  { answers, settingsOnly }: DialogQueue,
  permission: string,
  status: PermissionStatus,
  dialogAppeared: boolean,
  statusBefore: PermissionStatus | null,
): SystemAnswer {
  const previousStatus = answers.get(permission)?.status;
  const wasRefusedBefore = previousStatus === "denied" || previousStatus === "blocked";
  answers.set(permission, { status, at: nextMoment() });
  if (status === "blocked" && (!dialogAppeared || wasRefusedBefore)) settingsOnly.add(permission);
  else settingsOnly.delete(permission);

  const sawDialog = statusBefore
    ? statusBefore !== "blocked"
    : dialogAppeared && previousStatus !== "blocked";
  return { status, justDenied: status === "denied" || (status === "blocked" && sawDialog) };
}

async function callEngine(
  engine: PermissionEngine,
  method: "check" | "request",
  permission: string,
): Promise<PermissionStatus> {
  return engine[method](permission);
}

function readStatus(engine: PermissionEngine, permission: string): Promise<PermissionStatus> {
  return withTimeout(
    callEngine(engine, "check", permission),
    LONGEST_CHECK_MS,
    permission,
    startForegroundCountdown,
  );
}

export async function checkSystem(
  engine: PermissionEngine,
  permission: string,
): Promise<PermissionStatus> {
  const status = await readStatus(engine, permission);
  return correctCheck(engine, permission, status);
}

export function correctCheck(
  engine: PermissionEngine,
  permission: string,
  status: PermissionStatus,
): PermissionStatus {
  if (Platform.OS !== "android" || status !== "blocked") return status;
  return queueFor(engine).settingsOnly.has(permission) ? "blocked" : "denied";
}

export function forgetRefusals(engine: PermissionEngine, permission: string): void {
  const { answers, settingsOnly } = queueFor(engine);
  answers.delete(permission);
  settingsOnly.delete(permission);
}

export function isAnswerPending(engine: PermissionEngine, permission: string): boolean {
  return queueFor(engine).requests.get(permission)?.phase === "pending";
}

export function answerSince(
  engine: PermissionEngine,
  permission: string,
  moment: number,
): PermissionStatus | null {
  const answer = queueFor(engine).answers.get(permission);
  return answer && answer.at > moment ? answer.status : null;
}

function finish(queue: DialogQueue, permission: string, request: QueuedRequest): void {
  request.phase = "settled";
  request.stopTimeout();
  queue.requests.delete(permission);
  queue.next = queue.next.filter((queued) => queued !== request);
}

function openDialog(engine: PermissionEngine, permission: string, request: QueuedRequest): void {
  const queue = queueFor(engine);
  const didDialogAppear = startDialogTimer();
  const { askedAt, statusBefore, timeoutMs } = request;
  let isClosed = false;
  queue.isOpen = true;

  const isOutdated = () => request.phase === "settled" || request.askedAt !== askedAt;
  const isDialogClosed = (wasAway: boolean) => Platform.OS === "android" && wasAway;

  const close = () => {
    if (isClosed) return;
    isClosed = true;
    stopSilence();
    queue.isOpen = false;
    queue.next.shift()?.open();
  };

  const settle = (status: PermissionStatus, dialogAppeared: boolean) => {
    finish(queue, permission, request);
    request.resolve(recordAnswer(queue, permission, status, dialogAppeared, statusBefore));
  };

  const fail = (error: unknown) => {
    if (isOutdated()) return;
    finish(queue, permission, request);
    request.reject(error);
  };

  const receive = (status: PermissionStatus, dialogAppeared: boolean) => {
    if (request.phase !== "settled") {
      if (hasAccess(status) || !isOutdated()) settle(status, dialogAppeared);
    } else if (hasAccess(status)) {
      recordAnswer(queue, permission, status, true, null);
      publishStatus(engine, permission, { status, askedAt });
    }
  };

  const endWithoutAnswer = async (dialogClosed: boolean, error: Error) => {
    request.stopTimeout();
    close();
    const status = await readStatus(engine, permission).catch(() => null);
    if (status && (dialogClosed || hasAccess(status))) {
      receive(status, true);
      return;
    }
    if (!dialogClosed && !isOutdated()) queue.settingsOnly.add(permission);
    fail(error);
  };

  const stopSilence = startForegroundCountdown(LONGEST_SILENCE_MS, (wasAway) => {
    if (isOutdated()) {
      close();
    } else if (isDialogClosed(wasAway)) {
      void endWithoutAnswer(true, new Error("The system gave no answer."));
    } else {
      request.phase = "overdue";
      close();
    }
  });

  if (timeoutMs) {
    request.stopTimeout = startForegroundCountdown(timeoutMs, (wasAway) => {
      const error = new PermissionTimeoutError(permission, timeoutMs);
      void endWithoutAnswer(isDialogClosed(wasAway), error);
    });
  }

  const handleAnswer = async (answer: PermissionStatus) => {
    const dialogAppeared = didDialogAppear();
    const isDoubtful = dialogAppeared && !hasAccess(answer);
    const status = isDoubtful ? await readStatus(engine, permission).catch(() => answer) : answer;
    receive(hasAccess(status) ? status : answer, dialogAppeared);
  };

  void callEngine(engine, "request", permission).then(handleAnswer, fail).finally(close);
}

function createRequest(): QueuedRequest {
  let resolve: QueuedRequest["resolve"] = () => {};
  let reject: QueuedRequest["reject"] = () => {};
  const answer = new Promise<SystemAnswer | null>((onAnswer, onError) => {
    resolve = onAnswer;
    reject = onError;
  });
  return {
    answer,
    resolve,
    reject,
    waiting: 0,
    phase: "pending",
    askedAt: 0,
    statusBefore: null,
    timeoutMs: undefined,
    open: () => {},
    stopTimeout: () => {},
  };
}

export function askSystem(
  engine: PermissionEngine,
  permission: string,
  { statusBefore, timeoutMs }: Question,
): SystemRequest {
  const queue = queueFor(engine);
  const known = queue.requests.get(permission);
  const request = known ?? createRequest();

  request.waiting += 1;
  if (known?.phase !== "pending") {
    request.stopTimeout();
    request.phase = "pending";
    request.askedAt = nextMoment();
    request.statusBefore = statusBefore;
    request.timeoutMs = timeoutMs || request.timeoutMs;
    request.open = () => openDialog(engine, permission, request);
    queue.requests.set(permission, request);
    if (queue.isOpen) queue.next.push(request);
    else request.open();
  }

  return {
    answer: request.answer,
    isOverdue: () => request.phase === "overdue",
    leave() {
      request.waiting -= 1;
      if (request.waiting > 0 || !queue.next.includes(request)) return;
      finish(queue, permission, request);
      request.resolve(null);
    },
  };
}
