# Recipe: video call

**Problem.** A video call needs the camera and the microphone. A user who allows only one of them should
still be able to join.

**Solution.** Pass both names to `usePermission`. `request()` explains once, and asks for one after the
other. `statuses` tells which of them the call can use.

## What you'll use

- [`usePermission`](../api/use-permission.md#several-permissions) with a list
- [`expo-camera`](https://docs.expo.dev/versions/latest/sdk/camera/), or `react-native-permissions`

## Code

```tsx
import { useState } from "react";
import { Button, Text, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function CallSetup() {
  const [isInCall, setIsInCall] = useState(false);
  const permission = usePermission(["camera", "microphone"], {
    prePrompt: {
      title: "Join with video",
      message: "With camera and microphone, the others see and hear you.",
    },
  });
  const { camera, microphone } = permission.statuses;

  if (isInCall) {
    return (
      <Call
        sendsVideo={camera === "granted"}
        sendsSound={microphone === "granted"}
      />
    );
  }

  return (
    <View>
      <Text>{camera === "granted" ? "✓" : "○"} Camera</Text>
      <Text>{microphone === "granted" ? "✓" : "○"} Microphone</Text>
      <Button
        title="Join with video"
        onPress={async () => {
          await permission.request();
          setIsInCall(true);
        }}
      />
      <Button title="Just listen" onPress={() => setIsInCall(true)} />
      {permission.prompt}
    </View>
  );
}
```

`request()` stops at the first refusal. Here the call starts anyway, with what the user has allowed. If
your feature needs both, continue only when the result is `true`.

**Gotcha:** when the camera is `blocked`, `request()` offers Settings and does not ask for the
microphone. To ask for each one on its own, call `usePermission` twice, for example with a button for
the camera and one for the microphone in the call.

**Important:** ask for a list only when one feature needs all of it. Apple and Google want an app to ask
when the user needs the permission, not in a list at the first start. See
[permission requests and App Review](../guides/app-review.md).

## See also

- [Prompts](../guide/prompts.md)
- [Testing](../guide/testing.md)
