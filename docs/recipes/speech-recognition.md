# Recipe: speech recognition

**Problem.** On iOS, turning speech into text takes two permissions: the microphone, and speech
recognition. Android needs the microphone only.

**Solution.** Ask for `"speechRecognition"`. It asks for the microphone first, and then for speech
recognition where the system has such a permission.

## What you'll use

- [`usePermission`](../api/use-permission.md) with `"speechRecognition"`
- [`expo-speech-recognition`](https://github.com/jamsch/expo-speech-recognition), or
  `react-native-permissions`

## Code

```tsx
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { Button, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function DictationButton() {
  const speech = usePermission("speechRecognition", {
    prePrompt: {
      title: "Dictate your notes",
      message: "The microphone records your voice, and speech recognition turns it into text.",
    },
  });

  const dictate = async () => {
    if (await speech.request()) ExpoSpeechRecognitionModule.start({ lang: "en-US" });
  };

  return (
    <View>
      <Button title="Dictate" onPress={dictate} />
      {speech.prompt}
    </View>
  );
}
```

iOS shows two dialogs in a row after "Continue". The result is `true` when the user allows both.

**Important:** iOS needs two usage texts: `NSMicrophoneUsageDescription` and
`NSSpeechRecognitionUsageDescription`. See [usage texts](../guides/ios-privacy-manifest.md#usage-texts).

## See also

- [Video call](./video-call.md), which needs the camera and the microphone
