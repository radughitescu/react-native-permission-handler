# API Reference

One page per part of the public API, with types, behavior, and examples. If you are new to the
library, start with [Getting Started](../guide/getting-started.md).

| Import from | What it exports |
|-------------|-----------------|
| `react-native-permission-handler` | [`usePermissionHandler`](./use-permission-handler.md), [`useMultiplePermissions`](./use-multiple-permissions.md), [`PermissionGate`](./permission-gate.md), [`DefaultPrePrompt`, `DefaultBlockedPrompt`, `LimitedUpgradePrompt`](./permission-gate.md#default-prompts), [`setDefaultEngine`](./engines.md#which-engine-is-used), [`transition`](./types.md#permissionflowevent), [types](./types.md) |
| `react-native-permission-handler/expo` | [`createExpoEngine`, `Permissions`](./engines.md#expo-modules) |
| `react-native-permission-handler/rnp` | [`createRNPEngine`, `Permissions`](./engines.md#react-native-permissions) |
| `react-native-permission-handler/testing` | [`createTestingEngine`](./engines.md#testing-engine) |
| `react-native-permission-handler/noop` | [`createNoopEngine`](./engines.md#no-op-engine) |

For complete screens, see the [recipes](../recipes/).
