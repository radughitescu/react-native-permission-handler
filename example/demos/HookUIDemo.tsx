import { Text, TouchableOpacity, View } from "react-native";
import { usePermissionHandler } from "react-native-permission-handler";
import { HandlerStatus, styles } from "./shared";

export default function HookUIDemo() {
  const microphone = usePermissionHandler({
    permission: "microphone",
    autoCheck: false,
    prePrompt: {
      title: "Voice notes",
      message: "The microphone records the voice notes that you send.",
    },
    blockedPrompt: {
      title: "Microphone is off",
      message: "You can turn on microphone access in Settings.",
    },
    renderPrePrompt: ({ config, onConfirm }) => (
      <View style={styles.activePrompt}>
        <Text style={styles.activePromptTitle}>{config.title}</Text>
        <Text style={styles.activePromptText}>{config.message}</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={onConfirm}>
          <Text style={styles.primaryBtnText}>Continue</Text>
        </TouchableOpacity>
      </View>
    ),
    renderBlockedPrompt: ({ config, onOpenSettings, onDismiss }) => (
      <View style={styles.activePrompt}>
        <Text style={styles.activePromptTitle}>{config.title}</Text>
        <Text style={styles.activePromptText}>{config.message}</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={onOpenSettings}>
          <Text style={styles.primaryBtnText}>Open Settings</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryBtn} onPress={onDismiss}>
          <Text style={styles.secondaryBtnText}>Not now</Text>
        </TouchableOpacity>
      </View>
    ),
  });

  return (
    <View style={styles.demoCard}>
      <Text style={styles.demoTitle}>renderPrePrompt and ui</Text>
      <Text style={styles.demoSubtitle}>Shows your own prompts inside the screen</Text>

      <HandlerStatus handler={microphone} />

      {microphone.ui}

      {microphone.isGranted && (
        <View style={styles.grantedBox}>
          <Text style={styles.grantedText}>The recorder goes here.</Text>
        </View>
      )}

      {microphone.ui === null && !microphone.isGranted && (
        <TouchableOpacity style={styles.primaryBtn} onPress={microphone.check}>
          <Text style={styles.primaryBtnText}>Record a voice note</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity style={styles.secondaryBtn} onPress={microphone.reset}>
        <Text style={styles.secondaryBtnText}>Reset</Text>
      </TouchableOpacity>
    </View>
  );
}
