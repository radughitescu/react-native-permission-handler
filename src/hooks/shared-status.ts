import type { PermissionEngine, PermissionStatus } from "../types";

export interface StatusNews {
  status: PermissionStatus;
  askedAt: number;
  justDenied?: boolean;
}

export type StatusListener = (news: StatusNews) => void;

const listenersByEngine = new WeakMap<PermissionEngine, Map<string, Set<StatusListener>>>();
let lastMoment = 0;

export function nextMoment(): number {
  lastMoment += 1;
  return lastMoment;
}

export function subscribeToStatus(
  engine: PermissionEngine,
  permission: string,
  listener: StatusListener,
): () => void {
  const byPermission = listenersByEngine.get(engine) ?? new Map<string, Set<StatusListener>>();
  listenersByEngine.set(engine, byPermission);
  const listeners = byPermission.get(permission) ?? new Set<StatusListener>();
  byPermission.set(permission, listeners);

  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function publishStatus(
  engine: PermissionEngine,
  permission: string,
  news: StatusNews,
  source?: StatusListener,
): void {
  const listeners = listenersByEngine.get(engine)?.get(permission) ?? [];
  for (const listener of [...listeners]) {
    if (listener !== source) listener(news);
  }
}
