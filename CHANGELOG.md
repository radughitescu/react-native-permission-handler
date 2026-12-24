# Changelog

## 0.11.0 — 2026-12-24

A new, smaller API. `request()` does the whole job: it explains the reason, opens the system dialog,
leads through Settings, and resolves with `true` or `false`. The prompts are part of it, so your
component no longer tracks a state for them.

This release replaces the API of 0.10.0. Plan a few minutes for each screen that asks for a
permission.

### Upgrade

Before:

```tsx
const camera = usePermissionHandler({
  permission: "camera",
  autoCheck: false,
});

<Button title="Scan ticket" onPress={camera.check} />
<DefaultPrePrompt
  title="Scan your ticket"
  message="The camera reads the code on your ticket."
  visible={camera.state === "prePrompt"}
  onConfirm={camera.request}
  onCancel={camera.dismiss}
/>
<DefaultBlockedPrompt
  title="Camera is off"
  message="You can turn on camera access in Settings."
  visible={camera.state === "blockedPrompt"}
  onOpenSettings={camera.openSettings}
  onDismiss={camera.dismissBlocked}
/>
```

After:

```tsx
const camera = usePermission("camera", {
  prePrompt: {
    title: "Scan your ticket",
    message: "The camera reads the code on your ticket.",
  },
});

<Button title="Scan ticket" onPress={camera.request} />
{camera.prompt}
```

**Hooks and components**

| 0.10.0 | 0.11.0 |
|--------|--------|
| `usePermissionHandler({ permission, ... })` | `usePermission(permission, options)` |
| `useMultiplePermissions({ permissions, ... })` | `usePermission(["camera", "microphone"], options)` |
| `strategy: "parallel"`, `handlers` | One `usePermission()` for each permission |
| `DefaultPrePrompt`, `DefaultBlockedPrompt` | Render `prompt` once |
| `LimitedUpgradePrompt`, `requestFullAccess()` | A button that calls `requestMore()` |
| `check()`, which opened the pre-prompt | `request()`. `check()` only reads the status. |
| `request()`, which resolved with a status | `request()` resolves with `true` or `false`. The status is in `status`. |
| `refresh()`, `reset()`, `resume()` | `request()`. Each call starts from the beginning. |
| `dismiss()`, `dismissBlocked()` | The buttons of the prompt. A `render` of your own receives `dismiss`. |
| `ui` | `prompt` |
| `state`, `nativeStatus`, `isBlocked`, `isDenied`, `isUnavailable`, `isLimited` | `status` |
| `isChecking` | `status === "unknown"` |
| `allGranted` | `isGranted` |
| `blockedPermissions`, `activePermission` | `statuses` |
| `autoCheck: false` | Nothing. The hook asks only when you call `request()`. |
| `recheckOnForeground` | Nothing. The status is read again each time the user returns. |
| `requestTimeout`, `onTimeout` | Nothing. The library handles lost answers of Android 16. |
| `skipPrePrompt: "android"` | `prePrompt: Platform.OS === "android" ? false : { ... }` |
| `onGrant`, `onDeny`, `onBlock`, `onSettingsReturn`, `onAllGranted` | The result of `request()` |
| `debug` | `configurePermissions({ onEvent: console.log })` |
| `metadata.locationAccuracy === "reduced"` | `status === "limited"` |
| The types `PermissionHandlerResult`, `PermissionHandlerConfig` | `Permission`, `PermissionOptions` |

**`PermissionGate`**

| 0.10.0 | 0.11.0 |
|--------|--------|
| `blockedPrompt` is required | It is optional, and has texts for each permission |
| `renderDenied={({ check }) => ...}` | `fallback={({ request }) => ...}` |
| `renderLimited={...}` | A function as `children`, which looks at `status` |
| `renderPrePrompt`, `renderBlockedPrompt` | `render` in `prePrompt` and `blockedPrompt` |

**Prompt options**

| 0.10.0 | 0.11.0 |
|--------|--------|
| `settingsLabel` | `confirmLabel` |
| `cancelLabel` | `dismissLabel` |
| `cancelable` | A `render` of your own, which decides on its buttons |

**Names**

| 0.10.0 | 0.11.0 |
|--------|--------|
| `Permissions.CAMERA` from `/rnp` or `/expo` | `"camera"`. Native names such as `"android.permission.READ_SMS"` still work. |
| `"mediaLibrary"`, `"imagePickerMediaLibrary"` | `"photos"` |
| `"locationForeground"`, `"locationBackground"` | `"location"`, `"backgroundLocation"` |
| `"pedometer"` | `"motion"` |
| `"audioRecording"`, `"audio"` | `"microphone"` |
| `Permissions.BUNDLES.BLUETOOTH` | `"bluetooth"` |
| `"brightness"`, `"cellular"`, `"screenCapture"`, `"accelerometer"` | An [`ExpoPermission`](https://radughitescu.github.io/react-native-permission-handler/api/permissions#expopermission) |

**Setup and tests**

| 0.10.0 | 0.11.0 |
|--------|--------|
| `setDefaultEngine()`, `createExpoEngine()`, `createRNPEngine()` | Nothing. The installed package is found. |
| An engine of your own | A [`CustomPermission`](https://radughitescu.github.io/react-native-permission-handler/api/permissions#custompermission) |
| `createTestingEngine()` from `/testing` | `mockPermissions()` from `/testing` |
| `getRequestHistory()` | `dialogs` and `settingsVisits` |
| `createNoopEngine()` from `/noop` | `mockPermissions()` from `/testing` |
| `transition()` | Gone |

### Behavior that is different

- An approximate location has the status `limited`. It was `granted`.
- `"backgroundLocation"` asks for the location first, and `"speechRecognition"` asks for the
  microphone first.
- A list has one pre-prompt for all of its permissions. Each permission had one of its own.
- When a list contains a blocked permission, Settings comes first, before the other dialogs.
- `tracking` has no blocked prompt unless you set one.

### Added

- `usePermission()` with `request()`, which returns `true` or `false`, and `prompt`, which renders all
  prompts.
- Texts for the blocked prompt of each permission, for iOS and for Android.
- `configurePermissions()`: texts, translations, colors, and your own prompt components for the whole
  app. `onEvent` reports each step, for example for analytics.
- `checkPermission()` and `requestPermission()` for code outside of components.
- One set of names for all packages and systems, with completion in the editor.
- `requestMore()` asks for the precise location on Android, and opens Settings when no picker exists.
- On Android, the library works without a permission package.
- Dark mode, landscape, large text, and screen readers in the default prompts.
- Messages in development builds for mistakes such as a missing manifest entry, a missing usage text,
  or a prompt that is not rendered. Each one links to its solution.
- Descriptions of each option in the editor.
- Guides for prompts, testing, and troubleshooting.

### Fixed

- A prompt could stay invisible on iOS when another modal was open or about to close.
- The default prompts did not turn with the device on iOS.
- `await request()` could stay open forever when the component went away.
- `expo-location` on iOS reports a refused background location as not asked after a restart. The
  request now ends at the prompt that offers Settings.

## 0.10.0 — 2026-12-23

Expo apps work without setup, the default prompts follow the guidelines of Apple and Google, and
`check()` and `request()` tell you the result.

### Before you upgrade

**Check what your app shows after "Don't Allow".** No prompt follows a refusal, because Apple has
rejected an app that asked people to reconsider right away. The blocked prompt, which offers
Settings, opens when the user comes back to the feature, at the next `check()` or `request()`. On
Android, the pre-prompt can open first.

- **With `PermissionGate`,** the user sees `renderDenied`, or `fallback` without it. A spinner as
  `fallback` stays on the screen, so add a way back:

  ```tsx
  renderDenied={({ check }) => (
    <Button title="Turn on the camera" onPress={check} />
  )}
  ```

- **With the hooks,** the state is `blocked` where it was `blockedPrompt`. `isBlocked` is `true` for
  both.

**Check your pre-prompt on iOS.** It has one button, as Apple asks. `cancelable: true` in the
pre-prompt config brings "Not Now" back. Android keeps both buttons. The
[App Review guide](https://radughitescu.github.io/react-native-permission-handler/guides/app-review)
quotes the rules of both platforms.

**Check texts that describe the way through Settings.** `openSettings()` opens the settings page of
your app. The links to the pages of single permissions used private `App-Prefs:` addresses and are
gone.

**Smaller changes:**

- `onGrant` does not run again when a check finds the same access.
- `onAllGranted` runs only when every entry has access. It also ran when an entry was unavailable.
- `statuses` can say `limited` or `unavailable` after a request. It said `granted` or `denied` in
  these cases.
- On Android with Expo modules, `check()` leads to the pre-prompt until a request has shown that no
  dialog appears. Expo modules give the same answer after a refusal for good and after a dialog that
  was only closed.
- The button of `LimitedUpgradePrompt` says "Select More". The iOS pickers change the selection, and
  cannot give full access.
- The package contains compiled CommonJS files only. `import` works as before. The `src` folder is no
  longer part of the package.

### Added

- **Expo without setup.** The name of the permission selects the engine: names such as `"camera"` use
  Expo modules, and constants from `/rnp` use `react-native-permissions`. Both can live in one app,
  and Expo apps no longer need `setDefaultEngine()`. `/expo` exports `Permissions` constants as well.
- **Results.** `check()` and `request()` of `usePermissionHandler` resolve with the status. So does
  the `request()` of each handler in `useMultiplePermissions`.
- **Shared statuses.** Components that use the same permission learn from each other, and only one
  system dialog opens at a time.
- `PermissionGate` accepts all options of the hook except `autoCheck`, for example
  `recheckOnForeground`, `skipPrePrompt`, and `requestTimeout`.
- `cancelable` for the pre-prompt.
- `metadata.locationAccuracy` on Android, with `expo-location`.
- `setAnswer()` of the testing engine: it decides how the user answers the next dialog.
- The types `PermissionMetadata`, `HookPrePromptRenderProps`, and `HookBlockedPromptRenderProps`.
- The events `REQUEST` and `SYNC`, and `justDenied` for `REQUEST_RESULT`, in `transition()`.
- The Expo modules that the library uses are optional peer dependencies.

### Fixed

Expo:

- Apps without `react-native-permissions` failed to bundle.
- `createExpoEngine()` found none of the installed modules, so every permission was `unavailable`.
- Calendar, reminders, and the contact picker failed with Expo SDK 56 and later.

`usePermissionHandler` and `PermissionGate`:

- `request()` lost the answer unless the pre-prompt was open.
- `openSettings()` lost the answer when the blocked prompt had been dismissed.
- `recheckOnForeground` set `isGranted` to `false` for a moment, and opened the dialog again on every
  return when combined with `skipPrePrompt`.
- A new value for `permission` kept the state of the old one.
- Callbacks ran while React was rendering. React logged an error when they changed the state of
  another component, and an error in a callback stopped the flow.
- `onDeny` ran when `dismiss()` or `dismissBlocked()` was called without an open prompt.
- A check without an answer left the state in `checking`. It now fails after five seconds.
- A request without an answer locked the hook. After five seconds, a new `request()` now asks again.
- `LimitedUpgradePrompt` did not open the iOS picker, because the picker closed together with the
  prompt.

`useMultiplePermissions`:

- A failed check or an error in a callback stopped the flow until `reset()`.
- A double tap on a prompt asked twice, and ran `onGrant` and `onAllGranted` twice.
- When a request showed no dialog, the flow stopped or moved on instead of offering Settings.
- `resume()` offered permissions that are unavailable.
- An entry that was added after the first render had no status.
- A run went on after its component had unmounted.

Android:

- The timeout on Android 16 ended a request while the user was still reading the dialog. Only time
  without a dialog counts now.
- When the answer to a request got lost, access that the user had given stayed unnoticed. The status
  is now checked before the request ends.
- A dialog that was closed without an answer led to the blocked prompt.
- The back button did not close the default prompts.
- `normalizeAndroid` did not correct a check of the name `"notifications"`, and missed two of the
  three answers for `POST_NOTIFICATIONS` before Android 13.
- `Permissions.BUNDLES.LOCATION_BACKGROUND` contained the background permission on Android 9 and
  earlier, which do not have it.

Testing engine:

- `autoGrantUnset` forgot the grant, so a check after the request answered `denied`.

React Native 0.76 to 0.78:

- `/expo`, `/rnp`, `/testing`, and `/noop` could not be found.

### Deprecated

- `refresh()`. Use `request()`, which now works from every state.

## 0.9.1 — 2026-08-18

Docs-only patch: README trimmed to current-behavior documentation (release history lives in this changelog). No code changes.

## 0.9.0 — 2026-08-18

The **Limited-Access Upgrades & Full Library Access** release. `requestFullAccess()` is now first-class across all three engines (RNP via native pickers, Expo via auto-discovered modules, testing engine for test suites). Expo engine detects iOS limited access from the `accessPrivileges: "limited"` field. New recipes for iOS 18 limited contacts and location always-allow upgrades.

Runtime behavior is additive; existing v0.8.2 code continues to work. The `ExpoEngine` and
`TestingEngine` interfaces gained a required `requestFullAccess` member — see Changes below.

### New features

- **`requestFullAccess()` on RNP engine** — photo library via `openPhotoPicker` (iOS 14+,
  `react-native-permissions` >=4.0.0) and contacts via `openContactPicker` (iOS 18+, >=5.6.0).
  Permission strings unsupported by a specific picker throw at call time with a clear error
  message. Missing RNP version for the requested picker throws a descriptive error naming the
  required version and the missing export (e.g. "contactPicker requires react-native-permissions
  >=5.6.0"). RNP and the calling permission are re-checked after the picker resolves.
- **`requestFullAccess()` on Expo engine** — auto-discovers installed pickers: `expo-media-library`
  (`presentPermissionsPicker` on newer versions, fallback `presentPermissionsPickerAsync`) for
  `mediaLibrary` and `imagePickerMediaLibrary` keys, and `expo-contacts` (`presentAccessPicker`
  / fallback `presentAccessPickerAsync`) for `contacts`. The new
  `ExpoEngineConfig.fullAccessPickers` field overrides auto-discovery when needed. Expo re-checks
  status after picker resolution.
- **Limited-access detection in Expo engine** — the `accessPrivileges: "limited"` field (iOS 14+)
  now maps to the `limited` PermissionStatus. Enables iOS 14+ limited-access workflows on Expo.
- **`requestFullAccess()` on testing engine** — simulated via the `TestingEngine` instance
  option `fullAccessResult` (defaults to `"granted"`). Call history includes a `{ permission,
  method: "requestFullAccess" }` entry. Allows test suites to simulate full-access picker flows
  without a native environment.
- **New recipes** — iOS 18 limited contacts upgrade via `requestFullAccess()` and location
  when-in-use → always upgrade via a second `LOCATION_ALWAYS` handler (react-native-permissions >=5.5.3).

### Changes

- **`usePermissionHandler().requestFullAccess` error message** — names the bundled engines that
  support it (RNP >=4.0.0, Expo with `expo-media-library`/`expo-contacts`) and notes custom
  engines must implement it.
- **devDependency `react-native-permissions`** raised to `5.6.1` (peer range unchanged at
  `>=4.0.0`). It has the bindings for Apple's limited photo library picker (iOS 14+) and contact
  access picker (iOS 18+).
- **`ExpoEngine` interface** — `requestFullAccess` is now a required member, matching the
  behavior `createExpoEngine()` always provided. Only affects consumers hand-rolling an object
  typed as `ExpoEngine`.
- **`TestingEngine` interface** — `requestFullAccess` is now a required member, matching the
  behavior `createTestingEngine()` always provided. Only affects consumers hand-rolling an object
  typed as `TestingEngine`.

### Non-breaking at runtime

Custom `PermissionEngine` objects that don't implement `requestFullAccess()` or limited-access
detection continue to return a clear error or the granted status respectively. Existing code
using `check()`, `request()`, and `openSettings()` is unaffected. Consumers with objects typed
as `ExpoEngine` or `TestingEngine` need to add a `requestFullAccess` implementation to keep
typechecking — see Changes above.

---

## 0.8.2 — 2026-04-15

Documentation-only patch. No runtime changes.

### Documentation

- Added recipe: **Imperative camera access** — button-triggered permission flows inside a mid-form
  context (KYC, ID capture, profile photos) that must survive denial without unmounting form
  state. Uses `usePermissionHandler` directly with `renderPrePrompt`/`renderBlockedPrompt` render
  props and the `ui` field as a sibling of the form.
- Added recipe: **Location accuracy UI** — render precise vs approximate map and ETA from
  `result.metadata.locationAccuracy` on iOS 14+ (Expo engine), paired with `recheckOnForeground`
  so the UI recovers when the user toggles Precise Location in Settings.

## 0.8.1 — 2026-04-15

Small follow-up patch. Surfaces the Expo location-accuracy metadata on the hook result that
v0.8.0 only captured internally, plus two documentation additions from post-release feedback.

### New features

- **`PermissionHandlerResult.metadata`** — engine-specific metadata snapshot, populated when the
  resolved engine implements the optional new `PermissionEngine.getMetadata()` method. Currently
  only the Expo engine populates a field: `metadata.locationAccuracy` is `"full"` or `"reduced"`
  on iOS 14+ after a location permission call via Expo SDK 55+. The field shape is intentionally
  tight — new fields are added only when a concrete engine + use case justifies them.

### Docs

- New recipe: [speech-recognition](https://radughitescu.github.io/react-native-permission-handler/recipes/speech-recognition) — iOS needs both
  `MICROPHONE` and `SPEECH_RECOGNITION`; Android needs only `RECORD_AUDIO`. Platform-aware
  sequential flow with stable `id` keys.
- README: new **App Tracking Transparency timing gotcha** in the iOS Platform gotchas section.
  ATT can only be requested while the app is in the `.active` state; calling it from a
  cold-start mount effect silently returns `denied`. Rule of thumb included.

### Non-breaking

All changes are additive. `PermissionEngine.getMetadata` is optional — engines that don't
implement it continue to work (the hook returns an empty `metadata` object). Existing code
destructuring `PermissionHandlerResult` is unaffected.

---

## 0.8.0 — 2026-04-15

The **Permission Recovery & State Reliability** release. Every v0.7.0-era recovery path is now
first-class: openSettings deep-links to the per-permission sub-page on iOS, state updates
reactively when the user toggles permissions outside your flow, imperative flows get
render-prop ergonomics, and there's a new `refresh()`.

All changes are additive. Existing v0.7.0 code continues to work.

### New features

- **`refresh()`** on `PermissionHandlerResult` — force a fresh `engine.request()` bypassing
  `check()`. From terminal states
  (`granted`, `limited`, `denied`, `blocked`, `unavailable`) transitions to `requesting` and
  re-runs the native dialog. From non-terminal states it's a no-op. Backed by a new `REFRESH`
  event in the state machine.
- **`engine.openSettings(permission?)`** — optional permission parameter enables best-effort
  iOS Settings deep-linking via the unofficial `App-Prefs:` URL scheme. Supports camera,
  microphone, photos, location, contacts, calendars, reminders, motion, and Bluetooth, with
  substring matching that accepts RNP constants, Expo keys, and plain strings. Falls back to
  generic Settings when the deep-link fails. `usePermissionHandler` and `useMultiplePermissions`
  pass their configured permission automatically — no call-site changes required.
- **`renderPrePrompt` / `renderBlockedPrompt`** on `PermissionHandlerConfig` — imperative
  hook-driven flows (KYC camera, inline composers, button-driven flows) can now use render-prop
  ergonomics without wrapping in `PermissionGate`. The hook result exposes a computed `ui` node
  that renders the matching function for the current state, or `null` otherwise. Bare-hook users
  can render `{handler.ui}` inline in their layout.
- **`createExpoEngine`** now reads the `ios.accuracy` field from `expo-location` responses
  (Expo SDK 55+) and exposes it via a new `getLastLocationAccuracy()` method on the `ExpoEngine`
  type. Not yet surfaced on `PermissionHandlerResult` — that's a v0.9.0 design topic.

### Fixes

- **State machine:** `REQUEST_RESULT:unavailable` and `RECHECK_RESULT:unavailable` now transition
  to the terminal `unavailable` state. Previously the default case left the flow stuck in
  `requesting` or `recheckingAfterSettings` indefinitely — a latent freeze that no test covered.

### Docs

- New recipe: [recheck-on-foreground](https://github.com/radughitescu/react-native-permission-handler/blob/v0.10.0/docs/recipes/recheck-on-foreground.md) — full semantics,
  blip handling, and guidance on when to enable `recheckOnForeground: true`.
- New recipe: [stale-permission-state](https://github.com/radughitescu/react-native-permission-handler/blob/v0.10.0/docs/recipes/stale-permission-state.md) — workaround
  for the Expo cold-start stale-`undetermined` bug
  ([expo/expo#42084](https://github.com/expo/expo/issues/42084)).
- Updated recipe: [background-location](https://radughitescu.github.io/react-native-permission-handler/recipes/background-location) now documents the
  iOS "Always Allow" upgrade path via `openSettings("location")` deep-link.
- New guide: [iOS Privacy Manifest](https://radughitescu.github.io/react-native-permission-handler/guides/ios-privacy-manifest) — `PrivacyInfo.xcprivacy`
  boilerplate template and full `Info.plist` usage-description reference.
- README: new "What this library doesn't cover" section disclaiming HealthKit, OAuth scopes, IAP
  entitlements, push provider tokens, etc.
- Types: clarified `"limited"` status scope and the iOS 18 limited-contacts caveat.

### Non-breaking

All changes are additive. `PermissionHandlerResult.refresh` and `.ui` are new fields; existing
code that destructures the result continues to work. `PermissionEngine.openSettings` gained an
optional parameter; engines that don't implement it still work. `createExpoEngine` now returns
the `ExpoEngine` type (extends `PermissionEngine`) — existing code typed against
`PermissionEngine` is unaffected.

---

## 0.7.0

See the git history for the v0.7.0 changes. Highlights:

- Android post-dialog status normalization (opt-in via `createRNPEngine({ normalizeAndroid })`)
- `requestFullAccess()` wired through the hook and `renderLimited` on `PermissionGate`
- `Permissions.BUNDLES` for BLE, LOCATION_BACKGROUND, and CALENDARS_WRITE_ONLY
- `skipPrePrompt: true | "android"` for one-tap composer flows
- `useMultiplePermissions.resume()` to continue a stopped sequential flow
- Optional `prePrompt` / `blockedPrompt` config
- Android 16 `request()` hang auto-recovery via 5 s default `requestTimeout`
- Photo library `unavailable → blocked` engine normalization
- Wired `recheckOnForeground` config option
- Platform-aware `LOCATION_BACKGROUND` bundle (iOS single-authorization, Android two entries)
- `createTestingEngine` symmetric defaults + `autoGrantUnset` opt-in
- `allGranted` false on empty permission arrays
