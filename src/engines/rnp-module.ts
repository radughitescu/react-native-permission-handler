export type RNPModule = typeof import("react-native-permissions");

export function loadRNP(): RNPModule | null {
  return require("./optional/react-native-permissions");
}
