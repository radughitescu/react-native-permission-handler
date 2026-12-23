# Recipe: testing

**Problem.** You want to test a screen that asks for a permission. In a test there is no system
dialog, and a mock for the native module has to be kept in step with it.

**Solution.** Pass a testing engine. You set the status and the answers of the user, and the engine
records every call.

## What you'll use

- [`createTestingEngine`](../api/engines.md#testing-engine) from
  `react-native-permission-handler/testing`
- [React Native Testing Library](https://oss.callstack.com/react-native-testing-library/) and Jest

## The screen

```tsx
import { Text } from "react-native";
import { type PermissionEngine, PermissionGate } from "react-native-permission-handler";

export function ScannerScreen({ engine }: { engine?: PermissionEngine }) {
  return (
    <PermissionGate
      engine={engine}
      permission="camera"
      prePrompt={{
        title: "Scan QR codes",
        message: "The app uses the camera to read QR codes.",
      }}
      blockedPrompt={{
        title: "Camera is off",
        message: "You can turn on camera access in Settings.",
      }}
      fallback={<Text>Enter the code by hand</Text>}
    >
      <Text>Point the camera at a code</Text>
    </PermissionGate>
  );
}
```

## The tests

```tsx
import { fireEvent, render, screen } from "@testing-library/react-native";
import { createTestingEngine } from "react-native-permission-handler/testing";
import { ScannerScreen } from "./scanner-screen";

it("opens the scanner when the user allows the camera", async () => {
  const engine = createTestingEngine({ camera: "denied" });
  await render(<ScannerScreen engine={engine} />);

  engine.setAnswer("camera", "granted");
  await fireEvent.press(await screen.findByText("Continue"));

  expect(await screen.findByText("Point the camera at a code")).toBeTruthy();
});

it("offers the manual way when the user refuses", async () => {
  const engine = createTestingEngine({ camera: "denied" });
  await render(<ScannerScreen engine={engine} />);

  engine.setAnswer("camera", "blocked");
  await fireEvent.press(await screen.findByText("Continue"));

  expect(await screen.findByText("Enter the code by hand")).toBeTruthy();
});

it("sends the user to Settings when the dialog no longer appears", async () => {
  const engine = createTestingEngine({ camera: "blocked" });
  await render(<ScannerScreen engine={engine} />);

  await fireEvent.press(await screen.findByText("Open Settings"));

  expect(engine.getRequestHistory()).toContainEqual({
    permission: "camera",
    method: "openSettings",
  });
});
```

## Statuses and answers

- `setAnswer()` decides how the user answers the next dialog: `"granted"`, `"limited"`, `"blocked"`
  for a refusal on iOS, or `"denied"` for a first refusal on Android.
- `setStatus()` changes the status itself, as if the user had been in Settings. With `"blocked"`, no
  dialog can appear, so the next request opens the blocked prompt.
- A permission without a status is `denied` for `check()` and for `request()`, so a status that you
  forgot does not turn into access. With `createTestingEngine({}, { autoGrantUnset: true })`,
  `request()` grants it instead.
- `requestFullAccess()` sets the status to `granted`. Choose another result with
  `createTestingEngine({ contacts: "limited" }, { fullAccessResult: "limited" })`.
- `engine.reset()` restores the first statuses, and clears the history and the answers.

**Gotcha:** on iOS, a request reads the status before it asks. The history of the engine then holds a
`check` before each `request`.

**Gotcha:** an engine that answers at once looks like Android without a dialog. When you test with
`Platform.OS` set to `"android"`, a `blocked` answer to a request opens the blocked prompt, and a
`blocked` answer to the first check leads to the pre-prompt.

**Gotcha:** on iOS, `LimitedUpgradePrompt` calls `onUpgrade` when its modal has closed. The modal in
the Jest setup of React Native never reports that, so the call comes after two seconds. Use fake
timers, or give `waitFor` a longer `timeout`.

## Without passing the engine through

When the screen has no `engine` prop, set the default engine in the setup of the test. Create a new
engine for each test, because the library remembers the answers of an engine:

```ts
import { setDefaultEngine } from "react-native-permission-handler";
import { type TestingEngine, createTestingEngine } from "react-native-permission-handler/testing";

let engine: TestingEngine;

beforeEach(() => {
  engine = createTestingEngine({ camera: "denied" });
  setDefaultEngine(engine);
});
```

## Storybook

`createNoopEngine` always gives the same answer, which is enough for a story:

```ts
import { setDefaultEngine } from "react-native-permission-handler";
import { createNoopEngine } from "react-native-permission-handler/noop";

setDefaultEngine(createNoopEngine("granted"));
```

## See also

- [Engines](../api/engines.md)
- [`PermissionGate`](../api/permission-gate.md)
