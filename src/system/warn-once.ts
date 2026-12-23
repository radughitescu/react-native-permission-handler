const TROUBLESHOOTING =
  "https://radughitescu.github.io/react-native-permission-handler/guide/troubleshooting";

export type Problem =
  | "no-package"
  | "unknown-name"
  | "unavailable-on-ios"
  | "no-dialog-on-android"
  | "no-answer-on-ios"
  | "prompt-not-rendered"
  | "prompt-not-shown"
  | "button-says-allow"
  | "gate-without-fallback"
  | "empty-list"
  | "package-failed";

const shown = new Set<string>();

function show(
  log: (...parts: unknown[]) => void,
  problem: Problem,
  message: string,
  ...details: unknown[]
): void {
  if (process.env.NODE_ENV === "production" || shown.has(message)) return;
  shown.add(message);
  log(
    `[react-native-permission-handler] ${message}\nHelp: ${TROUBLESHOOTING}#${problem}`,
    ...details,
  );
}

export function reportMistake(problem: Problem, message: string, ...details: unknown[]): void {
  show(console.error, problem, message, ...details);
}

export function giveHint(problem: Problem, message: string): void {
  show(console.warn, problem, message);
}

export function forgetWarnings(): void {
  shown.clear();
}
