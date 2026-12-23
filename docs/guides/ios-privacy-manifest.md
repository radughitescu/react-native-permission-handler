# Usage texts and privacy manifest

Two files describe how an iOS app uses private data. `Info.plist` holds the texts that the system
dialogs show. App Store Connect checks the second one, the privacy manifest
`PrivacyInfo.xcprivacy`, when you upload the app.

## Usage texts

iOS shows a text of yours in every permission dialog except the one for notifications. Without the
text, no dialog appears: the app crashes, or the permission counts as refused.

| Permission | Key in `Info.plist` | Option of the Expo config plugin |
|------------|---------------------|----------------------------------|
| Camera | `NSCameraUsageDescription` | `cameraPermission` of `expo-camera` or `expo-image-picker` |
| Microphone | `NSMicrophoneUsageDescription` | `microphonePermission` of `expo-camera` or `expo-audio` |
| Photos | `NSPhotoLibraryUsageDescription` | `photosPermission` of `expo-media-library` or `expo-image-picker` |
| Photos, add only | `NSPhotoLibraryAddUsageDescription` | `savePhotosPermission` of `expo-media-library` |
| Location | `NSLocationWhenInUseUsageDescription` | `locationWhenInUsePermission` of `expo-location` |
| Background location | `NSLocationAlwaysAndWhenInUseUsageDescription`, in addition to the one above | `locationAlwaysAndWhenInUsePermission` of `expo-location` |
| Contacts | `NSContactsUsageDescription` | `contactsPermission` of `expo-contacts` |
| Calendar | `NSCalendarsFullAccessUsageDescription` | `calendarPermission` of `expo-calendar` |
| Calendar, add only | `NSCalendarsWriteOnlyAccessUsageDescription` | `writeOnlyCalendarPermission` of `expo-calendar`, together with `writeOnlyAccess: true` |
| Reminders | `NSRemindersFullAccessUsageDescription` | `remindersPermission` of `expo-calendar` |
| Tracking | `NSUserTrackingUsageDescription` | `userTrackingPermission` of `expo-tracking-transparency` |
| Motion | `NSMotionUsageDescription` | `motionPermission` of `expo-sensors` |
| Bluetooth | `NSBluetoothAlwaysUsageDescription` | |
| Speech recognition | `NSSpeechRecognitionUsageDescription` | `speechRecognitionPermission` of `expo-speech-recognition` |
| Music library | `NSAppleMusicUsageDescription` | |
| Face ID | `NSFaceIDUsageDescription` | `faceIDPermission` of `expo-local-authentication` |
| Siri | `NSSiriUsageDescription` | |

If your app still runs on iOS 16, also add `NSCalendarsUsageDescription` and
`NSRemindersUsageDescription`. The plugin of `expo-calendar` does that for you.

Say what the app does, in one active sentence: "The app uses the camera to read QR codes." The
[App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage)
(5.1.1) ask for texts that "clearly and completely describe your use of the data". The default texts
of the Expo plugins, such as "Allow $(PRODUCT_NAME) to access your camera", do not do that.

In an Expo app, set the texts in the app config and build the app again:

```json
{
  "plugins": [
    [
      "expo-camera",
      { "cameraPermission": "The app uses the camera to read QR codes." }
    ]
  ]
}
```

**Gotcha:** `false` instead of a text removes the key from the whole app, not only for that plugin.
With `microphonePermission: false` for `expo-camera`, the text of `expo-audio` can disappear, and the
app can no longer ask for the microphone.

With `react-native-permissions`, each permission also has to be listed. The
[setup steps](https://github.com/zoontek/react-native-permissions#ios) name the place:
`setup_permissions` in the `Podfile`, or `ios/react-native-permissions.json` with Swift Package
Manager. In an Expo app, use the option `iosPermissions` of its config plugin.

## Privacy manifest

The manifest lists why an app calls certain system functions, such as reading a file date or the
user defaults. App Store Connect has refused apps without these reasons since May 1, 2024.
Permissions are not part of the list: camera, microphone, or location access needs a usage text, but
no reason in the manifest.

`react-native-permission-handler` has no native code, so there is nothing to declare for it.
`react-native-permissions` and the Expo modules that need a manifest bring their own.

`pod install` collects the reasons of all pods and writes them into the manifest of your app. React
Native does this by default. What remains for you:

- The reasons for native code of your own
- The data that your app collects, under `NSPrivacyCollectedDataTypes`
- `NSPrivacyTracking` and `NSPrivacyTrackingDomains`, if your app tracks users

In an Expo app, add them under
[`ios.privacyManifests`](https://docs.expo.dev/guides/apple-privacy/) in the app config. Otherwise
edit `PrivacyInfo.xcprivacy` in Xcode.

## See also

- [Permission requests and App Review](./app-review.md)
- Apple: [required reasons](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api)
- Apple: [data use in privacy manifests](https://developer.apple.com/documentation/bundleresources/describing-data-use-in-privacy-manifests)
