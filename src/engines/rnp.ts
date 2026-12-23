import * as RNP from "react-native-permissions";
import type { PermissionEngine } from "../types";
import { type RNPEngineOptions, createEngineFromRNP } from "./rnp-engine";

export { Permissions } from "./rnp-permissions";
export type { RNPEngineOptions } from "./rnp-engine";

/**
 * Creates a PermissionEngine backed by `react-native-permissions`.
 */
export function createRNPEngine(options: RNPEngineOptions = {}): PermissionEngine {
  return createEngineFromRNP(RNP, options);
}
