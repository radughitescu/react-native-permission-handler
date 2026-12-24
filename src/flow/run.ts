import { Platform } from "react-native";
import { nextStep } from "../core/next-step";
import type { ResolvedPrompt } from "../core/prompt-options";
import { type PromptKind, soundsLikeSystemButton } from "../core/prompt-texts";
import { combineStatuses, hasAccess } from "../core/status";
import type { SystemStep } from "../system/system";
import { giveHint, reportMistake } from "../system/warn-once";
import type { PermissionEvent } from "../types";
import { emit } from "./config";
import { untilActive } from "./foreground";
import {
  type OpenedPrompt,
  type PromptOutcome,
  type PromptSlot,
  pauseBeforePrompt,
} from "./prompt-slot";
import { countRefusals, rememberRefusal, subscribeToRefusals, wereJustRefused } from "./refusals";
import { checkSteps, conditionOfStep, statusOfStep, subscribeToStatuses } from "./statuses";
import { askSystem, openRequestFor } from "./system-dialog";
import { type Turn, takeTurn } from "./turns";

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
  isAbandoned: () => boolean;
  nudge: () => void;
  leave: () => void;
}

function isRelated(step: SystemStep, other: SystemStep): boolean {
  return other !== step && other.asksFor.some((name) => step.asksFor.includes(name));
}

export function startRun(context: RunContext): Run {
  const { names, steps, slot, findPrompt, openSettings, isGone } = context;
  const refusalsBefore = countRefusals(steps);
  const wasJustRefused = wereJustRefused(steps);
  let turn: Turn | null = null;
  let latestPrompt: (OpenedPrompt & { kind: PromptKind }) | null = null;
  let needsPrePrompt = true;
  let hadToWait = false;
  let isAbandoned = false;
  let wake = () => {};

  const report = (type: PermissionEvent["type"]) => {
    const status = combineStatuses(steps.map((step) => statusOfStep(step.id)));
    emit({ type, permissions: names, status });
  };

  const wasRefusedElsewhere = () => wasJustRefused || countRefusals(steps) !== refusalsBefore;

  const closePrompt = () => {
    latestPrompt?.close();
    latestPrompt = null;
  };

  const giveWay = () => {
    if (slot?.isIgnored()) latestPrompt?.close();
  };

  const releaseTurn = () => {
    turn?.release();
    turn = null;
  };

  const letOthersGoOn = () => {
    isAbandoned = true;
    releaseTurn();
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

  function open(kind: PromptKind, prompt: ResolvedPrompt, prompts: PromptSlot): OpenedPrompt {
    const isPrePrompt = kind === "prePrompt";
    if (isPrePrompt && Platform.OS === "ios" && soundsLikeSystemButton(prompt.confirmLabel)) {
      giveHint(
        "button-says-allow",
        `The button of the pre-prompt for "${names.join(", ")}" says "${prompt.confirmLabel}". App Review rejects buttons that look like the ones of the system dialog. Use "Continue" or "Next".`,
      );
    }
    return prompts.open({
      kind,
      prompt,
      onShown: () => report(isPrePrompt ? "prePromptShown" : "blockedPromptShown"),
      onConfirm: isPrePrompt ? undefined : openSettings,
      onMissingHost: explainMissingHost,
    });
  }

  async function present(kind: PromptKind): Promise<PromptOutcome | "changed"> {
    const prompt = slot && findPrompt(kind);
    if (!prompt) return "gone";
    if (latestPrompt?.kind === kind) {
      slot.redraw(findPrompt);
    } else {
      closePrompt();
      const pause = pauseBeforePrompt();
      if (pause) {
        await pause;
        return "changed";
      }
      latestPrompt = { kind, ...open(kind, prompt, slot) };
    }
    return Promise.race([latestPrompt.outcome, nextChange()]);
  }

  async function explain(): Promise<boolean> {
    const outcome = await present("prePrompt");
    if (outcome === "changed") return true;
    needsPrePrompt = false;
    if (outcome === "confirmed") report("prePromptConfirmed");
    if (outcome === "dismissed") {
      report("prePromptDismissed");
      rememberRefusal(steps.filter((step) => !hasAccess(statusOfStep(step.id))));
    }
    return outcome === "confirmed" || outcome === "skipped";
  }

  async function offerSettings(): Promise<boolean> {
    const outcome = await present("blockedPrompt");
    if (outcome === "changed") return true;
    if (outcome === "dismissed") {
      report("blockedPromptDismissed");
      rememberRefusal(steps.filter((step) => statusOfStep(step.id) === "blocked"));
    }
    return false;
  }

  async function ask(step: SystemStep): Promise<boolean> {
    const absence = untilActive();
    if (absence) {
      await absence;
      return true;
    }
    if (statusOfStep(step.id) !== "blocked") closePrompt();
    const result = await askSystem(step, letOthersGoOn);
    if (!result) return false;
    const { status, sawDialog } = result;
    if (sawDialog) needsPrePrompt = false;
    if (hasAccess(status)) {
      await checkSteps(steps.filter((other) => isRelated(step, other)));
      return true;
    }
    return status === "blocked" && !sawDialog;
  }

  async function run(): Promise<boolean> {
    await checkSteps(steps);
    for (;;) {
      const showsPrePrompt = needsPrePrompt && slot !== null && findPrompt("prePrompt") !== null;
      const conditions = steps.map((step) => conditionOfStep(step.id));
      const next = nextStep(conditions, showsPrePrompt);
      if (next.type === "done") return next.isGranted;
      if (isGone() || wasRefusedElsewhere()) return false;
      turn ??= takeTurn(giveWay);
      if (!turn.isMine()) {
        hadToWait = true;
        if (!(await Promise.race([turn.ready, nextChange()]))) return false;
        continue;
      }
      const needed = steps.filter((_, index) => conditions[index] !== "granted");
      const openRequest = hadToWait && needed.map(openRequestFor).find((request) => request);
      if (openRequest) {
        letOthersGoOn();
        await Promise.race([openRequest, nextChange()]);
        continue;
      }
      const step = next.type === "ask" ? steps[next.index] : undefined;
      const goesOn = step
        ? await ask(step)
        : await (next.type === "prePrompt" ? explain() : offerSettings());
      if (!goesOn) return false;
    }
  }

  const wakeUp = () => wake();
  const stopListening = [subscribeToStatuses(wakeUp), subscribeToRefusals(wakeUp)];
  const result = run().finally(() => {
    for (const stop of stopListening) stop();
    releaseTurn();
    latestPrompt?.close();
  });

  return {
    result,
    isAbandoned: () => isAbandoned,
    nudge() {
      turn?.knock();
      if (slot?.isIgnored()) slot.remount();
    },
    leave() {
      if (!turn?.isMine()) releaseTurn();
      latestPrompt?.close();
    },
  };
}
