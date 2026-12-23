const FASTEST_HUMAN_ANSWER_MS = 1_000;

export function startDialogTimer(): () => boolean {
  const askedAt = Date.now();
  return () => Date.now() - askedAt >= FASTEST_HUMAN_ANSWER_MS;
}
