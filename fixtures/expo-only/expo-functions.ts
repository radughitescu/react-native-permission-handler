import * as ExpoAudio from "expo-audio";
import * as Brightness from "expo-brightness";
import * as ExpoCalendar from "expo-calendar";
import * as ExpoCamera from "expo-camera";
import * as Cellular from "expo-cellular";
import * as ExpoContacts from "expo-contacts";
import * as ExpoImagePicker from "expo-image-picker";
import * as ExpoLocation from "expo-location";
import * as ExpoMediaLibrary from "expo-media-library";
import * as ExpoNotifications from "expo-notifications";
import * as ExpoSensors from "expo-sensors";
import * as ExpoSpeech from "expo-speech-recognition";
import * as ExpoTracking from "expo-tracking-transparency";
import type { ExpoPermission, ExpoPermissionResponse } from "react-native-permission-handler";

type Ask = () => Promise<ExpoPermissionResponse>;

export const functions: readonly Ask[] = [
  ExpoAudio.getRecordingPermissionsAsync,
  ExpoAudio.requestRecordingPermissionsAsync,
  ExpoCalendar.getCalendarPermissions,
  ExpoCalendar.requestCalendarPermissions,
  ExpoCalendar.getRemindersPermissions,
  ExpoCalendar.requestRemindersPermissions,
  ExpoCamera.Camera.getCameraPermissionsAsync,
  ExpoCamera.Camera.requestCameraPermissionsAsync,
  ExpoCamera.Camera.getMicrophonePermissionsAsync,
  ExpoCamera.Camera.requestMicrophonePermissionsAsync,
  ExpoContacts.getPermissionsAsync,
  ExpoContacts.requestPermissionsAsync,
  ExpoImagePicker.getCameraPermissionsAsync,
  ExpoImagePicker.requestCameraPermissionsAsync,
  ExpoImagePicker.getMediaLibraryPermissionsAsync,
  ExpoImagePicker.requestMediaLibraryPermissionsAsync,
  ExpoLocation.getForegroundPermissionsAsync,
  ExpoLocation.requestForegroundPermissionsAsync,
  ExpoLocation.getBackgroundPermissionsAsync,
  ExpoLocation.requestBackgroundPermissionsAsync,
  ExpoMediaLibrary.getPermissionsAsync,
  ExpoMediaLibrary.requestPermissionsAsync,
  ExpoNotifications.getPermissionsAsync,
  ExpoNotifications.requestPermissionsAsync,
  ExpoSensors.Pedometer.getPermissionsAsync,
  ExpoSensors.Pedometer.requestPermissionsAsync,
  ExpoSpeech.ExpoSpeechRecognitionModule.getMicrophonePermissionsAsync,
  ExpoSpeech.ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync,
  ExpoSpeech.ExpoSpeechRecognitionModule.getSpeechRecognizerPermissionsAsync,
  ExpoSpeech.ExpoSpeechRecognitionModule.requestSpeechRecognizerPermissionsAsync,
  ExpoTracking.getTrackingPermissionsAsync,
  ExpoTracking.requestTrackingPermissionsAsync,
];

export const pickers: readonly (() => Promise<unknown>)[] = [
  ExpoContacts.Contact.presentAccessPicker,
  ExpoMediaLibrary.presentPermissionsPicker,
];

export const ownPermissions: readonly ExpoPermission[] = [
  { name: "brightness", expoModule: Brightness },
  { name: "cellular", expoModule: Cellular },
  { name: "accelerometer", expoModule: ExpoSensors.Accelerometer },
];
