import type { PermissionEngine, PermissionStatus } from "../types";
import { createExpoEngine } from "./expo";
import { createEngineFromRNP } from "./rnp-engine";
import { loadRNP } from "./rnp-module";

function isNativeIdentifier(permission: string): boolean {
  return permission.includes(".permission.");
}

export function createAutoEngine(): PermissionEngine {
  const expo = createExpoEngine();
  let rnp: PermissionEngine | null | undefined;

  function rnpEngine(): PermissionEngine | null {
    if (rnp === undefined) {
      const module = loadRNP();
      rnp = module ? createEngineFromRNP(module) : null;
    }
    return rnp;
  }

  function engineFor(permission: string): PermissionEngine {
    if (permission === "notifications") return rnpEngine() ?? expo;
    if (!isNativeIdentifier(permission)) return expo;
    const engine = rnpEngine();
    if (engine) return engine;
    throw new Error(
      `[react-native-permission-handler] "${permission}" needs react-native-permissions, which is not installed. Install it, use an Expo key such as "camera" with the matching Expo module, or pass your own \`engine\`.`,
    );
  }

  return {
    async check(permission: string): Promise<PermissionStatus> {
      return engineFor(permission).check(permission);
    },

    async request(permission: string): Promise<PermissionStatus> {
      return engineFor(permission).request(permission);
    },

    async requestFullAccess(permission: string): Promise<PermissionStatus> {
      const engine = engineFor(permission);
      if (!engine.requestFullAccess) {
        throw new Error(
          `[react-native-permission-handler] requestFullAccess is not supported for "${permission}".`,
        );
      }
      return engine.requestFullAccess(permission);
    },

    async openSettings(permission?: string): Promise<void> {
      const usesRNP =
        permission !== undefined &&
        (permission === "notifications" || isNativeIdentifier(permission));
      await ((usesRNP ? rnpEngine() : null) ?? expo).openSettings(permission);
    },

    getMetadata() {
      return expo.getMetadata?.() ?? {};
    },
  };
}

let autoEngine: PermissionEngine | null = null;

export function getAutoEngine(): PermissionEngine {
  autoEngine ??= createAutoEngine();
  return autoEngine;
}
