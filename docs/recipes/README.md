# Recipes

Complete solutions for common features. Each page has code that you can copy, and the details that
differ between iOS and Android. For every option, see the [API reference](../api/).

## One permission

- [Camera access from a button](./imperative-camera-access.md): ask in the middle of a form, without
  losing what the user has typed.
- [Voice notes](./voice-note-composer.md): record from a chat, without a pre-prompt.
- [Limited photo access](./limited-photo-upgrade.md): let the user share more photos.
- [Limited contacts access](./limited-contacts.md): let the user share more contacts on iOS 18 and
  later.
- [Precise or approximate location](./location-accuracy.md): show an area instead of a pin when the
  location is approximate.

## Several permissions

- [Several permissions in one flow](./onboarding-wall.md): camera and microphone for a video call.
- [Background location](./background-location.md): ask in two steps, and meet the rules of both
  stores.
- [Speech recognition](./speech-recognition.md): two permissions on iOS, one on Android.
- [Bluetooth device pairing](./ble-device-pairing.md): the right permissions for every platform and
  Android version.

## Reliability and testing

- [Permission changes outside the app](./recheck-on-foreground.md): notice what the user changes in
  Settings.
- [Background location after a restart](./stale-permission-state.md): keep a refusal in mind with
  `expo-location` on iOS.
- [Android status normalization](./android-normalization.md): correct the answers of
  `react-native-permissions`.
- [Testing](./testing-with-testing-engine.md): test screens without a system dialog.
