# Recipe: notifications

**Problem.** At the first start of an app, nobody knows yet why its notifications are useful. iOS asks
only once, so a refusal at that moment lasts.

**Solution.** Ask when the user does something that a notification helps with, such as an order. In the
settings of your app, show a switch that also works after a refusal.

## What you'll use

- [`usePermission`](../api/use-permission.md) with `"notifications"`
- [`expo-notifications`](https://docs.expo.dev/versions/latest/sdk/notifications/), or
  `react-native-permissions`

## Code

Ask after the order. The explanation says what the user gets:

```tsx
import { Button, Text, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function OrderPlaced({
  registerDevice,
}: { registerDevice: () => Promise<void> }) {
  const notifications = usePermission("notifications", {
    prePrompt: {
      title: "Know when your order arrives",
      message: "You get a message when the courier is on the way.",
    },
  });

  return (
    <View>
      <Text>Thank you! Your order is on its way.</Text>
      {notifications.status === "denied" && (
        <Button
          title="Keep me posted"
          onPress={async () => {
            if (await notifications.request()) await registerDevice();
          }}
        />
      )}
      {notifications.prompt}
    </View>
  );
}
```

The switch in the settings of your app shows the status, and leads the user to the right place:

```tsx
import { Switch, Text, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function NotificationSwitch() {
  const { isGranted, openSettings, prompt, request } =
    usePermission("notifications");

  return (
    <View>
      <Text>Delivery updates</Text>
      <Switch
        value={isGranted}
        onValueChange={(on) => void (on ? request() : openSettings())}
      />
      {prompt}
    </View>
  );
}
```

- **On:** `request()` opens the dialog. After an earlier refusal, it offers Settings instead.
- **Off:** an app cannot take its own permission away, so the switch opens Settings.

The switch moves by itself when the user returns, because the status is read again.

**Gotcha:** the permission alone does not send anything. After `granted`, register the device with your
push service, such as `getExpoPushTokenAsync()` of `expo-notifications`.

**Gotcha:** before Android 13, no dialog exists. The status is `granted` until the user turns
notifications off in Settings.

## See also

- [Prompts](../guide/prompts.md#without-prompts)
- [Permission requests and App Review](../guides/app-review.md)
