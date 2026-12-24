# Guide: permission requests and App Review

Apple rejects apps whose permission screens steer people towards "Allow". This page lists what Apple
and Google ask for, what the library does by default, and what is left for you to do.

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
| Buttons of the pre-prompt | "Continue" only | "Continue" and "Not Now", and the back button closes it |
| After a refusal in the system dialog | Nothing opens. `request()` resolves with `false`. | The same |
| When the user comes back to the feature | The blocked prompt offers Settings. | The pre-prompt and the dialog appear again. After the second refusal, the blocked prompt offers Settings. |
| Opening Settings | The public settings page of the app | The settings page of the app |

"Comes back to the feature" means the next `request()`: a tap on your button, or the next time that a
`PermissionGate` mounts.

A development build also warns when the button of a pre-prompt says "Allow" on iOS.

## What is left for you

1. **Ask in context.** Ask when the user starts to use the feature, not when the app starts.
2. **Write neutral texts.** Say what the permission is for. Avoid "Allow", "Enable", and "Please" in
   your own prompts, and offers or warnings that push people to agree.
3. **Keep the app useful without access.** Guideline 5.1.1(iv) asks for alternatives, such as typing an
   address instead of sharing the location. Use the `fallback` of `PermissionGate` for that.
   [Guideline 5.1.2(i)](https://developer.apple.com/app-store/review/guidelines/#data-use-and-sharing)
   goes further for notifications, location, and tracking: an app may not require them for a feature,
   and may not give a reward for them.
4. **Write specific usage texts** in `Info.plist`. "The app uses the camera to read QR codes." tells the
   user more than "Camera access is needed." See the
   [list of keys](./ios-privacy-manifest.md#usage-texts).
5. **Be careful with tracking.** Apple also rejects incentives, screens that look like the system
   dialog, and pictures of it. See the [recipe](../recipes/tracking.md).
6. **Check whether you need the permission.** The photo picker and the contact picker of the system need
   none, and Guideline 5.1.1(iii) prefers them.

## If you change the prompts

- **A pre-prompt of your own** needs a single button on iOS, and no other way to close it. It gets no
  `dismissLabel` there, so that [one component](../guide/prompts.md#your-own-look) can fit both systems.
- **No pre-prompt at all** is fine for both stores when a tap already makes the reason clear, such as a
  tap on "Scan ticket".
- **A second question right after a refusal** is what Apple rejects. When `request()` resolves with
  `false`, go on without the feature. Do not open an alert that asks to reconsider.

## See also

- [Prompts](../guide/prompts.md)
- [Usage texts and privacy manifest](./ios-privacy-manifest.md)
