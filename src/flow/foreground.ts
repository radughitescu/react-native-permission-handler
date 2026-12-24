import { AppState } from "react-native";

function isAway(state: unknown): boolean {
  return state === "background" || state === "inactive";
}

const openDialogs = new Set<object>();

export function announceDialog(): () => void {
  const dialog = {};
  openDialogs.add(dialog);
  return () => openDialogs.delete(dialog);
}

export function forgetDialogs(): void {
  openDialogs.clear();
}

export interface Absence {
  ms: number;
  isForDialog: boolean;
}

export function onReturnToForeground(listener: (absence: Absence) => void): () => void {
  const leave = () => ({ at: Date.now(), isForDialog: openDialogs.size > 0 });
  let left = isAway(AppState.currentState) ? leave() : null;
  const subscription = AppState.addEventListener("change", (state) => {
    if (isAway(state)) {
      left ??= leave();
    } else if (left !== null) {
      const { at, isForDialog } = left;
      left = null;
      listener({ ms: Date.now() - at, isForDialog });
    }
  });
  return () => subscription.remove();
}

export function untilActive(): Promise<void> | null {
  if (!isAway(AppState.currentState)) return null;
  return new Promise((resolve) => {
    const stop = onReturnToForeground(() => {
      stop();
      resolve();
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
