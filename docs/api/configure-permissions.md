# `configurePermissions`

Sets the defaults for the whole app: the texts and the look of the prompts, their color, and a
function that receives every event. Call it once, before the first render. All options are optional.

```tsx
import { configurePermissions } from "react-native-permission-handler";

configurePermissions({
  accentColor: "#0057b8",
  onEvent: ({ type, permissions, status }) => {
    analytics.track(type, { permissions: permissions.join(","), status });
  },
});
```

A second call replaces the options that it names, and keeps the others.

## Options: `PermissionsConfig`

| Option | Type | Description |
|--------|------|-------------|
| `prePrompt` | [`PromptOptions`](./use-permission.md#promptoptions), or a function of the permissions | Defaults for each pre-prompt. A pre-prompt appears only when a title and a message are known, here or in the component. |
| `blockedPrompt` | [`PromptOptions`](./use-permission.md#promptoptions), `false`, or a function of the permissions | Defaults for each blocked prompt. `false` turns them off for the whole app. |
| `accentColor` | `ColorValue` | The color of the main button on the default prompts. The text on it becomes black or white, whichever is easier to read. |
| `onEvent` | `(event: PermissionEvent) => void` | Runs for each step that a user takes, for example to measure how many people allow the camera. |

The options of a component win over the ones of the app.

A function receives the names, and returns the options for them. Use it to keep the reasons of the app
in one place:

```tsx
import { configurePermissions } from "react-native-permission-handler";

const reasons = new Map([
  ["camera", {
    title: "Scan your ticket",
    message: "The camera reads the code on your ticket.",
  }],
  ["camera, microphone", {
    title: "Join the video call",
    message: "The others see and hear you.",
  }],
]);

configurePermissions({
  prePrompt: (permissions) => reasons.get(permissions.join(", ")),
});
```

For all other permissions, this function returns `undefined`. They have no pre-prompt then, and the
system dialog opens directly.

The function for `prePrompt` receives all names that a component asks for. The one for `blockedPrompt`
receives only the names that are blocked, for example for
[translations](../guide/prompts.md#translations).

When your function throws, React Native logs the error, and `request()` resolves with `false`.

## `PermissionEvent`

| Member | Type | Description |
|--------|------|-------------|
| `type` | `string` | What has happened, such as `prePromptShown`. |
| `permissions` | `readonly string[]` | The names that the event is about. |
| `status` | [`PermissionStatus`](./permissions.md#permissionstatus) | Their status after the event. |

These are the types:

| `type` | When |
|--------|------|
| `prePromptShown` | The pre-prompt has appeared. |
| `prePromptConfirmed` | The user has chosen to go on. |
| `prePromptDismissed` | The user has closed the pre-prompt. |
| `dialogAnswered` | The user has answered the system dialog. |
| `blockedPromptShown` | The prompt that offers Settings has appeared. |
| `blockedPromptDismissed` | The user has closed it without a visit to Settings. |
| `settingsOpened` | The app has opened Settings. |
| `statusChanged` | The status is a different one, also when the user has changed it in Settings. |

An error in `onEvent` does not stop the flow. React Native logs it.
