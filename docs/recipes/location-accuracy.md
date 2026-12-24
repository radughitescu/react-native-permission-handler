# Recipe: precise or approximate location

**Problem.** The user can give your app an approximate location instead of the precise one, on iOS 14
and later and on Android 12 and later. A pin on the map then looks exact, but it can be off by several
kilometers.

**Solution.** The status tells both apart: `granted` is the precise location, `limited` the approximate
one. Show the area instead of a pin, and offer a way to change it.

## What you'll use

- [`usePermission`](../api/use-permission.md) with `"location"`
- [`requestMore()`](../api/use-permission.md#what-it-returns-permission)
- [`expo-location`](https://docs.expo.dev/versions/latest/sdk/location/), or
  `react-native-permissions`

## Code

```tsx
import { Button, Text, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function DeliveryMap() {
  const location = usePermission("location", {
    prePrompt: {
      title: "Track your delivery",
      message: "Your location shows how far away the courier is.",
    },
  });

  if (location.status === "granted") return <CourierMap />;

  if (location.status === "limited") {
    return (
      <View>
        <AreaMap />
        <Text>
          The distance is approximate, because precise location is off.
        </Text>
        <Button
          title="Use the precise location"
          onPress={location.requestMore}
        />
      </View>
    );
  }

  return (
    <View>
      <Text>Your order is on its way.</Text>
      <Button
        title="Show the courier on a map"
        onPress={location.request}
      />
      {location.prompt}
    </View>
  );
}
```

On Android, `requestMore()` opens the dialog with the question for the precise location. On iOS, it
opens Settings, where the choice lasts. The map changes when the user returns.

iOS also has a dialog that gives the precise location for a short time. It needs a text of its own in
`Info.plist`. To use it, call
[`requestLocationAccuracy()`](https://github.com/zoontek/react-native-permissions#requestlocationaccuracy-ios-14)
of `react-native-permissions`, and `location.check()` after it.

If an approximate location is enough for your feature, treat both statuses the same, with
`location.isGranted`.

**Gotcha:** `expo-location` reports the accuracy on iOS from Expo SDK 55. With earlier versions, the
status is `granted` in both cases. With `react-native-permissions` on iOS, add `LocationAccuracy` to
`setup_permissions`.

## See also

- [Background location](./background-location.md)
- [`PermissionStatus`](../api/permissions.md#permissionstatus)
