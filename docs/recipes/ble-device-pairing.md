# Recipe: Bluetooth device pairing

**Problem.** Pairing a Bluetooth device takes different permissions on every platform. Android 12
and later want two, older Android versions want location, and iOS has one of its own.

**Solution.** `Permissions.BUNDLES.BLUETOOTH` holds the right names for the device that the app runs
on. Ask for the first, then for the second.

| Platform | `Permissions.BUNDLES.BLUETOOTH` |
|----------|---------------------------------|
| iOS | `ios.permission.BLUETOOTH` |
| Android 12 and later | `android.permission.BLUETOOTH_SCAN`, `android.permission.BLUETOOTH_CONNECT` |
| Android 11 and earlier | `android.permission.ACCESS_FINE_LOCATION` |

## What you'll use

- [`react-native-permissions`](https://github.com/zoontek/react-native-permissions), because the
  Expo SDK has no Bluetooth module
- [`Permissions.BUNDLES.BLUETOOTH`](../api/types.md#permission-bundles)
- [`usePermissionHandler`](../api/use-permission-handler.md), once per permission
- [`DefaultBlockedPrompt`](../api/permission-gate.md#defaultblockedprompt)

## Code

```tsx
import { useState } from "react";
import { Button, Text, View } from "react-native";
import { DefaultBlockedPrompt, usePermissionHandler } from "react-native-permission-handler";
import { Permissions } from "react-native-permission-handler/rnp";

const [scanning, connecting = scanning] = Permissions.BUNDLES.BLUETOOTH;

export function PairingScreen() {
  const [isScanning, setIsScanning] = useState(false);
  const scan = usePermissionHandler({ permission: scanning, autoCheck: false });
  const connect = usePermissionHandler({ permission: connecting, autoCheck: false });

  async function findDevice() {
    if ((await scan.request()) !== "granted") return;
    if ((await connect.request()) !== "granted") return;
    setIsScanning(true);
  }

  if (isScanning) return <DeviceList />;

  return (
    <View>
      <Text>Switch your device on, and hold it close to the phone.</Text>
      <Button title="Find my device" onPress={findDevice} />
      <DefaultBlockedPrompt
        visible={scan.state === "blockedPrompt"}
        title="Your device can't be found"
        message="You can turn on access to nearby devices in Settings."
        onOpenSettings={scan.openSettings}
        onDismiss={scan.dismissBlocked}
      />
    </View>
  );
}
```

Android treats the two permissions as one group, "nearby devices". The user sees a single dialog,
and the second request is granted without one. On iOS and on older Android versions both hooks use
the same permission, so the second request returns at once.

The Bluetooth library that you use documents the entries for `AndroidManifest.xml` and
`Info.plist`.

## See also

- [Background location](./background-location.md)
- [Camera access from a button](./imperative-camera-access.md), for what happens after a refusal
