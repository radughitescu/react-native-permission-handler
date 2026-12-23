# Recipe: limited contacts access

**Problem.** On iOS 18 and later, the user can share single contacts with your app instead of the
whole address book. The friend that the user looks for may not be among them.

**Solution.** Show the shared contacts, and next to them a button that opens the system picker.
`requestFullAccess()` does that, and the user can add contacts without a visit to Settings.

## What you'll use

- [`PermissionGate`](../api/permission-gate.md) with `renderLimited`
- [`requestFullAccess()`](../api/use-permission-handler.md#actions)
- [`expo-contacts`](https://docs.expo.dev/versions/latest/sdk/contacts/), or
  `react-native-permissions` 5.6.0 or later

## Code

```tsx
import { useState } from "react";
import { Button, View } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function InviteScreen() {
  const [version, setVersion] = useState(0);

  return (
    <PermissionGate
      permission="contacts"
      prePrompt={{
        title: "Invite friends",
        message: "Choose friends from your contacts.",
      }}
      blockedPrompt={{
        title: "Contacts are off",
        message: "You can turn on access to contacts in Settings.",
      }}
      renderLimited={(contacts) => (
        <View>
          <ContactList key={version} />
          <Button
            title="Select more contacts"
            onPress={async () => {
              await contacts.requestFullAccess();
              setVersion((current) => current + 1);
            }}
          />
        </View>
      )}
    >
      <ContactList />
    </PermissionGate>
  );
}
```

`requestFullAccess()` resolves when the user closes the picker. The status is `limited` before and
after, so load the list again yourself, as `key={version}` does here.

With `react-native-permissions`, use `Permissions.CONTACTS` from `/rnp` as the name. The rest stays
the same.

## When it applies

On iOS 17 and earlier and on Android, access to contacts is all or nothing. The status is never
`limited` there, and `renderLimited` does not run.

**Important:** the picker changes the selection only. The user can allow all contacts in Settings.

**Gotcha:** iOS closes the picker together with a modal that is on its way out. Open it from a button
on the screen, as above, or from [`LimitedUpgradePrompt`](./limited-photo-upgrade.md#with-a-prompt-instead-of-a-button).

## See also

- [Limited photo access](./limited-photo-upgrade.md)
- [Limited access by engine](../api/engines.md#limited-access)
