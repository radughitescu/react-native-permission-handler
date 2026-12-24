# react-native-permission-handler

[![npm](https://img.shields.io/npm/v/react-native-permission-handler)](https://www.npmjs.com/package/react-native-permission-handler)
[![CI](https://github.com/radughitescu/react-native-permission-handler/actions/workflows/ci.yml/badge.svg)](https://github.com/radughitescu/react-native-permission-handler/actions/workflows/ci.yml)

Ask for permissions in React Native and Expo with one call. `request()` explains the reason, opens the
system dialog, leads through Settings when no dialog can appear any more, and resolves with `true` or
`false`.

| Your reason | The system dialog | The way to Settings |
| :---: | :---: | :---: |
| ![A card with the title "Scan your ticket", one sentence, and the button "Continue"](https://raw.githubusercontent.com/radughitescu/react-native-permission-handler/main/docs/images/explanation.png) | ![The dialog of iOS, in which "Tickets" asks for access to the camera](https://raw.githubusercontent.com/radughitescu/react-native-permission-handler/main/docs/images/system-dialog.png) | ![A card with the title "Camera access is off", and the buttons "Open Settings" and "Not Now"](https://raw.githubusercontent.com/radughitescu/react-native-permission-handler/main/docs/images/way-to-settings.png) |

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

- **Prompts included,** with texts for each permission, dark mode, and your color. Or
  [your own components](./docs/guide/prompts.md#your-own-look).
- **Follows the guidelines** of [Apple and Google](./docs/guides/app-review.md): one button before the
  dialog of iOS, a way out on Android, and no second question after a refusal.
- **One name for all platforms.** `"bluetooth"` asks for the right permissions on iOS and on each
  Android version.
- **Works with what you have:** Expo modules or
  [`react-native-permissions`](https://github.com/zoontek/react-native-permissions). No setup, no native
  code, no dependencies.
- **Easy to test.** [`mockPermissions()`](./docs/guide/testing.md) stands in for the dialogs and for
  Settings.

**[Documentation](https://radughitescu.github.io/react-native-permission-handler/)** ·
[Recipes](./docs/recipes/README.md) · [API](./docs/api/README.md) ·
[Troubleshooting](./docs/guide/troubleshooting.md)

## Install

**Expo.** Add the Expo package of each feature that you use:

```bash
npx expo install react-native-permission-handler expo-camera
```

Set the sentence that iOS shows in its dialog, and build the app again:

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

**React Native without Expo.** Add `react-native-permissions`, and follow its
[setup for iOS](https://github.com/zoontek/react-native-permissions#ios):

```bash
npm install react-native-permission-handler react-native-permissions
```

[Getting Started](./docs/guide/getting-started.md) has the details for both.

## What `request()` does

| Situation | What the user sees | Result |
|-----------|--------------------|--------|
| The app has access. | Nothing | `true` |
| The user was not asked yet. | Your explanation, then the system dialog | The answer |
| The user refused earlier, and no dialog can appear any more. | A prompt that offers Settings | `true` when the user returns with access |
| The device does not have the feature. | Nothing | `false` |

After a refusal in the dialog, nothing else opens. The next tap on your button starts again.

iOS ends an app when the user changes one of its permissions in Settings, except for the location and
notifications. The app then starts again, and `request()` finds the access at the next tap.

The explanation is optional. The status is shared by all components, and it is read again when the user
returns to the app. [How it works](./docs/guide/how-it-works.md) covers each step, and the differences
between iOS and Android.

## Protect a whole screen

```tsx
import { Button } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function ScannerScreen() {
  return (
    <PermissionGate
      permission="camera"
      fallback={({ request }) => (
        <Button title="Use the camera" onPress={request} />
      )}
    >
      <Scanner />
    </PermissionGate>
  );
}
```

## Several permissions

```tsx
import { usePermission } from "react-native-permission-handler";

const call = usePermission(["camera", "microphone"]);

call.isGranted; // true when both are granted
call.statuses.microphone; // "granted", "limited", "denied", "blocked", ...
```

## Outside of components

```tsx
import { requestPermission } from "react-native-permission-handler";

const mayTrack = await requestPermission("tracking");
```

## Names

`camera`, `microphone`, `photos`, `photosAddOnly`, `videos`, `contacts`, `calendar`,
`calendarWriteOnly`, `reminders`, `location`, `backgroundLocation`, `notifications`, `bluetooth`,
`motion`, `speechRecognition`, `tracking`, native names such as `"android.permission.READ_SMS"`, and
[permissions of your own](./docs/api/permissions.md#permissions-of-your-own).

[The list of names](./docs/api/permissions.md) shows the package and the Android permissions behind each
one.

## Requirements

- React Native 0.76 or later, React 18 or later, TypeScript 5.0 or later if you use it
- For Expo modules: SDK 52 or later. For `react-native-permissions`: 4.0.0 or later.

Coming from 0.10.0? The [changelog](./CHANGELOG.md) shows what replaces what.

## Contributing

Issues and pull requests are welcome. Before you open one, run:

```bash
npm run lint && npm run typecheck && npm test
npm run test:expo   # bundles a new Expo app with the packed library
```

## License

MIT
