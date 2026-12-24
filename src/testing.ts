import * as React from "react";
import { hasAccess } from "./core/status";
import { forgetEverything } from "./flow/reset";
import { refreshStatuses } from "./flow/statuses";
import { replaceSystem } from "./system/current-system";
import { stepsOf } from "./system/native-plan";
import { type SystemStep, canWiden, stepIdsOf } from "./system/system";
import type { CheckedStatus, PermissionName, PermissionStatus } from "./types";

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

const MEDIA: readonly string[] = ["photos", "videos"];

function namesWithOneDialog(name: string): readonly string[] {
  return MEDIA.includes(name) ? MEDIA : [name];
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

  const openDialog = (name: string, status: PermissionStatus) => {
    dialogs.push(name);
    for (const each of namesWithOneDialog(name)) {
      if (each === name || hasAccess(status) || !hasAccess(read(each))) write(each, status);
    }
  };

  const createStep = (id: string, name: string): SystemStep => ({
    id,
    name,
    dialogProof: "status",
    asksFor: namesWithOneDialog(id),
    manifestNames: [],
    check: () => read(name),
    async request() {
      const status = answers.get(name) ?? "granted";
      openDialog(name, status);
      return { status, sawDialog: true };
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
      if (!canWiden(name)) return false;
      openDialog(name, answers.get(name) ?? read(name));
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
