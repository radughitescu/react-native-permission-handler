# Recipe: several permissions in one flow

**Problem.** Your app can't do its job without several permissions, for example a video call without
camera and microphone. You want one flow that asks for them in order, shows the progress, and
continues where the user stopped.

**Solution.** `useMultiplePermissions` with the strategy `"sequential"`. It checks every permission,
asks for the missing ones, and stops when the user says no.

Use this for permissions that belong to one feature. Apple and Google both ask apps to request a
permission when the user needs it, not in a list at the first start. See
[permission requests and App Review](../guides/app-review.md).

## What you'll use

- [`useMultiplePermissions`](../api/use-multiple-permissions.md)
- [`DefaultPrePrompt` and `DefaultBlockedPrompt`](../api/permission-gate.md#default-prompts)

## Code

```tsx
import { Button, Text, View } from "react-native";
import {
  DefaultBlockedPrompt,
  DefaultPrePrompt,
  useMultiplePermissions,
} from "react-native-permission-handler";

const steps = [
  {
    permission: "camera",
    label: "Camera",
    prePrompt: {
      title: "Your video",
      message: "The camera shows you to the others in the call.",
    },
    blockedPrompt: {
      title: "Camera is off",
      message: "You can turn on camera access in Settings.",
    },
  },
  {
    permission: "microphone",
    label: "Microphone",
    prePrompt: {
      title: "Your voice",
      message: "The microphone lets the others hear you.",
    },
    blockedPrompt: {
      title: "Microphone is off",
      message: "You can turn on microphone access in Settings.",
    },
  },
];

export function CallSetup({ onDone }: { onDone: () => void }) {
  const access = useMultiplePermissions({
    permissions: steps,
    strategy: "sequential",
    onAllGranted: onDone,
  });

  return (
    <View>
      {steps.map(({ permission, label }) => (
        <Text key={permission}>
          {access.statuses[permission] === "granted" ? "✓" : "○"} {label}
        </Text>
      ))}
      <Button title="Continue" onPress={access.request} />
      <Button title="Join without video and sound" onPress={onDone} />

      {steps.map(({ permission, prePrompt, blockedPrompt }) => {
        const handler = access.handlers[permission];
        if (!handler || permission !== access.activePermission) return null;
        return (
          <View key={permission}>
            <DefaultPrePrompt
              {...prePrompt}
              visible={handler.state === "prePrompt"}
              onConfirm={handler.request}
              onCancel={handler.dismiss}
            />
            <DefaultBlockedPrompt
              {...blockedPrompt}
              visible={handler.state === "blockedPrompt"}
              onOpenSettings={handler.openSettings}
              onDismiss={handler.dismissBlocked}
            />
          </View>
        );
      })}
    </View>
  );
}
```

## Continue after a stop

The flow stops when the user refuses, or closes a pre-prompt. "Continue" calls `request()` again: it
skips what is granted, and opens the prompt of the first permission that is missing. When only
Settings can help, that is the blocked prompt. On Android, the pre-prompt can open first.

`resume()` does the same without checking every permission first.

When the user has granted everything, `onAllGranted` runs, also when there was nothing left to ask.

**Gotcha:** the hook renders nothing. Show the prompts of `activePermission` only, as above. The
others can be in the state `prePrompt` as well, because the hook has already checked them.

**Important:** keep the second button. An app must stay usable for people who refuse, as far as its
features allow.

## With `react-native-permissions`

Constants such as `Permissions.CAMERA` have a different value on each platform. Give every entry an
`id`, and use it as the key:

```ts
import { Permissions } from "react-native-permission-handler/rnp";

const camera = {
  id: "camera",
  permission: Permissions.CAMERA,
  prePrompt: {
    title: "Your video",
    message: "The camera shows you to the others in the call.",
  },
  blockedPrompt: {
    title: "Camera is off",
    message: "You can turn on camera access in Settings.",
  },
};
```

`statuses`, `handlers`, and `activePermission` then use `"camera"` on both platforms.

## See also

- [Bluetooth pairing](./ble-device-pairing.md), where two permissions share one dialog
- [Testing](./testing-with-testing-engine.md)
