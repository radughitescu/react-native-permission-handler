import { Text, TouchableOpacity, View } from "react-native";
import {
  DefaultBlockedPrompt,
  DefaultPrePrompt,
  useMultiplePermissions,
} from "react-native-permission-handler";
import { styles } from "./shared";

const permissions = [
  {
    permission: "camera",
    prePrompt: { title: "Your video", message: "The camera shows you to the others in the call." },
    blockedPrompt: {
      title: "Camera is off",
      message: "You can turn on camera access in Settings.",
    },
  },
  {
    permission: "microphone",
    prePrompt: { title: "Your voice", message: "The microphone lets the others hear you." },
    blockedPrompt: {
      title: "Microphone is off",
      message: "You can turn on microphone access in Settings.",
    },
  },
];

export default function MultiDemo() {
  const access = useMultiplePermissions({
    permissions,
    strategy: "sequential",
    onAllGranted: () => console.log("onAllGranted"),
  });

  const active = permissions.find((entry) => entry.permission === access.activePermission);
  const handler = active && access.handlers[active.permission];

  return (
    <View style={styles.demoCard}>
      <Text style={styles.demoTitle}>useMultiplePermissions</Text>
      <Text style={styles.demoSubtitle}>Asks for the camera, then for the microphone</Text>

      {permissions.map(({ permission }) => (
        <View key={permission} style={styles.statusRow}>
          <Text style={styles.label}>{permission}</Text>
          <Text style={styles.value}>{access.statuses[permission]}</Text>
        </View>
      ))}

      {access.allGranted ? (
        <View style={styles.grantedBox}>
          <Text style={styles.grantedText}>The call goes here.</Text>
        </View>
      ) : (
        <TouchableOpacity style={styles.primaryBtn} onPress={access.request}>
          <Text style={styles.primaryBtnText}>Join the call</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity style={styles.secondaryBtn} onPress={access.reset}>
        <Text style={styles.secondaryBtnText}>Reset</Text>
      </TouchableOpacity>

      {active && handler && (
        <>
          <DefaultPrePrompt
            {...active.prePrompt}
            visible={handler.state === "prePrompt"}
            onConfirm={handler.request}
            onCancel={handler.dismiss}
          />
          <DefaultBlockedPrompt
            {...active.blockedPrompt}
            visible={handler.state === "blockedPrompt"}
            onOpenSettings={handler.openSettings}
            onDismiss={handler.dismissBlocked}
          />
        </>
      )}
    </View>
  );
}
