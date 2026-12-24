# Permissions

## Names

The same names work on iOS and Android, and with every package.

| Name | Access to | Expo package |
|------|-----------|--------------|
| `camera` | The camera | `expo-camera` or `expo-image-picker` |
| `microphone` | The microphone | `expo-camera`, `expo-audio`, `expo-speech-recognition`, or `expo-av` |
| `photos` | The photo library. It can be `limited` to a part of the photos. | `expo-media-library` or `expo-image-picker` |
| `videos` | The videos in the photo library. On iOS, the same as `photos`. | `expo-media-library` or `expo-image-picker` |
| `photosAddOnly` | Saving photos and videos, without reading them | `expo-media-library`, or `expo-image-picker` on iOS |
| `contacts` | The contacts. It can be `limited` to a part of them on iOS 18 and later. | `expo-contacts` |
| `calendar` | The calendar, to read and change events | `expo-calendar` |
| `calendarWriteOnly` | The calendar, to add events without reading them | `expo-calendar` |
| `reminders` | The reminders. iOS only. | `expo-calendar` |
| `location` | The location while the app is in use. `limited` means approximate. | `expo-location` |
| `backgroundLocation` | The location at any time. Asks for `location` first. | `expo-location` |
| `notifications` | Showing notifications | `expo-notifications` |
| `bluetooth` | Bluetooth devices nearby | None. Use `react-native-permissions`. |
| `motion` | Steps and physical activity | `expo-sensors` |
| `speechRecognition` | Speech recognition. Asks for `microphone` first. | `expo-speech-recognition` |
| `tracking` | Tracking across apps on iOS. Always `granted` on Android. | `expo-tracking-transparency` |

Native names work, too, for permissions that are not on the list:
`"android.permission.READ_SMS"` or `"ios.permission.SIRI"`. A name for the other platform is
`unavailable`.

## Which package is used

The library has no native code. It finds the package that you have installed:

1. The Expo package of the permission. When the table has several, the first one that is installed.
2. [`react-native-permissions`](https://github.com/zoontek/react-native-permissions), version 4.0.0 or
   later.
3. On Android, React Native itself. No package is needed there.

When nothing provides a permission, its status is `unavailable`, and a development build says which
package to install.

## `PermissionStatus`

| Status | Meaning | `isGranted` |
|--------|---------|-------------|
| `unknown` | The first check has not finished. | `false` |
| `granted` | The app has access. | `true` |
| `limited` | The app has a part of the access: some photos, some contacts, the approximate location, or notifications for a short time in an App Clip. | `true` |
| `denied` | The app has no access, and the system dialog can still appear. This is the status before the first question, too. | `false` |
| `blocked` | The app has no access, and the dialog does not appear any more. Only Settings can change that. | `false` |
| `unavailable` | The device, the system version, or the app does not have the feature. | `false` |

**Gotcha:** Android does not tell an app whether the dialog still appears. The status is `denied` until
a request has shown that it does not. Then it is `blocked`.

For a list of permissions, `status` is the one that stands in the way the most: `unknown`, then
`unavailable`, `blocked`, `denied`, `limited`, and `granted`.

## Android permissions behind the names

A dialog appears only for permissions that `AndroidManifest.xml` lists. Expo packages add their entries
through their config plugins. Without them, add these entries yourself:

| Name | Entries, each with the prefix `android.permission.` |
|------|------------------------------------------------------|
| `camera` | `CAMERA` |
| `microphone`, `speechRecognition` | `RECORD_AUDIO` |
| `photos` | `READ_MEDIA_IMAGES`, `READ_MEDIA_VISUAL_USER_SELECTED`, and for Android 12 and earlier `READ_EXTERNAL_STORAGE` |
| `videos` | `READ_MEDIA_VIDEO`, `READ_MEDIA_VISUAL_USER_SELECTED`, and for Android 12 and earlier `READ_EXTERNAL_STORAGE` |
| `photosAddOnly` | For Android 9 and earlier `WRITE_EXTERNAL_STORAGE` |
| `contacts` | `READ_CONTACTS`, and `WRITE_CONTACTS` if the app changes contacts |
| `calendar` | `READ_CALENDAR`, and `WRITE_CALENDAR` if the app changes events |
| `calendarWriteOnly` | `WRITE_CALENDAR` |
| `location` | `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` |
| `backgroundLocation` | The entries of `location`, and `ACCESS_BACKGROUND_LOCATION` |
| `notifications` | `POST_NOTIFICATIONS` |
| `bluetooth` | `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`, and for Android 11 and earlier `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` |
| `motion` | `ACTIVITY_RECOGNITION` |
| `reminders`, `tracking` | None |

The library asks for the ones that the Android version has. Where a version has none, such as
`motion` before Android 10, the status is `granted`.

On iOS, each permission except `notifications` needs a usage text. See
[usage texts](../guides/ios-privacy-manifest.md#usage-texts).

## Permissions of your own

Pass an object instead of a name when the library does not know a permission. It works everywhere that
a name works. Create it once, outside of your components.

### `ExpoPermission`

For a module that has `getPermissionsAsync` and `requestPermissionsAsync`, like most Expo modules:

```tsx
import { Barometer } from "expo-sensors";
import {
  type ExpoPermission,
  PermissionGate,
} from "react-native-permission-handler";

const barometer: ExpoPermission<"barometer"> = {
  name: "barometer",
  expoModule: Barometer,
};

export function AltitudeScreen() {
  return (
    <PermissionGate permission={barometer} fallback={<AltitudeIsUnknown />}>
      <Altitude />
    </PermissionGate>
  );
}
```

| Member | Type | Description |
|--------|------|-------------|
| `name` | `string` | The name under which its status appears, for example in events and in `statuses`. |
| `expoModule` | object with `getPermissionsAsync` and `requestPermissionsAsync` | The module that asks for the permission. |

### `CustomPermission`

For everything else, such as health data or a native module of your own:

```tsx
import {
  type CustomPermission,
  PermissionGate,
} from "react-native-permission-handler";

const health: CustomPermission<"health"> = {
  name: "health",
  check: async () =>
    (await HealthModule.isAuthorized()) ? "granted" : "denied",
  request: async () =>
    (await HealthModule.authorize()) ? "granted" : "blocked",
};

export function HeartRateScreen() {
  return (
    <PermissionGate permission={health} fallback={<ConnectLater />}>
      <HeartRate />
    </PermissionGate>
  );
}
```

| Member | Type | Description |
|--------|------|-------------|
| `name` | `string` | The name under which its status appears, for example in events and in `statuses`. |
| `check` | `() => Promise<CheckedStatus>` | Reads the status. Must not open a dialog. |
| `request` | `() => Promise<CheckedStatus>` | Opens the dialog, and resolves with the answer. |

Return `denied` while the dialog can still appear, and `blocked` when only Settings can help.
`CheckedStatus` is [`PermissionStatus`](#permissionstatus) without `unknown`.

If `check` cannot tell the two apart, as in this example, return `denied`. The library remembers a
`blocked` from `request` until the app has access.

The blocked prompt has general texts for a permission of your own. Set better ones with
[`blockedPrompt`](./use-permission.md#promptoptions).
