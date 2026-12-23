import type { PermissionEngine, PermissionStatus } from "../types";

export type StatusListener = (status: PermissionStatus) => void;

const listenersByEngine = new WeakMap<PermissionEngine, Map<string, Set<StatusListener>>>();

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
  status: PermissionStatus,
  source?: StatusListener,
): void {
  const listeners = listenersByEngine.get(engine)?.get(permission) ?? [];
  for (const listener of [...listeners]) {
    if (listener !== source) listener(status);
  }
}
