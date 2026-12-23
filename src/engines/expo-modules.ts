const loaders = {
  "expo-audio": () => require("./optional/expo-audio"),
  "expo-av": () => require("./optional/expo-av"),
  "expo-brightness": () => require("./optional/expo-brightness"),
  "expo-calendar": () => require("./optional/expo-calendar"),
  "expo-camera": () => require("./optional/expo-camera"),
  "expo-cellular": () => require("./optional/expo-cellular"),
  "expo-contacts": () => require("./optional/expo-contacts"),
  "expo-image-picker": () => require("./optional/expo-image-picker"),
  "expo-location": () => require("./optional/expo-location"),
  "expo-media-library": () => require("./optional/expo-media-library"),
  "expo-notifications": () => require("./optional/expo-notifications"),
  "expo-screen-capture": () => require("./optional/expo-screen-capture"),
  "expo-sensors": () => require("./optional/expo-sensors"),
  "expo-tracking-transparency": () => require("./optional/expo-tracking-transparency"),
};

export type ExpoModuleName = keyof typeof loaders;

export function loadExpoModule(name: ExpoModuleName): unknown {
  return loaders[name]();
}
