# Getting Started

The library adds three things around the system permission dialog: an explanation before it, a way
back through Settings when access is off, and a fresh status when the user returns.

## Installation

### Expo

Install the Expo module of each feature that you use. The library itself needs no configuration.

```bash
npx expo install react-native-permission-handler expo-camera
```

Permissions have short names, such as `"camera"`, `"microphone"`, `"locationForeground"`, and
`"notifications"`. The [engines page](../api/engines.md#expo-modules) lists them with the module
that each one needs.

Set the usage texts for iOS in `app.json`, through the config plugin of each module:

```json
{
  "expo": {
    "plugins": [
      [
        "expo-camera",
        { "cameraPermission": "The app uses the camera to read QR codes." }
      ]
    ]
  }
}
```

### React Native without Expo modules

Install `react-native-permissions` and follow its
[setup steps](https://github.com/zoontek/react-native-permissions#setup) for iOS and Android.

```bash
npm install react-native-permission-handler react-native-permissions
```

Use the `Permissions` constants. They resolve to the native name of each platform:

```ts
import { Permissions } from "react-native-permission-handler/rnp";

Permissions.CAMERA; // "ios.permission.CAMERA" or "android.permission.CAMERA"
```

## With `PermissionGate`

The gate renders its children only with access, and shows the prompts by itself.

```tsx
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
      fallback={<EnterCodeByHand />}
    >
      <QRScanner />
    </PermissionGate>
  );
}
```

1. If access exists, the scanner shows.
2. If the user was not asked yet, the pre-prompt explains why. "Continue" opens the system dialog.
3. If the user refuses there, the fallback shows, and no other prompt follows.
4. If access is off, a prompt offers to open Settings. The status is checked when the user
   returns. On Android, the pre-prompt can open first.

## With `usePermissionHandler`

The hook returns the state and the actions. What to show is up to you: the default prompts, or
your own.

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

With `autoCheck: false`, the hook waits for the tap. By default, it checks the permission when the
screen opens.

**Important:** the hook never renders anything by itself. A screen that ignores the `prePrompt` and
`blockedPrompt` states has no way forward for the user.

## Next steps

- Read the [App Review guide](../guides/app-review.md) before you write your own prompts.
- Look up the options in the [API reference](../api/).
- Start from a [recipe](../recipes/): voice notes, a video call, background location, limited photo
  access, testing.
- Compare a screen [with and without this library](../before-after.md).
