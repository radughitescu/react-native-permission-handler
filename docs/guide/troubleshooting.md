# Troubleshooting

Development builds log these problems with a link to this page. Each message appears once. Production
builds log nothing.

## Messages

### No package

> "camera" is unavailable, because no installed package provides it.

Install the package that the message names, and build the app again. If the package is installed, the
running app was built before that.

Expo Go contains only a part of the packages. For the others, make a
[development build](https://docs.expo.dev/develop/development-builds/introduction/).

In a test with Jest or Vitest, no package can ask. Call [`mockPermissions()`](./testing.md) at its start.

### Unknown name

> "cammera" is not a known permission.

Use one of the [names](../api/permissions.md#names), a native name such as
`"android.permission.READ_SMS"`, or a
[permission of your own](../api/permissions.md#permissions-of-your-own).

### Unavailable on iOS

> "bluetooth" is unavailable. If this device supports it, react-native-permissions was built without it.

`react-native-permissions` contains only the permissions that you list for iOS. Add the one that the
message names:

- In an app without Expo, to `setup_permissions` in the `Podfile`. Then run `pod install`.
- In an Expo app, to `iosPermissions` of the config plugin.

Build the app again after that. When the device does not have the feature, nothing is wrong, and the
status is correct.

### No dialog on Android

> Android answered the request for "camera" without a dialog.

There are two possible reasons:

- `AndroidManifest.xml` does not list the permission. Add the
  [entries](../api/permissions.md#android-permissions-behind-the-names), and build the app again.
- You have refused the permission twice before. Then Android does not ask any more. To
  [be asked again](./getting-started.md#try-it-more-than-once), reset the app.

### No answer on iOS

> iOS showed no dialog for "camera" and gave no answer.

`Info.plist` has no [usage text](../guides/ios-privacy-manifest.md#usage-texts) for this permission. Add it, and
build the app again.

### Prompt not rendered

> request() for "camera" has to show a prompt, but the screen does not render it.

`request()` needs a place for its prompts. Add `prompt` to the JSX of your component:

```tsx
import { Button, View } from "react-native";
import { usePermission } from "react-native-permission-handler";

export function ScanButton({ openScanner }: { openScanner: () => void }) {
  const camera = usePermission("camera");

  const scan = async () => {
    if (await camera.request()) openScanner();
  };

  return (
    <View>
      <Button title="Scan" onPress={scan} />
      {camera.prompt}
    </View>
  );
}
```

If it is there, look for a `return` above it that leaves the prompt out, for example while the status is
`denied`.

### Prompt not shown

> iOS could not show the prompt for "photos", because another modal is open.

iOS shows one modal at a time. Close your modal before you call `request()`, or render the prompt
[inside of it](./prompts.md#prompts-and-other-modals).

### Button says Allow

> The button of the pre-prompt for "camera" says "Allow".

Apple rejects apps for this, because the button looks like the one in the system dialog. Set
`confirmLabel` to "Continue" or "Next". See
[permission requests and App Review](../guides/app-review.md).

### Gate without fallback

> The gate for "camera" shows nothing without access.

A user who refuses would look at an empty screen. Pass a `fallback` with another way to go on, or a
button that asks again. Pass `fallback={null}` if the empty space is on purpose.

### Empty list

> The list of permissions is empty.

The hook or the function got `[]`. An empty list never counts as access, so `request()` resolves with
`false`.

### Package failed

> Requesting "camera" failed.

The package that asks for the permission has thrown an error. The log contains it. `request()` resolves
with `false`, and the next call tries again.

## Other problems

### The app crashes when it asks for a permission

iOS ends an app that asks without a usage text. Add the
[key for the permission](../guides/ios-privacy-manifest.md#usage-texts) to `Info.plist`, and build the app
again.

### The dialog shows texts that are not yours

In Expo Go, the dialogs show the texts of Expo Go. Yours appear in a development build.

### The dialog does not appear a second time

The system remembers the answer. [Reset the permissions](./getting-started.md#try-it-more-than-once) of
the app.

### The app starts again after a visit to Settings

iOS ends an app when the user changes its permissions. See
[How it works](./how-it-works.md#settings).

### A test hangs after a press on a button

Press it with `userEvent` instead of `fireEvent`. See [Testing](./testing.md#example).
