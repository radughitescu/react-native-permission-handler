# Recipe: permission changes outside the app

**Problem.** The user leaves your app, turns notifications on or off in the system settings, and
comes back. Your screen still shows the old status.

**Solution.** Set `recheckOnForeground: true`. The hook then reads the status again each time the
user returns to the app.

## What you'll use

- [`usePermissionHandler`](../api/use-permission-handler.md) with `recheckOnForeground`. The
  [gate](../api/permission-gate.md) has the same option.

## Code

```tsx
import { Button, Text, View } from "react-native";
import { usePermissionHandler } from "react-native-permission-handler";

export function ReminderSettings() {
  const notifications = usePermissionHandler({
    permission: "notifications",
    recheckOnForeground: true,
  });

  if (notifications.isGranted) return <Text>Reminders are on.</Text>;

  if (notifications.isBlocked) {
    return (
      <View>
        <Text>Reminders need notifications, which are off for this app.</Text>
        <Button title="Open Settings" onPress={notifications.openSettings} />
      </View>
    );
  }

  return <Button title="Turn on reminders" onPress={notifications.request} />;
}
```

## What happens on return

| The new status | Effect |
|----------------|--------|
| Same as before | Nothing. The state stays, and no callback runs. |
| Access is new | The state becomes `granted` or `limited`, and `onGrant` runs. |
| Access is gone | The state becomes `prePrompt` or `blockedPrompt`. |

The state does not change while the status is being read, so the screen does not flicker. The check
opens no prompt that the user has closed: from `denied` and `blocked`, only new access changes the
state.

[`metadata`](../api/types.md#permissionmetadata) is read again as well, for example after a switch
from precise to approximate location.

## When you need it

- **Notifications and location on iOS.** The app keeps running while the user changes them.
- **Permissions that are given in Settings on Android.** The app keeps running, too.

In other cases the system ends the app: Android does so when the user takes a permission away, and
iOS when the user changes camera access. The app then starts again, and the check on mount finds the
new status.

One component with the option is enough for each permission. The others
[follow it](../api/use-permission-handler.md#several-components-one-permission), and only this one
opens a prompt when access is gone.

You don't need the option for `openSettings()`. The hook always checks when the user returns from
there, and calls `onSettingsReturn`.

## See also

- [The status of background location after a restart](./stale-permission-state.md)
- [Callbacks](../api/use-permission-handler.md#callbacks)
