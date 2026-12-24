# Testing

In a test there is no system dialog and no Settings app. `mockPermissions()` stands in for both. Your
components, the prompts, and `request()` work as on a device, with a few
[differences](#what-is-different-from-a-device).

## Example

This is the screen to test:

```tsx
import { Text } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function ScannerScreen() {
  return (
    <PermissionGate
      permission="camera"
      prePrompt={{
        title: "Scan codes",
        message: "The camera reads the code.",
      }}
      fallback={<Text>Enter the code by hand</Text>}
    >
      <Text>Point at a code</Text>
    </PermissionGate>
  );
}
```

And these are its tests, with Jest and
[React Native Testing Library](https://oss.callstack.com/react-native-testing-library/):

```tsx
import { render, screen, userEvent } from "@testing-library/react-native";
import { mockPermissions } from "react-native-permission-handler/testing";
import { ScannerScreen } from "./scanner-screen";

test("opens the scanner when the user allows the camera", async () => {
  mockPermissions();
  await render(<ScannerScreen />);

  await userEvent.press(await screen.findByText("Continue"));

  expect(await screen.findByText("Point at a code")).toBeOnTheScreen();
});

test("offers another way when the user refuses", async () => {
  const permissions = mockPermissions();
  permissions.setAnswer("camera", "blocked");
  await render(<ScannerScreen />);

  await userEvent.press(await screen.findByText("Continue"));

  expect(permissions.dialogs).toEqual(["camera"]);
  const fallback = await screen.findByText("Enter the code by hand");
  expect(fallback).toBeOnTheScreen();
});

test("leads through Settings after earlier refusals", async () => {
  const permissions = mockPermissions({ camera: "blocked" });
  await render(<ScannerScreen />);

  await userEvent.press(await screen.findByText("Open Settings"));
  expect(permissions.settingsVisits).toBe(1);

  await permissions.setStatus("camera", "granted");
  expect(await screen.findByText("Point at a code")).toBeOnTheScreen();
});
```

Call `mockPermissions()` at the start of each test. Each call forgets what the tests before it did.

**Important:** press buttons with `userEvent`. With `fireEvent`, version 14 of the library waits until
the handler of the button has finished. A handler that waits for `request()` finishes only when the
user has answered the prompt, so the test would hang.

A `Switch` cannot be pressed in a test. Change it with `fireEvent`, and let its handler return nothing,
as in the [recipe for notifications](../recipes/notifications.md):

```tsx
import { fireEvent, screen } from "@testing-library/react-native";

await fireEvent(screen.getByRole("switch"), "valueChange", true);
```

## Tests for Android

Jest runs the iOS version of an app, unless its preset is one for Android. Change the platform at the
start of a test:

```tsx
import { render, screen, userEvent } from "@testing-library/react-native";
import { Platform } from "react-native";
import { mockPermissions } from "react-native-permission-handler/testing";
import { ScannerScreen } from "./scanner-screen";

afterEach(() => {
  jest.restoreAllMocks();
});

test("lets Android users close the explanation", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  mockPermissions();
  await render(<ScannerScreen />);

  await userEvent.press(await screen.findByText("Not Now"));

  const fallback = await screen.findByText("Enter the code by hand");
  expect(fallback).toBeOnTheScreen();
});
```

## `mockPermissions(statuses?)`

Replaces the system dialogs, the pickers, and Settings until the next call.

`statuses` is a record of [names](../api/permissions.md#names) and
[statuses](../api/permissions.md#permissionstatus). A permission without a status is `denied`, so the
next request opens the dialog.

### `PermissionMock`

| Member | Type | Description |
|--------|------|-------------|
| `setAnswer` | `(name, status) => void` | Sets how the user answers the dialog from now on. Without it, the answer is `granted`. A refusal is `blocked` on iOS, and `denied` for the first one on Android. |
| `setStatus` | `(name, status) => Promise<void>` | Changes the status, as if the user had been in Settings, and updates the screen. |
| `dialogs` | `readonly string[]` | The names of the system dialogs and pickers that have appeared, in their order. |
| `settingsVisits` | `number` | How often the app has opened Settings. |

`photos` and `videos` share one dialog, as on a device. In a list with both, the answer for the first
name counts.

For [permissions of your own](../api/permissions.md#permissions-of-your-own), pass their names as a type:

```ts
import { mockPermissions } from "react-native-permission-handler/testing";

const permissions = mockPermissions<"health">({ health: "granted" });
```

The status `unknown` stays until the test sets another one. Use it to look at a screen before the first
check has finished.

### What is different from a device

- **The app keeps running.** iOS ends an app when the user changes most of its permissions in Settings.
  `setStatus` changes the status of a screen that stays open. For the start after that, call
  `mockPermissions({ camera: "granted" })` and render the screen.
- **There is no pause after a refusal.** On a device, a `request()` within half a second after a refusal
  resolves with `false`. In a test, it starts again.
- **`check` and `request` of a permission of your own do not run.** Test these two functions on their
  own.

## Storybook

The same function works in Storybook. Set the statuses in a story, or for all stories in
`.storybook/preview`:

```ts
import { mockPermissions } from "react-native-permission-handler/testing";

mockPermissions({ camera: "granted", photos: "limited" });
```

## Tests on a device

End-to-end tests run with the real dialogs. Set the statuses before the app starts, with the
[`permissions` of Maestro](https://docs.maestro.dev/reference/commands-available/launchapp) or the
[`permissions` of Detox](https://wix.github.io/Detox/docs/api/device/#devicelaunchappparams), or tap
the buttons of the dialog in the test.
