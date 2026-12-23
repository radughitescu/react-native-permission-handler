# Recipe: limited photo access

**Problem.** The user shares only some photos with your app, with "Limit Access" on iOS or "Allow
limited access" on Android 14 and later. That works until the user looks for a photo that is not
among them.

**Solution.** Show the shared photos, and next to them a button that opens the system picker.
`requestFullAccess()` does that, and the user can add photos without a visit to Settings.

If your app needs a photo only now and then, such as a profile picture, you need no permission at
all. The system photo picker, for example `launchImageLibraryAsync()` from `expo-image-picker`, gives
you the photos that the user selects.

## What you'll use

- [`PermissionGate`](../api/permission-gate.md) with `renderLimited`
- [`requestFullAccess()`](../api/use-permission-handler.md#actions)
- [`expo-media-library`](https://docs.expo.dev/versions/latest/sdk/media-library/)

## Code

```tsx
import * as MediaLibrary from "expo-media-library";
import { useEffect, useReducer } from "react";
import { Button, View } from "react-native";
import { PermissionGate } from "react-native-permission-handler";

export function PhotosScreen() {
  return (
    <PermissionGate
      permission="mediaLibrary"
      prePrompt={{
        title: "Your photos",
        message: "Choose the photos for your album.",
      }}
      blockedPrompt={{
        title: "Photos are off",
        message: "You can turn on photo access in Settings.",
      }}
      renderLimited={(photos) => <LimitedPhotos selectMore={photos.requestFullAccess} />}
    >
      <PhotoGrid />
    </PermissionGate>
  );
}

function LimitedPhotos({ selectMore }: { selectMore: () => Promise<unknown> }) {
  const [version, reload] = useReducer((current: number) => current + 1, 0);

  useEffect(() => {
    const subscription = MediaLibrary.addListener(reload);
    return () => subscription.remove();
  }, []);

  return (
    <View>
      <PhotoGrid key={version} />
      <Button
        title="Select more photos"
        onPress={async () => {
          await selectMore();
          reload();
        }}
      />
    </View>
  );
}
```

The status is `limited` before and after the picker, so the hook has nothing new to report. Load the
photos again yourself, as `key={version}` does here. On Android, `requestFullAccess()` resolves when
the user has finished. On iOS it resolves as soon as the picker opens, and the listener reports the
new selection.

## App config

```json
{
  "plugins": [
    [
      "expo-media-library",
      {
        "photosPermission": "Your photos appear in the album that you create.",
        "granularPermissions": ["photo", "video"],
        "preventAutomaticLimitedAccessAlert": true
      }
    ]
  ]
}
```

- `granularPermissions`: without it, Android 13 and later also ask for access to music and audio.
  Keep `"video"` even if you show photos only, because the picker on Android 14 needs both.
- `preventAutomaticLimitedAccessAlert`: without it, iOS brings up its own question about more
  photos after the app starts.

## With a prompt instead of a button

`LimitedUpgradePrompt` is a modal with the same offer. Keep its visibility in your own state:

```tsx
import { useState } from "react";
import { LimitedUpgradePrompt } from "react-native-permission-handler";

function MorePhotosPrompt({ onSelectMore }: { onSelectMore: () => void }) {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <LimitedUpgradePrompt
      visible={isOpen}
      title="Missing a photo?"
      message="This app sees only the photos that you selected."
      onUpgrade={() => {
        setIsOpen(false);
        onSelectMore();
      }}
      onDismiss={() => setIsOpen(false)}
    />
  );
}
```

**Gotcha:** iOS closes the picker together with a modal that is on its way out. The component above
waits until it is gone before it calls `onUpgrade`. With a `Modal` of your own, call
`requestFullAccess()` in its `onDismiss`.

## Differences between the backends

| | `expo-media-library` | `react-native-permissions` |
|---|----------------------|----------------------------|
| Permission | `"mediaLibrary"` | `Permissions.PHOTO_LIBRARY` from `/rnp` |
| iOS 14 and later | Resolves when the picker opens. | Resolves when the picker closes, so you need no listener. |
| Android 14 and later | Opens the system dialog again. The user can also allow all photos there. | Does not report `limited`. With `READ_MEDIA_VISUAL_USER_SELECTED` in the manifest, a selection counts as a refusal. Without it, the status is `granted` until some time after the app goes to the background. |

`requestFullAccess()` throws on older systems. The status is never `limited` there, so the button
does not appear.

**Important:** the iOS picker changes the selection only. The user can allow all photos in Settings.

## See also

- [Limited contacts access](./limited-contacts.md)
- [Limited access by engine](../api/engines.md#limited-access)
