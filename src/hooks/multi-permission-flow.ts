import { hasAccess } from "../core/access";
import type {
  MultiPermissionEntry,
  MultiPermissionHandler,
  MultiplePermissionsConfig,
  PermissionEngine,
  PermissionFlowState,
} from "../types";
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

function hasNothingToAsk(state: PermissionFlowState): boolean {
  return hasAccess(state) || state === "unavailable" || state === "idle";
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

  function publish(activePermission: string | null = snapshot.activePermission): void {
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
      onSettled: (cause) => handleSettled(key, cause),
    };
  }

  function addSlot(key: string, permission: string, engine: PermissionEngine): PermissionFlow {
    const flow = createPermissionFlow(permission, () => flowOptions(key));
    flow.subscribe(() => publish());
    slots.set(key, { flow, engine, stopSharing: subscribeToStatus(engine, permission, flow.sync) });
    return flow;
  }

  function removeSlot(key: string, slot: Slot): void {
    slot.stopSharing();
    slot.flow.disconnect();
    slots.delete(key);
  }

  function syncEntries(): void {
    const { engine, permissions, autoCheck = true } = readOptions();
    const entries = uniqueEntries(permissions);

    for (const [key, slot] of [...slots]) {
      if (entries.get(key)?.permission !== slot.flow.permission) removeSlot(key, slot);
      else if (slot.engine !== engine) {
        slot.stopSharing();
        slot.engine = engine;
        slot.stopSharing = subscribeToStatus(engine, slot.flow.permission, slot.flow.sync);
      }
    }
    for (const [key, { permission }] of entries) {
      if (slots.has(key)) continue;
      const flow = addSlot(key, permission, engine);
      if (autoCheck) void flow.checkWith("never");
    }

    publish();
    const { activePermission } = snapshot;
    if (activePermission !== null && !slots.has(activePermission)) advance();
  }

  function stop(): void {
    queue = [];
    isRunning = false;
    publish(null);
  }

  function advance(): void {
    queue = queue.filter((key) => slots.has(key));
    const next = queue[0];
    if (next !== undefined) {
      publish(next);
      openPrompt(next);
      return;
    }
    stop();
    const states = [...slots.keys()].map(stateOf);
    if (states.length > 0 && states.every(hasAccess)) readOptions().onAllGranted?.();
  }

  function leaveQueue(key: string): void {
    queue = queue.filter((queued) => queued !== key);
  }

  function openPrompt(key: string): void {
    const flow = slots.get(key)?.flow;
    if (!flow || flow.reopenPrompt()) return;
    const startedIn = generation;
    void flow.check().then(() => {
      const isStillActive = generation === startedIn && snapshot.activePermission === key;
      if (!isStillActive || !hasNothingToAsk(stateOf(key))) return;
      leaveQueue(key);
      advance();
    });
  }

  function handleSettled(key: string, cause: SettleCause): void {
    const state = stateOf(key);
    const isRefused = state === "denied" || state === "blocked";
    if (!isRefused && !hasAccess(state) && state !== "unavailable") return;
    if (cause === "sync") {
      if (!isRunning || !queue.includes(key)) return;
      if (isRefused && key !== snapshot.activePermission) return;
    }

    leaveQueue(key);
    const stops = isRefused && cause !== "dismissBlocked";
    if (stops && readOptions().strategy === "sequential") stop();
    else advance();
  }

  async function request(): Promise<void> {
    if (isRunning) return;
    isRunning = true;
    const startedIn = generation;
    syncEntries();
    await Promise.all([...slots.values()].map(({ flow }) => flow.checkWith("always")));
    if (generation !== startedIn) return;

    const entries = uniqueEntries(readOptions().permissions);
    for (const [key, entry] of entries) {
      if (stateOf(key) === "blockedPrompt") entry.onBlock?.();
    }
    queue = [...entries.keys()].filter((key) => !hasNothingToAsk(stateOf(key)));
    advance();
  }

  function resume(): void {
    if (readOptions().strategy !== "sequential") return;
    syncEntries();
    const pending = Object.entries(snapshot.statuses)
      .filter(([, state]) => !hasAccess(state) && state !== "unavailable")
      .map(([key]) => key);
    if (pending.length === 0) return;
    queue = pending;
    isRunning = true;
    advance();
  }

  function disconnect(): void {
    generation += 1;
    for (const [key, slot] of [...slots]) removeSlot(key, slot);
    queue = [];
    isRunning = false;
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
