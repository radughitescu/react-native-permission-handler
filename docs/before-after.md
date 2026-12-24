# With and without this library

The same QR scanner twice: first with the permission hook of `expo-camera`, then with `usePermission`.
Both explain why the camera is needed, ask for it, and lead the user through Settings after a refusal.

## Without

```tsx
import { useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import {
  AppState,
  Button,
  Linking,
  Modal,
  Platform,
  Text,
  View,
} from "react-native";

export function QRScannerScreen() {
  const [permission, request, check] = useCameraPermissions();
  const [open, setOpen] = useState<"reason" | "settings" | null>(null);
  const isInSettings = useRef(false);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active" || !isInSettings.current) return;
      isInSettings.current = false;
      void check();
    });
    return () => subscription.remove();
  }, [check]);

  if (permission?.granted) return <QRScanner />;

  const isBlocked = permission?.canAskAgain === false;
  const close = () => setOpen(null);

  return (
    <View>
      <Button
        title="Scan a QR code"
        onPress={() => setOpen(isBlocked ? "settings" : "reason")}
      />
      <Modal visible={open === "reason"} transparent>
        <Text>Scan QR codes</Text>
        <Text>The app uses the camera to read QR codes.</Text>
        <Button
          title="Continue"
          onPress={() => {
            close();
            void request();
          }}
        />
        {Platform.OS === "android" && (
          <Button title="Not Now" onPress={close} />
        )}
      </Modal>
      <Modal
        visible={open === "settings"}
        transparent
        onRequestClose={close}
      >
        <Text>Camera is off</Text>
        <Text>You can turn on camera access in Settings.</Text>
        <Button
          title="Open Settings"
          onPress={() => {
            close();
            isInSettings.current = true;
            void Linking.openSettings();
          }}
        />
        <Button title="Not Now" onPress={close} />
      </Modal>
    </View>
  );
}
```

## With

```tsx
import { Button, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function QRScannerScreen() {
  const camera = usePermission("camera", {
    prePrompt: {
      title: "Scan QR codes",
      message: "The app uses the camera to read QR codes.",
    },
  });

  if (camera.isGranted) return <QRScanner />;

  return (
    <View>
      <Button title="Scan a QR code" onPress={camera.request} />
      {camera.prompt}
    </View>
  );
}
```

## What the first version still lacks

- **A dialog closed without an answer.** Android reports it like a final refusal. The first version
  then sends the user to Settings, although the dialog can be shown again.
- **Several components with the same permission.** Each one keeps its own status, so a grant in one
  screen does not reach the others.
- **A request that never ends.** Some React Native versions can
  [lose the answer on Android 16](./guide/how-it-works.md#differences-between-the-systems).
- **Prompts that fit the device.** Dark mode, landscape, large text, screen readers, and a text for
  Settings that matches the system.
- **Limited photo and contacts access, precise or approximate location, and several permissions in one
  flow.** See the [recipes](./recipes/).

## When you don't need this library

If your app asks for one permission, in one place, and the system dialog says enough, the hook of your
Expo module does the job. You also need no permission when a system screen does the work, for example the
photo picker of `expo-image-picker`.
