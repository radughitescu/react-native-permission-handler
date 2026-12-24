# Getting Started

You call `request()` and get `true` or `false`. The library does what lies between: it explains the
reason, opens the system dialog, and leads through Settings when the dialog does not appear any more.

| Your reason | The system dialog | The way to Settings |
| :---: | :---: | :---: |
| ![A card with the title "Scan your ticket", one sentence, and the button "Continue"](../images/explanation.png) | ![The dialog of iOS, in which "Tickets" asks for access to the camera](../images/system-dialog.png) | ![A card with the title "Camera access is off", and the buttons "Open Settings" and "Not Now"](../images/way-to-settings.png) |

## Install

### Expo

Install the library, and the Expo package of each feature that you use:

```bash
npx expo install react-native-permission-handler expo-camera
```

The [list of names](../api/permissions.md#names) shows which package belongs to which permission.

iOS shows a sentence of yours in its dialog. Set it in `app.json`, and build the app again:

```json
{
  "expo": {
    "plugins": [
      ["expo-camera", {
        "cameraPermission": "The camera reads the code on your ticket."
      }]
    ]
  }
}
```

### React Native without Expo

Install `react-native-permissions` as well:

```bash
npm install react-native-permission-handler react-native-permissions
```

Follow its [setup for iOS](https://github.com/zoontek/react-native-permissions#ios), and add the
[usage texts](../guides/ios-privacy-manifest.md#usage-texts) to `Info.plist`. For Android, add the
[permissions](../api/permissions.md#android-permissions-behind-the-names) to `AndroidManifest.xml`.

The code below is the same for both.

## Ask from a button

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

`{camera.prompt}` is the place for the prompts of the library. It shows nothing until one is needed.

What a tap on the button does:

| Situation | What the user sees | Result |
|-----------|--------------------|--------|
| The app has access. | Nothing | `true` |
| The user was not asked yet. | Your explanation, then the system dialog | The answer |
| The user refused earlier, and the system dialog does not appear any more. | A prompt that offers Settings | `true` when the user returns with access |
| The device has no camera. | Nothing | `false` |

After a refusal in the system dialog, nothing else opens. The next tap starts again.

**Important:** iOS ends an app when the user changes one of its permissions in Settings, except for the
location and notifications. The app then starts again, and `request()` finds the access at the next tap.

The `prePrompt` is optional. Leave it out when the button already says what the permission is for. The
prompt that offers Settings has texts for each permission, and you can
[change them](./prompts.md).

## Protect a whole screen

```tsx
import { Button, View } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function ScannerScreen() {
  return (
    <PermissionGate
      permission="camera"
      fallback={({ request }) => (
        <View>
          <EnterCodeByHand />
          <Button title="Use the camera" onPress={request} />
        </View>
      )}
    >
      <Scanner />
    </PermissionGate>
  );
}
```

The gate asks when it appears, and shows the scanner only with access. Until then, it shows the
fallback.

## Several permissions

Pass a list. `request()` asks for one after the other:

```tsx
import { usePermission } from "react-native-permission-handler";

const call = usePermission(["camera", "microphone"]);
```

## Try it more than once

The system remembers your answer. To be asked again, reset the permissions of the app:

```bash
# iOS simulator, everything except notifications
xcrun simctl privacy booted reset all com.example.app

# Android, this also deletes the data of the app
adb shell pm clear com.example.app
```

On an iPhone, and for notifications in the simulator, delete the app and install it again.

## Next steps

- [How it works](./how-it-works.md): each step of `request()`, and the differences between iOS and
  Android.
- [Prompts](./prompts.md): texts, translations, colors, or your own components.
- [Testing](./testing.md): test the screen without a system dialog.
- [App Review](../guides/app-review.md): what Apple and Google expect from permission requests.
- [Recipes](../recipes/): notifications, limited photos, background location, video calls, and more.
