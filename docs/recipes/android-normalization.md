# Recipe: Android status normalization

**Problem.** Android does not tell an app whether the user refused a permission for good.
`react-native-permissions` passes on what the system says, and that leads to three surprises:

1. A user who closes the dialog without an answer is reported as `blocked`, although the dialog can
   be shown again.
2. After the user has turned off notifications for good, a check still says `denied`.
3. Before Android 13, a check of the constant `android.permission.POST_NOTIFICATIONS` says
   `denied` or `unavailable`, although no permission is needed.

**Solution.** Create the engine with `normalizeAndroid: true`.

## Do you need it?

The hooks and the gate already handle a dialog that was closed without an answer, with every engine.
Turn the option on when at least one of these is true:

- You call the engine yourself, without the hooks.
- You want the blocked prompt right away when the user has turned off notifications in this session.
- You ask for the constant `android.permission.POST_NOTIFICATIONS`. The name `"notifications"` works
  without the option.

It has no effect on iOS and on Expo modules.

## What you'll use

- [`createRNPEngine`](../api/engines.md#creaternpengine)
- [`setDefaultEngine`](../api/engines.md#which-engine-is-used)

## Code

```ts
import { setDefaultEngine } from "react-native-permission-handler";
import { createRNPEngine } from "react-native-permission-handler/rnp";

setDefaultEngine(createRNPEngine({ normalizeAndroid: true }));
```

## What it changes

| Answer of `react-native-permissions` | With `normalizeAndroid` |
|--------------------------------------|-------------------------|
| `blocked`, after the first dialog for a permission since the app started | `denied` |
| `denied` from a check of notifications, after a request ended in `blocked` | `blocked` |
| Any, for `android.permission.POST_NOTIFICATIONS` before Android 13 | `granted` |

An answer within one second counts as given without a dialog. A `blocked` answer then stays
`blocked`.

**Gotcha:** the first rule also covers a user who refuses for the second time, when the first time
was before a restart. The status is `denied`, and the next request ends in `blocked`.

## Photo library on iOS

`normalizePhotoLibrary` is a separate option for iOS. It reports `blocked` instead of `unavailable`
for `Permissions.PHOTO_LIBRARY` and `Permissions.PHOTO_LIBRARY_ADD_ONLY`, so the blocked prompt
opens. The settings page of your app cannot lift a restriction by Screen Time or a company profile.

```ts
setDefaultEngine(createRNPEngine({ normalizePhotoLibrary: true }));
```

## Requests that never end

Some versions of React Native can lose the answer to a request on Android 16
([react-native#53887](https://github.com/react/react-native/issues/53887), fixed in 0.80.3, 0.81.5,
and 0.83.0). On Android 16 and later, a request therefore ends after five seconds without an answer.
The time during which a dialog is open does not count. If a check then finds no access, the state
becomes `blockedPrompt`, and `onTimeout` runs.

This works without `normalizeAndroid` and with every engine. Change the time with
[`requestTimeout`](../api/use-permission-handler.md#permissionhandlerconfig), or turn it off with
`requestTimeout: 0`.

## See also

- [What happens after a refusal](../api/use-permission-handler.md#after-a-refusal)
- [Permission changes outside the app](./recheck-on-foreground.md)
