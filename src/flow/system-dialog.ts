import { hasAccess } from "../core/status";
import { LONGEST_DIALOG_OPENING_MS, LONGEST_SILENCE_MS } from "../core/timing";
import type { SystemAnswer, SystemStep } from "../system/system";
import { giveHint, reportMistake } from "../system/warn-once";
import type { CheckedStatus } from "../types";
import { announceDialog, seesAbsence, watchForeground } from "./foreground";
import { rememberRefusal } from "./refusals";
import {
  checkSteps,
  hasAnswer,
  learnAnswer,
  longestSilentAnswerOf,
  prepareRelated,
  readStep,
  statusOfStep,
} from "./statuses";

export interface DialogResult {
  status: CheckedStatus;
  sawDialog: boolean;
}

export type OpenRequest = Promise<DialogResult | null>;

function explainMissingDialog({ id, name, manifestNames }: SystemStep): void {
  if (manifestNames.length === 0 || hasAnswer(id)) return;
  giveHint(
    "no-dialog-on-android",
    `Android answered the request for "${name}" without a dialog. If you have not refused it before, AndroidManifest.xml lacks ${manifestNames.join(" or ")}.`,
  );
}

function request(step: SystemStep, onSilence: () => void, onEnd: () => void): OpenRequest {
  const { id, name, dialogProof, mayTakeLong } = step;
  const isAndroid = dialogProof === "time";
  const askedAt = Date.now();
  const closeDialog = announceDialog();
  let isOver = false;

  return new Promise((resolve) => {
    const end = (result: DialogResult | null) => {
      if (isOver) return;
      isOver = true;
      closeDialog();
      watch.stop();
      onEnd();
      resolve(result);
    };

    const conclude = async (status: CheckedStatus, sawDialog: boolean, wasRefused?: boolean) => {
      const publishRelated = await prepareRelated(step);
      if (isOver) return;
      if (!hasAccess(status)) {
        if (sawDialog) rememberRefusal([step]);
        else if (status !== "unavailable") explainMissingDialog(step);
      }
      end({ status, sawDialog });
      learnAnswer(step, status, sawDialog, wasRefused);
      publishRelated();
    };

    const didDialogAppear = () => {
      if (isAndroid) return Date.now() - askedAt >= longestSilentAnswerOf(id);
      return dialogProof === "status" || watch.wasAway();
    };

    const seesLateDialog = async () => {
      const timeLeft = askedAt + LONGEST_DIALOG_OPENING_MS - Date.now();
      return dialogProof === "absence" && timeLeft > 0 && seesAbsence(timeLeft);
    };

    const handleSilence = async () => {
      closeDialog();
      onSilence();
      const wasAway = watch.wasAway();
      if (mayTakeLong || (wasAway && !isAndroid)) return;

      const status = await readStep(step);
      if (status && hasAccess(status)) return conclude(status, wasAway);
      if (isAndroid) return conclude(wasAway ? "denied" : "blocked", wasAway);
      if (status === "blocked") return conclude("blocked", false);
      if (isOver) return;
      reportMistake(
        "no-answer-on-ios",
        `iOS showed no dialog for "${name}" and gave no answer. Check that Info.plist has the usage text of this permission.`,
      );
      end({ status: "denied", sawDialog: false });
    };

    const receive = async (answer: SystemAnswer) => {
      const { status, sawDialog = didDialogAppear(), wasRefused } = answer;
      if (isOver) return checkSteps([step]);
      watch.stop();
      if (hasAccess(status)) return conclude(status, sawDialog, wasRefused);
      const appeared = sawDialog || (await seesLateDialog());
      const latest = await readStep(step);
      return conclude(latest && hasAccess(latest) ? latest : status, appeared, wasRefused);
    };

    const fail = async (error: unknown) => {
      reportMistake("package-failed", `Requesting "${name}" failed.`, error);
      watch.stop();
      const sawDialog = didDialogAppear();
      await checkSteps([step]);
      const status = statusOfStep(id);
      if (hasAccess(status)) return conclude(status, sawDialog);
      end(null);
    };

    const watch = watchForeground(LONGEST_SILENCE_MS, handleSilence);
    step.request().then(receive, fail);
  });
}

const openRequests = new Set<OpenRequest>();
const latestRequests = new Map<string, OpenRequest>();

export function openRequestFor({ asksFor }: SystemStep): OpenRequest | null {
  return asksFor.map((name) => latestRequests.get(name)).find((each) => each) ?? null;
}

export function isOpen(openRequest: OpenRequest): boolean {
  return openRequests.has(openRequest);
}

export function forgetRequests(): void {
  latestRequests.clear();
}

export function askSystem(step: SystemStep, onSilence: () => void): OpenRequest {
  const forget = () => {
    openRequests.delete(openRequest);
    for (const name of step.asksFor) {
      if (latestRequests.get(name) === openRequest) latestRequests.delete(name);
    }
  };
  const openRequest = request(step, onSilence, forget);
  openRequests.add(openRequest);
  for (const name of step.asksFor) latestRequests.set(name, openRequest);
  return openRequest;
}
