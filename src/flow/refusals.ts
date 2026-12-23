import { currentSystem } from "../system/current-system";

const JUST_NOW_MS = 500;

const counts = new Map<string, number>();
const justNow = new Set<string>();
const listeners = new Set<() => void>();

export function countRefusals(ids: readonly string[]): number {
  return ids.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0);
}

export function wereJustRefused(ids: readonly string[]): boolean {
  return ids.some((id) => justNow.has(id));
}

export function rememberRefusal(ids: readonly string[]): void {
  for (const id of ids) {
    counts.set(id, countRefusals([id]) + 1);
    if (currentSystem().isMock) continue;
    justNow.add(id);
    setTimeout(() => justNow.delete(id), JUST_NOW_MS);
  }
  for (const listener of [...listeners]) listener();
}

export function subscribeToRefusals(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function forgetRefusals(): void {
  counts.clear();
  justNow.clear();
}
