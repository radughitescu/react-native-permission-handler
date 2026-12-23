export type RNPModule = typeof import("react-native-permissions");

export function loadRNP(): RNPModule | null {
  try {
    return require("react-native-permissions");
  } catch {
    return null;
  }
}
