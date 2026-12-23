# Types

The types of the hooks and components are exported from the main entry point, among them:

```ts
import type {
  BlockedPromptConfig,
  MultiPermissionEntry,
  MultiPermissionHandler,
  PermissionEngine,
  PermissionFlowEvent,
  PermissionFlowState,
  PermissionHandlerConfig,
  PermissionHandlerResult,
  PermissionMetadata,
  PermissionStatus,
  PrePromptConfig,
} from "react-native-permission-handler";
```

## `PermissionStatus`

What an engine reports, and what `check()` and `request()` resolve with.

| Value | Meaning |
|-------|---------|
| `"granted"` | Full access. |
| `"limited"` | Access to the photos or contacts that the user selected: photos on iOS 14 and later, contacts on iOS 18 and later, and with Expo modules also photos on Android 14 and later. |
| `"denied"` | No access, and the system dialog can still be shown. This is also the status before the first request. On Android, a check with `react-native-permissions` gives this answer even when the dialog no longer appears. |
| `"blocked"` | No access, and the dialog no longer appears. Only Settings can change it. |
| `"unavailable"` | The device does not have the feature, or no installed module handles the permission. When iOS restricts a permission, for example through Screen Time, `react-native-permissions` reports `unavailable`, and Expo modules report `blocked`. |

## `PermissionFlowState`

Where the flow of one permission is.

| State | Meaning |
|-------|---------|
| `"idle"` | Nothing has happened yet, a check failed, or `reset()` was called. |
| `"checking"` | The status is being read. |
| `"prePrompt"` | The dialog can be shown. Explain why you ask. |
| `"requesting"` | The system dialog is open, or waits for another one to close. |
| `"granted"` | Full access. |
| `"limited"` | Access to a selection. |
| `"denied"` | The user dismissed a prompt, or refused in the dialog and can be asked again. |
| `"blocked"` | The user has just refused, and the dialog does not appear again. Show no prompt now. |
| `"blockedPrompt"` | Only Settings can help. Offer to open it. |
| `"openingSettings"` | The user is in Settings. |
| `"recheckingAfterSettings"` | The user has returned, and the status is being read. |
| `"unavailable"` | The feature cannot be used. |

## `PermissionFlowEvent`

What moves the flow from one state to the next. The hooks send these events for you. To build your
own hook on the same rules, use the pure function `transition(state, event)`:

```ts
import { transition } from "react-native-permission-handler";

transition("checking", { type: "CHECK_RESULT", status: "denied" }); // "prePrompt"
transition("prePrompt", { type: "REQUEST" }); // "requesting"
transition("requesting", { type: "REQUEST_RESULT", status: "blocked" }); // "blockedPrompt"
transition("blockedPrompt", { type: "OPEN_SETTINGS" }); // "openingSettings"
```

| Event | Meaning |
|-------|---------|
| `CHECK` | Start to read the status. |
| `CHECK_RESULT` with `status` | The status was read. |
| `REQUEST` | Open the dialog, from any state except `granted`, `limited`, and `unavailable`. |
| `PRE_PROMPT_CONFIRM` | Open the dialog from the pre-prompt. |
| `PRE_PROMPT_DISMISS` | The pre-prompt was dismissed. |
| `REQUEST_RESULT` with `status` and optional `justDenied` | The dialog was answered. `justDenied: true` leads a `blocked` answer to the state `blocked` instead of `blockedPrompt`. |
| `OPEN_SETTINGS` | Settings opens from the blocked prompt. |
| `SETTINGS_RETURN` | The user returned from Settings. |
| `RECHECK_RESULT` with `status` | The status was read after the return. |
| `BLOCKED_PROMPT_DISMISS` | The blocked prompt was dismissed. |
| `SYNC` with `status` and optional `justDenied` | The status is known from elsewhere, such as another component. No prompt opens. `justDenied: true` reports a refusal: it also closes an open prompt, and replaces `denied` or `blocked`. While the dialog is open, only access changes the state. |
| `REFRESH` | Ask again from a state that has an answer. |
| `RESET` | Return to `idle`, from any state. |

An event that does not fit the current state leaves the state as it is.

## `PermissionMetadata`

Facts that an engine knows beyond the status. The hook returns them as `metadata`. The object is
always there, and empty when the engine has nothing to report.

| Field | Meaning |
|-------|---------|
| `locationAccuracy` | `"full"` or `"reduced"`, with `expo-location` only: on iOS from Expo SDK 55, and on Android. See [precise or approximate location](../recipes/location-accuracy.md). |

## `Permissions` constants

The `/rnp` and `/expo` entry points both export `Permissions`. Import it from the one that matches
your backend.

| Constant | `/rnp` on iOS | `/rnp` on Android | `/expo` |
|----------|---------------|-------------------|---------|
| `CAMERA` | `CAMERA` | `CAMERA` | `camera` |
| `MICROPHONE` | `MICROPHONE` | `RECORD_AUDIO` | `microphone` |
| `LOCATION_WHEN_IN_USE` | `LOCATION_WHEN_IN_USE` | `ACCESS_FINE_LOCATION` | `locationForeground` |
| `LOCATION_ALWAYS` | `LOCATION_ALWAYS` | `ACCESS_BACKGROUND_LOCATION` | `locationBackground` |
| `NOTIFICATIONS` | `notifications` | `notifications` | `notifications` |
| `PHOTO_LIBRARY` | `PHOTO_LIBRARY` | `READ_MEDIA_IMAGES` | `mediaLibrary` |
| `VIDEO_LIBRARY` | `PHOTO_LIBRARY` | `READ_MEDIA_VIDEO` | |
| `PHOTO_LIBRARY_ADD_ONLY` | `PHOTO_LIBRARY_ADD_ONLY` | `WRITE_EXTERNAL_STORAGE` | |
| `MEDIA_LIBRARY` (music) | `MEDIA_LIBRARY` | `READ_MEDIA_AUDIO` | |
| `CONTACTS` | `CONTACTS` | `READ_CONTACTS` | `contacts` |
| `CALENDARS` | `CALENDARS` | `READ_CALENDAR` | `calendar` |
| `CALENDARS_WRITE_ONLY` | `CALENDARS_WRITE_ONLY` | `WRITE_CALENDAR` | |
| `BLUETOOTH` | `BLUETOOTH` | `BLUETOOTH_CONNECT` | |
| `SPEECH_RECOGNITION` | `SPEECH_RECOGNITION` | `RECORD_AUDIO` | |
| `MOTION` | `MOTION` | `ACTIVITY_RECOGNITION` | `pedometer` |
| `IOS.APP_TRACKING_TRANSPARENCY` | `APP_TRACKING_TRANSPARENCY` | | `tracking` |
| `IOS.REMINDERS` | `REMINDERS` | | `reminders` |
| `IOS.FACE_ID`, `IOS.SIRI`, `IOS.STOREKIT` | the same name | | |

On Android 12 and earlier, `PHOTO_LIBRARY`, `VIDEO_LIBRARY`, and `MEDIA_LIBRARY` resolve to
`READ_EXTERNAL_STORAGE`.

`Permissions.ANDROID` from `/rnp` has the permissions that exist on Android only:
`ACCEPT_HANDOVER`, `ACCESS_COARSE_LOCATION`, `ACCESS_MEDIA_LOCATION`, `ADD_VOICEMAIL`,
`ANSWER_PHONE_CALLS`, `BLUETOOTH_ADVERTISE`, `BLUETOOTH_SCAN`, `BODY_SENSORS`,
`BODY_SENSORS_BACKGROUND`, `CALL_PHONE`, `GET_ACCOUNTS`, `NEARBY_WIFI_DEVICES`,
`PROCESS_OUTGOING_CALLS`, `READ_CALL_LOG`, `READ_EXTERNAL_STORAGE`, `READ_MEDIA_AUDIO`,
`READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_MEDIA_VISUAL_USER_SELECTED`, `READ_PHONE_NUMBERS`,
`READ_PHONE_STATE`, `READ_SMS`, `RECEIVE_MMS`, `RECEIVE_SMS`, `RECEIVE_WAP_PUSH`, `SEND_SMS`,
`USE_SIP`, `UWB_RANGING`, `WRITE_CALL_LOG`, `WRITE_CONTACTS`, `WRITE_EXTERNAL_STORAGE`.

### Permission bundles

Some features need several native permissions, and which ones depends on the platform.
`Permissions.BUNDLES` holds the lists to ask for, in the right order.

| Bundle | iOS | Android |
|--------|-----|---------|
| `BLUETOOTH` | `BLUETOOTH` | Android 12 and later: `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`. Earlier: `ACCESS_FINE_LOCATION`. |
| `LOCATION_BACKGROUND` | `LOCATION_WHEN_IN_USE` | Android 10 and later: `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`. Earlier: `ACCESS_FINE_LOCATION`. |
| `CALENDARS_WRITE_ONLY` | iOS 17 and later: `CALENDARS_WRITE_ONLY`. Earlier: `CALENDARS`. | `WRITE_CALENDAR` |

`/expo` has `LOCATION_BACKGROUND` only: `locationForeground`, `locationBackground`.

See the recipes for [Bluetooth pairing](../recipes/ble-device-pairing.md) and
[background location](../recipes/background-location.md).
