import { Modal, StyleSheet, Text, View } from "react-native";
import { type PromptProps, usePermission } from "react-native-permission-handler";
import { Card, LinkButton, Placeholder, PrimaryButton, Statuses } from "./shared";

function Sheet({ title, message, confirmLabel, dismissLabel, confirm, dismiss }: PromptProps) {
  return (
    <Modal animationType="slide" onRequestClose={dismiss} transparent>
      <View style={styles.sheet}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.message}>{message}</Text>
        <PrimaryButton title={confirmLabel} onPress={confirm} />
        {dismissLabel && <LinkButton title={dismissLabel} onPress={dismiss} />}
      </View>
    </Modal>
  );
}

export function OwnPromptDemo() {
  const microphone = usePermission("microphone", {
    prePrompt: {
      title: "Voice notes",
      message: "The microphone records the voice notes that you send.",
      render: Sheet,
    },
    blockedPrompt: { render: Sheet },
  });

  return (
    <Card title="Your own prompt" description="Shows a sheet instead of the default prompts">
      <Statuses of={microphone.statuses} />
      {microphone.isGranted ? (
        <Placeholder text="The recorder goes here." />
      ) : (
        <PrimaryButton title="Record a voice note" onPress={microphone.request} />
      )}
      {microphone.prompt}
    </Card>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    bottom: 0,
    left: 0,
    padding: 28,
    position: "absolute",
    right: 0,
  },
  title: { fontSize: 20, fontWeight: "700", marginBottom: 8 },
  message: { fontSize: 16, color: "#444", marginBottom: 12 },
});
