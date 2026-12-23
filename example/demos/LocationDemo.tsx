import { Text, TouchableOpacity, View } from "react-native";
import { PermissionGate } from "react-native-permission-handler";
import { styles } from "./shared";

export default function LocationDemo() {
  return (
    <View style={styles.demoCard}>
      <Text style={styles.demoTitle}>Background location</Text>
      <Text style={styles.demoSubtitle}>Asks for background location when the map is visible</Text>

      <PermissionGate
        permission="locationForeground"
        prePrompt={{ title: "Your route", message: "Your location draws the route of your run." }}
        blockedPrompt={{
          title: "Location is off",
          message: "You can turn on location access in Settings.",
        }}
        renderDenied={({ check }) => (
          <TouchableOpacity style={styles.outlineBtn} onPress={check}>
            <Text style={styles.outlineBtnText}>Show my route</Text>
          </TouchableOpacity>
        )}
      >
        <View style={styles.grantedBox}>
          <Text style={styles.grantedText}>The map goes here.</Text>
        </View>
        <BackgroundCard />
      </PermissionGate>
    </View>
  );
}

function BackgroundCard() {
  return (
    <PermissionGate
      permission="locationBackground"
      prePrompt={{
        title: "Record with the screen off",
        message:
          "The app collects location data to record your run, even when the app is closed or not in use.",
      }}
      blockedPrompt={{
        title: "Recording stops when the screen is off",
        message: "You can allow location access all the time in Settings.",
      }}
      renderPrePrompt={({ config, onConfirm }) => (
        <View style={styles.activePrompt}>
          <Text style={styles.activePromptTitle}>{config.title}</Text>
          <Text style={styles.activePromptText}>{config.message}</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={onConfirm}>
            <Text style={styles.primaryBtnText}>Continue</Text>
          </TouchableOpacity>
        </View>
      )}
      renderBlockedPrompt={({ config, onOpenSettings }) => (
        <View style={styles.activePrompt}>
          <Text style={styles.activePromptTitle}>{config.title}</Text>
          <Text style={styles.activePromptText}>{config.message}</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={onOpenSettings}>
            <Text style={styles.primaryBtnText}>Open Settings</Text>
          </TouchableOpacity>
        </View>
      )}
    >
      <View style={styles.grantedBox}>
        <Text style={styles.grantedText}>Your run is recorded with the screen off.</Text>
      </View>
    </PermissionGate>
  );
}
