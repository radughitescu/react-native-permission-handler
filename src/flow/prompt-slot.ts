import { Platform } from "react-native";
import type { ResolvedPrompt } from "../core/prompt-options";
import type { PromptKind } from "../core/prompt-texts";
import { FASTEST_HUMAN_ACTION_MS } from "../core/timing";
import { currentSystem } from "../system/current-system";

const PAUSE_BETWEEN_MODALS_MS = 600;

export type PromptOutcome = "confirmed" | "dismissed" | "skipped" | "gone";

export interface PromptRequest {
  kind: PromptKind;
  prompt: ResolvedPrompt;
  onShown: () => void;
  onConfirm?: () => void;
  onMissingHost: () => void;
}

export interface OpenedPrompt {
  readonly outcome: Promise<PromptOutcome>;
  readonly close: (outcome?: PromptOutcome) => void;
}

export interface OpenPrompt {
  readonly key: number;
  readonly kind: PromptKind;
  readonly prompt: ResolvedPrompt;
  readonly confirm: () => void;
  readonly dismiss: () => void;
  readonly skip: () => void;
}

export interface PromptSlot {
  open: (request: PromptRequest) => OpenedPrompt;
  redraw: (findPrompt: (kind: PromptKind) => ResolvedPrompt | null) => void;
  remount: () => void;
  isIgnored: () => boolean;
  addHost: (host: object) => () => void;
  subscribe: (listener: () => void) => () => void;
  readFor: (host: object) => OpenPrompt | null;
}

interface State extends PromptRequest {
  openedAt: number;
  isSeen: boolean;
  finish: (outcome: PromptOutcome) => void;
}

let lastKey = 0;
let closingModal: Promise<void> | null = null;

function startPause(): void {
  if (Platform.OS !== "ios" || currentSystem().isMock) return;
  const pause = new Promise<void>((resolve) => setTimeout(resolve, PAUSE_BETWEEN_MODALS_MS));
  closingModal = pause;
  void pause.then(() => {
    if (closingModal === pause) closingModal = null;
  });
}

export function pauseBeforePrompt(): Promise<void> | null {
  return closingModal;
}

export function forgetPause(): void {
  closingModal = null;
}

export function createPromptSlot(): PromptSlot {
  const hosts = new Set<object>();
  const listeners = new Set<() => void>();
  let state: State | null = null;
  let view: OpenPrompt | null = null;

  const show = (next: OpenPrompt | null) => {
    view = next;
    for (const listener of [...listeners]) listener();
  };

  const close = (outcome: PromptOutcome = "gone") => {
    if (!state) return;
    const { finish, isSeen } = state;
    state = null;
    if (isSeen) startPause();
    show(null);
    finish(outcome);
  };

  const markAsSeen = () => {
    if (!state || state.isSeen || hosts.size === 0) return;
    state.isSeen = true;
    state.openedAt = Date.now();
    state.onShown();
  };

  const nextKey = () => {
    lastKey += 1;
    return lastKey;
  };

  return {
    open(request) {
      close();
      let finish: State["finish"] = () => {};
      const outcome = new Promise<PromptOutcome>((resolve) => {
        finish = resolve;
      });
      const opened: State = { ...request, openedAt: Date.now(), isSeen: false, finish };
      const isOpen = () => state === opened;
      const closeAs = (reason?: PromptOutcome) => {
        if (isOpen()) close(reason);
      };
      const giveUp = () => {
        if (!isOpen() || opened.isSeen) return;
        request.onMissingHost();
        closeAs("skipped");
      };

      const confirm = () => {
        if (!isOpen()) return;
        if (request.onConfirm) request.onConfirm();
        else close("confirmed");
      };

      state = opened;
      markAsSeen();
      show({
        key: nextKey(),
        kind: request.kind,
        prompt: request.prompt,
        confirm,
        dismiss: () => closeAs("dismissed"),
        skip: () => closeAs("skipped"),
      });
      setTimeout(giveUp, currentSystem().isMock ? 0 : FASTEST_HUMAN_ACTION_MS);
      return { outcome, close: closeAs };
    },
    redraw(findPrompt) {
      if (!view) return;
      const prompt = findPrompt(view.kind);
      if (prompt) show({ ...view, prompt });
      else close();
    },
    remount() {
      if (view) show({ ...view, key: nextKey() });
    },
    isIgnored: () =>
      state !== null &&
      view?.prompt.render !== undefined &&
      state.isSeen &&
      Date.now() - state.openedAt >= FASTEST_HUMAN_ACTION_MS,
    addHost(host) {
      hosts.add(host);
      show(view);
      markAsSeen();
      return () => {
        hosts.delete(host);
        show(view);
        queueMicrotask(() => {
          if (hosts.size === 0 && state?.isSeen) close();
        });
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    readFor(host) {
      const [first] = hosts;
      return first === host ? view : null;
    },
  };
}
