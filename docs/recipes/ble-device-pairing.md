# Recipe: Bluetooth device pairing

**Problem.** Pairing a Bluetooth device takes different permissions on every platform. Android 12 and
later want two, older Android versions want the location, and iOS has one of its own.

**Solution.** Ask for `"bluetooth"`. The library asks for what the device needs, with one dialog.

| System | What `"bluetooth"` asks for |
|--------|-----------------------------|
| iOS | Bluetooth |
| Android 12 and later | `BLUETOOTH_SCAN` and `BLUETOOTH_CONNECT`, in one dialog for "nearby devices" |
| Android 11 and earlier | `ACCESS_FINE_LOCATION` |

## What you'll use

- [`usePermission`](../api/use-permission.md) with `"bluetooth"`
- [`react-native-permissions`](https://github.com/zoontek/react-native-permissions) on iOS, because no
  Expo package asks for Bluetooth. Android needs no package.

## Code

```tsx
import { useState } from "react";
import { Button, Text, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function PairingScreen() {
  const [isScanning, setIsScanning] = useState(false);
  const bluetooth = usePermission("bluetooth", {
    prePrompt: {
      title: "Find your headphones",
      message: "The app looks for headphones near you to connect to them.",
    },
  });

  if (isScanning && bluetooth.isGranted) return <DeviceList />;

  return (
    <View>
      <Text>
        Switch your headphones on, and hold them close to the phone.
      </Text>
      <Button
        title="Find my headphones"
        onPress={async () => setIsScanning(await bluetooth.request())}
      />
      {bluetooth.prompt}
    </View>
  );
}
```

## Entries for Android and iOS

```xml
<uses-permission android:name="android.permission.BLUETOOTH_SCAN"
  android:usesPermissionFlags="neverForLocation" />
<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
<uses-permission android:name="android.permission.BLUETOOTH"
  android:maxSdkVersion="30" />
<uses-permission android:name="android.permission.BLUETOOTH_ADMIN"
  android:maxSdkVersion="30" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"
  android:maxSdkVersion="30" />
```

`neverForLocation` says that your app does not learn the location of the user from the scan. Leave it
out if it does, and leave out `maxSdkVersion` for the location then.

On iOS, add `NSBluetoothAlwaysUsageDescription` to `Info.plist`, and `Bluetooth` to
`setup_permissions` in the `Podfile`. In an Expo app, the config plugin of your Bluetooth library adds
the entries and the usage text in most cases. `Bluetooth` belongs into `iosPermissions` of the plugin of
`react-native-permissions` there.

**Gotcha:** the permission does not say whether Bluetooth is switched on. Your Bluetooth library reports
that. On Android 11 and earlier, a scan also finds nothing while the location is switched off.

## See also

- [Android permissions behind the names](../api/permissions.md#android-permissions-behind-the-names)
- [Background location](./background-location.md)
