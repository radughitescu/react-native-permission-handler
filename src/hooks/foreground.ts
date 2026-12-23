import { AppState } from "react-native";
import type { StartCountdown } from "../core/with-timeout";

function isAway(state: unknown): boolean {
  return state === "background" || state === "inactive";
}

export function onReturnToForeground(listener: () => void): () => void {
  let wasAway = isAway(AppState.currentState);
  const subscription = AppState.addEventListener("change", (state) => {
    const returned = wasAway && state === "active";
    wasAway = isAway(state);
    if (returned) listener();
  });
  return () => subscription.remove();
}

export const startForegroundCountdown: StartCountdown = (ms, onElapsed) => {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const pause = () => clearTimeout(timer);
  const stop = () => {
    pause();
    subscription.remove();
  };
  const restart = () => {
    pause();
    timer = setTimeout(() => {
      stop();
      onElapsed();
    }, ms);
  };

  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") restart();
    else pause();
  });
  if (!isAway(AppState.currentState)) restart();

  return stop;
};
