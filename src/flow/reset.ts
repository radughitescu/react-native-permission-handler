import { forgetAnswers } from "../system/system";
import { forgetWarnings } from "../system/warn-once";
import { forgetPause } from "./prompt-slot";
import { forgetRefusals } from "./refusals";
import { forgetStatuses } from "./statuses";
import { forgetTurns } from "./turns";

export function forgetEverything(): void {
  forgetAnswers();
  forgetPause();
  forgetRefusals();
  forgetStatuses();
  forgetTurns();
  forgetWarnings();
}
