# Prompts

The library has two prompts:

- The **pre-prompt** explains why your app asks, before the system dialog. It appears only when you give
  it a title and a message, because only you know the reason.
- The **blocked prompt** offers Settings when the system dialog does not appear any more. It has texts
  for each permission.

| Pre-prompt on iOS | Blocked prompt |
| :---: | :---: |
| ![A card with the title "Scan your ticket", one sentence, and the button "Continue"](../images/explanation.png) | ![A card with the title "Camera access is off", and the buttons "Open Settings" and "Not Now"](../images/way-to-settings.png) |

## Texts

```tsx
import { usePermission } from "react-native-permission-handler";

const photos = usePermission("photos", {
  prePrompt: {
    title: "Add photos to your album",
    message: "You choose which photos the app can see.",
    confirmLabel: "Next",
  },
  blockedPrompt: {
    message: "To add photos to your album, turn on Photos in Settings.",
  },
});
```

All texts of the blocked prompt are optional. For the camera, the defaults are:

| | iOS | Android |
|---|-----|---------|
| `title` | Camera access is off | Camera access is off |
| `message` | To use this feature, turn on Camera in Settings. | To use this feature, tap Permissions in Settings and allow Camera. |
| `confirmLabel` | Open Settings | Open Settings |
| `dismissLabel` | Not Now | Not Now |

**Important:** on iOS, name the button of the pre-prompt "Continue" or "Next". Apple rejects apps whose
button says "Allow". See [permission requests and App Review](../guides/app-review.md).

## Translations

The default texts are English. Set your own in one place with
[`configurePermissions`](../api/configure-permissions.md), before the first render:

```tsx
import { configurePermissions } from "react-native-permission-handler";

configurePermissions({
  prePrompt: { confirmLabel: t("continue"), dismissLabel: t("notNow") },
  blockedPrompt: (permissions) => {
    const names = permissions.map((name) => t(`permissions.${name}`));
    return {
      title: t("accessIsOff"),
      message: t("turnOnInSettings", { names: names.join(", ") }),
      confirmLabel: t("openSettings"),
      dismissLabel: t("notNow"),
    };
  },
});
```

The function receives the names that are blocked. One sentence, such as "Turn on {names} in Settings.",
is enough for all permissions, also when two of them are blocked at once.

With functions, the library asks for the texts each time that a prompt opens. When the language of your
app can change, use them for both prompts.

The dialogs of iOS have texts of their own in `Info.plist`. In an Expo app, translate them with
[`locales`](https://docs.expo.dev/guides/localization/#translating-app-metadata) in the app config.

## Colors

The default prompts follow the light or dark mode of the device. Set the color of the main button for
the whole app:

```tsx
import { configurePermissions } from "react-native-permission-handler";

configurePermissions({ accentColor: "#7a3cff" });
```

## Your own look

`render` replaces a default prompt with a component of yours. It receives the texts and two functions:

```tsx
import { Modal } from "react-native";
import {
  type PromptProps,
  configurePermissions,
} from "react-native-permission-handler";

function PermissionModal({
  title,
  message,
  confirmLabel,
  dismissLabel,
  confirm,
  dismiss,
}: PromptProps) {
  return (
    <Modal transparent onRequestClose={dismiss}>
      <Card title={title} text={message}>
        <PrimaryButton title={confirmLabel} onPress={confirm} />
        {dismissLabel && (
          <SecondaryButton title={dismissLabel} onPress={dismiss} />
        )}
      </Card>
    </Modal>
  );
}

configurePermissions({
  prePrompt: { render: PermissionModal },
  blockedPrompt: { render: PermissionModal },
});
```

- `confirm()` opens the system dialog from the pre-prompt, and Settings from the blocked prompt.
- `dismiss()` closes the prompt, and `request()` resolves with `false`.
- `dismissLabel` is not set in the pre-prompt on iOS. Apple wants
  [a single button](../guides/app-review.md#what-apple-asks-for) there, and no other way to close it.
- `onRequestClose` is the back button of Android.
- The component mounts when the prompt opens and unmounts when it closes, so it can use hooks.

For a single screen, pass `render` in the options of `usePermission` or `PermissionGate`. It does not
have to be a modal. The prompt appears where you render `prompt`:

```tsx
import { Button, Text, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function MicrophoneBanner({
  startRecording,
}: { startRecording: () => void }) {
  const microphone = usePermission("microphone", {
    blockedPrompt: {
      render: ({ message, confirm, dismiss }) => (
        <View>
          <Text>{message}</Text>
          <Button title="Open Settings" onPress={confirm} />
          <Button title="Not now" onPress={dismiss} />
        </View>
      ),
    },
  });

  return (
    <View>
      {microphone.prompt}
      <Button
        title="Record"
        onPress={async () => {
          if (await microphone.request()) startRecording();
        }}
      />
    </View>
  );
}
```

## Prompts and other modals

iOS shows one modal at a time. When your screen has a modal open, render `prompt` inside of it:

```tsx
import { Button, Modal } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function PhotoSheet({
  isOpen,
  addPhotos,
}: { isOpen: boolean; addPhotos: () => void }) {
  const photos = usePermission("photos");

  return (
    <Modal visible={isOpen}>
      <Button
        title="Add photos"
        onPress={async () => {
          if (await photos.request()) addPhotos();
        }}
      />
      {photos.prompt}
    </Modal>
  );
}
```

When the tap closes your modal first, `prompt` can stay outside of it. The prompt then opens as soon as
the modal is gone.

## Without prompts

`blockedPrompt: false` turns the blocked prompt off. `request()` then resolves with `false` when the
system dialog does not appear any more, and you can show something of your own:

```tsx
import { Button, Text, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function ReminderSwitch() {
  const notifications = usePermission("notifications", {
    blockedPrompt: false,
  });

  if (notifications.isGranted) return <Text>Reminders are on.</Text>;
  if (notifications.status === "blocked") {
    return (
      <View>
        <Text>Notifications are off for this app.</Text>
        <Button
          title="Open Settings"
          onPress={notifications.openSettings}
        />
      </View>
    );
  }
  return (
    <Button title="Turn on reminders" onPress={notifications.request} />
  );
}
```

There is no blocked prompt for `tracking` unless you set one, because no feature may depend on it.
