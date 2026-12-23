import type { PermissionEngine } from "../types";
import { getAutoEngine } from "./auto";
import { getDefaultEngine } from "./resolve";

export function resolveEngine(configEngine?: PermissionEngine): PermissionEngine {
  return configEngine ?? getDefaultEngine() ?? getAutoEngine();
}
