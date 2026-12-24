import { type ReactElement, type ReactNode, useEffect, useRef } from "react";
import { reportMistake } from "../system/warn-once";
import type { AnyPermission, NameOf, Permission, PermissionOptions } from "../types";
import { usePermission } from "./use-permission";

type Content<Name extends string> = ReactNode | ((permission: Permission<Name>) => ReactNode);

export interface PermissionGateProps<P extends AnyPermission> extends PermissionOptions {
  permission: P | readonly P[];
  fallback: Content<NameOf<P>>;
  children: Content<NameOf<P>>;
  requestOnMount?: boolean;
}

function renderContent<Name extends string>(
  content: Content<Name>,
  permission: Permission<Name>,
): ReactNode {
  return typeof content === "function" ? content(permission) : content;
}

export function PermissionGate<const P extends AnyPermission>({
  permission,
  prePrompt,
  blockedPrompt,
  requestOnMount = true,
  fallback,
  children,
}: PermissionGateProps<P>): ReactElement {
  const access = usePermission(permission, { prePrompt, blockedPrompt });
  const { status, isGranted, prompt, request } = access;
  const lastAsked = useRef<unknown>(null);
  const lacksFallback = fallback === undefined && !isGranted && status !== "unknown";

  useEffect(() => {
    if (!requestOnMount || lastAsked.current === request) return;
    lastAsked.current = request;
    void request();
  }, [requestOnMount, request]);

  const names = Object.keys(access.statuses).join(", ");
  useEffect(() => {
    if (!lacksFallback) return;
    reportMistake(
      "gate-without-fallback",
      `The gate for "${names}" shows nothing without access. Add a fallback to it, or fallback={null} if that is on purpose.`,
    );
  }, [lacksFallback, names]);

  if (isGranted) return <>{renderContent(children, access)}</>;
  return (
    <>
      {prompt}
      {status === "unknown" ? null : renderContent(fallback, access)}
    </>
  );
}
