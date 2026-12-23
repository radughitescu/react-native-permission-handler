# Recipe: precise or approximate location

**Problem.** The user can give your app an approximate location instead of the precise one, on iOS 14
and later and on Android 12 and later. The permission is `granted` in both cases. A pin on the map
then looks exact, but it can be off by several kilometers.

**Solution.** Read `metadata.locationAccuracy`. When it is `"reduced"`, show the area instead of a
pin, and offer the way to Settings.

## What you'll use

- [`usePermissionHandler`](../api/use-permission-handler.md) and its `metadata`
- [`expo-location`](https://docs.expo.dev/versions/latest/sdk/location/), on iOS from Expo SDK 55
- `recheckOnForeground`, to notice when the user changes the accuracy in Settings

## Code

```tsx
import { Button, Text, View } from "react-native";
import {
  DefaultBlockedPrompt,
  DefaultPrePrompt,
  usePermissionHandler,
} from "react-native-permission-handler";

export function DeliveryMap() {
  const location = usePermissionHandler({
    permission: "locationForeground",
    recheckOnForeground: true,
  });

  if (!location.isGranted) {
    return (
      <View>
        <Text>Your order is on its way.</Text>
        <DefaultPrePrompt
          visible={location.state === "prePrompt"}
          title="Track your delivery"
          message="Your location shows how far away the courier is."
          onConfirm={location.request}
          onCancel={location.dismiss}
        />
        <DefaultBlockedPrompt
          visible={location.state === "blockedPrompt"}
          title="Location is off"
          message="You can turn on location access in Settings."
          onOpenSettings={location.openSettings}
          onDismiss={location.dismissBlocked}
        />
      </View>
    );
  }

  if (location.metadata.locationAccuracy === "reduced") {
    return (
      <View>
        <AreaMap />
        <Text>The distance is approximate, because precise location is off.</Text>
        <Button title="Open Settings" onPress={location.openSettings} />
      </View>
    );
  }

  return <CourierMap />;
}
```

## When the value is missing

`locationAccuracy` is `undefined` before the first answer, with older versions of `expo-location`,
and with `react-native-permissions`. Compare with `"reduced"`, as above, so that a missing value
counts as precise.

## With `react-native-permissions` on Android

`Permissions.LOCATION_WHEN_IN_USE` is the precise permission on Android. A user who chooses
"Approximate" refuses it, and the state becomes `blocked`. A later request can still offer the precise
location. Some releases of Android 12 ignore a request for the precise permission alone. If an
approximate location is good enough for your feature, ask for that one instead:

```ts
import { Platform } from "react-native";
import { Permissions } from "react-native-permission-handler/rnp";

const permission = Platform.select({
  android: Permissions.ANDROID.ACCESS_COARSE_LOCATION,
  default: Permissions.LOCATION_WHEN_IN_USE,
});
```

## See also

- [Background location](./background-location.md)
- [Permission changes outside the app](./recheck-on-foreground.md)
- [`PermissionMetadata`](../api/types.md#permissionmetadata)
