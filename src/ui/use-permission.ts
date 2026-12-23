import { createElement, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { hasAccess } from "../core/status";
import { listOf } from "../flow/actions";
import { type Flow, createFlow, keyOf } from "../flow/flow";
import { subscribeToStatuses } from "../flow/statuses";
import type { AnyPermission, NameOf, Permission, PermissionOptions } from "../types";
import { PromptHost } from "./prompt-host";

const NO_OPTIONS: PermissionOptions = {};

function useFlow(permissions: readonly AnyPermission[], options: PermissionOptions): Flow {
  const [flow, setFlow] = useState(() => createFlow(permissions, options));
  if (flow.key !== keyOf(permissions)) setFlow(createFlow(permissions, options));

  useEffect(() => flow.update(permissions, options));
  useEffect(() => {
    const detach = flow.attach();
    void flow.check();
    return detach;
  }, [flow]);
  return flow;
}

export function usePermission<const P extends AnyPermission>(
  permission: P | readonly P[],
  options: PermissionOptions = NO_OPTIONS,
): Permission<NameOf<P>> {
  const flow = useFlow(listOf(permission), options);
  const view = useSyncExternalStore(subscribeToStatuses, flow.readStatuses, flow.readUnknown);

  return useMemo(
    () => ({
      ...view,
      isGranted: hasAccess(view.status),
      prompt: createElement(PromptHost, { slot: flow.slot, permissions: flow.names }),
      request: flow.request,
      check: flow.check,
      openSettings: flow.openSettings,
      requestMore: flow.requestMore,
    }),
    [flow, view],
  );
}
