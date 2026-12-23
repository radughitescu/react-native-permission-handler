import type { PermissionEngine, PermissionStatus } from "../types";

export interface TestingEngine extends PermissionEngine {
  setStatus(permission: string, status: PermissionStatus): void;
  setAnswer(permission: string, status: PermissionStatus): void;
  getRequestHistory(): Array<{
    permission: string;
    method: "check" | "request" | "openSettings" | "requestFullAccess";
  }>;
  requestFullAccess(permission: string): Promise<PermissionStatus>;
  reset(): void;
}

export interface TestingEngineOptions {
  /**
   * When true, `request()` grants permissions that have not been explicitly
   * seeded via `initialStatuses` or `setStatus`, until `reset()`. Useful
   * for happy-path tests that want to avoid setting up every permission.
   *
   * When false (default), both `check()` and `request()` return `"denied"`
   * for unseeded permissions — symmetric and predictable. This avoids the
   * subtle asymmetry where a test forgets to seed a permission and sees a
   * flow that denies on mount but magically grants on request.
   *
   * Default: `false`.
   */
  autoGrantUnset?: boolean;

  fullAccessResult?: PermissionStatus;
}

export function createTestingEngine(
  initialStatuses?: Record<string, PermissionStatus>,
  options: TestingEngineOptions = {},
): TestingEngine {
  const { autoGrantUnset = false, fullAccessResult = "granted" } = options;
  const initial = { ...initialStatuses };
  let statuses: Record<string, PermissionStatus> = { ...initial };
  const answers = new Map<string, PermissionStatus>();
  let history: Array<{
    permission: string;
    method: "check" | "request" | "openSettings" | "requestFullAccess";
  }> = [];

  return {
    async check(permission: string): Promise<PermissionStatus> {
      history.push({ permission, method: "check" });
      return statuses[permission] ?? "denied";
    },

    async request(permission: string): Promise<PermissionStatus> {
      history.push({ permission, method: "request" });
      const answer = answers.get(permission);
      if (answer) {
        answers.delete(permission);
        statuses[permission] = answer;
      }
      if (autoGrantUnset) statuses[permission] ??= "granted";
      return statuses[permission] ?? "denied";
    },

    async openSettings(permission?: string): Promise<void> {
      history.push({ permission: permission ?? "", method: "openSettings" });
    },

    async requestFullAccess(permission: string): Promise<PermissionStatus> {
      history.push({ permission, method: "requestFullAccess" });
      statuses[permission] = fullAccessResult;
      return fullAccessResult;
    },

    setStatus(permission: string, status: PermissionStatus): void {
      statuses[permission] = status;
    },

    setAnswer(permission: string, status: PermissionStatus): void {
      answers.set(permission, status);
    },

    getRequestHistory() {
      return [...history];
    },

    reset(): void {
      statuses = { ...initial };
      answers.clear();
      history = [];
    },
  };
}
