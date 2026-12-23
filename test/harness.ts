import * as React from "react";
import { type ComponentType, type ReactNode, createElement } from "react";
import { type ReactTestRenderer, act, create } from "react-test-renderer";
import { vi } from "vitest";
import type { PermissionEngine } from "../src/types";

type AppStateListener = (state: string) => void;

const appStateListeners = new Set<AppStateListener>();
const roots: ReactTestRenderer[] = [];

export const reactNative = {
  AppState: {
    currentState: "active",
    addEventListener: (_type: string, listener: AppStateListener) => {
      appStateListeners.add(listener);
      return { remove: () => appStateListeners.delete(listener) };
    },
  },
  Platform: { OS: "ios", Version: "18.0" as string | number },
  StyleSheet: { create: <T>(styles: T) => styles },
  Modal: "Modal",
  Text: "Text",
  TouchableOpacity: "TouchableOpacity",
  View: "View",
};

export const autoEngine = {
  getAutoEngine: () => {
    throw new Error("No engine configured");
  },
};

export function useAndroid(version = 34) {
  reactNative.Platform.OS = "android";
  reactNative.Platform.Version = version;
}

export function resetHarness() {
  for (const root of roots.splice(0)) act(() => root.unmount());
  appStateListeners.clear();
  reactNative.AppState.currentState = "active";
  reactNative.Platform.OS = "ios";
  reactNative.Platform.Version = "18.0";
}

export function createEngine(overrides: Partial<PermissionEngine> = {}) {
  return {
    check: vi.fn<PermissionEngine["check"]>().mockResolvedValue("denied"),
    request: vi.fn<PermissionEngine["request"]>().mockResolvedValue("granted"),
    openSettings: vi.fn<PermissionEngine["openSettings"]>().mockResolvedValue(undefined),
    ...overrides,
  };
}

export function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

export function render(element: ReactNode): ReactTestRenderer {
  let root!: ReactTestRenderer;
  act(() => {
    root = create(createElement(Wrapper, null, element));
  });
  roots.push(root);
  return root;
}

function Wrapper(props: { children?: ReactNode }) {
  return props.children;
}

export function mountHook<Config, Result extends object>(
  useHook: (config: Config) => Result,
  config: Config,
  wrap = (child: ReactNode) => child,
) {
  const results: Result[] = [];

  function Host(props: { config: Config }) {
    results.push(useHook(props.config));
    return null;
  }

  const element = (next: Config) => wrap(createElement(Host, { config: next }));
  const root = render(element(config));

  return {
    results,
    get current(): Result {
      const latest = results[results.length - 1];
      if (!latest) throw new Error("The hook has not rendered");
      return latest;
    },
    update: (next: Config) => act(() => root.update(createElement(Wrapper, null, element(next)))),
    unmount: () => act(() => root.unmount()),
  };
}

export const settle = () => act(async () => {});

export async function run<T>(action: () => T | Promise<T>): Promise<T> {
  let result!: T;
  await act(async () => {
    result = await action();
  });
  return result;
}

export async function setAppState(state: "active" | "inactive" | "background") {
  reactNative.AppState.currentState = state;
  await act(async () => {
    for (const listener of [...appStateListeners]) listener(state);
  });
}

export async function leaveAndReturn() {
  await setAppState("background");
  await setAppState("active");
}

export function spyOnErrors() {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  return {
    containing: (text: string) =>
      spy.mock.calls.map((call) => String(call[0])).filter((line) => line.includes(text)),
    restore: () => spy.mockRestore(),
  };
}

export const nextTask = () => new Promise<void>((resolve) => setImmediate(resolve));

export function catchRejections() {
  const listeners = process.listeners("unhandledRejection");
  const errors: unknown[] = [];
  process.removeAllListeners("unhandledRejection");
  process.on("unhandledRejection", (error) => errors.push(error));
  return {
    errors,
    restore: () => {
      process.removeAllListeners("unhandledRejection");
      for (const listener of listeners) process.on("unhandledRejection", listener);
    },
  };
}

export function mountInActivity(child: ReactNode) {
  const { Activity } = React as unknown as { Activity: ComponentType<{ mode: string }> };
  const element = (mode: string) => createElement(Activity, { mode }, child);
  const root = render(element("visible"));
  const setMode = (mode: string) =>
    act(async () => root.update(createElement(Wrapper, null, element(mode))));
  return { root, hide: () => setMode("hidden"), show: () => setMode("visible") };
}

export const hasActivity = "Activity" in React;
