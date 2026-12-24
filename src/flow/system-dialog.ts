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
  statusOfStep,
} from "./statuses";

export interface DialogResult {
  status: CheckedStatus;
  sawDialog: boolean;
}

function explainMissingDialog({ id, name, manifestNames }: SystemStep): void {
  if (manifestNames.length === 0 || hasAnswer(id)) return;
  giveHint(
    "no-dialog-on-android",
    `Android answered the request for "${name}" without a dialog. If you have not refused it before, AndroidManifest.xml lacks ${manifestNames.join(" or ")}.`,
  );
}

function request(step: SystemStep, onSilence: () => void): Promise<DialogResult | null> {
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
      resolve(result);
    };

    const conclude = (status: CheckedStatus, sawDialog: boolean) => {
      if (isOver) return;
      if (status === "blocked" && !sawDialog) explainMissingDialog(step);
      if (sawDialog && !hasAccess(status)) rememberRefusal([step]);
      learnAnswer(step, status, sawDialog);
      end({ status, sawDialog });
    };

    const didDialogAppear = () => {
      if (isAndroid) return Date.now() - askedAt >= longestSilentAnswerOf(id);
      return dialogProof === "status" || watch.wasAway();
    };

    const seesLateDialog = async () => {
      const timeLeft = askedAt + LONGEST_DIALOG_OPENING_MS - Date.now();
      return dialogProof === "absence" && timeLeft > 0 && seesAbsence(timeLeft);
    };

    const findAccess = async (): Promise<CheckedStatus | null> => {
      await checkSteps([step]);
      const status = statusOfStep(id);
      return hasAccess(status) ? status : null;
    };

    const handleSilence = async () => {
      closeDialog();
      onSilence();
      const wasAway = watch.wasAway();
      if (mayTakeLong || (wasAway && !isAndroid)) return;

      const found = await findAccess();
      if (found) return conclude(found, wasAway);
      if (isAndroid) return conclude(wasAway ? "denied" : "blocked", wasAway);
      if (statusOfStep(id) === "blocked") return conclude("blocked", false);
      if (isOver) return;
      reportMistake(
        "no-answer-on-ios",
        `iOS showed no dialog for "${name}" and gave no answer. Check that Info.plist has the usage text of this permission.`,
      );
      end({ status: "denied", sawDialog: false });
    };

    const receive = async ({ status, sawDialog = didDialogAppear() }: SystemAnswer) => {
      if (isOver) return checkSteps([step]);
      watch.stop();
      if (hasAccess(status)) return conclude(status, sawDialog);
      const appeared = sawDialog || (await seesLateDialog());
      conclude((await findAccess()) ?? status, appeared);
    };

    const fail = async (error: unknown) => {
      reportMistake("package-failed", `Requesting "${name}" failed.`, error);
      watch.stop();
      const sawDialog = didDialogAppear();
      const found = await findAccess();
      if (found) conclude(found, sawDialog);
      else end(null);
    };

    const watch = watchForeground(LONGEST_SILENCE_MS, handleSilence);
    step.request().then(receive, fail);
  });
}

const openRequests = new Map<string, Promise<DialogResult | null>>();

export function openRequestFor({ id }: SystemStep): Promise<DialogResult | null> | null {
  return openRequests.get(id) ?? null;
}

export function forgetRequests(): void {
  openRequests.clear();
}

export function askSystem(step: SystemStep, onSilence: () => void): Promise<DialogResult | null> {
  const result = request(step, onSilence);
  openRequests.set(step.id, result);
  void result.then(() => {
    if (openRequests.get(step.id) === result) openRequests.delete(step.id);
  });
  return result;
}
