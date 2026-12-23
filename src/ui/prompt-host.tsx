import { type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Flow } from "../flow/flow";
import type { PromptProps } from "../types";
import { DefaultPrompt } from "./default-prompt";

function CustomPrompt({
  render,
  prompt,
}: { render: (prompt: PromptProps) => ReactNode; prompt: PromptProps }) {
  return render(prompt);
}

export function PromptHost({ flow }: { flow: Flow }) {
  const { slot, names } = flow;
  const [host] = useState(() => ({}));
  const read = useCallback(() => slot.readFor(host), [slot, host]);
  const open = useSyncExternalStore(slot.subscribe, read, read);
  useEffect(() => slot.addHost(host), [slot, host]);

  const found = open && flow.findPrompt(open.kind);
  if (!open || !found) return null;

  const { render, ...texts } = found;
  const { key, kind, confirm, dismiss, skip } = open;
  const prompt = { ...texts, permissions: names, confirm, dismiss };
  return render ? (
    <CustomPrompt key={key} render={render} prompt={prompt} />
  ) : (
    <DefaultPrompt key={key} kind={kind} prompt={prompt} onNeverShown={skip} />
  );
}
