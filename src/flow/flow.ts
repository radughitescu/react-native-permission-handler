import { Platform } from "react-native";
import { type ResolvedPrompt, resolvePrompt } from "../core/prompt-options";
import type { PromptKind } from "../core/prompt-texts";
import { combineStatuses } from "../core/status";
import { stepIdsOf } from "../system/system";
import type { AnyPermission, PermissionOptions, PermissionStatus } from "../types";
import { checkAll, nameOf, openSettingsFor, requestMoreOf, statusOf, uniqueSteps } from "./actions";
import { readConfig } from "./config";
import { type PromptSlot, createPromptSlot } from "./prompt-slot";
import { type Run, startRun } from "./run";
import { statusOfStep } from "./statuses";

export interface StatusView {
  readonly status: PermissionStatus;
  readonly statuses: Readonly<Record<string, PermissionStatus>>;
}

export interface Flow {
  readonly key: string;
  readonly names: readonly string[];
  readonly slot: PromptSlot;
  readStatuses: () => StatusView;
  readUnknown: () => StatusView;
  findPrompt: (kind: PromptKind) => ResolvedPrompt | null;
  update: (permissions: readonly AnyPermission[], options: PermissionOptions) => void;
  attach: () => () => void;
  request: () => Promise<boolean>;
  check: () => Promise<PermissionStatus>;
  openSettings: () => Promise<void>;
  requestMore: () => Promise<void>;
}

interface Answer {
  promise: Promise<boolean>;
  give: (isGranted: boolean) => void;
}

function createAnswer(): Answer {
  let give: Answer["give"] = () => {};
  const promise = new Promise<boolean>((resolve) => {
    give = resolve;
  });
  return { promise, give };
}

export function keyOf(permissions: readonly AnyPermission[]): string {
  return JSON.stringify(permissions.map(stepIdsOf));
}

export function createFlow(
  initialPermissions: readonly AnyPermission[],
  initialOptions: PermissionOptions,
): Flow {
  const names = initialPermissions.map(nameOf);
  const slot = createPromptSlot();
  let permissions = initialPermissions;
  let options = initialOptions;
  let isAttached = false;
  let latestRun: Run | null = null;
  let answer: Answer | null = null;

  const view = (read: (permission: AnyPermission) => PermissionStatus): StatusView => {
    const statuses = initialPermissions.map(read);
    return {
      status: combineStatuses(statuses),
      statuses: Object.fromEntries(
        names.map((name, index) => [name, statuses[index] ?? "unknown"]),
      ),
    };
  };
  const unknown = view(() => "unknown");
  let latestView = unknown;

  const findPrompt = (kind: PromptKind) => {
    const ids = [...new Set(permissions.flatMap(stepIdsOf))];
    const blocked = ids.filter((id) => statusOfStep(id) === "blocked");
    return resolvePrompt(kind, options[kind], readConfig()[kind], {
      permissions: names,
      steps: kind === "blockedPrompt" && blocked.length > 0 ? blocked : names,
      os: Platform.OS,
    });
  };

  const openSettings = () => openSettingsFor(permissions);

  function start(): Promise<boolean> {
    const current = answer ?? createAnswer();
    answer = current;
    const run: Run = startRun({
      names,
      steps: uniqueSteps(permissions),
      slot,
      findPrompt,
      openSettings: () => void openSettings(),
      isGone: () => !isAttached || latestRun !== run,
    });
    latestRun = run;
    void run.result.then((isGranted) => {
      if (answer !== current || (latestRun !== run && !isGranted)) return;
      const newerRun = latestRun === run ? null : latestRun;
      latestRun = null;
      answer = null;
      newerRun?.leave();
      current.give(isGranted);
    });
    return current.promise;
  }

  return {
    key: keyOf(initialPermissions),
    names,
    slot,
    readStatuses() {
      const next = view((permission) => statusOf([permission]));
      const isSame = names.every((name) => next.statuses[name] === latestView.statuses[name]);
      if (!isSame) latestView = next;
      return latestView;
    },
    readUnknown: () => unknown,
    findPrompt,
    update(nextPermissions, nextOptions) {
      const isSame = options === nextOptions;
      permissions = nextPermissions;
      options = nextOptions;
      if (!isSame) slot.redraw();
    },
    attach() {
      isAttached = true;
      return () => {
        isAttached = false;
        queueMicrotask(() => {
          if (!isAttached) latestRun?.leave();
        });
      };
    },
    request() {
      if (!answer || !latestRun || latestRun.isSilent()) return start();
      latestRun.nudge();
      return answer.promise;
    },
    check: () => checkAll(permissions),
    openSettings,
    requestMore: () => requestMoreOf(permissions),
  };
}
