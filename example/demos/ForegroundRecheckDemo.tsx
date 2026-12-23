import { Text, TouchableOpacity, View } from "react-native";
import {
  DefaultBlockedPrompt,
  DefaultPrePrompt,
  usePermissionHandler,
} from "react-native-permission-handler";
import { HandlerStatus, styles } from "./shared";

export default function ForegroundRecheckDemo() {
  const location = usePermissionHandler({
    permission: "locationForeground",
    autoCheck: false,
    recheckOnForeground: true,
  });

  return (
    <View style={styles.demoCard}>
      <Text style={styles.demoTitle}>recheckOnForeground</Text>
      <Text style={styles.demoSubtitle}>
        Change location access in the Settings app, then come back
      </Text>

      <HandlerStatus handler={location} />

      <TouchableOpacity style={styles.primaryBtn} onPress={location.check}>
        <Text style={styles.primaryBtnText}>Show my location</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.secondaryBtn} onPress={location.reset}>
        <Text style={styles.secondaryBtnText}>Reset</Text>
      </TouchableOpacity>

      <DefaultPrePrompt
        visible={location.state === "prePrompt"}
        title="Your position"
        message="Your location shows where you are on the map."
        onConfirm={location.request}
        onCancel={location.dismiss}
      />
      <DefaultBlockedPrompt
        visible={location.state === "blockedPrompt"}
        title="Location is off"
        message="You can turn on location access in Settings."
        onOpenSettings={location.openSettings}
        onDismiss={location.dismissBlocked}
      />
    </View>
  );
}
