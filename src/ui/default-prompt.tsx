import { useEffect, useState } from "react";
import {
  Modal,
  type ModalProps,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  processColor,
  useColorScheme,
} from "react-native";
import { readableOn } from "../core/contrast";
import type { PromptKind } from "../core/prompt-texts";
import { readConfig } from "../flow/config";
import { watchForeground } from "../flow/foreground";
import { reportMistake } from "../system/warn-once";
import type { PromptProps } from "../types";

const MOMENT_MS = 500;
const MOMENTS_PER_ATTEMPT = 2;
const MOST_MOMENTS = 6;

const EVERY_ORIENTATION: ModalProps["supportedOrientations"] = [
  "portrait",
  "portrait-upside-down",
  "landscape",
  "landscape-left",
  "landscape-right",
];

const THEMES = {
  light: {
    card: "#FFFFFF",
    title: "#111111",
    message: "#4A4A4F",
    accent: "#0066CC",
    link: "#0066CC",
  },
  dark: {
    card: "#1C1C1E",
    title: "#FFFFFF",
    message: "#C7C7CC",
    accent: "#0066CC",
    link: "#6CB4FF",
  },
};

function useOpenedModal(permissions: readonly string[], onNeverShown: () => void) {
  const [moment, setMoment] = useState(1);
  const [isShown, setIsShown] = useState(false);
  const isWatched = Platform.OS === "ios" && process.env.NODE_ENV !== "test";

  useEffect(() => {
    if (!isWatched || isShown) return;
    const watch = watchForeground(MOMENT_MS, () => {
      if (moment < MOST_MOMENTS) return setMoment(moment + 1);
      reportMistake(
        "prompt-not-shown",
        `iOS could not show the prompt for "${permissions.join(", ")}", because another modal is open. Close that modal first, or render the prompt inside of it.`,
      );
      onNeverShown();
    });
    return watch.stop;
  }, [isWatched, isShown, moment, permissions, onNeverShown]);

  return {
    attempt: Math.ceil(moment / MOMENTS_PER_ATTEMPT),
    markAsShown: () => setIsShown(true),
  };
}

interface DefaultPromptProps {
  kind: PromptKind;
  prompt: PromptProps;
  onNeverShown: () => void;
}

export function DefaultPrompt({ kind, prompt, onNeverShown }: DefaultPromptProps) {
  const { title, message, confirmLabel, dismissLabel, permissions, confirm, dismiss } = prompt;
  const { attempt, markAsShown } = useOpenedModal(permissions, onNeverShown);
  const theme = THEMES[useColorScheme() === "dark" ? "dark" : "light"];
  const accent = readConfig().accentColor ?? theme.accent;
  const hasDismissButton = kind === "blockedPrompt" || Platform.OS !== "ios";

  return (
    <Modal
      key={attempt}
      transparent
      statusBarTranslucent
      animationType="fade"
      supportedOrientations={EVERY_ORIENTATION}
      onRequestClose={dismiss}
      onOrientationChange={markAsShown}
      onShow={markAsShown}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: theme.card }]} accessibilityViewIsModal>
          <ScrollView style={styles.texts} alwaysBounceVertical={false}>
            <Text style={[styles.title, { color: theme.title }]} accessibilityRole="header">
              {title}
            </Text>
            <Text style={[styles.message, { color: theme.message }]}>{message}</Text>
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            onPress={confirm}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: accent },
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.label, { color: readableOn(processColor(accent)) }]}>
              {confirmLabel}
            </Text>
          </Pressable>
          {hasDismissButton ? (
            <Pressable
              accessibilityRole="button"
              onPress={dismiss}
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            >
              <Text style={[styles.label, { color: theme.link }]}>{dismissLabel}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  card: {
    width: "100%",
    maxWidth: 400,
    maxHeight: "100%",
    padding: 20,
    borderRadius: 20,
  },
  texts: { flexGrow: 0, flexShrink: 1, marginBottom: 20 },
  title: { fontSize: 20, fontWeight: "600", textAlign: "center", marginBottom: 8 },
  message: { fontSize: 16, lineHeight: 22, textAlign: "center" },
  button: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
  },
  label: { fontSize: 17, fontWeight: "600", textAlign: "center" },
  pressed: { opacity: 0.6 },
});
