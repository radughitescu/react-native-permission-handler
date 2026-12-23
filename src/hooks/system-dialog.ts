import { Platform } from "react-native";
import { hasAccess } from "../core/access";
import { PermissionTimeoutError, withTimeout } from "../core/with-timeout";
import { startDialogTimer } from "../engines/dialog-timer";
import type { PermissionEngine, PermissionStatus } from "../types";
import { startForegroundCountdown } from "./foreground";
import { publishStatus } from "./shared-status";

const LONGEST_CHECK_MS = 5_000;
const LONGEST_SILENCE_MS = 5_000;

export interface SystemAnswer {
  status: PermissionStatus;
  dialogAppeared: boolean;
  previousStatus: PermissionStatus | undefined;
}

export interface SystemRequest {
  answer: Promise<SystemAnswer | null>;
  isOverdue(): boolean;
  leave(): void;
}

interface QueuedRequest {
  answer: Promise<SystemAnswer | null>;
  resolve(answer: SystemAnswer | null): void;
  reject(error: unknown): void;
  waiting: number;
  phase: "pending" | "overdue" | "settled";
  open(): void;
}

interface DialogQueue {
  isOpen: boolean;
  next: QueuedRequest[];
  requests: Map<string, QueuedRequest>;
  lastStatuses: Map<string, PermissionStatus>;
  settingsOnly: Set<string>;
}

const queues = new WeakMap<PermissionEngine, DialogQueue>();

function queueFor(engine: PermissionEngine): DialogQueue {
  const queue = queues.get(engine) ?? {
    isOpen: false,
    next: [],
    requests: new Map(),
    lastStatuses: new Map(),
    settingsOnly: new Set(),
  };
  queues.set(engine, queue);
  return queue;
}

function recordAnswer(
  { lastStatuses, settingsOnly }: DialogQueue,
  permission: string,
  status: PermissionStatus,
  dialogAppeared: boolean,
): SystemAnswer {
  const previousStatus = lastStatuses.get(permission);
  const wasRefusedBefore = previousStatus === "denied" || previousStatus === "blocked";
  lastStatuses.set(permission, status);
  if (status === "blocked" && (!dialogAppeared || wasRefusedBefore)) settingsOnly.add(permission);
  else settingsOnly.delete(permission);
  return { status, dialogAppeared, previousStatus };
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
  queueFor(engine).settingsOnly.delete(permission);
}

function openDialog(
  engine: PermissionEngine,
  permission: string,
  timeoutMs: number | undefined,
  request: QueuedRequest,
): void {
  const queue = queueFor(engine);
  const didDialogAppear = startDialogTimer();
  let isClosed = false;
  queue.isOpen = true;

  const close = () => {
    if (isClosed) return;
    isClosed = true;
    stopSilence();
    queue.requests.delete(permission);
    queue.isOpen = false;
    queue.next.shift()?.open();
  };

  const settle = (status: PermissionStatus, dialogAppeared: boolean) => {
    request.phase = "settled";
    request.resolve(recordAnswer(queue, permission, status, dialogAppeared));
  };

  const fail = (error: unknown) => {
    request.phase = "settled";
    request.reject(error);
  };

  const settleWithoutAnswer = async (dialogClosed: boolean) => {
    stopTimeout();
    close();
    const status = await readStatus(engine, permission).catch(() => null);
    if (request.phase === "settled") return;
    if (status && (dialogClosed || hasAccess(status))) {
      settle(status, true);
      return;
    }
    if (!dialogClosed) queue.settingsOnly.add(permission);
    fail(new PermissionTimeoutError(permission, timeoutMs ?? LONGEST_SILENCE_MS));
  };

  const isDialogClosed = (wasAway: boolean) => Platform.OS === "android" && wasAway;

  const stopSilence = startForegroundCountdown(LONGEST_SILENCE_MS, (wasAway) => {
    if (isDialogClosed(wasAway)) {
      void settleWithoutAnswer(true);
      return;
    }
    request.phase = "overdue";
    close();
  });

  const stopTimeout = timeoutMs
    ? startForegroundCountdown(timeoutMs, (wasAway) => {
        void settleWithoutAnswer(isDialogClosed(wasAway));
      })
    : () => {};

  callEngine(engine, "request", permission)
    .then((status) => {
      if (request.phase !== "settled") settle(status, didDialogAppear());
      else if (hasAccess(status)) {
        recordAnswer(queue, permission, status, true);
        publishStatus(engine, permission, status);
      }
    }, fail)
    .then(() => {
      stopTimeout();
      close();
    });
}

function createRequest(
  engine: PermissionEngine,
  permission: string,
  timeoutMs: number | undefined,
): QueuedRequest {
  let resolve: QueuedRequest["resolve"] = () => {};
  let reject: QueuedRequest["reject"] = () => {};
  const answer = new Promise<SystemAnswer | null>((onAnswer, onError) => {
    resolve = onAnswer;
    reject = onError;
  });
  const request: QueuedRequest = {
    answer,
    resolve,
    reject,
    waiting: 0,
    phase: "pending",
    open: () => openDialog(engine, permission, timeoutMs, request),
  };
  return request;
}

export function askSystem(
  engine: PermissionEngine,
  permission: string,
  timeoutMs: number | undefined,
): SystemRequest {
  const queue = queueFor(engine);
  const known = queue.requests.get(permission);
  const request = known ?? createRequest(engine, permission, timeoutMs);

  request.waiting += 1;
  if (!known) {
    queue.requests.set(permission, request);
    if (queue.isOpen) queue.next.push(request);
    else request.open();
  }

  return {
    answer: request.answer,
    isOverdue: () => request.phase === "overdue",
    leave() {
      request.waiting -= 1;
      const position = queue.next.indexOf(request);
      if (request.waiting > 0 || position === -1) return;
      queue.next.splice(position, 1);
      queue.requests.delete(permission);
      request.resolve(null);
    },
  };
}
