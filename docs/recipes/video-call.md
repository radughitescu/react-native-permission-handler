# Recipe: video call

**Problem.** A video call can use the camera and the microphone. A user who allows only one of them
should still be able to join.

**Solution.** Call `usePermission` once for each of them. Each one has its own explanation and its own
answer, so a refusal of the microphone does not skip the question for the camera.

## What you'll use

- [`usePermission`](../api/use-permission.md), once for each permission
- [`expo-camera`](https://docs.expo.dev/versions/latest/sdk/camera/), or `react-native-permissions`

## Code

```tsx
import { useState } from "react";
import { Button, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function CallSetup() {
  const [isInCall, setIsInCall] = useState(false);
  const microphone = usePermission("microphone", {
    prePrompt: {
      title: "Let the others hear you",
      message: "The call uses your microphone.",
    },
  });
  const camera = usePermission("camera", {
    prePrompt: {
      title: "Let the others see you",
      message: "The call uses your camera.",
    },
  });

  if (isInCall) {
    return (
      <Call
        sendsSound={microphone.isGranted}
        sendsVideo={camera.isGranted}
      />
    );
  }

  const join = async () => {
    await microphone.request();
    await camera.request();
    setIsInCall(true);
  };

  return (
    <View>
      <Button title="Join with video" onPress={join} />
      <Button title="Just listen" onPress={() => setIsInCall(true)} />
      {microphone.prompt}
      {camera.prompt}
    </View>
  );
}
```

The call starts after both answers, with what the user has allowed. If it makes no sense without sound,
stop after a refusal: `if (!(await microphone.request())) return;`.

## When the feature needs both

To record a video with sound, pass a list. `request()` explains once, and stops at the first refusal:

```tsx
import { usePermission } from "react-native-permission-handler";

const recording = usePermission(["camera", "microphone"], {
  prePrompt: {
    title: "Record a video",
    message: "It takes your camera and your microphone.",
  },
});
```

**Important:** ask for a list only when one feature needs all of it. Apple and Google want an app to ask
when the user needs the permission, not in a list at the first start. See
[permission requests and App Review](../guides/app-review.md).

**Gotcha:** many SDKs for calls need one more permission for a Bluetooth headset on Android 12 and later.
Ask for `"android.permission.BLUETOOTH_CONNECT"` there. `"bluetooth"` is for apps that look for new
devices, and asks for more.

## See also

- [Several permissions](../api/use-permission.md#several-permissions)
- [Prompts](../guide/prompts.md)
- [Testing](../guide/testing.md)
