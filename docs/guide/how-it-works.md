# How It Works

## What `request()` does

`request()` reads the status and takes the next step until there is an answer:

1. **The app has access.** The result is `true`. Nothing appears.
2. **The system dialog can appear.** The pre-prompt opens, if there is one. "Continue" opens the system
   dialog, and its answer is the result.
3. **The system dialog does not appear any more.** The blocked prompt opens and offers Settings. When the
   user returns with access, the result is `true`. "Not Now" ends the request with `false`.
4. **The device does not have the feature.** The result is `false`. Nothing appears.

After a refusal, in the dialog or on a prompt, nothing else opens. The next call starts again with the
first step. A call within half a second after the refusal resolves with `false`, so an effect cannot
bring back a prompt that the user has just closed.

For a list, `request()` does this for one permission after the other, and stops at the first refusal.
The pre-prompt appears once, before the first dialog. When one of the permissions is `blocked`, the
blocked prompt comes first, because the other dialogs would not help.

## Statuses

- **Shared.** Components with the same permission have the same status. When the user allows the camera
  on one screen, the others know it at once.
- **Fresh.** The library reads the status when a component mounts and each time the user returns to the
  app. When the user changes something in Settings, your component renders again.
- **One question at a time.** Two components can ask at the same moment. The prompts and dialogs open one
  after the other. For the same permission, one dialog answers both.
- **One answer for a double tap.** A second `request()` while the first one runs returns the same
  answer. A second `requestMore()` opens no second picker.

## Settings

The blocked prompt opens the settings page of your app. For `notifications` with
`react-native-permissions` 5.1.0 or later, it opens the notification settings.

**Important:** iOS ends the app when the user changes a permission, except for location and
notifications. The app starts again when the user returns, so the `await` on `request()` does not
continue. Your screen mounts again and finds the new status. Save what must survive this, such as a
form that is half filled in.

Android keeps the app running when the user gives access, and ends it when the user takes access away.

## When the component goes away

When a component unmounts while its prompt is open, the prompt closes and `request()` resolves with
`false`. A system dialog stays open. Its answer still counts for all other components.

## Differences between the systems

| | iOS | Android |
|---|-----|---------|
| How often the dialog appears | Once. After "Allow Once" for the location, again after the next start of the app. | Until the user has refused twice. |
| How the app knows that it does not appear any more | A check says so. | Only a request shows it. |
| Buttons of the default pre-prompt | "Continue" | "Continue" and "Not Now" |
| What closes the prompts | Their buttons | Their buttons, and the back button |

**On Android,** the library learns only from a request that no dialog appears any more. Android
remembers a refusal, and the library compares this before and after the request. Where this does not
decide, it goes by the time: an answer within a second did not come from a person. On a slow phone, it
can take one more `request()` to find out.

When a user has refused twice and starts the app again, the first `request()` leads to the blocked
prompt. With an Expo package, it opens at once. With `react-native-permissions` or React Native alone,
the pre-prompt appears once more before it.

**Closing the Android dialog** with the back button is not a refusal. The next `request()` opens the
dialog again, without the pre-prompt.

**Android 16 can lose an answer.** This is
[a bug in React Native](https://github.com/react/react-native/issues/53887), fixed in 0.80.3, 0.81.5,
and 0.83.0. In other versions, `request()` notices it: when no dialog is open and no answer comes for
five seconds, it reads the status again and goes on from there.

## On the web

Expo packages work on the web, too, as far as the browser supports the feature. There is no blocked
prompt, because a website cannot open the settings of the browser. When the status is `blocked`, explain
in your component how to change it there. Without a package for the web, the status is `unavailable`.
