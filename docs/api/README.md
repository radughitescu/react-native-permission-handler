# API Reference

The library has one hook, one component, and three functions. If you are new to it, start with
[Getting Started](../guide/getting-started.md).

| Export | What it does |
|--------|--------------|
| [`usePermission`](./use-permission.md) | Returns the status of a permission, and `request()`, which leads the user to it. |
| [`PermissionGate`](./permission-gate.md) | Shows its children only with access, and a fallback without it. |
| [`configurePermissions`](./configure-permissions.md) | Sets texts, colors, and the look of the prompts for the whole app, and reports events. |
| [`checkPermission`](./functions.md#checkpermission) | Reads a status outside of components. |
| [`requestPermission`](./functions.md#requestpermission) | Opens the system dialog outside of components. |
| [`mockPermissions`](../guide/testing.md) | Replaces the system in tests. From `react-native-permission-handler/testing`. |

All of them take the same [names](./permissions.md): `"camera"`, `"photos"`, `"notifications"`, and so
on. For complete screens, see the [recipes](../recipes/).
