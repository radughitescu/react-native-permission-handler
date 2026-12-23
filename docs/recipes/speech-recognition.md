# Recipe: speech recognition

**Problem.** On iOS, turning speech into text takes two permissions: the microphone, and speech
recognition. With only one of them, recognition through Apple's servers fails. Android needs the
microphone only.

**Solution.** With Expo, register `expo-speech-recognition` under a name of your choice. It asks for
everything that the platform needs, and answers with one status. With `react-native-permissions`,
put one gate inside the other.

## What you'll use

- [`PermissionGate`](../api/permission-gate.md)
- [`createExpoEngine`](../api/engines.md#createexpoengine), or `Permissions` from `/rnp`

## Code

```tsx
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { PermissionGate, setDefaultEngine } from "react-native-permission-handler";
import { createExpoEngine } from "react-native-permission-handler/expo";

setDefaultEngine(
  createExpoEngine({ permissions: { speechRecognition: ExpoSpeechRecognitionModule } }),
);

export function DictationScreen() {
  return (
    <PermissionGate
      permission="speechRecognition"
      prePrompt={{
        title: "Dictate your notes",
        message: "The microphone records your voice, and speech recognition turns it into text.",
      }}
      blockedPrompt={{
        title: "Dictation is off",
        message: "You can turn on the microphone and speech recognition in Settings.",
      }}
      fallback={<TypedNote />}
    >
      <Dictation />
    </PermissionGate>
  );
}
```

iOS shows two dialogs in a row after "Continue". The status is `granted` when the user allows both.

## With `react-native-permissions`

```tsx
import { PermissionGate } from "react-native-permission-handler";
import { Permissions } from "react-native-permission-handler/rnp";

export function DictationScreen() {
  return (
    <PermissionGate
      permission={Permissions.MICROPHONE}
      prePrompt={{
        title: "Dictate your notes",
        message: "The microphone records your voice.",
      }}
      blockedPrompt={{
        title: "Microphone is off",
        message: "You can turn on microphone access in Settings.",
      }}
      fallback={<TypedNote />}
    >
      <PermissionGate
        permission={Permissions.SPEECH_RECOGNITION}
        prePrompt={{
          title: "Turn speech into text",
          message: "Speech recognition writes down what you say.",
        }}
        blockedPrompt={{
          title: "Speech recognition is off",
          message: "You can turn it on in Settings.",
        }}
        fallback={<TypedNote />}
      >
        <Dictation />
      </PermissionGate>
    </PermissionGate>
  );
}
```

On Android, both constants are `android.permission.RECORD_AUDIO`, so the inner gate opens without
another question.

## Usage texts

iOS shows two texts of yours in the dialogs: `NSMicrophoneUsageDescription` and
`NSSpeechRecognitionUsageDescription`. When one is missing, the app cannot ask. See
[usage texts](../guides/ios-privacy-manifest.md#usage-texts).

## See also

- [Voice notes](./voice-note-composer.md), which need the microphone only
- [Several permissions in one flow](./onboarding-wall.md)
