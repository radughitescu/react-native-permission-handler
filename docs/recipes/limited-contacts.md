# Recipe: limited contacts access

**Problem.** On iOS 18 and later, the user can share single contacts with your app instead of the whole
address book. The friend that the user looks for may not be among them.

**Solution.** Show the shared contacts, and next to them a button that calls `requestMore()`. It opens
the picker of the system, in which the user adds contacts without a visit to Settings.

## What you'll use

- [`PermissionGate`](../api/permission-gate.md) with a function as `children`
- [`requestMore()`](../api/use-permission.md#what-it-returns-permission)
- [`expo-contacts`](https://docs.expo.dev/versions/latest/sdk/contacts/), or
  `react-native-permissions` 5.6.0 or later

## Code

```tsx
import { useState } from "react";
import { Button } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function InviteScreen() {
  const [version, setVersion] = useState(0);

  return (
    <PermissionGate permission="contacts" fallback={<EnterEmailAddress />}>
      {({ status, requestMore }) => (
        <>
          <ContactList key={version} />
          {status === "limited" && (
            <Button
              title="Select more contacts"
              onPress={async () => {
                await requestMore();
                setVersion((current) => current + 1);
              }}
            />
          )}
        </>
      )}
    </PermissionGate>
  );
}
```

`requestMore()` resolves when the user closes the picker. The status is `limited` before and after, so
load the list again yourself, as `key={version}` does here.

On iOS 17 and earlier and on Android, access to contacts is all or nothing. The status is never
`limited` there.

**Important:** the picker only changes the selection. The user can allow all contacts in Settings.

## See also

- [Limited photo access](./limited-photo-upgrade.md)
- [`PermissionStatus`](../api/permissions.md#permissionstatus)
