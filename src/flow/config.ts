import type { PermissionEvent, PermissionsConfig } from "../types";

let config: PermissionsConfig = {};

export function configurePermissions(options: PermissionsConfig): void {
  config = { ...config, ...options };
}

export function readConfig(): PermissionsConfig {
  return config;
}

export function resetConfig(): void {
  config = {};
}

export async function runAppCode(run: () => void): Promise<void> {
  run();
}

export function emit(event: PermissionEvent): void {
  void runAppCode(() => config.onEvent?.(event));
}
