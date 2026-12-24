import * as React from "react";
import { type ComponentType, Fragment, type ReactNode, createElement } from "react";
import { type ReactTestRenderer, act, create } from "react-test-renderer";
import { vi } from "vitest";
import type { SystemStep } from "../src/system/system";
import type { CheckedStatus } from "../src/types";

type AppStateListener = (state: string) => void;

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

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
  Linking: { openSettings: vi.fn(async () => {}) },
  Modal: "Modal",
  PermissionsAndroid: {},
  Platform: { OS: "ios", Version: "18.0" as string | number },
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: {
    create: <T>(styles: T) => styles,
    absoluteFill: {},
  },
  Text: "Text",
  TurboModuleRegistry: { get: vi.fn((_name: string): unknown => null) },
  View: "View",
  processColor: (color: unknown) =>
    typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)
      ? Number.parseInt(`ff${color.slice(1)}`, 16)
      : color,
  useColorScheme: vi.fn((): string | null => "light"),
};

export function useAndroid(version = 36) {
  reactNative.Platform.OS = "android";
  reactNative.Platform.Version = version;
}

export function useWeb() {
  reactNative.Platform.OS = "web";
}

export function resetHarness() {
  for (const root of roots.splice(0)) act(() => root.unmount());
  appStateListeners.clear();
  reactNative.AppState.currentState = "active";
  reactNative.Platform.OS = "ios";
  reactNative.Platform.Version = "18.0";
  reactNative.useColorScheme.mockReturnValue("light");
  reactNative.TurboModuleRegistry.get.mockReturnValue(null);
}

type Check = () => Promise<CheckedStatus>;

export interface StepOverrides extends Partial<Omit<SystemStep, "check">> {
  check?: Check;
}

export function createStep(id: string, { check, request, ...overrides }: StepOverrides = {}) {
  return {
    id,
    name: id.replace("own:", ""),
    dialogProof: "status",
    asksFor: [id],
    manifestNames: [],
    check: vi.fn<Check>(check ?? (async () => "denied")),
    request: vi.fn<SystemStep["request"]>(request ?? (async () => ({ status: "granted" }))),
    ...overrides,
  } satisfies SystemStep;
}

export function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((onValue, onError) => {
    resolve = onValue;
    reject = onError;
  });
  return { promise, resolve, reject };
}

export const deferredStatus = () => deferred<CheckedStatus>();

export const flush = () => vi.advanceTimersByTimeAsync(0);

export const countAppStateListeners = () => appStateListeners.size;

export function setAppState(state: "active" | "inactive" | "background") {
  reactNative.AppState.currentState = state;
  for (const listener of [...appStateListeners]) listener(state);
}

export function spyOnConsole() {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const lines = (spy: typeof error) =>
    spy.mock.calls
      .map((call) => String(call[0]))
      .filter((line) => line.includes("[react-native-permission-handler]"));
  return {
    errors: () => lines(error),
    warnings: () => lines(warn),
    all: () => [...lines(error), ...lines(warn)],
    restore: () => {
      error.mockRestore();
      warn.mockRestore();
    },
  };
}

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

function Wrapper(props: { children?: ReactNode }) {
  return createElement(Fragment, null, props.children);
}

export function render(element: ReactNode) {
  let root!: ReactTestRenderer;
  act(() => {
    root = create(createElement(Wrapper, null, element));
  });
  roots.push(root);
  return Object.assign(root, {
    rerender: (next: ReactNode) => act(() => root.update(createElement(Wrapper, null, next))),
  });
}

export function mountInActivity(child: ReactNode) {
  const { Activity } = React as unknown as { Activity: ComponentType<{ mode: string }> };
  const element = (mode: string) => createElement(Activity, { mode }, child);
  const root = render(element("visible"));
  return {
    root,
    hide: () => root.rerender(element("hidden")),
    show: () => root.rerender(element("visible")),
  };
}

export const hasActivity = "Activity" in React;
