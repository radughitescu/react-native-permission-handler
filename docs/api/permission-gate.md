# `PermissionGate` and the default prompts

## `<PermissionGate>`

Renders its children only with access, and shows a prompt when the user can do something about it.
Use it when a whole screen or section depends on one permission. For a button or a custom flow, use
[`usePermissionHandler`](./use-permission-handler.md).

```tsx
import { Button } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function QRScannerScreen() {
  return (
    <PermissionGate
      permission="camera"
      prePrompt={{
        title: "Scan QR codes",
        message: "The app uses the camera to read QR codes.",
      }}
      blockedPrompt={{
        title: "Camera is off",
        message: "You can turn on camera access in Settings.",
      }}
      renderDenied={({ check }) => (
        <>
          <EnterCodeByHand />
          <Button title="Scan instead" onPress={check} />
        </>
      )}
    >
      <QRScanner />
    </PermissionGate>
  );
}
```

### What it renders

| State | Output |
|-------|--------|
| `granted` | `children` |
| `limited` | `renderLimited`, or `children` without it |
| `prePrompt` | `renderPrePrompt`, or `DefaultPrePrompt` |
| `blockedPrompt` | `renderBlockedPrompt`, or `DefaultBlockedPrompt` |
| `denied`, `blocked` | `renderDenied`, or `fallback` without it |
| All others: checking, dialog open, in Settings, `unavailable` | `fallback` |

`denied` and `blocked` follow a refusal or a dismissed prompt. The `check` that `renderDenied`
receives starts the flow again. Without `renderDenied`, the flow starts again when the gate mounts
the next time.

### Props

| Prop | Type | Description |
|------|------|-------------|
| `permission` | `string` | Required. The name that your [engine](./engines.md) uses. |
| `prePrompt` | `PrePromptConfig` | Required. The texts of the [pre-prompt](#defaultpreprompt). |
| `blockedPrompt` | `BlockedPromptConfig` | Required. The texts of the [blocked prompt](#defaultblockedprompt). |
| `children` | `ReactNode` | Required. The content that needs the permission. |
| `fallback` | `ReactNode` | Default `null`. The content without access. |
| `renderDenied` | `({ check }) => ReactNode` | Replaces `fallback` after a refusal or a dismissed prompt. |
| `renderLimited` | `(result) => ReactNode` | Replaces `children` with limited photo or contacts access. Receives the [result of the hook](./use-permission-handler.md#permissionhandlerresult). |
| `renderPrePrompt` | `({ config, onConfirm, onCancel }) => ReactNode` | Replaces the default pre-prompt. |
| `renderBlockedPrompt` | `({ config, onOpenSettings, onDismiss }) => ReactNode` | Replaces the default blocked prompt. |

These options work as in [`usePermissionHandler`](./use-permission-handler.md#permissionhandlerconfig):
`engine`, `recheckOnForeground`, `skipPrePrompt`, `requestTimeout`, `onTimeout`, `debug`, `onGrant`,
`onDeny`, `onBlock`, and `onSettingsReturn`.

The gate always checks when it mounts. To wait for a tap first, render the gate after the tap, or
use the hook with `autoCheck: false`.

### Your own prompts

```tsx
import { Platform } from "react-native";

<PermissionGate
  permission="microphone"
  prePrompt={{
    title: "Voice notes",
    message: "The microphone records your voice notes.",
  }}
  blockedPrompt={{
    title: "Microphone is off",
    message: "You can turn on microphone access in Settings.",
  }}
  renderPrePrompt={({ config, onConfirm, onCancel }) => (
    <Sheet title={config.title} text={config.message}>
      <SheetButton title="Continue" onPress={onConfirm} />
      {Platform.OS !== "ios" && <SheetButton title="Not now" onPress={onCancel} />}
    </Sheet>
  )}
  renderBlockedPrompt={({ config, onOpenSettings, onDismiss }) => (
    <Sheet title={config.title} text={config.message}>
      <SheetButton title="Open Settings" onPress={onOpenSettings} />
      <SheetButton title="Not now" onPress={onDismiss} />
    </Sheet>
  )}
>
  <Recorder />
</PermissionGate>;
```

**Important:** Apple wants a single button on the pre-prompt, and Google wants a way to cancel it, as
above. Read [permission requests and App Review](../guides/app-review.md) before you ship your own.

## Default prompts

The gate uses these components, and you can render them next to `usePermissionHandler` as well. They
are React Native modals with fixed light colors. For another look, pass your own component to the
render functions.

### `DefaultPrePrompt`

```tsx
import { DefaultPrePrompt } from "react-native-permission-handler";

<DefaultPrePrompt
  visible={camera.state === "prePrompt"}
  title="Scan QR codes"
  message="The app uses the camera to read QR codes."
  onConfirm={camera.request}
  onCancel={camera.dismiss}
/>;
```

| Prop | Type | Description |
|------|------|-------------|
| `visible` | `boolean` | Required. |
| `title`, `message` | `string` | Required. |
| `onConfirm` | `() => void` | Required. Runs on "Continue". |
| `onCancel` | `() => void` | Required. Runs on "Not Now" and on the Android back button. |
| `confirmLabel` | `string` | Default `"Continue"`. |
| `cancelLabel` | `string` | Default `"Not Now"`. |
| `cancelable` | `boolean` | Whether the prompt can be closed without an answer. Default: `false` on iOS, `true` on other platforms. |

`PrePromptConfig` has the same `title`, `message`, `confirmLabel`, `cancelLabel`, and `cancelable`.

### `DefaultBlockedPrompt`

| Prop | Type | Description |
|------|------|-------------|
| `visible` | `boolean` | Required. |
| `title`, `message` | `string` | Required. |
| `onOpenSettings` | `() => void` | Required. |
| `onDismiss` | `() => void` | Runs on "Not Now" and on the Android back button. Without it, the button is hidden. |
| `settingsLabel` | `string` | Default `"Open Settings"`. |
| `dismissLabel` | `string` | Default `"Not Now"`. |

`BlockedPromptConfig` has the same `title`, `message`, `settingsLabel`, and `dismissLabel`.

### `LimitedUpgradePrompt`

Offers to change the shared photos or contacts. No component shows it by itself. See
[limited photo access](../recipes/limited-photo-upgrade.md).

| Prop | Type | Description |
|------|------|-------------|
| `visible` | `boolean` | Required. |
| `title`, `message` | `string` | Required. |
| `onUpgrade` | `() => void` | Required. Call `requestFullAccess()` here. |
| `onDismiss` | `() => void` | Required. |
| `upgradeLabel` | `string` | Default `"Select More"`. |
| `dismissLabel` | `string` | Default `"Keep Current Selection"`. |
