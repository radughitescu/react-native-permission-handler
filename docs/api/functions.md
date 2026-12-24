# `checkPermission` and `requestPermission`

Both work outside of components, for example in a store, a service, or the setup of the app. They share
their status with [`usePermission`](./use-permission.md) and [`PermissionGate`](./permission-gate.md), so
each screen knows about their result at once.

## `checkPermission`

Reads the status of a permission, and opens nothing. For a list, it resolves with the status that stands
in the way the most.

```ts
import { checkPermission } from "react-native-permission-handler";

export async function loadContacts() {
  const status = await checkPermission("contacts");
  return status === "granted" || status === "limited" ? readContacts() : [];
}
```

## `requestPermission`

Opens the system dialog, and resolves with `true` when there is access. For a list, it asks for one
permission after the other. It never shows a pre-prompt or a blocked prompt, because it has no place
on the screen. When no dialog can appear any more, it resolves with `false`.

```ts
import { requestPermission } from "react-native-permission-handler";

export async function startAds() {
  await requestPermission("tracking");
  initializeAds();
}
```

Neither function rejects. When a permission package fails, a development build logs the error.
