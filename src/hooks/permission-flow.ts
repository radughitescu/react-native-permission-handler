import { Platform } from "react-native";
import { hasAccess } from "../core/access";
import { getDefaultRequestTimeout } from "../core/android-defaults";
import { createDebugLogger } from "../core/debug-logger";
import { transition } from "../core/state-machine";
import { PermissionTimeoutError } from "../core/with-timeout";
import type {
  PermissionCallbacks,
  PermissionEngine,
  PermissionFlowEvent,
  PermissionFlowState,
  PermissionStatus,
} from "../types";
import { runCallback } from "./callbacks";
import { type StatusListener, type StatusNews, nextMoment, publishStatus } from "./shared-status";
import {
  type SystemAnswer,
  type SystemRequest,
  answerSince,
  askSystem,
  checkSystem,
  correctCheck,
  forgetRefusals,
  isAnswerPending,
} from "./system-dialog";

export type SettleCause =
  | "request"
  | "dismiss"
  | "dismissBlocked"
  | "settings"
  | "sync"
  | "refusedElsewhere";

export type GrantNotice = "always" | "ifNew" | "never";

export interface PermissionFlowOptions extends PermissionCallbacks {
  engine: PermissionEngine;
  requestTimeout?: number;
  onTimeout?: () => void;
  skipPrePrompt?: boolean | "android";
  debug?: boolean | ((msg: string) => void);
  onSettled?: (cause: SettleCause, isNewAccess: boolean) => void;
}

export interface PermissionFlowSnapshot {
  readonly state: PermissionFlowState;
  readonly nativeStatus: PermissionStatus | null;
}

export interface PermissionFlow {
  readonly permission: string;
  subscribe(listener: () => void): () => void;
  getSnapshot(): PermissionFlowSnapshot;
  isUnanswered(): boolean;
  check(): Promise<PermissionStatus>;
  checkWith(notice: GrantNotice): Promise<PermissionStatus>;
  request(): Promise<PermissionStatus>;
  refresh(): Promise<PermissionStatus>;
  requestFullAccess(): Promise<PermissionStatus>;
  openSettings(): Promise<void>;
  dismiss(): void;
  dismissBlocked(): void;
  reopenPrompt(): void;
  reset(): void;
  sync: StatusListener;
  handleForeground(recheck: boolean): void;
  disconnect(): void;
}

type ResultEvent = "CHECK_RESULT" | "REQUEST_RESULT" | "RECHECK_RESULT";

const STATE_AWAITING: Record<ResultEvent, PermissionFlowState> = {
  CHECK_RESULT: "checking",
  REQUEST_RESULT: "requesting",
  RECHECK_RESULT: "recheckingAfterSettings",
};

const TRANSITIONAL_STATES: ReadonlySet<PermissionFlowState> = new Set<PermissionFlowState>([
  "checking",
  "requesting",
  "openingSettings",
  "recheckingAfterSettings",
]);

const STATES_WITHOUT_PROMPT: ReadonlySet<PermissionFlowState> = new Set<PermissionFlowState>([
  "granted",
  "limited",
  "unavailable",
]);

const IDLE: PermissionFlowSnapshot = { state: "idle", nativeStatus: null };

interface Operation {
  engine: PermissionEngine;
  startedAt: number;
  startState: PermissionFlowState;
}

function accessLevel(status: PermissionStatus): number {
  if (status === "granted") return 2;
  return status === "limited" ? 1 : 0;
}

/**
 * Pure helper: should the pre-prompt be skipped on denied status given
 * the configured value and current OS?
 */
export function shouldSkipPrePrompt(value: boolean | "android" | undefined, os: string): boolean {
  if (value === true) return true;
  if (value === "android" && os === "android") return true;
  return false;
}

export function createPermissionFlow(
  permission: string,
  readOptions: () => PermissionFlowOptions,
): PermissionFlow {
  let snapshot = IDLE;
  let abandonedAt = 0;
  let resetAt = 0;
  let lastPromptAt = 0;
  let lastGrantAt = 0;
  let lastCallAt = 0;
  let pendingAnswer: Promise<PermissionStatus> | null = null;
  let systemRequest: SystemRequest | null = null;
  let latestRequest: Operation | null = null;
  let isInSettings = false;
  let announcedLevel = 0;
  let isBatching = false;
  const runningChecks = new Set<Operation>();
  const listeners = new Set<() => void>();

  const lastKnownStatus = () => snapshot.nativeStatus ?? "denied";
  const isWaitingForAnswer = () => pendingAnswer !== null && !systemRequest?.isOverdue();
  const isUnanswered = () => snapshot.state === "requesting" && !isWaitingForAnswer();
  const isCurrent = (operation: Operation) => operation.startedAt > abandonedAt;

  function begin(): Operation {
    return {
      engine: readOptions().engine,
      startedAt: nextMoment(),
      startState: snapshot.state,
    };
  }

  function logger() {
    const { debug } = readOptions();
    if (typeof debug !== "function") return createDebugLogger(debug, permission);
    return createDebugLogger((message) => void runCallback(() => debug(message)), permission);
  }

  function notify(): void {
    if (isBatching) return;
    for (const listener of [...listeners]) listener();
  }

  function batch<T>(update: () => T): T {
    isBatching = true;
    try {
      return update();
    } finally {
      isBatching = false;
      notify();
    }
  }

  function moveTo(
    state: PermissionFlowState,
    reason: string,
    nativeStatus: PermissionStatus | null = snapshot.nativeStatus,
  ): void {
    logger().transition(snapshot.state, state, reason);
    if (state === "prePrompt" || state === "blockedPrompt") lastPromptAt = nextMoment();
    snapshot = { state, nativeStatus };
    notify();
  }

  function apply(event: PermissionFlowEvent): void {
    moveTo(transition(snapshot.state, event), event.type);
  }

  function mayOpenPrompt({ engine, startedAt, startState }: Operation): boolean {
    const { state } = snapshot;
    if (TRANSITIONAL_STATES.has(state)) return state === "checking";
    return (
      STATES_WITHOUT_PROMPT.has(startState) &&
      lastPromptAt < startedAt &&
      !answerSince(engine, permission, startedAt) &&
      !isAnswerPending(engine, permission)
    );
  }

  function isAnswerDue({ startState }: Operation, opensPrompt: boolean): boolean {
    const { state } = snapshot;
    if (opensPrompt) return state === startState;
    return state !== "openingSettings" && state !== "recheckingAfterSettings";
  }

  function applyResult(
    operation: Operation,
    type: ResultEvent,
    status: PermissionStatus,
    justDenied: boolean,
  ): void {
    const isAnswer = type === "REQUEST_RESULT";
    const isDue = isAnswer
      ? isAnswerDue(operation, status === "blocked" && !justDenied)
      : snapshot.state === STATE_AWAITING[type];
    let from = snapshot.state;
    let event: PermissionFlowEvent = { type: "SYNC", status, justDenied };
    if (isDue) {
      from = STATE_AWAITING[type];
      event = { type, status, justDenied };
    } else if (!isAnswer && mayOpenPrompt(operation)) {
      from = "checking";
      event = { type: "CHECK_RESULT", status };
    }
    moveTo(transition(from, event), `${event.type}:${status}`, status);
  }

  function announceGrant(
    status: PermissionStatus,
    isDue = accessLevel(status) > announcedLevel,
  ): boolean {
    announcedLevel = accessLevel(status);
    if (!isDue) return false;
    lastGrantAt = nextMoment();
    void runCallback(readOptions().onGrant);
    return true;
  }

  function isGrantDue(status: PermissionStatus, notice: GrantNotice): boolean {
    if (notice === "never" || !hasAccess(status)) return false;
    const wasSilent = notice === "always" && lastGrantAt < lastCallAt;
    return wasSilent || accessLevel(status) > announcedLevel;
  }

  function learn(
    operation: Operation,
    type: ResultEvent,
    status: PermissionStatus,
    { notice = "ifNew", justDenied = false }: { notice?: GrantNotice; justDenied?: boolean } = {},
  ): boolean {
    const { engine, startedAt, startState } = operation;
    const source = isCurrent(operation) ? sync : undefined;
    let gaveAccess = false;
    if (isCurrent(operation)) {
      applyResult(operation, type, status, justDenied);
      gaveAccess = announceGrant(status, isGrantDue(status, notice));
    }
    publishStatus(engine, permission, { status, askedAt: startedAt, justDenied }, source);
    return gaveAccess && !hasAccess(startState);
  }

  function reportFailure(method: string, error: unknown): void {
    if (process.env.NODE_ENV === "production") return;
    console.error(
      `[react-native-permission-handler] "${permission}": engine.${method}() failed.`,
      error,
    );
  }

  async function readStatus({ engine }: Operation): Promise<PermissionStatus | null> {
    try {
      return await checkSystem(engine, permission);
    } catch (error) {
      reportFailure("check", error);
      return null;
    }
  }

  async function findStatus(operation: Operation): Promise<PermissionStatus | null> {
    const hadAccess = hasAccess(lastKnownStatus());
    const status = await readStatus(operation);
    if (!status || hasAccess(status)) return status;
    if (!hadAccess && hasAccess(lastKnownStatus())) return lastKnownStatus();
    return answerSince(operation.engine, permission, operation.startedAt) ?? status;
  }

  async function recheck(): Promise<void> {
    const operation = begin();
    const status = await findStatus(operation);
    if (status && isCurrent(operation)) learn(operation, "CHECK_RESULT", status);
  }

  async function checkWith(notice: GrantNotice): Promise<PermissionStatus> {
    const operation = begin();
    if (notice === "always") lastCallAt = operation.startedAt;
    runningChecks.add(operation);
    if (isUnanswered()) moveTo("checking", "CHECK");
    else if (!hasAccess(snapshot.state)) apply({ type: "CHECK" });

    const status = await findStatus(operation);
    runningChecks.delete(operation);
    if (!isCurrent(operation)) return status ?? lastKnownStatus();
    if (!status) {
      const isLast = runningChecks.size === 0;
      if (isLast && snapshot.state === "checking") moveTo("idle", "CHECK_FAILED");
      readOptions().onSettled?.("sync", false);
      return lastKnownStatus();
    }

    const asksRightAway =
      status === "denied" &&
      shouldSkipPrePrompt(readOptions().skipPrePrompt, Platform.OS) &&
      (isWaitingForAnswer() || mayOpenPrompt(operation));
    if (!asksRightAway) {
      const isNewAccess = learn(operation, "CHECK_RESULT", status, { notice });
      if (isCurrent(operation)) readOptions().onSettled?.("sync", isNewAccess);
      return status;
    }
    return batch(() => {
      learn(operation, "CHECK_RESULT", status, { notice });
      logger().info("skipPrePrompt: bypassing prePrompt, requesting immediately");
      return request();
    });
  }

  async function ask(start: PermissionFlowEvent): Promise<PermissionStatus> {
    const isIOS = Platform.OS === "ios";
    systemRequest?.leave();
    systemRequest = null;
    apply(start);
    const operation = begin();
    latestRequest = operation;

    const statusBefore = isIOS ? await readStatus(operation) : null;
    if (!isCurrent(operation)) return statusBefore ?? lastKnownStatus();

    let answer: SystemAnswer | null;
    try {
      systemRequest = askSystem(operation.engine, permission, {
        statusBefore,
        timeoutMs: getDefaultRequestTimeout(readOptions().requestTimeout),
      });
      answer = await systemRequest.answer;
    } catch (error) {
      return handleRequestFailure(error, operation);
    }
    if (!answer) return lastKnownStatus();
    if (operation !== latestRequest) return answer.status;

    const { status, justDenied } = answer;
    const isNewAccess = learn(operation, "REQUEST_RESULT", status, {
      notice: "always",
      justDenied,
    });
    if (isCurrent(operation)) {
      if (status === "denied") void runCallback(readOptions().onDeny);
      if (status === "blocked") void runCallback(readOptions().onBlock);
      readOptions().onSettled?.("request", isNewAccess);
    }
    return status;
  }

  function handleRequestFailure(error: unknown, operation: Operation): PermissionStatus {
    const isTimeout = error instanceof PermissionTimeoutError;
    const status = isTimeout ? "blocked" : "denied";
    if (operation !== latestRequest) return status;
    if (!isTimeout) reportFailure("request", error);
    if (!isCurrent(operation)) return status;

    if (isTimeout && snapshot.state === operation.startState) {
      announcedLevel = 0;
      const known = lastKnownStatus();
      moveTo("blockedPrompt", "REQUEST_TIMEOUT", hasAccess(known) ? "denied" : known);
      void runCallback(readOptions().onTimeout);
    } else if (snapshot.state === "requesting") {
      moveTo("denied", "REQUEST_FAILED", lastKnownStatus());
    }
    readOptions().onSettled?.("request", false);
    return status;
  }

  function start(event: PermissionFlowEvent): Promise<PermissionStatus> {
    lastCallAt = nextMoment();
    if (pendingAnswer && isWaitingForAnswer()) return pendingAnswer;
    const answer: Promise<PermissionStatus> = ask(event).finally(() => {
      if (pendingAnswer === answer) pendingAnswer = null;
    });
    pendingAnswer = answer;
    return answer;
  }

  function request(): Promise<PermissionStatus> {
    return start({ type: "REQUEST" });
  }

  async function refresh(): Promise<PermissionStatus> {
    if (transition(snapshot.state, { type: "REFRESH" }) !== "requesting") {
      logger().info("refresh: no-op from current state");
      return lastKnownStatus();
    }
    return start({ type: "REFRESH" });
  }

  async function requestFullAccess(): Promise<PermissionStatus> {
    const operation = begin();
    if (!operation.engine.requestFullAccess) {
      throw new Error(
        "[react-native-permission-handler] The current engine does not implement requestFullAccess(). " +
          "The react-native-permissions and Expo engines implement it for photos and contacts; custom engines must implement it themselves.",
      );
    }
    const status = await operation.engine.requestFullAccess(permission);
    if (isCurrent(operation)) await recheck();
    else learn(operation, "CHECK_RESULT", status);
    return status;
  }

  async function openSettings(): Promise<void> {
    const operation = begin();
    apply({ type: "OPEN_SETTINGS" });
    isInSettings = true;
    try {
      await operation.engine.openSettings(permission);
    } catch (error) {
      reportFailure("openSettings", error);
      if (!isCurrent(operation)) return;
      isInSettings = false;
      if (snapshot.state === "openingSettings") moveTo("blockedPrompt", "OPEN_SETTINGS_FAILED");
    }
  }

  async function returnFromSettings(): Promise<void> {
    const operation = begin();
    apply({ type: "SETTINGS_RETURN" });
    forgetRefusals(operation.engine, permission);

    const status = await findStatus(operation);
    if (!isCurrent(operation)) return;
    if (!status) {
      if (snapshot.state === "recheckingAfterSettings") moveTo("blockedPrompt", "CHECK_FAILED");
      return;
    }
    const isNewAccess = learn(operation, "RECHECK_RESULT", status);
    if (!isCurrent(operation)) return;
    void runCallback(() => readOptions().onSettingsReturn?.(hasAccess(status)));
    readOptions().onSettled?.("settings", isNewAccess);
  }

  function closePrompt(event: PermissionFlowEvent, cause: SettleCause): void {
    if (transition(snapshot.state, event) === snapshot.state) return;
    apply(event);
    void runCallback(readOptions().onDeny);
    readOptions().onSettled?.(cause, false);
  }

  function reopenPrompt(): void {
    const { state, nativeStatus } = snapshot;
    const isWithoutPrompt = state === "denied" || state === "blocked" || isUnanswered();
    if (!isWithoutPrompt && (state !== "idle" || !nativeStatus)) return;
    const status = correctCheck(readOptions().engine, permission, lastKnownStatus());
    const event: PermissionFlowEvent = { type: "CHECK_RESULT", status };
    moveTo(transition("checking", event), `${event.type}:${status}`, status);
  }

  function sync({ status, askedAt, justDenied = false }: StatusNews): void {
    if (askedAt < resetAt || (isWaitingForAnswer() && !hasAccess(status))) return;
    const { state, nativeStatus: known } = snapshot;
    const isGained = known !== null && accessLevel(status) > accessLevel(known);
    const event: PermissionFlowEvent = { type: "SYNC", status, justDenied };
    moveTo(transition(state, event), `${event.type}:${status}`, status);
    if (!isGained) announcedLevel = Math.min(announcedLevel, accessLevel(status));
    const gaveAccess = isGained && announceGrant(status);
    readOptions().onSettled?.(
      justDenied ? "refusedElsewhere" : "sync",
      gaveAccess && !hasAccess(state),
    );
  }

  function abandon(): void {
    abandonedAt = nextMoment();
    systemRequest?.leave();
    systemRequest = null;
    pendingAnswer = null;
    isInSettings = false;
    runningChecks.clear();
  }

  return {
    permission,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    isUnanswered,
    check: () => checkWith("ifNew"),
    checkWith,
    request: () => request(),
    refresh: () => refresh(),
    requestFullAccess: () => requestFullAccess(),
    openSettings: () => openSettings(),
    dismiss: () => closePrompt({ type: "PRE_PROMPT_DISMISS" }, "dismiss"),
    dismissBlocked: () => closePrompt({ type: "BLOCKED_PROMPT_DISMISS" }, "dismissBlocked"),
    reopenPrompt,
    reset() {
      abandon();
      resetAt = abandonedAt;
      announcedLevel = 0;
      moveTo("idle", "RESET", null);
    },
    sync,
    handleForeground(recheckAccess) {
      if (isInSettings) {
        isInSettings = false;
        void returnFromSettings();
      } else if (recheckAccess && !isAnswerPending(readOptions().engine, permission)) {
        void (snapshot.state === "checking" ? checkWith("ifNew") : recheck());
      }
    },
    disconnect() {
      abandon();
      if (TRANSITIONAL_STATES.has(snapshot.state)) moveTo("idle", "DISCONNECT");
    },
  };
}
