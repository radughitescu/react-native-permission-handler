import { findSteps, openSystemSettings, openWiderAccess } from "./system";

export interface PermissionSystem {
  isMock: boolean;
  findSteps: typeof findSteps;
  openSettings: typeof openSystemSettings;
  openWiderAccess: typeof openWiderAccess;
}

let system: PermissionSystem = {
  isMock: false,
  findSteps,
  openSettings: openSystemSettings,
  openWiderAccess,
};

export function currentSystem(): PermissionSystem {
  return system;
}

export function replaceSystem(replacement: PermissionSystem): void {
  system = replacement;
}
