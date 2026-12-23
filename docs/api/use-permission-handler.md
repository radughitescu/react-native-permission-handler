# `usePermissionHandler`

State and actions for one permission. The hook checks the permission, asks for it, follows the
user to Settings and back, and reports the result. It never renders anything by itself.

```ts
import { usePermissionHandler } from "react-native-permission-handler";

function usePermissionHandler(config: PermissionHandlerConfig): PermissionHandlerResult;
```

## Example

```tsx
import { Button, Text, View } from "react-native";
import {
  DefaultBlockedPrompt,
  DefaultPrePrompt,
  usePermissionHandler,
} from "react-native-permission-handler";

const prePrompt = {
  title: "Scan QR codes",
  message: "The camera is used to read QR codes.",
};
const blockedPrompt = {
  title: "Camera is off",
  message: "You can turn on camera access in Settings.",
};

export function QRScannerScreen() {
  const camera = usePermissionHandler({ permission: "camera", autoCheck: false });

  if (camera.isGranted) return <QRScanner />;
  if (camera.isUnavailable) return <Text>This device has no camera.</Text>;

  return (
    <View>
      <Button title="Scan a QR code" onPress={camera.check} />
      <DefaultPrePrompt
        {...prePrompt}
        visible={camera.state === "prePrompt"}
        onConfirm={camera.request}
        onCancel={camera.dismiss}
      />
      <DefaultBlockedPrompt
        {...blockedPrompt}
        visible={camera.state === "blockedPrompt"}
        onOpenSettings={camera.openSettings}
        onDismiss={camera.dismissBlocked}
      />
    </View>
  );
}
```

## `PermissionHandlerConfig`

| Field | Type | Description |
|-------|------|-------------|
| `permission` | `string` | The name that your [engine](./engines.md) uses: `"camera"` for Expo modules, `Permissions.CAMERA` from `/rnp` for `react-native-permissions`. A new value starts a new flow. |
| `engine` | `PermissionEngine` | The engine for this hook. Default: see [which engine is used](./engines.md#which-engine-is-used). |
| `autoCheck` | `boolean` | Default `true`: checks when the component mounts. With `false`, nothing happens until you call `check()` or `request()`. |
| `recheckOnForeground` | `boolean` | Default `false`. With `true`, the hook checks again each time the app returns to the foreground. See the [recipe](../recipes/recheck-on-foreground.md). |
| `skipPrePrompt` | `boolean \| "android"` | Default `false`. When `check()` finds that the dialog can be shown, it opens the dialog at once instead of moving to `prePrompt`. `"android"` does so on Android only. |
| `requestTimeout` | `number` | Milliseconds after which an unanswered request counts as blocked. Only time in the foreground counts, so an open dialog never times out. Default: 5000 on Android 16 and later, otherwise none. `0` turns it off. |
| `onTimeout` | `() => void` | Called when `requestTimeout` ends a request. The state is then `blockedPrompt`. |
| `renderPrePrompt` | `({ config, onConfirm, onCancel }) => ReactNode` | Fills [`ui`](#rendering-through-ui) while the state is `prePrompt`. Needs `prePrompt`. |
| `renderBlockedPrompt` | `({ config, onOpenSettings, onDismiss }) => ReactNode` | Fills `ui` while the state is `blockedPrompt`. Needs `blockedPrompt`. |
| `prePrompt` | `PrePromptConfig` | The texts passed to `renderPrePrompt`. |
| `blockedPrompt` | `BlockedPromptConfig` | The texts passed to `renderBlockedPrompt`. |
| `debug` | `boolean \| (message: string) => void` | `true` logs every state change with `console.log`. A function receives the messages instead. |
| `onGrant` | `() => void` | See [callbacks](#callbacks). |
| `onDeny` | `() => void` | |
| `onBlock` | `() => void` | |
| `onSettingsReturn` | `(granted: boolean) => void` | |

## `PermissionHandlerResult`

### State

| Field | Type | Description |
|-------|------|-------------|
| `state` | `PermissionFlowState` | The state of the flow. See the [list of states](./types.md#permissionflowstate). |
| `nativeStatus` | `PermissionStatus \| null` | The last status that the engine reported. |
| `isGranted` | `boolean` | `true` for `granted` and `limited`. |
| `isLimited` | `boolean` | `true` for `limited` only: the user shared a part of the photos or contacts. |
| `isDenied` | `boolean` | `true` for `denied`: a prompt was dismissed, or the dialog was refused and can be shown again. |
| `isBlocked` | `boolean` | `true` for `blocked`, `blockedPrompt`, and `openingSettings`. |
| `isChecking` | `boolean` | `true` for `checking` and `recheckingAfterSettings`. |
| `isUnavailable` | `boolean` | `true` when the device does not have the feature, or the engine cannot reach it. |
| `metadata` | `PermissionMetadata` | Extra facts from the engine. See [`PermissionMetadata`](./types.md#permissionmetadata). |
| `ui` | `ReactNode` | The output of `renderPrePrompt` or `renderBlockedPrompt`, or `null`. |

### Actions

| Function | Description |
|----------|-------------|
| `check()` | Reads the status. Moves to `prePrompt` when the dialog can be shown, and to `blockedPrompt` when only Settings can help. Resolves with the status. |
| `request()` | Opens the system dialog, from any state. Resolves with the final status. Further calls while the dialog is open get the same answer. |
| `dismiss()` | Closes the pre-prompt. The state becomes `denied`, and the dialog can still be shown later. |
| `openSettings()` | Opens the settings page of your app, and checks the status when the user returns. For `"notifications"`, the `react-native-permissions` engine opens the notification settings where the system supports it. |
| `dismissBlocked()` | Closes the blocked prompt. The state becomes `denied`. |
| `requestFullAccess()` | For `limited` access: opens the system picker in which the user changes the shared photos or contacts, then reads the status again and resolves with it. See [limited photos](../recipes/limited-photo-upgrade.md) and [limited contacts](../recipes/limited-contacts.md). Throws when the engine does not support it. |
| `reset()` | Returns to `idle`. Answers that are still on their way are ignored. |
| `refresh()` | Like `request()`, but does nothing while a prompt or a dialog is open. Prefer `request()`. |

The functions keep their identity between renders.

## After a refusal

A refusal in the system dialog never opens another prompt by itself, because
[Apple and Google advise against it](../guides/app-review.md). What happens next depends on the
platform:

- **iOS:** the state is `blocked`. The dialog does not appear again, so the next `check()` or
  `request()` moves to `blockedPrompt`.
- **Android, first refusal:** the state is `denied`. The next `check()` moves to `prePrompt`, and
  the next `request()` opens the dialog again.
- **Android, second refusal:** the state is `blocked`. The next `request()` moves to
  `blockedPrompt`.

When a request ends in `blocked` without a dialog, the state is `blockedPrompt` right away, so the
tap of the user leads somewhere. Android does not say whether a dialog appeared, so an answer
within one second counts as "no dialog".

**Gotcha:** on Android, a check cannot tell whether the dialog still appears. A user who has refused
for good can therefore see the pre-prompt first, and the prompt for Settings after "Continue":

- **`react-native-permissions`** always answers `denied`, so `check()` leads to the pre-prompt every
  time.
- **Expo modules** answer `blocked` even when the user has only closed the dialog. `check()` leads to
  the pre-prompt until the answers to `request()` have shown that no dialog appears, and to the
  prompt for Settings after that. The library forgets this when the user comes back from
  `openSettings()` and when the app restarts.

## Callbacks

| Callback | When it runs |
|----------|--------------|
| `onGrant` | A `request()` or `refresh()` ended with access, or access is new: found by a check, given in Settings, or given to another component. A check that finds the same access again does not call it. |
| `onDeny` | The user dismissed a prompt, or refused in the dialog and can be asked again. |
| `onBlock` | A request ended in `blocked`. |
| `onSettingsReturn` | The user returned from the Settings page that `openSettings()` opened, and the status was read again. The argument is `true` with full or limited access. |

**Gotcha:** iOS can restart your app when the user changes a permission in Settings. The hook then
starts from the beginning and finds the new status, but `onSettingsReturn` does not run.

## Asking without a pre-prompt

`request()` opens the dialog directly. This fits a button that already makes the reason clear:

```tsx
const microphone = usePermissionHandler({ permission: "microphone", autoCheck: false });

async function startRecording() {
  const status = await microphone.request();
  if (status === "granted") recorder.start();
}
```

Render something for the `blockedPrompt` state as well. Otherwise the button does nothing once
the dialog no longer appears.

## Rendering through `ui`

With render functions in the config, `ui` holds what to show for the current state. Place it next
to the rest of the screen:

```tsx
const camera = usePermissionHandler({
  permission: "camera",
  autoCheck: false,
  blockedPrompt: {
    title: "Camera is off",
    message: "You can turn on camera access in Settings.",
  },
  renderBlockedPrompt: ({ config, onOpenSettings, onDismiss }) => (
    <Banner title={config.title} text={config.message} onPress={onOpenSettings} onClose={onDismiss} />
  ),
});

return (
  <View>
    <Button title="Take a photo" onPress={camera.request} />
    {camera.ui}
  </View>
);
```

## Several components, one permission

Hooks that use the same engine and the same permission share what they learn: a grant in one
component updates the others. Only one system dialog is open at a time. Requests for other
permissions wait for their turn.

## See also

- [`PermissionGate`](./permission-gate.md), when the whole screen depends on the permission
- [`useMultiplePermissions`](./use-multiple-permissions.md), for more than one permission
- [Testing](../recipes/testing-with-testing-engine.md)
