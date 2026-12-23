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
import { type StatusListener, publishStatus } from "./shared-status";
import {
  type SystemAnswer,
  type SystemRequest,
  askSystem,
  checkSystem,
  correctCheck,
  forgetRefusals,
} from "./system-dialog";

export type SettleCause = "request" | "dismiss" | "dismissBlocked" | "settings" | "sync";

export type GrantNotice = "always" | "ifNew" | "never";

export interface PermissionFlowOptions extends PermissionCallbacks {
  engine: PermissionEngine;
  requestTimeout?: number;
  onTimeout?: () => void;
  skipPrePrompt?: boolean | "android";
  debug?: boolean | ((msg: string) => void);
  onSettled?: (cause: SettleCause, gaveAccess: boolean) => void;
}

export interface PermissionFlowSnapshot {
  readonly state: PermissionFlowState;
  readonly nativeStatus: PermissionStatus | null;
}

export interface PermissionFlow {
  readonly permission: string;
  subscribe(listener: () => void): () => void;
  getSnapshot(): PermissionFlowSnapshot;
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

const IDLE: PermissionFlowSnapshot = { state: "idle", nativeStatus: null };

interface Operation {
  engine: PermissionEngine;
  generation: number;
  grantCount: number;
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
  let generation = 0;
  let resetGeneration = 0;
  let pendingAnswer: Promise<PermissionStatus> | null = null;
  let systemRequest: SystemRequest | null = null;
  let isInSettings = false;
  let announcedLevel = 0;
  let grantCount = 0;
  let isBatching = false;
  const listeners = new Set<() => void>();

  const logger = () => createDebugLogger(readOptions().debug, permission);
  const lastKnownStatus = () => snapshot.nativeStatus ?? "denied";
  const isWaitingForAnswer = () => pendingAnswer !== null && !systemRequest?.isOverdue();

  const begin = (): Operation => ({ engine: readOptions().engine, generation, grantCount });
  const isCurrent = (operation: Operation) => operation.generation === generation;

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
    snapshot = { state, nativeStatus };
    notify();
  }

  function apply(event: PermissionFlowEvent): void {
    moveTo(transition(snapshot.state, event), event.type);
  }

  function applyResult(type: ResultEvent, status: PermissionStatus, justDenied: boolean): void {
    const from =
      type === "REQUEST_RESULT" && !hasAccess(status)
        ? transition(snapshot.state, { type: "REFRESH" })
        : snapshot.state;
    const event: PermissionFlowEvent =
      from === STATE_AWAITING[type] ? { type, status, justDenied } : { type: "SYNC", status };
    moveTo(transition(from, event), `${event.type}:${status}`, status);
  }

  function announceGrant(
    status: PermissionStatus,
    isDue = accessLevel(status) > announcedLevel,
  ): boolean {
    announcedLevel = accessLevel(status);
    if (!isDue) return false;
    grantCount += 1;
    void runCallback(readOptions().onGrant);
    return true;
  }

  function isGrantDue(status: PermissionStatus, notice: GrantNotice, since: number): boolean {
    if (notice === "never" || !hasAccess(status)) return false;
    const wasSilent = notice === "always" && grantCount === since;
    return wasSilent || accessLevel(status) > announcedLevel;
  }

  function learn(
    operation: Operation,
    type: ResultEvent,
    status: PermissionStatus,
    { notice = "ifNew", justDenied = false }: { notice?: GrantNotice; justDenied?: boolean } = {},
  ): boolean {
    const isIgnored = operation.generation < resetGeneration;
    if (isCurrent(operation)) applyResult(type, status, justDenied);
    const source = isCurrent(operation) || isIgnored ? sync : undefined;
    publishStatus(operation.engine, permission, status, source);
    if (!isCurrent(operation)) return false;
    return announceGrant(status, isGrantDue(status, notice, operation.grantCount));
  }

  function reportFailure(method: string, error: unknown): void {
    if (process.env.NODE_ENV === "production") return;
    console.error(
      `[react-native-permission-handler] "${permission}": engine.${method}() failed.`,
      error,
    );
  }

  async function readStatus({ engine }: Operation): Promise<PermissionStatus | null> {
    const hadAccess = hasAccess(lastKnownStatus());
    try {
      const status = await checkSystem(engine, permission);
      const gotAccess = !hadAccess && hasAccess(lastKnownStatus());
      return gotAccess && !hasAccess(status) ? lastKnownStatus() : status;
    } catch (error) {
      reportFailure("check", error);
      return null;
    }
  }

  async function recheck(): Promise<void> {
    const operation = begin();
    const status = await readStatus(operation);
    if (status && isCurrent(operation)) learn(operation, "CHECK_RESULT", status);
  }

  async function checkWith(notice: GrantNotice): Promise<PermissionStatus> {
    const operation = begin();
    if (snapshot.state === "requesting" && !isWaitingForAnswer()) moveTo("checking", "CHECK");
    else if (!hasAccess(snapshot.state)) apply({ type: "CHECK" });

    const status = await readStatus(operation);
    if (!isCurrent(operation)) return status ?? lastKnownStatus();
    if (!status) {
      if (snapshot.state === "checking") moveTo("idle", "CHECK_FAILED");
      return lastKnownStatus();
    }

    const asksRightAway =
      status === "denied" && shouldSkipPrePrompt(readOptions().skipPrePrompt, Platform.OS);
    if (!asksRightAway) {
      learn(operation, "CHECK_RESULT", status, { notice });
      return status;
    }
    return batch(() => {
      learn(operation, "CHECK_RESULT", status, { notice });
      logger().info("skipPrePrompt: bypassing prePrompt, requesting immediately");
      return request();
    });
  }

  async function ask(start: PermissionFlowEvent): Promise<PermissionStatus> {
    const operation = begin();
    const isIOS = Platform.OS === "ios";
    systemRequest = null;
    apply(start);

    const statusBefore = isIOS ? await readStatus(operation) : null;
    if (!isCurrent(operation)) return lastKnownStatus();

    let answer: SystemAnswer | null;
    try {
      const timeoutMs = getDefaultRequestTimeout(readOptions().requestTimeout);
      systemRequest = askSystem(operation.engine, permission, timeoutMs);
      answer = await systemRequest.answer;
    } catch (error) {
      return handleRequestFailure(error, operation);
    }
    if (!answer) return lastKnownStatus();

    const { status, dialogAppeared, previousStatus } = answer;
    const justDenied = isIOS
      ? statusBefore === "denied"
      : dialogAppeared && previousStatus !== "blocked";
    const gaveAccess = learn(operation, "REQUEST_RESULT", status, {
      notice: "always",
      justDenied,
    });
    if (isCurrent(operation)) {
      if (status === "denied") void runCallback(readOptions().onDeny);
      if (status === "blocked") void runCallback(readOptions().onBlock);
      readOptions().onSettled?.("request", gaveAccess);
    }
    return status;
  }

  function handleRequestFailure(error: unknown, operation: Operation): PermissionStatus {
    if (error instanceof PermissionTimeoutError) {
      if (isCurrent(operation)) {
        moveTo("blockedPrompt", "REQUEST_TIMEOUT");
        void runCallback(readOptions().onTimeout);
        readOptions().onSettled?.("request", false);
      }
      return "blocked";
    }
    reportFailure("request", error);
    if (isCurrent(operation)) {
      if (snapshot.state === "requesting") moveTo("denied", "REQUEST_FAILED");
      readOptions().onSettled?.("request", false);
    }
    return "denied";
  }

  function start(event: PermissionFlowEvent): Promise<PermissionStatus> {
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

    const status = await readStatus(operation);
    if (!isCurrent(operation)) return;
    if (!status) {
      if (snapshot.state === "recheckingAfterSettings") moveTo("blockedPrompt", "CHECK_FAILED");
      return;
    }
    const gaveAccess = learn(operation, "RECHECK_RESULT", status);
    if (!isCurrent(operation)) return;
    void runCallback(() => readOptions().onSettingsReturn?.(hasAccess(status)));
    readOptions().onSettled?.("settings", gaveAccess);
  }

  function closePrompt(event: PermissionFlowEvent, cause: SettleCause): void {
    if (transition(snapshot.state, event) === snapshot.state) return;
    apply(event);
    void runCallback(readOptions().onDeny);
    readOptions().onSettled?.(cause, false);
  }

  function reopenPrompt(): void {
    const { state, nativeStatus } = snapshot;
    if (!nativeStatus) return;
    if (state !== "idle" && state !== "denied" && state !== "blocked") return;
    const status = correctCheck(readOptions().engine, permission, nativeStatus);
    batch(() => {
      apply({ type: "CHECK" });
      applyResult("CHECK_RESULT", status, false);
    });
  }

  function sync(status: PermissionStatus): void {
    if (isWaitingForAnswer() && !hasAccess(status)) return;
    const known = snapshot.nativeStatus;
    const isGained = known !== null && accessLevel(status) > accessLevel(known);
    const event: PermissionFlowEvent = { type: "SYNC", status };
    moveTo(transition(snapshot.state, event), `${event.type}:${status}`, status);
    if (!isGained) announcedLevel = Math.min(announcedLevel, accessLevel(status));
    const gaveAccess = isGained && announceGrant(status);
    readOptions().onSettled?.("sync", gaveAccess);
  }

  function abandon(): void {
    generation += 1;
    systemRequest?.leave();
    systemRequest = null;
    pendingAnswer = null;
    isInSettings = false;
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
      resetGeneration = generation;
      announcedLevel = 0;
      moveTo("idle", "RESET", null);
    },
    sync,
    handleForeground(recheckAccess) {
      if (isInSettings) {
        isInSettings = false;
        void returnFromSettings();
      } else if (recheckAccess && !isWaitingForAnswer()) {
        void recheck();
      }
    },
    disconnect() {
      abandon();
      if (TRANSITIONAL_STATES.has(snapshot.state)) moveTo("idle", "DISCONNECT");
    },
  };
}
