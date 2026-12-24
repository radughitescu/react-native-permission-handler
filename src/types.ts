import type { ReactElement, ReactNode } from "react";
import type { ColorValue } from "react-native";

export type PermissionStatus =
  | "unknown"
  | "granted"
  | "limited"
  | "denied"
  | "blocked"
  | "unavailable";

export type KnownPermission =
  | "camera"
  | "microphone"
  | "photos"
  | "photosAddOnly"
  | "videos"
  | "contacts"
  | "calendar"
  | "calendarWriteOnly"
  | "reminders"
  | "location"
  | "backgroundLocation"
  | "notifications"
  | "bluetooth"
  | "motion"
  | "speechRecognition"
  | "tracking";

export type NativePermission = `${string}.permission.${string}`;

export type PermissionName = KnownPermission | NativePermission;

export type CheckedStatus = Exclude<PermissionStatus, "unknown">;

export interface CustomPermission<Name extends string = string> {
  name: Name;
  check: () => Promise<CheckedStatus>;
  request: () => Promise<CheckedStatus>;
}

export interface ExpoPermissionResponse {
  status: string;
  canAskAgain: boolean;
  accessPrivileges?: "all" | "limited" | "none";
  ios?: object;
  android?: object;
}

export interface ExpoPermissionModule {
  getPermissionsAsync: () => Promise<ExpoPermissionResponse>;
  requestPermissionsAsync: () => Promise<ExpoPermissionResponse>;
}

export interface ExpoPermission<Name extends string = string> {
  name: Name;
  expoModule: ExpoPermissionModule;
}

export type AnyPermission = PermissionName | CustomPermission | ExpoPermission;

export type NameOf<P extends AnyPermission> = P extends string
  ? P
  : P extends { name: infer Name extends string }
    ? Name
    : never;

interface ButtonLabels {
  confirmLabel?: string;
  dismissLabel?: string;
}

export interface PromptTexts extends ButtonLabels {
  title: string;
  message: string;
  confirmLabel: string;
}

export interface PromptProps extends PromptTexts {
  permissions: readonly string[];
  confirm: () => void;
  dismiss: () => void;
}

export interface PromptOptions extends Partial<PromptTexts> {
  render?: (prompt: PromptProps) => ReactNode;
}

interface PrePromptWithTexts extends ButtonLabels {
  title: string;
  message: string;
}

interface PrePromptWithRender extends ButtonLabels {
  render: (prompt: PromptProps) => ReactNode;
}

export type PrePromptOptions = PrePromptWithRender | PrePromptWithTexts;

export interface PermissionOptions {
  prePrompt?: PrePromptOptions | false;
  blockedPrompt?: PromptOptions | false;
}

export interface Permission<Name extends string = string> {
  status: PermissionStatus;
  statuses: Readonly<Record<Name, PermissionStatus>>;
  isGranted: boolean;
  prompt: ReactElement;
  request: () => Promise<boolean>;
  check: () => Promise<PermissionStatus>;
  openSettings: () => Promise<void>;
  requestMore: () => Promise<void>;
}

export interface PermissionEvent {
  type:
    | "prePromptShown"
    | "prePromptConfirmed"
    | "prePromptDismissed"
    | "dialogAnswered"
    | "blockedPromptShown"
    | "blockedPromptDismissed"
    | "settingsOpened"
    | "statusChanged";
  permissions: readonly string[];
  status: PermissionStatus;
}

export interface PermissionsConfig {
  prePrompt?: PromptOptions | ((permissions: readonly string[]) => PromptOptions | undefined);
  blockedPrompt?:
    | PromptOptions
    | false
    | ((permissions: readonly string[]) => PromptOptions | false | undefined);
  accentColor?: ColorValue;
  onEvent?: (event: PermissionEvent) => void;
}
