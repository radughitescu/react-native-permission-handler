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
import { type StatusListener, publishStatus } from "./shared-status";
import { type SystemAnswer, askSystem, correctCheck, forgetRefusals } from "./system-dialog";

export type SettleCause = "request" | "dismiss" | "dismissBlocked" | "settings" | "sync";

export type GrantNotice = "always" | "ifNew" | "never";

export interface PermissionFlowOptions extends PermissionCallbacks {
  engine: PermissionEngine;
  requestTimeout?: number;
  onTimeout?: () => void;
  skipPrePrompt?: boolean | "android";
  debug?: boolean | ((msg: string) => void);
  onSettled?: (cause: SettleCause) => void;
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
  reopenPrompt(): boolean;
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

const IDLE: PermissionFlowSnapshot = { state: "idle", nativeStatus: null };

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
  let pendingAnswer: Promise<PermissionStatus> | null = null;
  let isInSettings = false;
  let announcedLevel = 0;
  let isBatching = false;
  const listeners = new Set<() => void>();

  const logger = () => createDebugLogger(readOptions().debug, permission);
  const lastKnownStatus = () => snapshot.nativeStatus ?? "denied";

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

  function announceGrant(status: PermissionStatus, notice: GrantNotice): void {
    const level = accessLevel(status);
    const isDue = notice === "always" ? level > 0 : notice === "ifNew" && level > announcedLevel;
    if (level === 0 || notice !== "never") announcedLevel = level;
    if (isDue) readOptions().onGrant?.();
  }

  function learn(
    type: ResultEvent,
    status: PermissionStatus,
    startedIn: number,
    { notice = "ifNew", justDenied = false }: { notice?: GrantNotice; justDenied?: boolean } = {},
  ): void {
    if (generation === startedIn) applyResult(type, status, justDenied);
    publishStatus(readOptions().engine, permission, status, sync);
    if (generation === startedIn) announceGrant(status, notice);
  }

  function reportFailure(method: string, error: unknown): void {
    if (process.env.NODE_ENV === "production") return;
    console.error(
      `[react-native-permission-handler] "${permission}": engine.${method}() failed.`,
      error,
    );
  }

  async function readStatus(): Promise<PermissionStatus | null> {
    const { engine } = readOptions();
    try {
      return correctCheck(engine, permission, await engine.check(permission));
    } catch (error) {
      reportFailure("check", error);
      return null;
    }
  }

  async function recheck(): Promise<void> {
    const startedIn = generation;
    const status = await readStatus();
    if (status) learn("CHECK_RESULT", status, startedIn);
  }

  async function checkWith(notice: GrantNotice): Promise<PermissionStatus> {
    const startedIn = generation;
    if (!hasAccess(snapshot.state)) apply({ type: "CHECK" });

    const status = await readStatus();
    if (!status) {
      if (generation === startedIn && snapshot.state === "checking") moveTo("idle", "CHECK_FAILED");
      return lastKnownStatus();
    }

    const asksRightAway =
      generation === startedIn &&
      status === "denied" &&
      shouldSkipPrePrompt(readOptions().skipPrePrompt, Platform.OS);
    if (!asksRightAway) {
      learn("CHECK_RESULT", status, startedIn, { notice });
      return status;
    }
    return batch(() => {
      learn("CHECK_RESULT", status, startedIn, { notice });
      logger().info("skipPrePrompt: bypassing prePrompt, requesting immediately");
      return request();
    });
  }

  async function ask(start: PermissionFlowEvent): Promise<PermissionStatus> {
    const startedIn = generation;
    const isIOS = Platform.OS === "ios";
    apply(start);

    let statusBefore = snapshot.nativeStatus;
    if (isIOS && !statusBefore) {
      statusBefore = await readStatus();
      if (generation !== startedIn) return lastKnownStatus();
    }

    let answer: SystemAnswer;
    try {
      const { engine, requestTimeout } = readOptions();
      answer = await askSystem(engine, permission, getDefaultRequestTimeout(requestTimeout));
    } catch (error) {
      return handleRequestFailure(error, startedIn);
    }

    const { status, dialogAppeared, previousStatus } = answer;
    const justDenied = isIOS
      ? statusBefore === "denied"
      : dialogAppeared && previousStatus !== "blocked";
    learn("REQUEST_RESULT", status, startedIn, { notice: "always", justDenied });
    if (generation === startedIn) {
      if (status === "denied") readOptions().onDeny?.();
      if (status === "blocked") readOptions().onBlock?.();
      readOptions().onSettled?.("request");
    }
    return status;
  }

  function handleRequestFailure(error: unknown, startedIn: number): PermissionStatus {
    const isCurrent = generation === startedIn;
    if (error instanceof PermissionTimeoutError) {
      if (isCurrent) {
        moveTo("blockedPrompt", "REQUEST_TIMEOUT");
        readOptions().onTimeout?.();
        readOptions().onSettled?.("request");
      }
      return "blocked";
    }
    reportFailure("request", error);
    if (isCurrent) {
      if (snapshot.state === "requesting") moveTo("denied", "REQUEST_FAILED");
      readOptions().onSettled?.("request");
    }
    return "denied";
  }

  function start(event: PermissionFlowEvent): Promise<PermissionStatus> {
    if (pendingAnswer) return pendingAnswer;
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
    const { engine } = readOptions();
    if (!engine.requestFullAccess) {
      throw new Error(
        "[react-native-permission-handler] The current engine does not implement requestFullAccess(). " +
          "The react-native-permissions and Expo engines implement it for photos and contacts; custom engines must implement it themselves.",
      );
    }
    const startedIn = generation;
    const status = await engine.requestFullAccess(permission);
    if (generation === startedIn) await recheck();
    return status;
  }

  async function openSettings(): Promise<void> {
    const startedIn = generation;
    apply({ type: "OPEN_SETTINGS" });
    isInSettings = true;
    try {
      await readOptions().engine.openSettings(permission);
    } catch (error) {
      reportFailure("openSettings", error);
      if (generation !== startedIn) return;
      isInSettings = false;
      if (snapshot.state === "openingSettings") moveTo("blockedPrompt", "OPEN_SETTINGS_FAILED");
    }
  }

  async function returnFromSettings(): Promise<void> {
    const startedIn = generation;
    apply({ type: "SETTINGS_RETURN" });
    forgetRefusals(readOptions().engine, permission);

    const status = await readStatus();
    if (!status) {
      if (generation === startedIn && snapshot.state === "recheckingAfterSettings") {
        moveTo("blockedPrompt", "CHECK_FAILED");
      }
      return;
    }
    learn("RECHECK_RESULT", status, startedIn);
    if (generation !== startedIn) return;
    readOptions().onSettingsReturn?.(hasAccess(status));
    readOptions().onSettled?.("settings");
  }

  function closePrompt(event: PermissionFlowEvent, cause: SettleCause): void {
    if (transition(snapshot.state, event) === snapshot.state) return;
    apply(event);
    readOptions().onDeny?.();
    readOptions().onSettled?.(cause);
  }

  function reopenPrompt(): boolean {
    const { state, nativeStatus } = snapshot;
    if (!nativeStatus) return false;
    if (state === "idle" || state === "denied" || state === "blocked") {
      batch(() => {
        apply({ type: "CHECK" });
        applyResult("CHECK_RESULT", nativeStatus, false);
      });
    }
    return true;
  }

  function sync(status: PermissionStatus): void {
    if (pendingAnswer) return;
    const event: PermissionFlowEvent = { type: "SYNC", status };
    moveTo(transition(snapshot.state, event), `${event.type}:${status}`, status);
    announceGrant(status, "ifNew");
    readOptions().onSettled?.("sync");
  }

  function disconnect(): void {
    generation += 1;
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
      disconnect();
      announcedLevel = 0;
      moveTo("idle", "RESET", null);
    },
    sync,
    handleForeground(recheckAccess) {
      if (isInSettings) {
        isInSettings = false;
        void returnFromSettings();
      } else if (recheckAccess && !pendingAnswer) {
        void recheck();
      }
    },
    disconnect,
  };
}
