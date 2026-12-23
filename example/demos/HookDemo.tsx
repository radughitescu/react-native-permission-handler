import { Text, TouchableOpacity, View } from "react-native";
import {
  DefaultBlockedPrompt,
  DefaultPrePrompt,
  usePermissionHandler,
} from "react-native-permission-handler";
import { HandlerStatus, styles } from "./shared";

export default function HookDemo() {
  const camera = usePermissionHandler({
    permission: "camera",
    autoCheck: false,
    onGrant: () => console.log("onGrant"),
    onDeny: () => console.log("onDeny"),
    onBlock: () => console.log("onBlock"),
    onSettingsReturn: (granted) => console.log("onSettingsReturn", granted),
  });

  return (
    <View style={styles.demoCard}>
      <Text style={styles.demoTitle}>usePermissionHandler</Text>
      <Text style={styles.demoSubtitle}>Asks when you tap the button</Text>

      <HandlerStatus handler={camera} />

      {camera.isGranted ? (
        <View style={styles.grantedBox}>
          <Text style={styles.grantedText}>The scanner goes here.</Text>
        </View>
      ) : (
        <TouchableOpacity style={styles.primaryBtn} onPress={camera.check}>
          <Text style={styles.primaryBtnText}>Scan a QR code</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity style={styles.secondaryBtn} onPress={camera.reset}>
        <Text style={styles.secondaryBtnText}>Reset</Text>
      </TouchableOpacity>

      <DefaultPrePrompt
        visible={camera.state === "prePrompt"}
        title="Scan QR codes"
        message="The app uses the camera to read QR codes."
        onConfirm={camera.request}
        onCancel={camera.dismiss}
      />
      <DefaultBlockedPrompt
        visible={camera.state === "blockedPrompt"}
        title="Camera is off"
        message="You can turn on camera access in Settings."
        onOpenSettings={camera.openSettings}
        onDismiss={camera.dismissBlocked}
      />
    </View>
  );
}
