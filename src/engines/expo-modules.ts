export type ExpoModuleName =
  | "expo-audio"
  | "expo-av"
  | "expo-brightness"
  | "expo-calendar"
  | "expo-camera"
  | "expo-cellular"
  | "expo-contacts"
  | "expo-image-picker"
  | "expo-location"
  | "expo-media-library"
  | "expo-notifications"
  | "expo-screen-capture"
  | "expo-sensors"
  | "expo-tracking-transparency";

const loaders: Record<ExpoModuleName, () => unknown> = {
  "expo-audio": () => {
    try {
      return require("expo-audio");
    } catch {
      return null;
    }
  },
  "expo-av": () => {
    try {
      return require("expo-av");
    } catch {
      return null;
    }
  },
  "expo-brightness": () => {
    try {
      return require("expo-brightness");
    } catch {
      return null;
    }
  },
  "expo-calendar": () => {
    try {
      return require("expo-calendar");
    } catch {
      return null;
    }
  },
  "expo-camera": () => {
    try {
      return require("expo-camera");
    } catch {
      return null;
    }
  },
  "expo-cellular": () => {
    try {
      return require("expo-cellular");
    } catch {
      return null;
    }
  },
  "expo-contacts": () => {
    try {
      return require("expo-contacts");
    } catch {
      return null;
    }
  },
  "expo-image-picker": () => {
    try {
      return require("expo-image-picker");
    } catch {
      return null;
    }
  },
  "expo-location": () => {
    try {
      return require("expo-location");
    } catch {
      return null;
    }
  },
  "expo-media-library": () => {
    try {
      return require("expo-media-library");
    } catch {
      return null;
    }
  },
  "expo-notifications": () => {
    try {
      return require("expo-notifications");
    } catch {
      return null;
    }
  },
  "expo-screen-capture": () => {
    try {
      return require("expo-screen-capture");
    } catch {
      return null;
    }
  },
  "expo-sensors": () => {
    try {
      return require("expo-sensors");
    } catch {
      return null;
    }
  },
  "expo-tracking-transparency": () => {
    try {
      return require("expo-tracking-transparency");
    } catch {
      return null;
    }
  },
};

export function loadExpoModule(name: ExpoModuleName): unknown {
  return loaders[name]();
}
