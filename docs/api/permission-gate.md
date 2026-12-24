# `PermissionGate`

Shows its children only with access. Without it, the gate asks for the permission and shows the
fallback. Use it when a whole screen or section depends on a permission. For a button, use
[`usePermission`](./use-permission.md).

```tsx
import { Button, View } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function ScannerScreen() {
  return (
    <PermissionGate
      permission="camera"
      prePrompt={{
        title: "Scan your ticket",
        message: "The camera reads the code on your ticket.",
      }}
      fallback={({ request }) => (
        <View>
          <EnterCodeByHand />
          <Button title="Use the camera" onPress={request} />
        </View>
      )}
    >
      <Scanner />
    </PermissionGate>
  );
}
```

The gate asks once, when it appears. After a refusal it shows the fallback and opens nothing else. The
button in the fallback asks again.

## Props: `PermissionGateProps`

| Prop | Type | Description |
|------|------|-------------|
| `permission` | [name](./permissions.md), own permission, or a list | What the children need. For a list, the gate opens when each permission is granted. |
| `fallback` | `ReactNode` or `(permission) => ReactNode` | What to show without access. A function receives the [result of `usePermission`](./use-permission.md#what-it-returns-permission). Pass `null` to show nothing. |
| `children` | `ReactNode` or `(permission) => ReactNode` | What to show with access. A function receives the [result of `usePermission`](./use-permission.md#what-it-returns-permission), for example to offer more photos for `limited` access. |
| `requestOnMount` | `boolean` | Whether the gate asks by itself when it appears. Default: `true`. With `false`, a button in the fallback has to call `request()`. |

`prePrompt` and `blockedPrompt` work as in [`usePermission`](./use-permission.md#options-permissionoptions).

While the status is `unknown`, the gate shows neither its children nor the fallback, so that the
fallback does not flash on the screen.

## With limited access

`limited` counts as access. Pass a function as `children` to tell it apart:

```tsx
import { Button } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function PhotosScreen() {
  return (
    <PermissionGate permission="photos" fallback={<PhotosAreOff />}>
      {({ status, requestMore }) => (
        <>
          <PhotoGrid />
          {status === "limited" && (
            <Button title="Select more photos" onPress={requestMore} />
          )}
        </>
      )}
    </PermissionGate>
  );
}
```

See [limited photo access](../recipes/limited-photo-upgrade.md) for the complete screen.

## See also

- [Prompts](../guide/prompts.md): texts, translations, colors, your own look
- [Permission requests and App Review](../guides/app-review.md)
