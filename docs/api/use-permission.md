# `usePermission`

Returns the status of a permission, and a `request()` that does everything that is needed to get it:
it explains the reason, opens the system dialog, and leads through Settings when no dialog can appear
any more.

```tsx
import { Button, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function TicketScreen({ openScanner }: { openScanner: () => void }) {
  const camera = usePermission("camera", {
    prePrompt: {
      title: "Scan your ticket",
      message: "The camera reads the code on your ticket.",
    },
  });

  const scan = async () => {
    if (await camera.request()) openScanner();
  };

  return (
    <View>
      <Button title="Scan ticket" onPress={scan} />
      {camera.prompt}
    </View>
  );
}
```

`usePermission(permission, options?)` takes a [name](./permissions.md), a
[permission of your own](./permissions.md#permissions-of-your-own), or a list of these. The
[options](#options-permissionoptions) are optional.

**Important:** render `prompt`. Without it, `request()` has no place for its prompts. It then skips the
pre-prompt, and a development build logs an error.

## What it returns: `Permission`

| Member | Type | Description |
|--------|------|-------------|
| `status` | [`PermissionStatus`](./permissions.md#permissionstatus) | The status now. It is `unknown` until the first check has finished. For a list, it is the status that stands in the way the most. |
| `statuses` | `Record<Name, PermissionStatus>` | The status of each permission, by name. |
| `isGranted` | `boolean` | `true` when the status is `granted` or `limited`. For a list, `true` when this is so for each permission. |
| `prompt` | `ReactElement` | The prompts of `request()`. Render it anywhere on the screen. It shows nothing while no prompt is open. |
| `request` | `() => Promise<boolean>` | Asks for the permission, with the prompts and dialogs that this takes. Resolves with `true` when there is access, and with `false` when there is none. Never rejects. |
| `check` | `() => Promise<PermissionStatus>` | Reads the status again, and opens nothing. The library does this by itself when a component mounts and when the user returns to the app. |
| `openSettings` | `() => Promise<void>` | Opens the settings page of the app. |
| `requestMore` | `() => Promise<void>` | For `limited` access. Opens the picker for more photos or contacts, or the dialog for the precise location on Android. Opens Settings when there is no picker, or when several permissions of a list are `limited` on iOS. Does nothing for any other status. |

The functions stay the same between renders, so an effect can depend on them. The object itself
changes only when a status changes.

[How it works](../guide/how-it-works.md) describes step by step what `request()` does.

## Options: `PermissionOptions`

| Option | Type | Description |
|--------|------|-------------|
| `prePrompt` | [`PrePromptOptions`](#prepromptoptions) or `false` | The explanation that `request()` shows before the system dialog. Without it, the dialog opens directly. `false` turns off a pre-prompt from `configurePermissions`. |
| `blockedPrompt` | [`PromptOptions`](#promptoptions) or `false` | Changes the prompt that offers Settings when no system dialog can appear any more. It has texts of its own, so this option is not required. With `false`, `request()` resolves with `false` instead. |

### `PromptOptions`

| Option | Type | Description |
|--------|------|-------------|
| `title` | `string` | The heading of the prompt. |
| `message` | `string` | One or two sentences below the heading. |
| `confirmLabel` | `string` | The button that goes on. By default "Continue" on the pre-prompt, and "Open Settings" on the blocked prompt. |
| `dismissLabel` | `string` | The button that closes the prompt, by default "Not Now". On iOS, the pre-prompt does not have this button, because Apple does not want one. |
| `render` | `(prompt: PromptProps) => ReactNode` | Shows a prompt of your own instead of the default one. It receives [`PromptProps`](#promptprops) and can use hooks. |

### `PrePromptOptions`

The same as [`PromptOptions`](#promptoptions), but `title` and `message` are required unless there is a
`render`. Only your app knows why it needs the permission.

### `PromptProps`

| Member | Type | Description |
|--------|------|-------------|
| `permissions` | `readonly string[]` | The names that the prompt is about: all of them in the pre-prompt, and only the blocked ones in the blocked prompt. |
| `confirm` | `() => void` | Goes on to the system dialog or to Settings. |
| `dismiss` | `() => void` | Closes the prompt. `request()` resolves with `false`. |

It also has the texts: `title`, `message`, `confirmLabel`, and `dismissLabel`. `dismissLabel` is
`undefined` in the pre-prompt on iOS, where Apple wants a single button. For examples, see
[Prompts](../guide/prompts.md#your-own-look).

### `PromptTexts`

The texts of a prompt: `title`, `message`, `confirmLabel`, and `dismissLabel`, which can be
`undefined`.

## Several permissions

With a list, `request()` asks for one permission after the other and stops at the first refusal. The
pre-prompt appears once, before the first dialog. The blocked prompt names only what is blocked.

```tsx
import { Button, Text, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function CallButton({ startCall }: { startCall: () => void }) {
  const call = usePermission(["camera", "microphone"], {
    prePrompt: {
      title: "Video call",
      message: "With camera and microphone, the others see and hear you.",
    },
  });

  return (
    <View>
      <Button
        title="Join"
        onPress={async () => {
          if (await call.request()) startCall();
        }}
      />
      {call.statuses.camera === "blocked" && (
        <Text>Your camera is off.</Text>
      )}
      {call.prompt}
    </View>
  );
}
```

A list that stands outside of the component needs `as const`, so that TypeScript keeps the names:

```tsx
const callPermissions = ["camera", "microphone"] as const;
```

To go on after a refusal, call `usePermission` once for each permission, as in the
[video call](../recipes/video-call.md).

## Asking when a screen opens

Call `request()` in an effect. [`PermissionGate`](./permission-gate.md) does this for you.

```tsx
import { useEffect } from "react";
import { usePermission } from "react-native-permission-handler";

export function RouteScreen() {
  const { isGranted, prompt, request } = usePermission("location");

  useEffect(() => {
    void request();
  }, [request]);

  return (
    <>
      {prompt}
      <RouteMap showsUser={isGranted} />
    </>
  );
}
```

## See also

- [How it works](../guide/how-it-works.md)
- [Prompts](../guide/prompts.md): texts, translations, colors, your own look
- [Testing](../guide/testing.md)
