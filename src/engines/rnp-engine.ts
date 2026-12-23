import { Platform } from "react-native";
import type { Permission } from "react-native-permissions";
import type { PermissionEngine, PermissionStatus } from "../types";
import { startDialogTimer } from "./dialog-timer";
import type { RNPModule } from "./rnp-module";
import { normalizeAndroidStatus } from "./rnp-normalization";
import { Permissions, androidApiLevel } from "./rnp-permissions";

export interface RNPEngineOptions {
  /**
   * When true, rewrites `unavailable` → `blocked` for photo library permissions
   * (`PHOTO_LIBRARY`, `PHOTO_LIBRARY_ADD_ONLY`). This is opt-in because iOS may
   * return `unavailable` for photo library in edge cases where the user can
   * still recover access via Settings — normalizing to `blocked` surfaces the
   * recovery flow instead of permanently hiding the feature. Defaults to false.
   */
  normalizePhotoLibrary?: boolean;
  /**
   * Opt-in: apply post-dialog status normalization for Android OS quirks.
   * Fixes POST_NOTIFICATIONS on API<33 and dialog-dismiss misreported as
   * blocked. Heuristic-based — see `rnp-normalization.ts` for semantics.
   * Default: false.
   */
  normalizeAndroid?: boolean;
}

export function createEngineFromRNP(
  rnp: RNPModule,
  options: RNPEngineOptions = {},
): PermissionEngine {
  const photoPermissions = new Set<string>([
    Permissions.PHOTO_LIBRARY,
    Permissions.PHOTO_LIBRARY_ADD_ONLY,
  ]);

  const requestCounts = new Map<string, number>();
  const lastRequestStatus = new Map<string, PermissionStatus>();

  function maybeNormalize(permission: string, status: PermissionStatus): PermissionStatus {
    if (
      options.normalizePhotoLibrary &&
      status === "unavailable" &&
      photoPermissions.has(permission)
    ) {
      return "blocked";
    }
    return status;
  }

  function applyAndroidNormalization(
    permission: string,
    status: PermissionStatus,
    answeredWithoutDialog: boolean,
  ): PermissionStatus {
    if (!options.normalizeAndroid) return status;
    return normalizeAndroidStatus({
      permission,
      status,
      context: {
        platform: Platform.OS === "android" ? "android" : "ios",
        apiLevel: androidApiLevel(),
        requestCount: requestCounts.get(permission) ?? 0,
        lastRequestStatus: lastRequestStatus.get(permission) ?? null,
        answeredWithoutDialog,
      },
    });
  }

  function normalize(
    permission: string,
    status: PermissionStatus,
    answeredWithoutDialog = false,
  ): PermissionStatus {
    return applyAndroidNormalization(
      permission,
      maybeNormalize(permission, status),
      answeredWithoutDialog,
    );
  }

  return {
    async check(permission: string): Promise<PermissionStatus> {
      const status =
        permission === Permissions.NOTIFICATIONS
          ? (await rnp.checkNotifications()).status
          : await rnp.check(permission as Permission);
      return normalize(permission, status);
    },

    async request(permission: string): Promise<PermissionStatus> {
      requestCounts.set(permission, (requestCounts.get(permission) ?? 0) + 1);
      const didDialogAppear = startDialogTimer();
      const status =
        permission === Permissions.NOTIFICATIONS
          ? (await rnp.requestNotifications(["alert", "badge", "sound"])).status
          : await rnp.request(permission as Permission);
      const normalized = normalize(permission, status, !didDialogAppear());
      lastRequestStatus.set(permission, normalized);
      return normalized;
    },

    async requestFullAccess(permission: string): Promise<PermissionStatus> {
      const isPhoto = permission === Permissions.PHOTO_LIBRARY;
      if (!isPhoto && permission !== Permissions.CONTACTS) {
        throw new Error(
          `[react-native-permission-handler] requestFullAccess is not supported for "${permission}" on the RNP engine. Supported permissions: Permissions.PHOTO_LIBRARY (iOS 14+) and Permissions.CONTACTS (iOS 18+).`,
        );
      }
      const picker = isPhoto ? rnp.openPhotoPicker : rnp.openContactPicker;
      if (typeof picker !== "function") {
        throw new Error(
          `[react-native-permission-handler] The installed react-native-permissions version does not export ${isPhoto ? "openPhotoPicker" : "openContactPicker"}(). Upgrade to react-native-permissions ${isPhoto ? ">=4.0.0" : ">=5.6.0"}.`,
        );
      }
      await picker();
      return normalize(permission, await rnp.check(permission as Permission));
    },

    async openSettings(permission?: string): Promise<void> {
      if (permission === Permissions.NOTIFICATIONS) {
        await rnp.openSettings("notifications");
      } else {
        await rnp.openSettings();
      }
    },
  };
}
