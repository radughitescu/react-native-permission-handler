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
  message: "The app uses the camera to read QR codes.",
};
const blockedPrompt = {
  title: "Camera is off",
  message: "You can turn on camera access in Settings.",
};

export function QRScannerScreen() {
  const camera = usePermissionHandler({ permission: "camera", autoCheck: false });

  if (camera.isGranted) return <QRScanner />;
  if (camera.isUnavailable) return <Text>The camera cannot be used on this device.</Text>;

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
| `engine` | `PermissionEngine` | The engine for this hook. Create it once, outside of the component. Default: see [which engine is used](./engines.md#which-engine-is-used). |
| `autoCheck` | `boolean` | Default `true`: checks when the component mounts. With `false`, the hook waits for your first `check()` or `request()`. Its state can still follow [another component](#several-components-one-permission) before that. |
| `recheckOnForeground` | `boolean` | Default `false`. With `true`, the hook checks again each time the app returns to the foreground, unless a request is waiting for its answer. See the [recipe](../recipes/recheck-on-foreground.md). |
| `skipPrePrompt` | `boolean \| "android"` | Default `false`. When `check()` finds that the dialog can be shown, it opens the dialog at once instead of moving to `prePrompt`. `"android"` does so on Android only. |
| `requestTimeout` | `number` | Milliseconds after which a request [without an answer](#when-the-system-does-not-answer) ends. Default: 5000 on Android 16 and later, otherwise none. `0` turns it off. |
| `onTimeout` | `() => void` | Runs when `requestTimeout` has ended a request without access. The state is then `blockedPrompt`. |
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
| `nativeStatus` | `PermissionStatus \| null` | The last known status. `null` at first, and after `reset()`. On Android, a check that says `blocked` counts as `denied` until it is clear that [no dialog appears](#after-a-refusal). |
| `isGranted` | `boolean` | `true` for `granted` and `limited`. |
| `isLimited` | `boolean` | `true` for `limited` only: the user shared a part of the photos or contacts. |
| `isDenied` | `boolean` | `true` for `denied`: a prompt was dismissed, or the dialog was refused and can be shown again. |
| `isBlocked` | `boolean` | `true` for `blocked`, `blockedPrompt`, and `openingSettings`. |
| `isChecking` | `boolean` | `true` for `checking` and `recheckingAfterSettings`. |
| `isUnavailable` | `boolean` | `true` when the permission cannot be used on this device. See [`"unavailable"`](./types.md#permissionstatus). |
| `metadata` | `PermissionMetadata` | Extra facts from the engine. See [`PermissionMetadata`](./types.md#permissionmetadata). |
| `ui` | `ReactNode` | The output of `renderPrePrompt` or `renderBlockedPrompt`, or `null`. |

### Actions

| Function | Description |
|----------|-------------|
| `check()` | Reads the status. Moves to `prePrompt` when the dialog can be shown, and to `blockedPrompt` when only Settings can help. On Android, it [cannot always tell the two apart](#after-a-refusal). Resolves with the status. |
| `request()` | Asks the system, from any state. The dialog opens if the system still shows it. Resolves with the final status. Further calls while the dialog is open get the same answer. |
| `dismiss()` | Closes the pre-prompt. The state becomes `denied`, and the dialog can still be shown later. |
| `openSettings()` | Opens the settings page of your app, and checks the status when the user returns. For `"notifications"`, the `react-native-permissions` engine opens the notification settings where the system supports it. |
| `dismissBlocked()` | Closes the blocked prompt. The state becomes `denied`. |
| `requestFullAccess()` | For `limited` access: opens the system picker in which the user changes the shared photos or contacts, then reads the status again and resolves with it. See [limited photos](../recipes/limited-photo-upgrade.md) and [limited contacts](../recipes/limited-contacts.md). Throws when the engine does not support it. |
| `reset()` | Returns to `idle`. Answers that are still on their way are ignored. |
| `refresh()` | Like `request()`, but works only from `granted`, `limited`, `denied`, `blocked`, and `unavailable`. Prefer `request()`. |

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
- **Android, dialog closed without an answer:** the state is `blocked` as well, because Android
  reports both the same way. The next `request()` opens the dialog again. The state becomes
  `blockedPrompt` when the user closes that one, too.

When a request ends in `blocked` without a dialog, the state is `blockedPrompt` right away, so the
tap of the user leads somewhere. Android does not say whether a dialog appeared, so an answer
within one second counts as "no dialog".

**Gotcha:** on Android, a check cannot tell whether the dialog still appears. A user who has refused
for good can therefore see the pre-prompt first, and the blocked prompt after "Continue":

- **`react-native-permissions`** always answers `denied`, so `check()` leads to the pre-prompt every
  time.
- **Expo modules** answer `blocked` even when the user has only closed the dialog. `check()` leads to
  the pre-prompt until the answers to `request()` have shown that no dialog appears, and to the
  blocked prompt after that. The library forgets this when the user comes back from
  `openSettings()` and when the app restarts.

## Callbacks

| Callback | When it runs |
|----------|--------------|
| `onGrant` | A `request()` or `refresh()` ended with access, or access is new: found by a check, given in Settings, or given to another component. A check that finds the same access again does not call it. |
| `onDeny` | The user dismissed a prompt, or refused in the dialog and can be asked again. |
| `onBlock` | A request ended in `blocked`. After a timeout, `onTimeout` runs instead. |
| `onSettingsReturn` | The user returned from the Settings page that `openSettings()` opened, and the status was read again. The argument is `true` with full or limited access. |

Ask again from a tap, not from a callback. After a request, a `request()` inside `onDeny`, `onBlock`,
or `onTimeout` only returns the answer that has just arrived. After a dismissed prompt, a `request()`
inside `onDeny` opens the dialog although the user has just said no.

An error thrown in a callback does not stop the flow. It becomes an unhandled promise rejection.

**Gotcha:** iOS can restart your app when the user changes a permission in Settings. The hook then
starts from the beginning and finds the new status, but `onSettingsReturn` does not run.

## When the system does not answer

- **A check** fails after five seconds. The state returns to `idle`, or stays when it was `granted`
  or `limited`. After a return from Settings, it is the same as before the visit.
- **A request on Android whose dialog has closed** ends after five seconds. The status that a check
  then finds counts as the answer.
- **Any other request** stays open until `requestTimeout`. It then ends with access if a check finds
  it. Otherwise `request()` resolves with `blocked`. The state becomes `blockedPrompt`, and
  `onTimeout` runs, unless a `check()` has changed the state in the meantime.

After five seconds without an answer, a new `request()` asks the system again. The old call then gets
the new answer, too.

Only time in the foreground counts, so an open dialog does not time out.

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

Hooks that use the same engine and the same permission share what they learn:

- **Access** that one component gets counts in the others as well.
- **A refusal** closes the prompts of the others and takes them to the same state, `denied` or
  `blocked`.
- **Access that is gone** takes the others from `granted` or `limited` to `denied` or `blocked`.

A refusal leaves a component in `idle` as it is. A prompt opens only in the component that checked
or asked.

Only one system dialog is open at a time. Components that ask for the same permission at the same
time share the dialog, its answer, and the `requestTimeout` of the one that asked first. Requests for
other permissions wait for their turn. A waiting request is dropped when its component unmounts or
calls `reset()`. The picker of `requestFullAccess()` does not take a turn, so call `request()` after
it has closed.

## See also

- [`PermissionGate`](./permission-gate.md), when the whole screen depends on the permission
- [`useMultiplePermissions`](./use-multiple-permissions.md), for more than one permission
- [Testing](../recipes/testing-with-testing-engine.md)
