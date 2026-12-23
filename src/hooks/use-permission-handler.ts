import { useEffect, useInsertionEffect, useRef, useState, useSyncExternalStore } from "react";
import { hasAccess } from "../core/access";
import { resolveEngine } from "../engines/use-engine";
import type { PermissionHandlerConfig, PermissionHandlerResult } from "../types";
import { onReturnToForeground } from "./foreground";
import { createPermissionFlow } from "./permission-flow";
import { subscribeToStatus } from "./shared-status";

export { shouldSkipPrePrompt } from "./permission-flow";

export function usePermissionHandler(config: PermissionHandlerConfig): PermissionHandlerResult {
  const { permission, prePrompt, blockedPrompt, renderPrePrompt, renderBlockedPrompt } = config;
  const engine = resolveEngine(config.engine);

  const latest = useRef({ ...config, engine });
  useInsertionEffect(() => {
    latest.current = { ...config, engine };
  });

  const [flow, setFlow] = useState(() => createPermissionFlow(permission, () => latest.current));
  if (flow.permission !== permission) {
    setFlow(createPermissionFlow(permission, () => latest.current));
  }
  const { state, nativeStatus } = useSyncExternalStore(
    flow.subscribe,
    flow.getSnapshot,
    flow.getSnapshot,
  );

  useEffect(() => subscribeToStatus(engine, flow.permission, flow.sync), [engine, flow]);

  useEffect(() => {
    if (latest.current.autoCheck ?? true) void flow.check();
    return flow.disconnect;
  }, [flow]);

  useEffect(
    () =>
      onReturnToForeground(() => {
        flow.handleForeground(latest.current.recheckOnForeground ?? false);
      }),
    [flow],
  );

  let ui: PermissionHandlerResult["ui"] = null;
  if (state === "prePrompt" && renderPrePrompt && prePrompt) {
    ui = renderPrePrompt({ config: prePrompt, onConfirm: flow.request, onCancel: flow.dismiss });
  } else if (state === "blockedPrompt" && renderBlockedPrompt && blockedPrompt) {
    ui = renderBlockedPrompt({
      config: blockedPrompt,
      onOpenSettings: flow.openSettings,
      onDismiss: flow.dismissBlocked,
    });
  }

  return {
    state,
    nativeStatus,
    isGranted: hasAccess(state),
    isLimited: state === "limited",
    isDenied: state === "denied",
    isBlocked: state === "blocked" || state === "blockedPrompt" || state === "openingSettings",
    isChecking: state === "checking" || state === "recheckingAfterSettings",
    isUnavailable: state === "unavailable",
    request: flow.request,
    check: flow.check,
    dismiss: flow.dismiss,
    dismissBlocked: flow.dismissBlocked,
    openSettings: flow.openSettings,
    reset: flow.reset,
    requestFullAccess: flow.requestFullAccess,
    refresh: flow.refresh,
    metadata: engine.getMetadata?.() ?? {},
    ui,
  };
}
