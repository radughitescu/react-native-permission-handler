# Engines

An engine connects the library to the code that talks to the system: Expo modules,
`react-native-permissions`, or your own backend. The library has no native code.

## Which engine is used

1. The `engine` option of the hook or the gate.
2. The engine passed to `setDefaultEngine()`.
3. Without either, the name of the permission decides:

| Name | Engine |
|------|--------|
| Contains `.permission.`, such as `Permissions.CAMERA` from `/rnp` | `react-native-permissions` |
| `"notifications"` | `react-native-permissions` when it is installed, otherwise `expo-notifications` |
| Any other, such as `"camera"` | Expo modules |

Most apps need no setup. Both backends can live in one app: use Expo names for the modules that you
have, and constants from `/rnp` for the rest, such as Bluetooth.

To use one engine everywhere, set it once, before the first render:

```ts
import { setDefaultEngine } from "react-native-permission-handler";
import { createRNPEngine } from "react-native-permission-handler/rnp";

setDefaultEngine(createRNPEngine({ normalizeAndroid: true }));
```

## Expo modules

Each name belongs to an Expo module. With several modules, the first installed one is used.

| Name | Module |
|------|--------|
| `camera` | `expo-camera`, `expo-image-picker` |
| `microphone` | `expo-camera`, `expo-audio`, `expo-av` |
| `locationForeground`, `location` | `expo-location` |
| `locationBackground` | `expo-location` |
| `notifications` | `expo-notifications` |
| `mediaLibrary` | `expo-media-library`, `expo-image-picker` |
| `contacts` | `expo-contacts` |
| `calendar`, `reminders` | `expo-calendar` |
| `tracking` | `expo-tracking-transparency` |
| `pedometer`, `accelerometer` | `expo-sensors` |
| `brightness` | `expo-brightness` |
| `cellular` | `expo-cellular` |
| `screenCapture` | `expo-screen-capture` |
| `imagePickerCamera`, `imagePickerMediaLibrary` | `expo-image-picker` |
| `audioRecording` | `expo-audio` |
| `audio` | `expo-av` |

A module is loaded when its permission is used for the first time. When no installed module
provides a permission, the status is `unavailable`, and development builds log which package to
install. After you install one, rebuild the app.

The common names also exist as constants:

```ts
import { Permissions } from "react-native-permission-handler/expo";

Permissions.CAMERA; // "camera"
```

### `createExpoEngine`

Call it to add permissions, or to change how one is requested. Everything else is still found
automatically.

```ts
import * as Notifications from "expo-notifications";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { setDefaultEngine } from "react-native-permission-handler";
import { createExpoEngine } from "react-native-permission-handler/expo";

setDefaultEngine(
  createExpoEngine({
    permissions: {
      speechRecognition: ExpoSpeechRecognitionModule,
      notifications: {
        get: () => Notifications.getPermissionsAsync(),
        request: () =>
          Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } }),
      },
    },
  }),
);
```

| Option | Description |
|--------|-------------|
| `permissions` | A record of names. Pass a module that has `getPermissionsAsync` and `requestPermissionsAsync`, or an object with `get` and `request`. |
| `fullAccessPickers` | A record of functions that open the picker for [`requestFullAccess()`](#limited-access). |

The engine translates the answers of Expo:

| Expo answer | Status |
|-------------|--------|
| `granted` | `granted` |
| `granted` with `accessPrivileges: "limited"` | `limited` |
| `undetermined` | `denied` |
| `denied` with `canAskAgain: true` | `denied` |
| `denied` with `canAskAgain: false` | `blocked` |

On Android, Expo answers `denied` with `canAskAgain: false` also when the user has only closed the
dialog. The hooks [take that into account](./use-permission-handler.md#after-a-refusal).

With `expo-location`, the engine also reports whether the location is precise. See
[precise or approximate location](../recipes/location-accuracy.md).

**Gotcha:** Expo Go does not cover every permission. `expo-calendar` is not part of it,
`expo-location` has no background access there on a device, and `expo-media-library` cannot ask for
photos there on Android. Test `calendar`, `reminders`, `locationBackground`, and on Android
`mediaLibrary` in a
[development build](https://docs.expo.dev/develop/development-builds/introduction/).

## `react-native-permissions`

Names come from the `Permissions` constants of the `/rnp` entry point. They resolve to the native
permission of the platform. The [full list](./types.md#permissions-constants) is on the types page.

```tsx
import { PermissionGate } from "react-native-permission-handler";
import { Permissions } from "react-native-permission-handler/rnp";

<PermissionGate
  permission={Permissions.CONTACTS}
  prePrompt={{
    title: "Invite friends",
    message: "Choose friends from your contacts.",
  }}
  blockedPrompt={{
    title: "Contacts are off",
    message: "You can turn on access to contacts in Settings.",
  }}
>
  <InviteScreen />
</PermissionGate>;
```

**Gotcha:** older Android versions do not have every permission:

- `BLUETOOTH` is `unavailable` before Android 12. To pair a device, ask for
  [`Permissions.BUNDLES.BLUETOOTH`](./types.md#permission-bundles) instead.
- `LOCATION_ALWAYS` and `MOTION` are `unavailable` before Android 10, where background location and
  activity recognition need no permission of their own.
- `PHOTO_LIBRARY_ADD_ONLY` is for Android 9 and earlier. Later versions save photos without a
  permission, and Android 13 and later refuse the request.

### `createRNPEngine`

Call it only when you need one of these options:

| Option | Default | Description |
|--------|---------|-------------|
| `normalizeAndroid` | `false` | Corrects Android answers that `react-native-permissions` passes on as they are. See the [recipe](../recipes/android-normalization.md). |
| `normalizePhotoLibrary` | `false` | Reports `blocked` instead of `unavailable` for the photo library on iOS, so the blocked prompt opens. The settings page of your app cannot lift a restriction by Screen Time or a company profile. |

## Limited access

With `limited` access, [`requestFullAccess()`](./use-permission-handler.md#actions) opens the
system picker in which the user changes the shared photos or contacts.

| Permission | `react-native-permissions` | Expo modules |
|------------|----------------------------|--------------|
| Photos | `Permissions.PHOTO_LIBRARY`, iOS 14 and later, version 4.0.0 and later | `mediaLibrary`, iOS 14 and later and Android 14 and later, with `expo-media-library` |
| Contacts | `Permissions.CONTACTS`, iOS 18 and later, version 5.6.0 and later | `contacts`, iOS 18 and later, with `expo-contacts` |

It throws for other permissions, on older systems, and with older versions.
`react-native-permissions` also throws when the access is not limited. With Expo modules, it works
for `imagePickerMediaLibrary` as well when `expo-media-library` is installed, and for the names in
`fullAccessPickers`.

**Gotcha:** despite the name, the iOS pickers only change the selection. Full access is possible in
Settings only.

## Settings

With Expo modules and with `react-native-permissions`, `openSettings()` opens the settings page of
your app through the public API of the system. For `"notifications"`, `react-native-permissions`
5.1.0 and later open the notification settings instead. Pages of single permissions, such as
"Camera", have no public address on iOS. The testing engine and the no-op engine open nothing.

## Testing engine

Replaces the native side in tests. You set the statuses and the answers of the user, and every call
is recorded.

```ts
import { createTestingEngine } from "react-native-permission-handler/testing";

const engine = createTestingEngine({ camera: "denied" });

engine.setAnswer("camera", "granted");
await engine.request("camera"); // "granted"
engine.getRequestHistory(); // [{ permission: "camera", method: "request" }]
engine.reset();
```

| Member | Description |
|--------|-------------|
| `setAnswer(permission, status)` | Sets how the user answers the next dialog. The next `request()` returns this status, and it stays from then on. |
| `setStatus(permission, status)` | Sets the status, like a change outside your app. `check()` and `request()` return it. |
| `getRequestHistory()` | The calls so far, as `{ permission, method }`. `method` is `"check"`, `"request"`, `"openSettings"`, or `"requestFullAccess"`. |
| `reset()` | Restores the initial statuses, and clears the history and the answers. |

`createTestingEngine(initialStatuses?, options?)` accepts these options:

| Option | Default | Description |
|--------|---------|-------------|
| `autoGrantUnset` | `false` | `request()` grants permissions without a status. By default, a permission without a status is `denied` for `check()` and `request()`. |
| `fullAccessResult` | `"granted"` | The status after `requestFullAccess()`. |

See the [testing recipe](../recipes/testing-with-testing-engine.md).

## No-op engine

Always answers with the same status, `"granted"` by default. Use it where no native side exists,
such as Storybook or a web build:

```ts
import { Platform } from "react-native";
import { setDefaultEngine } from "react-native-permission-handler";
import { createNoopEngine } from "react-native-permission-handler/noop";

if (Platform.OS === "web") setDefaultEngine(createNoopEngine("unavailable"));
```

## Your own engine

```ts
interface PermissionEngine {
  check(permission: string): Promise<PermissionStatus>;
  request(permission: string): Promise<PermissionStatus>;
  openSettings(permission?: string): Promise<void>;
  requestFullAccess?(permission: string): Promise<PermissionStatus>;
  getMetadata?(): PermissionMetadata;
}
```

```ts
import { Linking } from "react-native";
import type { PermissionEngine } from "react-native-permission-handler";

const STATUS = { notDetermined: "denied", authorized: "granted", refused: "blocked" } as const;

export const bluetoothEngine: PermissionEngine = {
  check: async () => STATUS[await BluetoothModule.status()],
  request: async () => STATUS[await BluetoothModule.authorize()],
  openSettings: () => Linking.openSettings(),
};
```

- `check()` must not open a dialog.
- Return `denied` while the dialog can still be shown, and `blocked` when only Settings can help.
- When a request ends without access after more than a second, the hooks also call `check()`.
  Access that it finds counts more than the answer.
- When a call rejects, development builds log the error. A failed check returns the flow to
  `idle`, and a failed request ends in `denied`. A check without an answer
  [fails after five seconds](./use-permission-handler.md#when-the-system-does-not-answer).
- Create the engine once, outside of your components. Hooks with the same engine object share
  their statuses and take turns with their dialogs. A new object starts without that knowledge.
