# Recipe: voice notes in a chat

**Problem.** A chat has a microphone button. The first tap should lead to a recording in as few
steps as possible, and a second tap after a refusal must not look broken.

**Solution.** Call `request()` from the button. It opens the system dialog directly, and resolves
with the answer, so the recording can start in the same handler.

## What you'll use

- [`usePermissionHandler`](../api/use-permission-handler.md) with `autoCheck: false`
- `renderBlockedPrompt` and `ui`, to show the way to Settings inside the composer

## Code

```tsx
import { Button, Text, View } from "react-native";
import { usePermissionHandler } from "react-native-permission-handler";

export function VoiceNoteButton({ startRecording }: { startRecording: () => void }) {
  const microphone = usePermissionHandler({
    permission: "microphone",
    autoCheck: false,
    blockedPrompt: {
      title: "Microphone is off",
      message: "You can turn on microphone access in Settings.",
    },
    renderBlockedPrompt: ({ config, onOpenSettings, onDismiss }) => (
      <View>
        <Text>{config.title}</Text>
        <Text>{config.message}</Text>
        <Button title="Open Settings" onPress={onOpenSettings} />
        <Button title="Not now" onPress={onDismiss} />
      </View>
    ),
  });

  async function record() {
    const status = await microphone.request();
    if (status === "granted") startRecording();
  }

  return (
    <View>
      {microphone.ui}
      <Button title="Record a voice note" onPress={record} />
    </View>
  );
}
```

## An explanation on iOS only

iOS shows the dialog once, so you may want to explain the microphone first when your button is only
an icon. Android gives you a second chance, and an extra step costs more than it brings.
`skipPrePrompt: "android"` does both: `check()` leads to the pre-prompt on iOS, and straight to the
dialog on Android.

```tsx
import { View } from "react-native";
import {
  DefaultBlockedPrompt,
  DefaultPrePrompt,
  type PermissionStatus,
  usePermissionHandler,
} from "react-native-permission-handler";

export function VoiceNoteIcon({ startRecording }: { startRecording: () => void }) {
  const microphone = usePermissionHandler({
    permission: "microphone",
    autoCheck: false,
    skipPrePrompt: "android",
  });

  async function recordAfter(answer: Promise<PermissionStatus>) {
    if ((await answer) === "granted") startRecording();
  }

  return (
    <View>
      <MicrophoneIcon onPress={() => recordAfter(microphone.check())} />
      <DefaultPrePrompt
        visible={microphone.state === "prePrompt"}
        title="Voice notes"
        message="The microphone records the voice notes that you send."
        onConfirm={() => recordAfter(microphone.request())}
        onCancel={microphone.dismiss}
      />
      <DefaultBlockedPrompt
        visible={microphone.state === "blockedPrompt"}
        title="Microphone is off"
        message="You can turn on microphone access in Settings."
        onOpenSettings={microphone.openSettings}
        onDismiss={microphone.dismissBlocked}
      />
    </View>
  );
}
```

**Gotcha:** do not start the recording in `onGrant`. It also runs when another component gets the
microphone, and when the user comes back from Settings.

## See also

- [Camera access from a button](./imperative-camera-access.md), for what happens after a refusal
- [Speech recognition](./speech-recognition.md), which needs a second permission on iOS
- [Permission requests and App Review](../guides/app-review.md)
