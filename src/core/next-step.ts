export type Condition = "granted" | "unavailable" | "blocked" | "doubtful" | "askable";

export type Step =
  | { type: "done"; isGranted: boolean }
  | { type: "blockedPrompt" }
  | { type: "prePrompt" }
  | { type: "ask"; index: number };

export function nextStep(conditions: readonly Condition[], showsPrePrompt: boolean): Step {
  if (conditions.length === 0 || conditions.includes("unavailable")) {
    return { type: "done", isGranted: false };
  }
  if (conditions.includes("blocked")) return { type: "blockedPrompt" };

  const doubtful = conditions.indexOf("doubtful");
  if (doubtful >= 0) return { type: "ask", index: doubtful };

  const askable = conditions.indexOf("askable");
  if (askable < 0) return { type: "done", isGranted: true };
  return showsPrePrompt ? { type: "prePrompt" } : { type: "ask", index: askable };
}
