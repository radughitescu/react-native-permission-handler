import * as React from "react";
import { hasAccess } from "./core/status";
import { forgetEverything } from "./flow/reset";
import { refreshStatuses } from "./flow/statuses";
import { replaceSystem } from "./system/current-system";
import { stepsOf } from "./system/native-plan";
import { type SystemStep, stepIdsOf } from "./system/system";
import type { CheckedStatus, PermissionName, PermissionStatus } from "./types";

const WIDENED_BY_A_DIALOG = new Set(["photos", "videos", "contacts", "location"]);

type NotInferred<Name> = [Name][Name extends unknown ? 0 : never];

export type MockedStatuses<OwnName extends string = never> = Partial<
  Record<PermissionName | OwnName, PermissionStatus>
>;

export interface PermissionMock<OwnName extends string = never> {
  readonly dialogs: readonly string[];
  readonly settingsVisits: number;
  setAnswer: (name: PermissionName | OwnName, answer: CheckedStatus) => void;
  setStatus: (name: PermissionName | OwnName, status: PermissionStatus) => Promise<void>;
}

async function updateScreens(): Promise<void> {
  const act: unknown = Reflect.get(React, "act");
  const isTested = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT") === true;
  if (isTested && typeof act === "function") await act(refreshStatuses);
  else await refreshStatuses();
}

export function mockPermissions<OwnName extends string = never>(
  statuses?: MockedStatuses<NotInferred<OwnName>>,
): PermissionMock<OwnName> {
  const current = new Map<string, PermissionStatus>();
  const answers = new Map<string, CheckedStatus>();
  const dialogs: string[] = [];
  let settingsVisits = 0;

  const read = (name: string) => current.get(name) ?? "denied";

  const write = (name: string, status: PermissionStatus) => {
    current.set(name, status);
    if (!hasAccess(status)) return;
    for (const step of stepsOf(name)) {
      if (!hasAccess(read(step))) current.set(step, "granted");
    }
  };

  const createStep = (id: string, name: string): SystemStep => ({
    id,
    name,
    dialogProof: "status",
    mayTakeLong: true,
    manifestNames: [],
    check: () => read(name),
    async request() {
      const status = read(name);
      if (status !== "denied" && status !== "unknown") return { status, sawDialog: false };
      dialogs.push(name);
      const answer = answers.get(name) ?? "granted";
      write(name, answer);
      return { status: answer, sawDialog: true };
    },
  });

  for (const [name, status] of Object.entries<PermissionStatus | undefined>(statuses ?? {})) {
    if (status) write(name, status);
  }
  forgetEverything();
  replaceSystem({
    isMock: true,
    findSteps: (permission) =>
      stepIdsOf(permission).map((id) =>
        createStep(id, typeof permission === "string" ? id : permission.name),
      ),
    async openSettings() {
      settingsVisits += 1;
    },
    async openWiderAccess(name) {
      if (!WIDENED_BY_A_DIALOG.has(name)) return false;
      dialogs.push(name);
      write(name, answers.get(name) ?? read(name));
      return true;
    },
  });

  return {
    dialogs,
    get settingsVisits() {
      return settingsVisits;
    },
    setAnswer: (name, answer) => void answers.set(name, answer),
    async setStatus(name, status) {
      write(name, status);
      await updateScreens();
    },
  };
}
