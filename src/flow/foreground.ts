import { AppState } from "react-native";

function isAway(state: unknown): boolean {
  return state === "background" || state === "inactive";
}

export function onReturnToForeground(listener: (awayMs: number) => void): () => void {
  let leftAt = isAway(AppState.currentState) ? Date.now() : null;
  const subscription = AppState.addEventListener("change", (state) => {
    if (isAway(state)) {
      leftAt ??= Date.now();
    } else if (leftAt !== null) {
      const awayMs = Date.now() - leftAt;
      leftAt = null;
      listener(awayMs);
    }
  });
  return () => subscription.remove();
}

export function whenActive<T>(run: () => Promise<T>): Promise<T> {
  if (!isAway(AppState.currentState)) return run();
  return new Promise((resolve) => {
    const stop = onReturnToForeground(() => {
      stop();
      resolve(run());
    });
  });
}

export function seesAbsence(withinMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const end = (wasAway: boolean) => {
      clearTimeout(timer);
      stop();
      resolve(wasAway);
    };
    const stop = onReturnToForeground(() => end(true));
    const timer = setTimeout(() => {
      if (!isAway(AppState.currentState)) end(false);
    }, withinMs);
  });
}

export interface ForegroundWatch {
  wasAway: () => boolean;
  stop: () => void;
}

export function watchForeground(quietMs: number, onQuiet: () => void): ForegroundWatch {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wasAway = isAway(AppState.currentState);
  let isDone = false;

  const restart = () => {
    clearTimeout(timer);
    if (isDone) return;
    timer = setTimeout(() => {
      isDone = true;
      onQuiet();
    }, quietMs);
  };
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") return restart();
    clearTimeout(timer);
    wasAway = true;
  });
  if (!wasAway) restart();

  return {
    wasAway: () => wasAway,
    stop: () => {
      clearTimeout(timer);
      subscription.remove();
    },
  };
}
