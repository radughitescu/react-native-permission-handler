# Guide: permission requests and App Review

Apple rejects apps whose permission screens steer people towards "Allow". This page lists what
Apple and Google ask for, what the library does by default, and what is left for you to do.

**Important:** defaults that follow the guidelines lower the risk. They do not guarantee an
approval, because reviewers look at your texts, your timing, and your whole app.

## What Apple asks for

[App Review Guideline 5.1.1(iv)](https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage):

> Apps must respect the user's permission settings and not attempt to manipulate, trick, or force
> people to consent to unnecessary data access.

The [Human Interface Guidelines on privacy](https://developer.apple.com/design/human-interface-guidelines/privacy)
have rules for a custom screen that you show before the system alert. They apply to requests for
"protected data and resources, including camera, microphone, location, contact, calendar, and
tracking":

> Include only one button and make it clear that it opens the system alert.

> Use a term like "Continue" or "Next" to title the single button in your custom screen or window

> don't provide a way for people to leave the screen or window without viewing the system alert —
> like offering an option to close or cancel.

Developers report rejections for these reasons:

| Reason | Report |
|--------|--------|
| A "Not Now" button on the screen before the location alert. Apple's answer was: "The user should always proceed to the permission request after the message." | [Apple Developer Forums](https://developer.apple.com/forums/thread/817672) |
| A message right after a refusal: "A custom message asks users to reconsider their decision after they deny the permission request." | [Intercom community](https://community.intercom.com/mobile-sdks-24/ios-app-getting-rejected-by-apple-due-to-intercom-camera-permission-dialog-10462) |
| Opening a page of the Settings app through a private URL such as `prefs:root=`. | [Apple Developer Forums](https://developer.apple.com/forums/thread/111324) |

## What Google asks for

The [Android documentation](https://developer.android.com/training/permissions/requesting) wants
the opposite of the single button:

> Don't block the user. Always provide the option to cancel an educational UI flow, such as a flow
> that explains the rationale for requesting permissions.

After a refusal, it gives the same advice as Apple:

> respect the user's decision. Don't link to system settings in an effort to convince the user to
> change their decision.

## What the library does

| Rule | iOS | Android |
|------|-----|---------|
| Buttons on the default pre-prompt | "Continue" only | "Continue" and "Not Now", and the back button closes it |
| After a refusal in the system dialog | No prompt. The state is `blocked`. | No prompt. The state is `denied`, or `blocked` when Android will not ask again. |
| When the user comes back to the feature | The blocked prompt offers Settings | The pre-prompt and the dialog again. When Android no longer shows the dialog, the blocked prompt, in some cases after the pre-prompt |
| Opening Settings | The public settings page of the app | The settings page of the app |

"Comes back to the feature" means the next `check()` or `request()`: a tap on your button, or the
next time a `PermissionGate` mounts.

**Gotcha:** when Android no longer shows the dialog, a request ends in `blocked` at once, and the
library opens the blocked prompt, because otherwise nothing would happen after the tap. Android
does not say whether a dialog appeared. The library goes by the time: an answer within one second
did not come from a person.

## What is left for you

1. **Ask in context.** Ask when the user starts to use the feature, not when the app starts.
2. **Write neutral texts.** Say what the permission is for. Avoid "Allow", "Enable", and "Please"
   in your own prompts, and offers or warnings that push people to agree.
3. **Keep the app useful without access.** Guideline 5.1.1(iv) asks for alternatives, such as
   typing an address instead of sharing the location. Use the `fallback` of `PermissionGate` for
   that.
4. **Write specific usage texts** in `Info.plist`. "The app uses the camera to read QR codes." tells
   the user more than "Camera access is needed." See the
   [list of keys](./ios-privacy-manifest.md#usage-texts).
5. **Be careful with tracking.** For the tracking alert, Apple also rejects incentives, screens
   that look like the alert, and pictures of it.
6. **Check whether you need the permission.** The system photo picker and contact picker need
   none, and Guideline 5.1.1(iii) prefers them.

## If you change the defaults

- **`cancelable: true`** adds "Not Now" to the pre-prompt on iOS. Do not use it for permissions that
  protect data or resources, such as the camera or photos. Notifications are not among them.
- **Your own pre-prompt** (`renderPrePrompt`, or your own screen for the `prePrompt` state) should
  have one button on iOS as well:

  ```tsx
  import { Platform } from "react-native";

  <PermissionGate
    permission="camera"
    prePrompt={{
      title: "Scan QR codes",
      message: "The app uses the camera to read QR codes.",
    }}
    blockedPrompt={{
      title: "Camera is off",
      message: "You can turn on camera access in Settings.",
    }}
    renderPrePrompt={({ config, onConfirm, onCancel }) => (
      <Sheet title={config.title} text={config.message}>
        <SheetButton title="Continue" onPress={onConfirm} />
        {Platform.OS !== "ios" && <SheetButton title="Not now" onPress={onCancel} />}
      </Sheet>
    )}
  >
    <QRScanner />
  </PermissionGate>
  ```

- **No pre-prompt at all** is fine for both stores when a tap already makes the reason clear. Call
  `request()` from the button. See
  [camera access from a button](../recipes/imperative-camera-access.md).
- **Opening the blocked prompt yourself** right after a refusal, for example from `onBlock`,
  brings back the behavior that Apple rejects.

## See also

- [`PermissionGate` and the default prompts](../api/permission-gate.md)
- [Usage texts and privacy manifest](./ios-privacy-manifest.md)
