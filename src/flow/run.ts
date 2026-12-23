import { Platform } from "react-native";
import { nextStep } from "../core/next-step";
import type { ResolvedPrompt } from "../core/prompt-options";
import { type PromptKind, soundsLikeSystemButton } from "../core/prompt-texts";
import { combineStatuses, hasAccess } from "../core/status";
import { currentSystem } from "../system/current-system";
import type { SystemStep } from "../system/system";
import { giveHint, reportMistake } from "../system/warn-once";
import type { PermissionEvent } from "../types";
import { emit } from "./config";
import { type PromptOutcome, type PromptSlot, pauseBeforePrompt } from "./prompt-slot";
import { checkSteps, conditionOfStep, statusOfStep, subscribeToStatuses } from "./statuses";
import { askSystem } from "./system-dialog";
import { type Turn, takeTurn } from "./turns";

const JUST_NOW_MS = 500;

const refusals = new Map<string, number>();
const refusedJustNow = new Set<string>();

function countRefusals(ids: readonly string[]): number {
  return ids.reduce((sum, id) => sum + (refusals.get(id) ?? 0), 0);
}

function rememberRefusal(ids: readonly string[]): void {
  for (const id of ids) {
    refusals.set(id, countRefusals([id]) + 1);
    if (currentSystem().isMock) continue;
    refusedJustNow.add(id);
    setTimeout(() => refusedJustNow.delete(id), JUST_NOW_MS);
  }
}

export function forgetRefusals(): void {
  refusals.clear();
  refusedJustNow.clear();
}

export interface RunContext {
  names: readonly string[];
  steps: readonly SystemStep[];
  slot: PromptSlot | null;
  findPrompt: (kind: PromptKind) => ResolvedPrompt | null;
  openSettings: () => void;
  isGone: () => boolean;
}

export interface Run {
  result: Promise<boolean>;
  isSilent: () => boolean;
  nudge: () => void;
  leave: () => void;
}

export function startRun(context: RunContext): Run {
  const { names, steps, slot, findPrompt, openSettings, isGone } = context;
  const ids = steps.map((step) => step.id);
  const refusalsBefore = countRefusals(ids);
  const wasJustRefused = ids.some((id) => refusedJustNow.has(id));
  let turn: Turn | null = null;
  let openPrompt: { kind: PromptKind; outcome: Promise<PromptOutcome> } | null = null;
  let needsPrePrompt = true;
  let isSilent = false;
  let wake = () => {};

  const report = (type: PermissionEvent["type"]) =>
    emit({ type, permissions: names, status: combineStatuses(ids.map(statusOfStep)) });

  const wasRefusedElsewhere = () => wasJustRefused || countRefusals(ids) !== refusalsBefore;

  const giveWay = () => {
    if (slot?.isIgnored()) slot.close();
  };

  const releaseTurn = () => {
    turn?.release();
    turn = null;
  };

  const nextChange = () =>
    new Promise<"changed">((resolve) => {
      wake = () => resolve("changed");
    });

  const explainMissingHost = () =>
    reportMistake(
      "prompt-not-rendered",
      `request() for "${names.join(", ")}" has to show a prompt, but the screen does not render it. Add {permission.prompt} to the JSX, where "permission" is the result of usePermission().`,
    );

  function show(kind: PromptKind, prompt: ResolvedPrompt, prompts: PromptSlot) {
    const isPrePrompt = kind === "prePrompt";
    if (isPrePrompt && Platform.OS === "ios" && soundsLikeSystemButton(prompt.confirmLabel)) {
      giveHint(
        "button-says-allow",
        `The button of the pre-prompt for "${names.join(", ")}" says "${prompt.confirmLabel}". App Review rejects buttons that look like the ones of the system dialog. Use "Continue" or "Next".`,
      );
    }
    return prompts.open({
      kind,
      isCustom: prompt.render !== undefined,
      onShown: () => report(isPrePrompt ? "prePromptShown" : "blockedPromptShown"),
      onConfirm: isPrePrompt ? () => prompts.close("confirmed") : openSettings,
      onMissingHost: explainMissingHost,
    });
  }

  async function present(kind: PromptKind): Promise<PromptOutcome | "changed"> {
    const prompt = slot && findPrompt(kind);
    if (!prompt) return "gone";
    if (openPrompt?.kind !== kind) {
      const pause = pauseBeforePrompt();
      if (pause) {
        await pause;
        return "changed";
      }
      openPrompt = { kind, outcome: show(kind, prompt, slot) };
    }
    return Promise.race([openPrompt.outcome, nextChange()]);
  }

  async function explain(): Promise<boolean> {
    const outcome = await present("prePrompt");
    if (outcome === "changed") return true;
    openPrompt = null;
    needsPrePrompt = false;
    if (outcome === "confirmed") report("prePromptConfirmed");
    if (outcome === "dismissed") {
      report("prePromptDismissed");
      rememberRefusal(ids.filter((id) => !hasAccess(statusOfStep(id))));
    }
    return outcome === "confirmed" || outcome === "skipped";
  }

  async function offerSettings(): Promise<boolean> {
    needsPrePrompt = false;
    const outcome = await present("blockedPrompt");
    if (outcome === "changed") return true;
    if (outcome === "dismissed") {
      report("blockedPromptDismissed");
      rememberRefusal(ids.filter((id) => statusOfStep(id) === "blocked"));
    }
    return false;
  }

  async function ask(step: SystemStep): Promise<boolean> {
    const result = await askSystem(step, () => {
      isSilent = true;
      releaseTurn();
    });
    isSilent = false;
    if (!result) return false;
    if (hasAccess(result.status)) return true;
    if (result.sawDialog) rememberRefusal([step.id]);
    return result.status === "blocked" && !result.sawDialog;
  }

  async function run(): Promise<boolean> {
    await checkSteps(steps);
    for (;;) {
      const showsPrePrompt = needsPrePrompt && slot !== null && findPrompt("prePrompt") !== null;
      const next = nextStep(ids.map(conditionOfStep), showsPrePrompt);
      if (next.type === "done") return next.isGranted;
      if (isGone() || wasRefusedElsewhere()) return false;
      if (!turn) {
        turn = takeTurn(giveWay);
        if (!(await turn.ready)) return false;
        continue;
      }
      const step = next.type === "ask" ? steps[next.index] : undefined;
      const goesOn = step
        ? await ask(step)
        : await (next.type === "prePrompt" ? explain() : offerSettings());
      if (!goesOn) return false;
    }
  }

  const unsubscribe = subscribeToStatuses(() => wake());
  const result = run().finally(() => {
    unsubscribe();
    releaseTurn();
    if (openPrompt) slot?.close();
  });

  return {
    result,
    isSilent: () => isSilent,
    nudge() {
      turn?.knock();
      if (slot?.isIgnored()) slot.remount();
    },
    leave() {
      releaseTurn();
      if (openPrompt) slot?.close();
    },
  };
}
