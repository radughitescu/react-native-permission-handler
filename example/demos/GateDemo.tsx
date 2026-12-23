import { Text, TouchableOpacity, View } from "react-native";
import { PermissionGate } from "react-native-permission-handler";
import { styles } from "./shared";

export default function GateDemo() {
  return (
    <View style={styles.demoCard}>
      <Text style={styles.demoTitle}>{"<PermissionGate>"}</Text>
      <Text style={styles.demoSubtitle}>Shows its content when the app can use the camera</Text>

      <PermissionGate
        permission="camera"
        prePrompt={{ title: "Scan QR codes", message: "The app uses the camera to read QR codes." }}
        blockedPrompt={{
          title: "Camera is off",
          message: "You can turn on camera access in Settings.",
        }}
        fallback={<Text style={styles.fallback}>You can also type the code.</Text>}
        renderDenied={({ check }) => (
          <View>
            <Text style={styles.fallback}>You can also type the code.</Text>
            <TouchableOpacity style={styles.outlineBtn} onPress={check}>
              <Text style={styles.outlineBtnText}>Scan instead</Text>
            </TouchableOpacity>
          </View>
        )}
      >
        <View style={styles.grantedBox}>
          <Text style={styles.grantedText}>The scanner goes here.</Text>
        </View>
      </PermissionGate>
    </View>
  );
}
