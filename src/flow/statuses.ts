import {
  type Knowledge,
  NOTHING_KNOWN,
  afterAnswer,
  afterCheck,
  afterReturn,
  conditionOf,
  longestSilentAnswer,
  statusOf,
} from "../core/knowledge";
import type { Condition } from "../core/next-step";
import { FASTEST_HUMAN_ACTION_MS, LONGEST_SILENCE_MS } from "../core/timing";
import type { SystemStep } from "../system/system";
import { reportMistake } from "../system/warn-once";
import type { CheckedStatus, PermissionStatus } from "../types";
import { emit } from "./config";
import { type Absence, onReturnToForeground, watchForeground } from "./foreground";

interface Entry {
  step: SystemStep;
  knowledge: Knowledge;
  knownSince: number;
}

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let lastMoment = 0;
let stopListeningToReturns: (() => void) | null = null;

function nextMoment(): number {
  lastMoment += 1;
  return lastMoment;
}

async function handleReturn({ ms, isForDialog }: Absence): Promise<void> {
  await refreshStatuses();
  if (isForDialog || ms < FASTEST_HUMAN_ACTION_MS) return;
  for (const entry of entries.values()) learn(entry, afterReturn(entry.knowledge));
}

function entryFor(step: SystemStep): Entry {
  stopListeningToReturns ??= onReturnToForeground(handleReturn);
  const entry = entries.get(step.id) ?? { step, knowledge: NOTHING_KNOWN, knownSince: 0 };
  entry.step = step;
  entries.set(step.id, entry);
  return entry;
}

function isCheckCertain(step: SystemStep): boolean {
  return step.dialogProof !== "time";
}

function notify(): void {
  for (const listener of [...listeners]) listener();
}

function learn(entry: Entry, knowledge: Knowledge): void {
  const { step } = entry;
  if (entries.get(step.id) !== entry) return;
  const earlierStatus = statusOfStep(step.id);
  const earlierCondition = conditionOfStep(step.id);
  entry.knowledge = knowledge;

  const status = statusOfStep(step.id);
  if (status === earlierStatus && conditionOfStep(step.id) === earlierCondition) return;
  if (status !== earlierStatus && earlierStatus !== "unknown") {
    emit({ type: "statusChanged", permissions: [step.name], status });
  }
  notify();
}

export function statusOfStep(id: string): PermissionStatus {
  const entry = entries.get(id);
  return entry ? statusOf(entry.knowledge, isCheckCertain(entry.step)) : "unknown";
}

export function conditionOfStep(id: string): Condition {
  const entry = entries.get(id);
  return entry ? conditionOf(entry.knowledge, isCheckCertain(entry.step)) : "askable";
}

export function hasAnswer(id: string): boolean {
  return (entries.get(id)?.knowledge ?? NOTHING_KNOWN).dialog !== "untried";
}

export function longestSilentAnswerOf(id: string): number {
  return longestSilentAnswer(entries.get(id)?.knowledge ?? NOTHING_KNOWN);
}

export function learnAnswer(
  step: SystemStep,
  answer: CheckedStatus,
  sawDialog: boolean,
  wasRefused?: boolean,
): void {
  const entry = entryFor(step);
  const knowledge = afterAnswer(entry.knowledge, answer, sawDialog, wasRefused);
  if (sawDialog) {
    const status = statusOf(knowledge, isCheckCertain(step));
    emit({ type: "dialogAnswered", permissions: [step.name], status });
  }
  entry.knownSince = nextMoment();
  learn(entry, knowledge);
}

function read(step: SystemStep, receive: (status: PermissionStatus | null) => void): void {
  const end = (status: PermissionStatus | null) => {
    watch.stop();
    receive(status);
  };
  const fail = (error: unknown) => {
    reportMistake("package-failed", `Checking "${step.name}" failed.`, error);
    end(null);
  };
  const watch = watchForeground(LONGEST_SILENCE_MS, () =>
    fail(new Error("The system did not answer.")),
  );
  const status = step.check();
  if (typeof status === "string") end(status);
  else status.then(end, fail);
}

export function readStep(step: SystemStep): Promise<PermissionStatus | null> {
  return new Promise((resolve) => read(step, resolve));
}

function prepareCheck(step: SystemStep, receive: (publish: () => void) => void): void {
  const entry = entryFor(step);
  const startedAt = nextMoment();
  const learnStatus = (status: CheckedStatus) => {
    if (startedAt <= entry.knownSince) return;
    entry.knownSince = startedAt;
    learn(entry, afterCheck(entry.knowledge, status));
  };
  const learnFailure = () => {
    if (entry.knowledge.reported === null) learn(entry, afterCheck(entry.knowledge, "denied"));
  };
  read(step, (status) => {
    receive(() => {
      if (status === null) learnFailure();
      else if (status !== "unknown") learnStatus(status);
    });
  });
}

function checkStep(step: SystemStep): Promise<void> {
  return new Promise((resolve) => {
    prepareCheck(step, (publish) => {
      publish();
      resolve();
    });
  });
}

export async function checkSteps(steps: readonly SystemStep[]): Promise<void> {
  await Promise.all(steps.map(checkStep));
}

function knownSteps(): readonly SystemStep[] {
  return [...entries.values()].map((entry) => entry.step);
}

export async function refreshStatuses(): Promise<void> {
  await checkSteps(knownSteps());
}

export async function prepareRelated({ id, asksFor }: SystemStep): Promise<() => void> {
  const isRelated = (other: SystemStep) => other.asksFor.some((name) => asksFor.includes(name));
  const related = knownSteps().filter((other) => other.id !== id && isRelated(other));
  const publications = await Promise.all(
    related.map((step) => new Promise<() => void>((resolve) => prepareCheck(step, resolve))),
  );
  return () => {
    for (const publish of publications) publish();
  };
}

export function subscribeToStatuses(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function forgetStatuses(): void {
  entries.clear();
  stopListeningToReturns?.();
  stopListeningToReturns = null;
  notify();
}
