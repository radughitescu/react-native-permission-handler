import { Platform } from "react-native";
import { hasAccess } from "../core/access";
import { PermissionTimeoutError, withTimeout } from "../core/with-timeout";
import { startDialogTimer } from "../engines/dialog-timer";
import type { PermissionEngine, PermissionStatus } from "../types";
import { startForegroundCountdown } from "./foreground";
import { publishStatus } from "./shared-status";

const UNANSWERED_REQUEST_MS = 5000;

export interface SystemAnswer {
  status: PermissionStatus;
  dialogAppeared: boolean;
  previousStatus: PermissionStatus | undefined;
}

interface DialogQueue {
  isOpen: boolean;
  waiting: Array<() => void>;
  answers: Map<string, Promise<SystemAnswer>>;
  lastStatuses: Map<string, PermissionStatus>;
  settingsOnly: Set<string>;
}

const queues = new WeakMap<PermissionEngine, DialogQueue>();

function queueFor(engine: PermissionEngine): DialogQueue {
  const queue = queues.get(engine) ?? {
    isOpen: false,
    waiting: [],
    answers: new Map(),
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

async function requestWithTimeout(
  engine: PermissionEngine,
  permission: string,
  timeoutMs: number | undefined,
): Promise<PermissionStatus> {
  const request = engine.request(permission);
  if (!timeoutMs) return request;
  try {
    return await withTimeout(request, timeoutMs, permission, startForegroundCountdown);
  } catch (error) {
    if (error instanceof PermissionTimeoutError) {
      request.then(
        (status) => {
          if (hasAccess(status)) publishStatus(engine, permission, status);
        },
        () => {},
      );
    }
    throw error;
  }
}

export function askSystem(
  engine: PermissionEngine,
  permission: string,
  timeoutMs: number | undefined,
): Promise<SystemAnswer> {
  const queue = queueFor(engine);
  const openAnswer = queue.answers.get(permission);
  if (openAnswer) return openAnswer;

  const answer = new Promise<SystemAnswer>((resolve, reject) => {
    const open = () => {
      queue.isOpen = true;
      let isClosed = false;
      const close = () => {
        if (isClosed) return;
        isClosed = true;
        stopCountdown();
        queue.answers.delete(permission);
        queue.isOpen = false;
        queue.waiting.shift()?.();
      };
      const stopCountdown = startForegroundCountdown(UNANSWERED_REQUEST_MS, close);
      const didDialogAppear = startDialogTimer();
      const request = requestWithTimeout(engine, permission, timeoutMs);
      request.then((status) => {
        resolve(recordAnswer(queue, permission, status, didDialogAppear()));
      }, reject);
      request.then(close, close);
    };

    if (queue.isOpen) queue.waiting.push(open);
    else open();
  });
  queue.answers.set(permission, answer);
  return answer;
}
