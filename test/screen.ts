import { type ReactNode, createElement } from "react";
import { type ReactTestInstance, type ReactTestRendererJSON, act } from "react-test-renderer";
import { vi } from "vitest";
import type { AnyPermission, NameOf, Permission, PermissionOptions } from "../src/types";
import { usePermission } from "../src/ui/use-permission";
import { render } from "./harness";
import { settle } from "./phone";

type Node = ReactTestRendererJSON | string | null | readonly (ReactTestRendererJSON | string)[];

function textsOf(node: Node): string[] {
  if (node === null) return [];
  if (typeof node === "string") return [node];
  if ("type" in node) return (node.children ?? []).flatMap(textsOf);
  return node.flatMap(textsOf);
}

function labelOf(instance: ReactTestInstance): string {
  return instance.children
    .map((child) => (typeof child === "string" ? child : labelOf(child)))
    .join("");
}

export function openScreen(element: ReactNode) {
  const root = render(element);
  const press = async (action: () => void) => {
    await act(async () => {
      action();
      await vi.advanceTimersByTimeAsync(0);
    });
    await settle();
  };
  return {
    root,
    texts: () => textsOf(root.toJSON()),
    async tap(label: string) {
      const [button] = root.root.findAll(
        (instance) =>
          typeof instance.type === "string" &&
          typeof instance.props.onPress === "function" &&
          labelOf(instance) === label,
      );
      if (!button) throw new Error(`No button says "${label}": ${textsOf(root.toJSON())}`);
      await press(() => button.props.onPress());
    },
    async pressBack() {
      const [modal] = root.root.findAll((instance) => String(instance.type) === "Modal");
      if (!modal) throw new Error("No modal is open");
      await press(() => modal.props.onRequestClose());
    },
    rerender: root.rerender,
    unmount: () => act(async () => root.unmount()),
  };
}

export interface Answer {
  value: boolean | "none";
}

export function track(promise: Promise<boolean>): Answer {
  const answer: Answer = { value: "none" };
  void promise.then((value) => {
    answer.value = value;
  });
  return answer;
}

export function openPermission<const P extends AnyPermission>(
  permission: P | readonly P[],
  options: PermissionOptions = {},
  wrap: (child: ReactNode) => ReactNode = (child) => child,
) {
  const results: Permission<NameOf<P>>[] = [];

  function Screen(props: { permission: P | readonly P[]; options: PermissionOptions }) {
    const result = usePermission(props.permission, props.options);
    results.push(result);
    return result.prompt;
  }

  const element = (next: P | readonly P[], nextOptions: PermissionOptions) =>
    wrap(createElement(Screen, { permission: next, options: nextOptions }));
  const screen = openScreen(element(permission, options));

  return {
    ...screen,
    results,
    get current(): Permission<NameOf<P>> {
      const latest = results[results.length - 1];
      if (!latest) throw new Error("The screen has not rendered");
      return latest;
    },
    async request(): Promise<Answer> {
      let answer!: Answer;
      await act(async () => {
        answer = track(this.current.request());
        await vi.advanceTimersByTimeAsync(0);
      });
      await settle();
      return answer;
    },
    update: (nextOptions: PermissionOptions, next: P | readonly P[] = permission) =>
      screen.rerender(element(next, nextOptions)),
  };
}
