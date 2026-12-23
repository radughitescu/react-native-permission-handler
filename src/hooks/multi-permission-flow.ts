import { hasAccess } from "../core/access";
import type {
  MultiPermissionEntry,
  MultiPermissionHandler,
  MultiplePermissionsConfig,
  PermissionEngine,
  PermissionFlowState,
} from "../types";
import { runCallback } from "./callbacks";
import {
  type PermissionFlow,
  type PermissionFlowOptions,
  type SettleCause,
  createPermissionFlow,
} from "./permission-flow";
import { subscribeToStatus } from "./shared-status";

export interface MultiPermissionFlowOptions extends MultiplePermissionsConfig {
  engine: PermissionEngine;
}

export interface MultiPermissionFlowSnapshot {
  readonly statuses: Record<string, PermissionFlowState>;
  readonly activePermission: string | null;
}

export type MultiPermissionActions = Omit<MultiPermissionHandler, "state">;

export interface MultiPermissionFlow {
  subscribe(listener: () => void): () => void;
  getSnapshot(): MultiPermissionFlowSnapshot;
  actionsFor(key: string): MultiPermissionActions;
  request(): Promise<void>;
  resume(): void;
  reset(): void;
  syncEntries(): void;
  handleForeground(): void;
  disconnect(): void;
}

interface Slot {
  flow: PermissionFlow;
  engine: PermissionEngine;
  stopSharing: () => void;
}

export function permissionKey(entry: MultiPermissionEntry): string {
  return entry.id ?? entry.permission;
}

function uniqueEntries(entries: MultiPermissionEntry[]): Map<string, MultiPermissionEntry> {
  const byKey = new Map<string, MultiPermissionEntry>();
  for (const entry of entries) {
    const key = permissionKey(entry);
    if (!byKey.has(key)) byKey.set(key, entry);
  }
  return byKey;
}

function isDone(state: PermissionFlowState): boolean {
  return hasAccess(state) || state === "unavailable";
}

function hasNothingToAsk(state: PermissionFlowState): boolean {
  return isDone(state) || state === "idle";
}

export function createMultiPermissionFlow(
  initialEntries: MultiPermissionEntry[],
  readOptions: () => MultiPermissionFlowOptions,
): MultiPermissionFlow {
  const slots = new Map<string, Slot>();
  const actions = new Map<string, MultiPermissionActions>();
  const listeners = new Set<() => void>();
  let queue: string[] = [];
  let isRunning = false;
  let isAccessAnnounced = false;
  let isConnected = true;
  let generation = 0;
  let snapshot: MultiPermissionFlowSnapshot = {
    statuses: readStatuses(initialEntries),
    activePermission: null,
  };

  function stateOf(key: string): PermissionFlowState {
    return slots.get(key)?.flow.getSnapshot().state ?? "idle";
  }

  function readStatuses(entries: MultiPermissionEntry[]): Record<string, PermissionFlowState> {
    return Object.fromEntries([...uniqueEntries(entries).keys()].map((key) => [key, stateOf(key)]));
  }

  function hasAllAccess(): boolean {
    const states = [...slots.keys()].map(stateOf);
    return states.length > 0 && states.every(hasAccess);
  }

  function publish(activePermission: string | null = snapshot.activePermission): void {
    if (!hasAllAccess()) isAccessAnnounced = false;
    const statuses = readStatuses(readOptions().permissions);
    const keys = Object.keys(statuses);
    const isUnchanged =
      activePermission === snapshot.activePermission &&
      keys.length === Object.keys(snapshot.statuses).length &&
      keys.every((key) => statuses[key] === snapshot.statuses[key]);
    if (isUnchanged) return;
    snapshot = { statuses, activePermission };
    for (const listener of [...listeners]) listener();
  }

  function flowOptions(key: string): PermissionFlowOptions {
    const { permissions, engine, requestTimeout, onTimeout, debug } = readOptions();
    const entry = uniqueEntries(permissions).get(key);
    return {
      engine,
      requestTimeout,
      onTimeout,
      debug,
      onGrant: entry?.onGrant,
      onDeny: entry?.onDeny,
      onBlock: entry?.onBlock,
      onSettingsReturn: entry?.onSettingsReturn,
      onSettled: (cause, isNewAccess) => handleSettled(key, cause, isNewAccess),
    };
  }

  function addSlot(key: string, permission: string, engine: PermissionEngine): void {
    const flow = createPermissionFlow(permission, () => flowOptions(key));
    flow.subscribe(() => publish());
    slots.set(key, { flow, engine, stopSharing: subscribeToStatus(engine, permission, flow.sync) });
  }

  function removeSlot(key: string, slot: Slot): void {
    slot.stopSharing();
    slot.flow.disconnect();
    slots.delete(key);
  }

  function updateSlots(): string[] {
    const { engine, permissions } = readOptions();
    const entries = uniqueEntries(permissions);
    const wasConnected = isConnected;
    isConnected = true;

    for (const [key, slot] of [...slots]) {
      if (entries.get(key)?.permission !== slot.flow.permission) removeSlot(key, slot);
      else if (slot.engine !== engine || !wasConnected) {
        slot.stopSharing();
        slot.engine = engine;
        slot.stopSharing = subscribeToStatus(engine, slot.flow.permission, slot.flow.sync);
      }
    }
    const unchecked = wasConnected ? [] : [...slots.keys()];
    for (const [key, { permission }] of entries) {
      if (slots.has(key)) continue;
      addSlot(key, permission, engine);
      unchecked.push(key);
    }
    publish();
    return unchecked;
  }

  function syncEntries(): void {
    const unchecked = updateSlots();
    const { activePermission } = snapshot;

    if (readOptions().autoCheck ?? true) {
      for (const key of unchecked) {
        if (key !== activePermission) void slots.get(key)?.flow.checkWith("never");
      }
    }
    if (activePermission === null) return;
    if (!slots.has(activePermission)) advance();
    else if (unchecked.includes(activePermission)) void slots.get(activePermission)?.flow.check();
  }

  function start(keys: string[]): number {
    generation += 1;
    queue = keys;
    isRunning = true;
    publish(null);
    return generation;
  }

  function stop(): void {
    queue = [];
    isRunning = false;
    publish(null);
  }

  function isBusy(): boolean {
    const { activePermission } = snapshot;
    const active = activePermission === null ? undefined : slots.get(activePermission);
    return isRunning && !active?.flow.isUnanswered();
  }

  function announceAllGranted(): void {
    if (!hasAllAccess()) return;
    isAccessAnnounced = true;
    void runCallback(readOptions().onAllGranted);
  }

  function advance(): void {
    queue = queue.filter((key) => slots.has(key) && !isDone(stateOf(key)));
    const next = queue[0];
    if (next !== undefined) {
      publish(next);
      openPrompt(next);
      return;
    }
    stop();
    announceAllGranted();
  }

  function leaveQueue(key: string): void {
    queue = queue.filter((queued) => queued !== key);
  }

  function leaveQueueTogether(key: string): void {
    const permissionOf = (queued: string) => slots.get(queued)?.flow.permission;
    queue = queue.filter((queued) => permissionOf(queued) !== permissionOf(key));
  }

  function openPrompt(key: string): void {
    slots.get(key)?.flow.reopenPrompt();
    const state = stateOf(key);
    if (hasNothingToAsk(state) || state === "checking") void slots.get(key)?.flow.check();
  }

  function handleSettled(key: string, cause: SettleCause, isNewAccess: boolean): void {
    if (!isRunning) {
      if (isNewAccess && !isAccessAnnounced) announceAllGranted();
      return;
    }
    if (!queue.includes(key)) return;

    const isWaiting = key !== snapshot.activePermission;
    if (isWaiting && cause === "refusedElsewhere") {
      leaveQueue(key);
      return;
    }
    const state = stateOf(key);
    const isRefused = state === "denied" || state === "blocked";
    const isSettled = isWaiting ? isDone(state) : hasNothingToAsk(state);
    if (!isRefused && !isSettled) return;
    if (isRefused && isWaiting && cause === "sync") return;

    if (cause === "refusedElsewhere") leaveQueueTogether(key);
    else leaveQueue(key);
    const stops = isRefused && cause !== "dismissBlocked";
    if (stops && readOptions().strategy === "sequential") stop();
    else if (!isWaiting) advance();
  }

  async function request(): Promise<void> {
    if (isBusy() || !isConnected) return;
    updateSlots();
    const checked = [...slots.keys()];
    const startedIn = start(checked);
    await Promise.all([...slots.values()].map(({ flow }) => flow.checkWith("always")));
    if (generation !== startedIn || !isRunning) return;

    const entries = uniqueEntries(readOptions().permissions);
    for (const [key, entry] of entries) {
      if (stateOf(key) === "blockedPrompt") void runCallback(entry.onBlock);
    }
    queue = [...entries.keys()].filter((key) =>
      checked.includes(key)
        ? queue.includes(key) && !hasNothingToAsk(stateOf(key))
        : !isDone(stateOf(key)),
    );
    advance();
  }

  function resume(): void {
    if (readOptions().strategy !== "sequential" || isBusy() || !isConnected) return;
    syncEntries();
    const pending = Object.entries(snapshot.statuses)
      .filter(([, state]) => !isDone(state))
      .map(([key]) => key);
    if (pending.length === 0) return;
    start(pending);
    advance();
  }

  function disconnect(): void {
    generation += 1;
    isConnected = false;
    for (const { flow, stopSharing } of slots.values()) {
      stopSharing();
      flow.disconnect();
    }
    if (snapshot.activePermission === null) isRunning = false;
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    actionsFor(key) {
      const known = actions.get(key);
      if (known) return known;
      const flowOf = () => slots.get(key)?.flow;
      const created: MultiPermissionActions = {
        request: async () => (await flowOf()?.request()) ?? "unavailable",
        dismiss: () => flowOf()?.dismiss(),
        dismissBlocked: () => flowOf()?.dismissBlocked(),
        openSettings: () => flowOf()?.openSettings(),
      };
      actions.set(key, created);
      return created;
    },
    request,
    resume,
    reset() {
      generation += 1;
      queue = [];
      isRunning = false;
      for (const { flow } of slots.values()) flow.reset();
      publish(null);
    },
    syncEntries,
    handleForeground() {
      for (const { flow } of slots.values()) flow.handleForeground(false);
    },
    disconnect,
  };
}
