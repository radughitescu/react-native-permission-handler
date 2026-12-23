import * as Audio from "expo-audio";
import * as Brightness from "expo-brightness";
import * as Calendar from "expo-calendar";
import { Camera } from "expo-camera";
import * as Cellular from "expo-cellular";
import * as Contacts from "expo-contacts";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import * as MediaLibrary from "expo-media-library";
import * as Notifications from "expo-notifications";
import * as ScreenCapture from "expo-screen-capture";
import { Accelerometer, Pedometer } from "expo-sensors";
import * as Tracking from "expo-tracking-transparency";
import { createExpoEngine } from "react-native-permission-handler/expo";

export const engine = createExpoEngine({
  permissions: {
    camera: {
      get: Camera.getCameraPermissionsAsync,
      request: Camera.requestCameraPermissionsAsync,
    },
    microphone: {
      get: Camera.getMicrophonePermissionsAsync,
      request: Camera.requestMicrophonePermissionsAsync,
    },
    imagePickerCamera: {
      get: ImagePicker.getCameraPermissionsAsync,
      request: ImagePicker.requestCameraPermissionsAsync,
    },
    imagePickerMediaLibrary: {
      get: ImagePicker.getMediaLibraryPermissionsAsync,
      request: ImagePicker.requestMediaLibraryPermissionsAsync,
    },
    audioRecording: {
      get: Audio.getRecordingPermissionsAsync,
      request: Audio.requestRecordingPermissionsAsync,
    },
    locationForeground: {
      get: Location.getForegroundPermissionsAsync,
      request: Location.requestForegroundPermissionsAsync,
    },
    locationBackground: {
      get: Location.getBackgroundPermissionsAsync,
      request: Location.requestBackgroundPermissionsAsync,
    },
    calendar: {
      get: Calendar.getCalendarPermissions,
      request: Calendar.requestCalendarPermissions,
    },
    reminders: {
      get: Calendar.getRemindersPermissions,
      request: Calendar.requestRemindersPermissions,
    },
    tracking: {
      get: Tracking.getTrackingPermissionsAsync,
      request: Tracking.requestTrackingPermissionsAsync,
    },
    accelerometer: Accelerometer,
    brightness: Brightness,
    cellular: Cellular,
    contacts: Contacts,
    mediaLibrary: MediaLibrary,
    notifications: Notifications,
    pedometer: Pedometer,
    screenCapture: ScreenCapture,
  },
  fullAccessPickers: {
    contacts: Contacts.Contact.presentAccessPicker,
    mediaLibrary: MediaLibrary.presentPermissionsPicker,
  },
});
