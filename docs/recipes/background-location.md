# Recipe: background location

**Problem.** A running app draws the route on a map, and should keep recording while the screen is
off. That takes access to the location in the background, and both stores look closely at how you ask
for it.

**Solution.** Ask in two steps, on both systems. The screen asks for location when it opens.
Background access is a card on that screen, which the user can ignore.

## What you'll use

- [`PermissionGate`](../api/permission-gate.md), one inside the other
- `renderPrePrompt` and `renderBlockedPrompt`, to show the second step as a card
- [`expo-location`](https://docs.expo.dev/versions/latest/sdk/location/)

## Code

```tsx
import { Button, Text, View } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function RunScreen() {
  return (
    <PermissionGate
      permission="locationForeground"
      prePrompt={{
        title: "Your route",
        message: "Your location draws the route of your run.",
      }}
      blockedPrompt={{
        title: "Location is off",
        message: "You can turn on location access in Settings.",
      }}
    >
      <RouteMap />
      <BackgroundCard />
    </PermissionGate>
  );
}

function BackgroundCard() {
  return (
    <PermissionGate
      permission="locationBackground"
      prePrompt={{
        title: "Record with the screen off",
        message:
          "The app collects location data to record your run, even when the app is closed or not in use.",
      }}
      blockedPrompt={{
        title: "Recording stops when the screen is off",
        message: 'You can change location access to "Always" or "All the time" in Settings.',
      }}
      renderPrePrompt={({ config, onConfirm }) => (
        <View>
          <Text>{config.title}</Text>
          <Text>{config.message}</Text>
          <Button title="Continue" onPress={onConfirm} />
        </View>
      )}
      renderBlockedPrompt={({ config, onOpenSettings }) => (
        <View>
          <Text>{config.title}</Text>
          <Text>{config.message}</Text>
          <Button title="Open Settings" onPress={onOpenSettings} />
        </View>
      )}
    >
      <Text>Your run is recorded with the screen off.</Text>
    </PermissionGate>
  );
}
```

Background access has to be declared in the app config:

```json
{
  "plugins": [
    [
      "expo-location",
      {
        "locationWhenInUsePermission": "Your location draws the route of your run.",
        "locationAlwaysAndWhenInUsePermission": "Your location records your run when the screen is off.",
        "isIosBackgroundLocationEnabled": true,
        "isAndroidBackgroundLocationEnabled": true
      }
    ]
  ]
}
```

## What the user sees

| | First step | Second step |
|---|------------|-------------|
| iOS | The dialog with "Allow Once" and "Allow While Using App" | A dialog with "Keep Only While Using" and "Change to Always Allow" |
| Android 11 and later | The location dialog | A settings page with "Allow all the time" |
| Android 10 | The location dialog | A dialog with "Allow all the time" |
| Android 9 and earlier | The location dialog | Nothing, because location access includes the background |

**Gotcha:** after "Allow Once", iOS ignores the request for background access. Nothing appears, and
the card goes away until the screen opens again.

**Important:** Google Play wants a disclosure in the app before the request. It has to say what the
location is used for, and that this happens "even when the app is closed or not in use". You also
declare background location in the Play Console. Read
[Google's requirements](https://support.google.com/googleplay/android-developer/answer/9799150)
before you submit.

## With `react-native-permissions`

Use `Permissions.LOCATION_WHEN_IN_USE` and `Permissions.LOCATION_ALWAYS` from
`react-native-permission-handler/rnp` as names. On iOS, the second step needs
`react-native-permissions` 5.5.3 or later. On Android 9 and earlier, `LOCATION_ALWAYS` is
`unavailable`, so leave the second step out there.

`Permissions.BUNDLES.LOCATION_BACKGROUND` is the list for
[`useMultiplePermissions`](../api/use-multiple-permissions.md), when you want to ask for both in one
go. The list from `/rnp` holds the first step only on iOS, and on Android 9 and earlier.

## See also

- [Background location after a restart](./stale-permission-state.md)
- [Precise or approximate location](./location-accuracy.md)
- [Permission requests and App Review](../guides/app-review.md)
