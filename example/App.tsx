import { StatusBar } from "expo-status-bar";
import React, { Suspense, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ErrorBoundary } from "./demos/ErrorBoundary";

type Demo =
  | "hook"
  | "gate"
  | "multi"
  | "foreground"
  | "location"
  | "hook-ui"
  | "contacts"
  | null;

const HookDemo = React.lazy(() => import("./demos/HookDemo"));
const GateDemo = React.lazy(() => import("./demos/GateDemo"));
const MultiDemo = React.lazy(() => import("./demos/MultiDemo"));
const ForegroundRecheckDemo = React.lazy(() => import("./demos/ForegroundRecheckDemo"));
const LocationDemo = React.lazy(() => import("./demos/LocationDemo"));
const HookUIDemo = React.lazy(() => import("./demos/HookUIDemo"));
const ContactsDemo = React.lazy(() => import("./demos/ContactsDemo"));

export default function App() {
  const [demo, setDemo] = useState<Demo>(null);

  return (
    <SafeAreaProvider>
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>react-native-permission-handler</Text>
        <Text style={styles.subtitle}>Example App</Text>

        {demo === null && (
          <View style={styles.menu}>
            <TouchableOpacity style={styles.menuBtn} onPress={() => setDemo("hook")}>
              <Text style={styles.menuBtnTitle}>usePermissionHandler</Text>
              <Text style={styles.menuBtnDesc}>Ask when the user taps a button</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuBtn} onPress={() => setDemo("gate")}>
              <Text style={styles.menuBtnTitle}>{"<PermissionGate>"}</Text>
              <Text style={styles.menuBtnDesc}>Show a screen only with access</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuBtn} onPress={() => setDemo("multi")}>
              <Text style={styles.menuBtnTitle}>useMultiplePermissions</Text>
              <Text style={styles.menuBtnDesc}>Camera and microphone, one after the other</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuBtn} onPress={() => setDemo("foreground")}>
              <Text style={styles.menuBtnTitle}>recheckOnForeground</Text>
              <Text style={styles.menuBtnDesc}>Notice changes made in Settings</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuBtn} onPress={() => setDemo("location")}>
              <Text style={styles.menuBtnTitle}>Background location</Text>
              <Text style={styles.menuBtnDesc}>One gate inside another</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuBtn} onPress={() => setDemo("hook-ui")}>
              <Text style={styles.menuBtnTitle}>renderPrePrompt and ui</Text>
              <Text style={styles.menuBtnDesc}>Your own prompts, inside the screen</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuBtn} onPress={() => setDemo("contacts")}>
              <Text style={styles.menuBtnTitle}>Limited contacts</Text>
              <Text style={styles.menuBtnDesc}>Let the user select more contacts (iOS 18 and later)</Text>
            </TouchableOpacity>
          </View>
        )}

        {demo !== null && (
          <>
            <TouchableOpacity style={styles.backBtn} onPress={() => setDemo(null)}>
              <Text style={styles.backBtnText}>{"← Back"}</Text>
            </TouchableOpacity>

            <ErrorBoundary>
              <Suspense fallback={<Text style={styles.loading}>Loading...</Text>}>
                {demo === "hook" && <HookDemo />}
                {demo === "gate" && <GateDemo />}
                {demo === "multi" && <MultiDemo />}
                {demo === "foreground" && <ForegroundRecheckDemo />}
                {demo === "location" && <LocationDemo />}
                {demo === "hook-ui" && <HookUIDemo />}
                {demo === "contacts" && <ContactsDemo />}
              </Suspense>
            </ErrorBoundary>
          </>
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
  subtitle: { fontSize: 15, color: "#888", textAlign: "center", marginBottom: 28 },
  menu: { gap: 12 },
  menuBtn: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e0e0e0",
  },
  menuBtnTitle: { fontSize: 17, fontWeight: "600", marginBottom: 4 },
  menuBtnDesc: { fontSize: 13, color: "#888" },
  backBtn: { marginBottom: 16 },
  backBtnText: { fontSize: 16, color: "#007AFF" },
  loading: { fontSize: 15, color: "#999", textAlign: "center", padding: 40 },
});
