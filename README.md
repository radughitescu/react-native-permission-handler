# react-native-permission-handler

[![npm](https://img.shields.io/npm/v/react-native-permission-handler)](https://www.npmjs.com/package/react-native-permission-handler)
[![CI](https://github.com/radughitescu/react-native-permission-handler/actions/workflows/ci.yml/badge.svg)](https://github.com/radughitescu/react-native-permission-handler/actions/workflows/ci.yml)

Permission flows for React Native and Expo: an explanation before the system dialog, a way back
through Settings when access is off, and a fresh status when the user returns. The defaults follow
[Apple's and Google's guidance](https://radughitescu.github.io/react-native-permission-handler/guides/app-review)
on permission requests.

Works with Expo modules, with
[`react-native-permissions`](https://github.com/zoontek/react-native-permissions), or with your
own backend. No native code and no runtime dependencies.

**[Documentation](https://radughitescu.github.io/react-native-permission-handler/)**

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

- **Access exists:** the scanner shows.
- **Not asked yet:** the pre-prompt explains why, then the system dialog opens.
- **Refused in the dialog:** the fallback shows, and no other prompt follows.
- **Access is off:** a prompt offers to open Settings, and the status is checked on return. On
  Android, the pre-prompt can open first.

## Installation

**Expo.** Install the Expo module of each feature that you use. The library itself needs no
configuration.

```bash
npx expo install react-native-permission-handler expo-camera
```

**React Native without Expo modules.** Install `react-native-permissions` and follow its
[setup steps](https://github.com/zoontek/react-native-permissions#setup) for iOS and Android.

```bash
npm install react-native-permission-handler react-native-permissions
```

The two use different names for a permission:

```tsx
<PermissionGate permission="camera" /* Expo modules */ {...props} />
```

```tsx
import { Permissions } from "react-native-permission-handler/rnp";

<PermissionGate permission={Permissions.CAMERA} /* react-native-permissions */ {...props} />
```

See [Engines](./docs/api/engines.md) for all names, and for using both in one app.

## Using the hook

`usePermissionHandler` returns the state and the actions, and leaves the screen to you. The
default prompts are exported, so you can show them or replace them.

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

`check()` and `request()` resolve with the status, so a button can also ask directly:

```tsx
const status = await camera.request();
if (status === "granted") openScanner();
```

## App Review

Apple rejects apps whose permission screens steer people. Its
[Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/privacy)
ask for a single button, named "Continue" or "Next", on a screen shown before the system alert,
and for no way to close that screen. On iOS the defaults of this library do that:

- The pre-prompt has one button, "Continue". On Android it also has "Not Now", which Google asks
  for. The `cancelable` option changes either default.
- After a refusal in the system dialog no other prompt appears. The blocked prompt, which offers
  Settings, waits until the user comes back to the feature.
- Settings opens through the public API, never through a private URL.

The [App Review guide](./docs/guides/app-review.md) lists the rules, their sources, and what is
left for you to do. No library can guarantee an approval.

## The flow

```
check()
 ├─ granted, limited ──> show the feature
 ├─ denied ──> prePrompt ──> system dialog ─┬─ granted, limited ──> show the feature
 │                                          ├─ denied     Android can ask once more
 │                                          └─ blocked    only Settings can change it
 ├─ blocked ──> blockedPrompt ──> Settings ──> check again on return
 └─ unavailable ──> show something else
```

The rules are a pure function, [`transition(state, event)`](./docs/api/types.md#permissionflowevent).
The hooks connect it to React and to the permission engine, and deal with failures and timeouts.

## API

- [`PermissionGate`](./docs/api/permission-gate.md): renders its children only with access.
- [`usePermissionHandler`](./docs/api/use-permission-handler.md): state and actions for one
  permission.
- [`useMultiplePermissions`](./docs/api/use-multiple-permissions.md): several permissions, one
  prompt at a time.
- [Engines](./docs/api/engines.md): Expo modules, `react-native-permissions`, a testing engine, a
  no-op engine for web and Storybook, or your own.
- [Types](./docs/api/types.md): statuses, flow states, and the `Permissions` constants.

## Recipes

- [Camera access from a button in a form](./docs/recipes/imperative-camera-access.md)
- [Several permissions in one flow](./docs/recipes/onboarding-wall.md)
- [Voice notes](./docs/recipes/voice-note-composer.md) and
  [speech recognition](./docs/recipes/speech-recognition.md)
- [Limited photo access](./docs/recipes/limited-photo-upgrade.md) and
  [limited contacts access](./docs/recipes/limited-contacts.md)
- [Background location](./docs/recipes/background-location.md) and
  [precise or approximate location](./docs/recipes/location-accuracy.md)
- [Bluetooth pairing](./docs/recipes/ble-device-pairing.md)
- [Testing](./docs/recipes/testing-with-testing-engine.md)

[All recipes](./docs/recipes/README.md)

## Platform notes

**iOS**

- The system dialog appears once per permission. After a refusal, only Settings can change it.
  Location is the exception: after "Allow Once", iOS can ask again.
- `limited` means that the user shared a part of the photo library (iOS 14+) or of the contacts
  (iOS 18+). `isGranted` is `true` for it, and `isLimited` tells it apart.
- iOS shows the App Tracking Transparency dialog only while the app is active. Ask after the first
  tap, not while the app starts.
- Every permission except notifications needs a usage text in `Info.plist`. See the
  [list of keys](./docs/guides/ios-privacy-manifest.md#usage-texts).

**Android**

- After two refusals, Android 11 and later stop showing the dialog.
- A check cannot tell whether the dialog still appears. The flow finds out when it asks, and then
  offers Settings.
- Android 16 can leave a request unanswered because of
  [a bug in React Native](https://github.com/react/react-native/issues/53887), which is fixed in
  0.80.3, 0.81.5, and 0.83.0. The library gives up after 5 seconds without a dialog and offers
  Settings.

**Notifications** use the name `"notifications"` with every engine.

## What this library does not cover

- **HealthKit and Health Connect** ask per data type, and HealthKit does not tell an app that the
  user refused read access. Use
  [`@kingstinct/react-native-healthkit`](https://github.com/kingstinct/react-native-healthkit) or
  [`react-native-health-connect`](https://github.com/matinzd/react-native-health-connect).
- **Sign-in scopes** (Google, Facebook, Apple) are account grants. Use the SDK of the provider.
- **In-app purchases.** Use
  [`react-native-iap`](https://github.com/hyodotdev/openiap/tree/main/libraries/react-native-iap).
- **Push tokens.** The library asks for the notification permission. Registering the device
  belongs to `expo-notifications`,
  [`@react-native-firebase/messaging`](https://rnfirebase.io/messaging/usage), or similar.

## Requirements

- React Native 0.76 or later, React 18 or later
- One of: Expo modules (SDK 52 or later), `react-native-permissions` 4.0.0 or later, or your own
  [engine](./docs/api/engines.md#your-own-engine)

## Contributing

Issues and pull requests are welcome. Before you open one, run:

```bash
npm run lint && npm run typecheck && npm test
npm run test:expo   # bundles a new Expo app with the packed library
```

## License

MIT
