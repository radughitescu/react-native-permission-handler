import { currentSystem } from "../system/current-system";
import type { SystemStep } from "../system/system";

const JUST_NOW_MS = 500;

const counts = new Map<string, number>();
const justNow = new Set<string>();
const listeners = new Set<() => void>();

function countOf(name: string): number {
  return counts.get(name) ?? 0;
}

export function countRefusals(steps: readonly SystemStep[]): number {
  return steps.flatMap((step) => step.asksFor).reduce((sum, name) => sum + countOf(name), 0);
}

export function wereJustRefused(steps: readonly SystemStep[]): boolean {
  return steps.some((step) => step.asksFor.some((name) => justNow.has(name)));
}

export function rememberRefusal(steps: readonly SystemStep[]): void {
  for (const name of new Set(steps.flatMap((step) => step.asksFor))) {
    counts.set(name, countOf(name) + 1);
    if (currentSystem().isMock) continue;
    justNow.add(name);
    setTimeout(() => justNow.delete(name), JUST_NOW_MS);
  }
  for (const listener of [...listeners]) listener();
}

export function subscribeToRefusals(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function forgetRefusals(): void {
  justNow.clear();
}
