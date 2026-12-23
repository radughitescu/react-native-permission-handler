import { forgetWarnings } from "../system/warn-once";
import { forgetPause } from "./prompt-slot";
import { forgetRefusals } from "./run";
import { forgetStatuses } from "./statuses";
import { forgetTurns } from "./turns";

export function forgetEverything(): void {
  forgetPause();
  forgetRefusals();
  forgetStatuses();
  forgetTurns();
  forgetWarnings();
}
