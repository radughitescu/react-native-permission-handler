import { StatusBar } from "expo-status-bar";
import { type ComponentType, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { configurePermissions } from "react-native-permission-handler";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ContactsDemo } from "./demos/ContactsDemo";
import { ErrorBoundary } from "./demos/ErrorBoundary";
import { GateDemo } from "./demos/GateDemo";
import { HookDemo } from "./demos/HookDemo";
import { LocationDemo } from "./demos/LocationDemo";
import { OwnPromptDemo } from "./demos/OwnPromptDemo";
import { SeveralDemo } from "./demos/SeveralDemo";

configurePermissions({
  accentColor: "#0057b8",
  onEvent: ({ type, permissions, status }) => console.log(type, permissions.join(", "), status),
});

interface Demo {
  title: string;
  description: string;
  Screen: ComponentType;
}

const DEMOS: Demo[] = [
  { title: "usePermission", description: "Ask when the user taps a button", Screen: HookDemo },
  { title: "<PermissionGate>", description: "Show a screen only with access", Screen: GateDemo },
  {
    title: "Several permissions",
    description: "Camera and microphone, one after the other",
    Screen: SeveralDemo,
  },
  {
    title: "Location",
    description: "While the app is open, and in the background",
    Screen: LocationDemo,
  },
  {
    title: "Limited contacts",
    description: "Let the user select more contacts (iOS 18 and later)",
    Screen: ContactsDemo,
  },
  {
    title: "Your own prompt",
    description: "Replace the default prompts with a component of yours",
    Screen: OwnPromptDemo,
  },
];

export default function App() {
  const [demo, setDemo] = useState<Demo | null>(null);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.title}>react-native-permission-handler</Text>
          <Text style={styles.subtitle}>Example App</Text>
          {demo ? (
            <>
              <TouchableOpacity style={styles.back} onPress={() => setDemo(null)}>
                <Text style={styles.backText}>{"← Back"}</Text>
              </TouchableOpacity>
              <ErrorBoundary>
                <demo.Screen />
              </ErrorBoundary>
            </>
          ) : (
            <View style={styles.menu}>
              {DEMOS.map((entry) => (
                <TouchableOpacity
                  key={entry.title}
                  style={styles.entry}
                  onPress={() => setDemo(entry)}
                >
                  <Text style={styles.entryTitle}>{entry.title}</Text>
                  <Text style={styles.entryText}>{entry.description}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f5f5" },
  scroll: { padding: 20, paddingTop: 60 },
  title: { fontSize: 22, fontWeight: "700", textAlign: "center", marginBottom: 4 },
  subtitle: { fontSize: 15, color: "#666", textAlign: "center", marginBottom: 28 },
  menu: { gap: 12 },
  entry: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e0e0e0",
  },
  entryTitle: { fontSize: 17, fontWeight: "600", marginBottom: 4 },
  entryText: { fontSize: 13, color: "#666" },
  back: { marginBottom: 16 },
  backText: { fontSize: 16, color: "#0057b8" },
});
