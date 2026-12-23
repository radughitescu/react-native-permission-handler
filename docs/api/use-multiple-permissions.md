# `useMultiplePermissions`

Asks for several permissions, one prompt at a time. Use it when a feature needs all of them, such
as a video call with camera and microphone. For independent features, use one
[`usePermissionHandler`](./use-permission-handler.md) each, and ask when the user gets there.

```ts
import { useMultiplePermissions } from "react-native-permission-handler";

function useMultiplePermissions(config: MultiplePermissionsConfig): MultiplePermissionsResult;
```

## Example

```tsx
import { Button, View } from "react-native";
import {
  DefaultBlockedPrompt,
  DefaultPrePrompt,
  type MultiPermissionEntry,
  type MultiPermissionHandler,
  useMultiplePermissions,
} from "react-native-permission-handler";

const permissions = [
  {
    permission: "camera",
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

interface PromptsProps {
  entry: MultiPermissionEntry;
  handler: MultiPermissionHandler | undefined;
}

export function CallScreen() {
  const access = useMultiplePermissions({ permissions, strategy: "sequential" });
  const active = permissions.find((entry) => entry.permission === access.activePermission);

  if (access.allGranted) return <VideoCall />;

  return (
    <View>
      <Button title="Join the call" onPress={access.request} />
      {active && <Prompts entry={active} handler={access.handlers[active.permission]} />}
    </View>
  );
}

function Prompts({ entry, handler }: PromptsProps) {
  if (!handler) return null;

  return (
    <>
      <DefaultPrePrompt
        {...entry.prePrompt}
        visible={handler.state === "prePrompt"}
        onConfirm={handler.request}
        onCancel={handler.dismiss}
      />
      <DefaultBlockedPrompt
        {...entry.blockedPrompt}
        visible={handler.state === "blockedPrompt"}
        onOpenSettings={handler.openSettings}
        onDismiss={handler.dismissBlocked}
      />
    </>
  );
}
```

**Important:** the hook renders nothing by itself. Show the prompt of `activePermission` only. The
states of the other entries can be `prePrompt` or `blockedPrompt` as well, because the hook has
already checked them.

## How a run works

`request()` checks every entry, and puts the ones without access in line. Unavailable entries are
skipped, and so are entries whose check failed. The first entry in line becomes
`activePermission`. When the user has answered, the next one follows. When every entry has access,
`onAllGranted` runs.

The strategy decides what a "no" does:

| The user | `"sequential"` | `"parallel"` |
|----------|----------------|--------------|
| grants access | next entry | next entry |
| dismisses the pre-prompt | the run stops | next entry |
| refuses in the system dialog | the run stops | next entry |
| sees no dialog, because only Settings can help | the blocked prompt opens | the blocked prompt opens |
| returns from Settings without access | the blocked prompt stays | the blocked prompt stays |
| dismisses the blocked prompt | next entry | next entry |

After a stop, `resume()` continues with the first entry that has no access, and `request()` starts
a new run.

"Parallel" does not mean that dialogs overlap. iOS and Android show one system dialog at a time,
and so does this library.

Entries with the same `permission` share one answer. When the user refuses in the dialog, the run
does not ask for the others.

## `MultiplePermissionsConfig`

| Field | Type | Description |
|-------|------|-------------|
| `permissions` | `MultiPermissionEntry[]` | The entries, in the order in which to ask. The list may change between renders. |
| `strategy` | `"sequential" \| "parallel"` | What happens after a "no". See [above](#how-a-run-works). |
| `engine` | `PermissionEngine` | The engine for this hook. Create it once, outside of the component. Default: see [which engine is used](./engines.md#which-engine-is-used). |
| `autoCheck` | `boolean` | Default `true`: reads the status of every entry when the component mounts. No prompt opens before `request()`. |
| `onAllGranted` | `() => void` | Runs at the end of a run when every entry has full or limited access. Without a run, it runs when an entry gets the last missing access, for example through its handler or in Settings. |
| `requestTimeout`, `onTimeout`, `debug` | | As in [`usePermissionHandler`](./use-permission-handler.md#permissionhandlerconfig). |

### `MultiPermissionEntry`

| Field | Type | Description |
|-------|------|-------------|
| `permission` | `string` | The name that your engine uses. |
| `id` | `string` | The key of the entry in `statuses`, `handlers`, and `activePermission`. Default: the value of `permission`. |
| `prePrompt` | `PrePromptConfig` | The texts of the pre-prompt. |
| `blockedPrompt` | `BlockedPromptConfig` | The texts of the blocked prompt. |
| `onGrant` | `() => void` | The entry has access when a run starts, or gets it. |
| `onDeny` | `() => void` | The user dismissed a prompt, or refused in the dialog and can be asked again. |
| `onBlock` | `() => void` | The entry is blocked when a run starts, or its request ended in `blocked`. |
| `onSettingsReturn` | `(granted: boolean) => void` | The user returned from Settings, and the status was read again. |

The check on mount runs no callback.

Every key must be unique. With duplicates, only the first entry counts, and development builds log
a warning. Set an `id` when two features map to the same native permission.

## `MultiplePermissionsResult`

| Field | Type | Description |
|-------|------|-------------|
| `statuses` | `Record<string, PermissionFlowState>` | The [flow state](./types.md#permissionflowstate) of each entry, by key. |
| `allGranted` | `boolean` | `true` when every entry is `granted` or `limited`. `false` for an empty list. |
| `activePermission` | `string \| null` | The key of the entry whose turn it is. |
| `blockedPermissions` | `string[]` | The keys of the entries in the states `blocked`, `blockedPrompt`, and `openingSettings`. An entry leaves the list when its blocked prompt is dismissed. |
| `handlers` | `Record<string, MultiPermissionHandler>` | The state and the actions of each entry: `request`, `dismiss`, `openSettings`, `dismissBlocked`. They work as in [`usePermissionHandler`](./use-permission-handler.md#actions). |
| `request()` | `() => void` | Starts a run. Does nothing while one is active, unless the active request [gets no answer](./use-permission-handler.md#when-the-system-does-not-answer). |
| `resume()` | `() => void` | Continues a `"sequential"` run that has stopped, or whose active request gets no answer. |
| `reset()` | `() => void` | Stops the run, and returns every entry to `idle`. |

## See also

- [Several permissions in one flow](../recipes/onboarding-wall.md), with a list of steps
- [Background location](../recipes/background-location.md), where the second step depends on the
  first
- [Bluetooth pairing](../recipes/ble-device-pairing.md), where two permissions share one dialog
