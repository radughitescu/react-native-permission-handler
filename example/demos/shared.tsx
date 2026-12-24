import type { ReactNode } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { PermissionStatus } from "react-native-permission-handler";

interface CardProps {
  title: string;
  description: string;
  children: ReactNode;
}

export function Card({ title, description, children }: CardProps) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      {children}
    </View>
  );
}

export function Statuses({ of }: { of: Readonly<Record<string, PermissionStatus>> }) {
  return Object.entries(of).map(([name, status]) => (
    <View key={name} style={styles.row}>
      <Text style={styles.name}>{name}</Text>
      <Text style={styles.status}>{status}</Text>
    </View>
  ));
}

export function Placeholder({ text }: { text: string }) {
  return (
    <View style={styles.placeholder}>
      <Text style={styles.placeholderText}>{text}</Text>
    </View>
  );
}

export function PrimaryButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" style={styles.primary} onPress={onPress}>
      <Text style={styles.primaryText}>{title}</Text>
    </TouchableOpacity>
  );
}

export function LinkButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" style={styles.link} onPress={onPress}>
      <Text style={styles.linkText}>{title}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 20,
    borderWidth: 1,
    borderColor: "#e0e0e0",
  },
  title: { fontSize: 18, fontWeight: "700", marginBottom: 2 },
  description: { fontSize: 13, color: "#666", marginBottom: 16 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#ddd",
  },
  name: { fontSize: 14, color: "#555" },
  status: { fontSize: 14, fontWeight: "600", color: "#333" },
  placeholder: { backgroundColor: "#E8F9EE", borderRadius: 10, padding: 16, marginTop: 12 },
  placeholderText: { color: "#1B7A3D", fontSize: 14, textAlign: "center" },
  primary: {
    backgroundColor: "#0057b8",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 12,
  },
  primaryText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  link: { alignItems: "center", paddingVertical: 14 },
  linkText: { color: "#0057b8", fontSize: 15 },
});
