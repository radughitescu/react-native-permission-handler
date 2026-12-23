# Recipe: background location after a restart

**Problem.** On iOS, the user allows location "While Using the App" and refuses "Always Allow".
`expo-location` knows about the refusal only until the app ends. After the next start it reports
`undetermined` again ([expo/expo#42084](https://github.com/expo/expo/issues/42084)). Your app shows
its explanation, the user taps "Continue", and no dialog appears.

**Solution.** Remember in the storage of your app that you have asked. The entry for
`locationBackground` below turns that into a `blocked` status, and the user gets the way to Settings
instead.

## What you'll use

- [`createExpoEngine`](../api/engines.md#createexpoengine) with your own entry for
  `locationBackground`
- [`expo-location`](https://docs.expo.dev/versions/latest/sdk/location/)
- [`@react-native-async-storage/async-storage`](https://github.com/react-native-async-storage/async-storage),
  or another storage

## Code

```ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { Platform } from "react-native";
import { setDefaultEngine } from "react-native-permission-handler";
import { createExpoEngine } from "react-native-permission-handler/expo";

const ASKED = "background-location-asked";

const backgroundLocation = {
  get: async () => {
    const answer = await Location.getBackgroundPermissionsAsync();
    const hasAsked = Platform.OS === "ios" && (await AsyncStorage.getItem(ASKED)) !== null;
    return hasAsked && !answer.granted
      ? { ...answer, status: "denied", canAskAgain: false }
      : answer;
  },
  request: async () => {
    await AsyncStorage.setItem(ASKED, "yes");
    return Location.requestBackgroundPermissionsAsync();
  },
};

setDefaultEngine(createExpoEngine({ permissions: { locationBackground: backgroundLocation } }));
```

Run this once, before the first render. The other Expo permissions still work as before.

The hooks and gates need no change. After a restart, `check()` finds `blocked`, and the state becomes
`blockedPrompt`.

**Gotcha:** the gate offers Settings in two cases in which iOS could still ask: after the user has
reset "Location & Privacy" in the iOS settings, and when the first request showed no dialog because the
user had chosen "Allow Once".

`react-native-permissions` 5.5.3 and later remember the request by themselves, so
`Permissions.LOCATION_ALWAYS` needs no such entry.

## See also

- [Background location](./background-location.md)
- [Permission changes outside the app](./recheck-on-foreground.md)
