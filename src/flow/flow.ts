import { Platform } from "react-native";
import { type ResolvedPrompt, resolvePrompt } from "../core/prompt-options";
import type { PromptKind } from "../core/prompt-texts";
import { combineStatuses } from "../core/status";
import { stepIdsOf } from "../system/system";
import type { AnyPermission, PermissionOptions, PermissionStatus } from "../types";
import { checkAll, nameOf, openSettingsFor, statusOf, uniqueSteps } from "./actions";
import { readConfig } from "./config";
import { type MoreRequest, startMore } from "./more";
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
  update: (permissions: readonly AnyPermission[], options: PermissionOptions) => void;
  attach: () => () => void;
  request: () => Promise<boolean>;
  check: () => Promise<PermissionStatus>;
  openSettings: () => Promise<void>;
  requestMore: () => Promise<void>;
}

interface Request {
  latestRun: Run;
  answer: Promise<boolean>;
  settle: (isGranted: boolean) => void;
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
  let request: Request | null = null;
  let moreRequest: MoreRequest | null = null;
  let latestBlocked = { permissions: names, steps: names };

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

  const findPrompt = (kind: PromptKind): ResolvedPrompt | null => {
    const isBlocked = (id: string) => statusOfStep(id) === "blocked";
    const blocked = permissions.filter((each) => stepIdsOf(each).some(isBlocked));
    if (blocked.length > 0) {
      const steps = [...new Set(blocked.flatMap(stepIdsOf))].filter(isBlocked);
      latestBlocked = { permissions: blocked.map(nameOf), steps };
    }
    const subject = kind === "prePrompt" ? { permissions: names, steps: names } : latestBlocked;
    return resolvePrompt(kind, options[kind], readConfig()[kind], { ...subject, os: Platform.OS });
  };

  const openSettings = () => openSettingsFor(permissions);

  function start(): Run {
    const run: Run = startRun({
      names,
      steps: uniqueSteps(permissions),
      slot,
      findPrompt,
      openSettings: () => void openSettings(),
      isGone: () => !isAttached || request?.latestRun !== run,
    });
    const end = (isGranted: boolean) => {
      if (!request || (request.latestRun !== run && !isGranted)) return;
      const { settle } = request;
      request = null;
      settle(isGranted);
    };
    void run.result.then(end, (error) => {
      end(false);
      throw error;
    });
    return run;
  }

  function open(): Request {
    let settle: Request["settle"] = () => {};
    const answer = new Promise<boolean>((resolve) => {
      settle = resolve;
    });
    return { latestRun: start(), answer, settle };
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
    update(nextPermissions, nextOptions) {
      const isSame = options === nextOptions;
      permissions = nextPermissions;
      options = nextOptions;
      if (!isSame) slot.redraw(findPrompt);
    },
    attach() {
      isAttached = true;
      return () => {
        isAttached = false;
        queueMicrotask(() => {
          if (!isAttached) request?.latestRun.leave();
        });
      };
    },
    request() {
      if (!request) request = open();
      else if (request.latestRun.isAbandoned()) request.latestRun = start();
      else request.latestRun.nudge();
      return request.answer;
    },
    check: () => checkAll(permissions),
    openSettings,
    requestMore() {
      if (!moreRequest || moreRequest.isOver()) {
        moreRequest = startMore(permissions, () => !isAttached);
      }
      return moreRequest.result;
    },
  };
}
