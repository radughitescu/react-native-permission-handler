import React from "react";
import { StyleSheet, Text, View } from "react-native";

interface Props {
  children: React.ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <View style={styles.card}>
          <Text style={styles.title}>This demo stopped</Text>
          <Text style={styles.body}>{this.state.error.message}</Text>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFF3CD",
    borderRadius: 14,
    padding: 20,
    borderWidth: 1,
    borderColor: "#FFE69C",
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    color: "#664D03",
    marginBottom: 12,
  },
  body: {
    fontSize: 14,
    color: "#664D03",
    lineHeight: 21,
    marginBottom: 8,
  },
});
