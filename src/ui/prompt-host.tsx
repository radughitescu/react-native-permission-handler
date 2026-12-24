import { type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { PromptSlot } from "../flow/prompt-slot";
import type { PromptProps } from "../types";
import { DefaultPrompt } from "./default-prompt";

function CustomPrompt({
  render,
  prompt,
}: { render: (prompt: PromptProps) => ReactNode; prompt: PromptProps }) {
  return <>{render(prompt)}</>;
}

export function PromptHost({
  slot,
  permissions,
}: { slot: PromptSlot; permissions: readonly string[] }) {
  const [host] = useState(() => ({}));
  const read = useCallback(() => slot.readFor(host), [slot, host]);
  const open = useSyncExternalStore(slot.subscribe, read, read);
  useEffect(() => slot.addHost(host), [slot, host]);

  if (!open) return null;
  const { key, kind, confirm, dismiss, skip } = open;
  const { render, ...texts } = open.prompt;
  const prompt = { ...texts, permissions, confirm, dismiss };
  return render ? (
    <CustomPrompt key={key} render={render} prompt={prompt} />
  ) : (
    <DefaultPrompt key={key} kind={kind} prompt={prompt} onNeverShown={skip} />
  );
}
