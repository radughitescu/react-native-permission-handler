import { forgetAnswers } from "../system/system";
import { forgetWarnings } from "../system/warn-once";
import { forgetDialogs } from "./foreground";
import { forgetPause } from "./prompt-slot";
import { forgetRefusals } from "./refusals";
import { forgetStatuses } from "./statuses";
import { forgetRequests } from "./system-dialog";
import { forgetTurns } from "./turns";

export function forgetEverything(): void {
  forgetAnswers();
  forgetDialogs();
  forgetPause();
  forgetRefusals();
  forgetRequests();
  forgetStatuses();
  forgetTurns();
  forgetWarnings();
}
