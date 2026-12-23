# With and without this library

The same QR scanner twice: first with the permission hook of `expo-camera`, then with
`PermissionGate`. Both explain why the camera is needed, ask for it, and lead the user back through
Settings after a refusal.

## Without

```tsx
import { useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { AppState, Button, Linking, Modal, Platform, Text, View } from "react-native";

export function QRScannerScreen() {
  const [permission, request, check] = useCameraPermissions();
  const [prompt, setPrompt] = useState<"none" | "explain" | "settings">("none");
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

  const close = () => setPrompt("none");

  return (
    <View>
      <Button
        title="Scan a QR code"
        onPress={() => setPrompt(permission?.canAskAgain === false ? "settings" : "explain")}
      />
      <Modal visible={prompt === "explain"} transparent>
        <Text>Scan QR codes</Text>
        <Text>The camera is used to read QR codes.</Text>
        <Button
          title="Continue"
          onPress={() => {
            close();
            void request();
          }}
        />
        {Platform.OS === "android" && <Button title="Not Now" onPress={close} />}
      </Modal>
      <Modal visible={prompt === "settings"} transparent onRequestClose={close}>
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
import { useState } from "react";
import { Button } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function QRScannerScreen() {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) return <Button title="Scan a QR code" onPress={() => setIsOpen(true)} />;

  return (
    <PermissionGate
      permission="camera"
      prePrompt={{
        title: "Scan QR codes",
        message: "The camera is used to read QR codes.",
      }}
      blockedPrompt={{
        title: "Camera is off",
        message: "You can turn on camera access in Settings.",
      }}
      renderDenied={({ check }) => <Button title="Scan a QR code" onPress={check} />}
    >
      <QRScanner />
    </PermissionGate>
  );
}
```

## What the first version still lacks

- **A dialog closed without an answer.** Android reports it like a final refusal. The first version
  then sends the user to Settings, although the dialog can be shown again.
- **Two requests at once.** Android handles one permission request at a time. The library lets the
  second one wait for the first.
- **Several components with the same permission.** Each one keeps its own status, so a grant in one
  screen does not reach the others.
- **A request that never ends.** Some React Native versions can lose the answer on Android 16. See
  [requests that never end](./recipes/android-normalization.md#requests-that-never-end).
- **Limited photo and contacts access, precise or approximate location, and flows with several
  permissions.** See the [recipes](./recipes/).

## When you don't need this library

If your app asks for one permission, in one place, and the system dialog says enough, the hook of
your Expo module does the job. You also need no permission when a system screen does the work, for
example the photo picker of `expo-image-picker`.
