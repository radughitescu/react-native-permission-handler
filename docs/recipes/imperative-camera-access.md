# Recipe: camera access from a button

**Problem.** The user fills in a form, and one step needs the camera: a document scan, a profile
photo, a receipt. A `PermissionGate` around the form would remove the form, and everything typed
into it, while it asks for access.

**Solution.** Use `usePermissionHandler` and call `request()` from the button. The form stays
mounted, and only the blocked prompt, which offers Settings, is added when it is needed.

## What you'll use

- [`usePermissionHandler`](../api/use-permission-handler.md) with `autoCheck: false`
- `request()`, which opens the system dialog and resolves with the answer
- [`DefaultBlockedPrompt`](../api/permission-gate.md#defaultblockedprompt)

## Code

```tsx
import { useState } from "react";
import { Button, TextInput, View } from "react-native";
import { DefaultBlockedPrompt, usePermissionHandler } from "react-native-permission-handler";

export function IdentityStep() {
  const [name, setName] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const camera = usePermissionHandler({ permission: "camera", autoCheck: false });

  async function scan() {
    const status = await camera.request();
    if (status === "granted") setIsScanning(true);
  }

  if (isScanning && camera.isGranted) {
    return <DocumentScanner onDone={() => setIsScanning(false)} />;
  }

  return (
    <View>
      <TextInput value={name} onChangeText={setName} placeholder="Name on the document" />
      <Button title="Scan your document" onPress={scan} />
      <Button title="Upload a photo instead" onPress={uploadPhoto} />
      <DefaultBlockedPrompt
        visible={camera.state === "blockedPrompt"}
        title="Camera is off"
        message="You can turn on camera access in Settings."
        onOpenSettings={camera.openSettings}
        onDismiss={camera.dismissBlocked}
      />
    </View>
  );
}
```

## Why there is no pre-prompt

The button already says what the camera is for. Apple asks for permission requests in context, and
a tap on "Scan your document" is that context. Add a pre-prompt when the reason is not obvious
from the button: call `check()` instead of `request()`, and render
[`DefaultPrePrompt`](../api/permission-gate.md#defaultpreprompt) for the state `prePrompt`.

## What happens after a refusal

1. The user taps "Don't Allow". `request()` resolves with `"blocked"` on iOS, or `"denied"` on
   Android. Nothing else opens, and the form is still there.
2. The user taps the button again. Android shows the dialog once more. On iOS the dialog no longer
   appears, so the prompt offers to open Settings.
3. The user turns the camera on in Settings and returns. On Android, the hook reads the status again,
   and `isGranted` becomes `true`. iOS restarts the app, and the next tap finds the access.

**Gotcha:** because of that restart, save the form if its content must survive a visit to Settings.

**Important:** keep the other way to finish the step, such as the upload button. Apple asks for an
alternative for people who refuse. See [permission requests and App Review](../guides/app-review.md).

## See also

- [Voice notes](./voice-note-composer.md), the same pattern with a pre-prompt on iOS
- [`PermissionGate`](../api/permission-gate.md), when the whole screen needs the permission
