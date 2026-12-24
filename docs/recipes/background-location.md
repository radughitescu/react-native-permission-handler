# Recipe: background location

**Problem.** A running app draws the route on a map, and should keep recording while the screen is off.
That takes access to the location in the background, and both stores look closely at how you ask for it.

**Solution.** Ask in two steps, on both systems. The screen asks for the location when it opens. The
access in the background is a card on that screen, which the user can ignore.

## What you'll use

- [`PermissionGate`](../api/permission-gate.md) for `"location"`
- [`usePermission`](../api/use-permission.md) for `"backgroundLocation"`
- [`expo-location`](https://docs.expo.dev/versions/latest/sdk/location/), or
  `react-native-permissions` 5.5.3 or later

## Code

```tsx
import { Button, Text, View } from "react-native";
import {
  PermissionGate,
  usePermission,
} from "react-native-permission-handler";

export function RunScreen() {
  return (
    <PermissionGate
      permission="location"
      prePrompt={{
        title: "Your route",
        message: "Your location draws the route of your run.",
      }}
      fallback={({ request }) => (
        <Button title="Show my route" onPress={request} />
      )}
    >
      <RouteMap />
      <BackgroundCard />
    </PermissionGate>
  );
}

function BackgroundCard() {
  const background = usePermission("backgroundLocation");

  if (background.isGranted) {
    return <Text>Your run is recorded with the screen off.</Text>;
  }

  return (
    <View>
      <Text>
        This app collects location data to record your run even when the
        app is closed or not in use.
      </Text>
      <Button
        title="Record with the screen off"
        onPress={background.request}
      />
      {background.prompt}
    </View>
  );
}
```

`"backgroundLocation"` also works alone. `request()` then asks for the location first, and for the
access in the background after that.

Declare the access in the app config:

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
| Android 9 and earlier | The location dialog | Nothing, because access to the location includes the background |

**Gotcha:** after "Allow Once", iOS ignores the question for the background. `request()` then offers
Settings.

**Gotcha:** `expo-location` on iOS knows only until the next start of the app that the user has refused
the second step ([expo/expo#42084](https://github.com/expo/expo/issues/42084)). After a restart, the
first `request()` finds out that no dialog appears, and offers Settings.

**Important:** Google Play wants a disclosure in the app before the question. It has to say what the
location is used for, and that this happens "even when the app is closed or not in use", as on the card
above. You also declare the background location in the Play Console. Read
[Google's requirements](https://support.google.com/googleplay/android-developer/answer/9799150) before
you submit.

## See also

- [Precise or approximate location](./location-accuracy.md)
- [Permission requests and App Review](../guides/app-review.md)
