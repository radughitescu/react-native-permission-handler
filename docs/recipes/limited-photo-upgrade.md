# Recipe: limited photo access

**Problem.** The user shares only some photos with your app: "Limit Access" on iOS, or "Allow limited
access" on Android 14 and later. That works until the user looks for a photo that is not among them.

**Solution.** Show the shared photos, and next to them a button that calls `requestMore()`. It opens the
picker of the system, in which the user adds photos without a visit to Settings.

If your app needs a photo only now and then, such as a profile picture, you need no permission at all.
The photo picker of the system, for example `launchImageLibraryAsync()` of `expo-image-picker`, gives
you the photos that the user selects.

## What you'll use

- [`PermissionGate`](../api/permission-gate.md) with a function as `children`
- [`requestMore()`](../api/use-permission.md#what-it-returns-permission)
- [`expo-media-library`](https://docs.expo.dev/versions/latest/sdk/media-library/)

## Code

```tsx
import * as MediaLibrary from "expo-media-library";
import { useEffect, useReducer } from "react";
import { Button } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function AlbumScreen() {
  const [version, reload] = useReducer((current: number) => current + 1, 0);

  useEffect(() => {
    const subscription = MediaLibrary.addListener(reload);
    return () => subscription.remove();
  }, []);

  return (
    <PermissionGate permission="photos" fallback={<PhotosAreOff />}>
      {({ status, requestMore }) => (
        <>
          <PhotoGrid key={version} />
          {status === "limited" && (
            <Button title="Select more photos" onPress={requestMore} />
          )}
        </>
      )}
    </PermissionGate>
  );
}
```

The status is `limited` before and after the picker, so the library has nothing new to report. The
listener of `expo-media-library` does: it runs when the selection changes, and the grid loads again.

## App config

```json
{
  "plugins": [
    [
      "expo-media-library",
      {
        "photosPermission": "Your photos appear in the album you create.",
        "granularPermissions": ["photo", "video"],
        "preventAutomaticLimitedAccessAlert": true
      }
    ]
  ]
}
```

- `granularPermissions`: without it, Android 13 and later also ask for access to music and audio. Keep
  `"video"` even if you show photos only, because the picker of Android 14 needs both.
- `preventAutomaticLimitedAccessAlert`: without it, iOS brings up its own question about more photos
  after the app starts.

## What `requestMore()` opens

| System | With `limited` access |
|--------|-----------------------|
| iOS 14 and later | The photo picker of iOS, with `expo-media-library` or `react-native-permissions` |
| Android 14 and later | The system dialog. The user can also allow all photos there. |

Older versions have no limited access, so the button does not appear there. Once the user has chosen
"Allow limited access" twice, Android 16 opens the picker without the dialog.

**Important:** the picker of iOS only changes the selection. The user can allow all photos in Settings.

## See also

- [Limited contacts access](./limited-contacts.md)
- [`PermissionStatus`](../api/permissions.md#permissionstatus)
