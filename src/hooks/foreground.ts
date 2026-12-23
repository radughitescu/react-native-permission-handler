import { AppState } from "react-native";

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

export function startForegroundCountdown(
  ms: number,
  onElapsed: (wasAway: boolean) => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wasAway = isAway(AppState.currentState);

  const pause = () => clearTimeout(timer);
  const stop = () => {
    pause();
    subscription.remove();
  };
  const restart = () => {
    pause();
    timer = setTimeout(() => {
      stop();
      onElapsed(wasAway);
    }, ms);
  };

  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") return restart();
    pause();
    wasAway = true;
  });
  if (!wasAway) restart();

  return stop;
}
