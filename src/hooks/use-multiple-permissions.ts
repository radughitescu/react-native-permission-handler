import {
  useEffect,
  useInsertionEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { hasAccess } from "../core/access";
import { resolveEngine } from "../engines/use-engine";
import type {
  MultiPermissionHandler,
  MultiplePermissionsConfig,
  MultiplePermissionsResult,
} from "../types";
import { onReturnToForeground } from "./foreground";
import { createMultiPermissionFlow, permissionKey } from "./multi-permission-flow";

export function useMultiplePermissions(
  config: MultiplePermissionsConfig,
): MultiplePermissionsResult {
  const { permissions } = config;
  const engine = resolveEngine(config.engine);

  const latest = useRef({ ...config, engine });
  useInsertionEffect(() => {
    latest.current = { ...config, engine };
  });

  const [flow] = useState(() => createMultiPermissionFlow(permissions, () => latest.current));
  const { statuses, activePermission } = useSyncExternalStore(
    flow.subscribe,
    flow.getSnapshot,
    flow.getSnapshot,
  );

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const keys = permissions.map(permissionKey);
    const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
    if (dupes.length > 0) {
      console.warn(
        `[react-native-permission-handler] useMultiplePermissions: duplicate entry keys detected: ${[
          ...new Set(dupes),
        ].join(", ")}. Only the first entry of each key is used. Add unique 'id' fields.`,
      );
    }
  }, [permissions]);

  useEffect(() => {
    flow.syncEntries();
  });

  useEffect(() => {
    const stopListening = onReturnToForeground(flow.handleForeground);
    return () => {
      stopListening();
      flow.disconnect();
    };
  }, [flow]);

  // Note: false on empty arrays (not vacuously true). Callers that build
  // permissions dynamically — e.g. `[needsCam && "camera"].filter(Boolean)` —
  // should not render protected UI without any permission actually granted.
  const allGranted =
    permissions.length > 0 &&
    permissions.every((entry) => {
      const state = statuses[permissionKey(entry)];
      return state !== undefined && hasAccess(state);
    });

  const blockedPermissions = useMemo(
    () =>
      permissions.map(permissionKey).filter((key) => {
        const s = statuses[key];
        return s === "blockedPrompt" || s === "openingSettings" || s === "blocked";
      }),
    [permissions, statuses],
  );

  const handlers = useMemo(() => {
    const result: Record<string, MultiPermissionHandler> = {};
    for (const key of permissions.map(permissionKey)) {
      result[key] = { state: statuses[key] ?? "idle", ...flow.actionsFor(key) };
    }
    return result;
  }, [permissions, statuses, flow]);

  return {
    statuses,
    allGranted,
    handlers,
    activePermission,
    blockedPermissions,
    request: flow.request,
    reset: flow.reset,
    resume: flow.resume,
  };
}
