import type { PermissionOptions, PermissionsConfig, PromptOptions, PromptTexts } from "../types";
import { type PromptKind, defaultTexts } from "./prompt-texts";

export interface ResolvedPrompt extends PromptTexts {
  permissions: readonly string[];
  render?: PromptOptions["render"];
}

export interface PromptContext {
  permissions: readonly string[];
  steps: readonly string[];
  os: string;
}

type OwnOptions = PermissionOptions[PromptKind];
type SharedOptions = PermissionsConfig[PromptKind];

function merge(defaults: ResolvedPrompt, ...layers: readonly PromptOptions[]): ResolvedPrompt {
  const merged: ResolvedPrompt = { ...defaults };
  for (const { title, message, confirmLabel, dismissLabel, render } of layers) {
    if (title !== undefined) merged.title = title;
    if (message !== undefined) merged.message = message;
    if (confirmLabel !== undefined) merged.confirmLabel = confirmLabel;
    if (dismissLabel !== undefined) merged.dismissLabel = dismissLabel;
    if (render !== undefined) merged.render = render;
  }
  return merged;
}

export function resolvePrompt(
  kind: PromptKind,
  own: OwnOptions,
  shared: SharedOptions,
  { permissions, steps, os }: PromptContext,
): ResolvedPrompt | null {
  if (own === false) return null;
  const options: PromptOptions = own ?? {};
  const app = typeof shared === "function" ? shared(permissions) : shared;
  const prompt = merge({ ...defaultTexts(kind, steps, os), permissions }, app || {}, options);

  if (kind === "prePrompt") {
    const hasTexts = prompt.title !== "" && prompt.message !== "";
    if (!hasTexts && !options.render) return null;
    return os === "ios" ? { ...prompt, dismissLabel: undefined } : prompt;
  }
  const hasSettings = os === "ios" || os === "android";
  const isUnwanted = app === false || steps.every((step) => step === "tracking");
  return hasSettings && (own || !isUnwanted) ? prompt : null;
}
