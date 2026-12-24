# Recipe: tracking

**Problem.** An ad or analytics SDK wants to know whether it may track the user, before it starts. On
iOS, that takes the dialog of App Tracking Transparency.

**Solution.** Wait for `requestPermission("tracking")` before you start the SDK. It needs no component,
and the app works the same with each answer.

## What you'll use

- [`requestPermission`](../api/functions.md#requestpermission)
- [`expo-tracking-transparency`](https://docs.expo.dev/versions/latest/sdk/tracking-transparency/), or
  `react-native-permissions`

## Code

```tsx
import { useEffect } from "react";
import { requestPermission } from "react-native-permission-handler";

async function startAds() {
  const mayTrack = await requestPermission("tracking");
  initializeAds({ personalized: mayTrack });
}

export function App() {
  useEffect(() => {
    void startAds();
  }, []);

  return <RootNavigator />;
}
```

iOS shows the dialog only while the app is active, and answers without a dialog otherwise. The library
waits for that moment, so the call is safe at the start of the app.

On Android, the result is `true` without a dialog.

**Important:** no feature may depend on the answer, and nothing may be offered for a "yes". See
[App Review Guideline 5.1.2(i)](https://developer.apple.com/app-store/review/guidelines/#data-use-and-sharing).

**Important:** the usage text `NSUserTrackingUsageDescription` has to be in `Info.plist`. Declare the
tracking in the [privacy manifest](../guides/ios-privacy-manifest.md#privacy-manifest) as well.

## See also

- [Permission requests and App Review](../guides/app-review.md)
