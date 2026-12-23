import { defineConfig } from "vitepress";

export default defineConfig({
  title: "react-native-permission-handler",
  description:
    "Permission flows for React Native and Expo: a pre-prompt before the system dialog, a way back through Settings, and a fresh status when the user returns.",
  base: "/react-native-permission-handler/",
  cleanUrls: true,
  lastUpdated: true,
  rewrites: {
    "api/README.md": "api/index.md",
    "recipes/README.md": "recipes/index.md",
  },
  srcExclude: [
    "research/**",
    "superpowers/**",
    "medium-article-draft.md",
    "article-assets/**",
    "README.md",
  ],
  themeConfig: {
    siteTitle: "Permission Handler",
    nav: [
      { text: "Documentation", link: "/guide/getting-started" },
      { text: "Changelog", link: "/changelog" },
    ],
    sidebar: [
      {
        text: "Guide",
        items: [
          { text: "Getting Started", link: "/guide/getting-started" },
          { text: "App Review", link: "/guides/app-review" },
          { text: "Usage Texts and Privacy Manifest", link: "/guides/ios-privacy-manifest" },
          { text: "With and Without", link: "/before-after" },
        ],
      },
      {
        text: "API Reference",
        items: [
          { text: "Overview", link: "/api/" },
          { text: "usePermissionHandler", link: "/api/use-permission-handler" },
          { text: "useMultiplePermissions", link: "/api/use-multiple-permissions" },
          { text: "PermissionGate", link: "/api/permission-gate" },
          { text: "Engines", link: "/api/engines" },
          { text: "Types", link: "/api/types" },
        ],
      },
      {
        text: "Recipes",
        items: [
          { text: "Overview", link: "/recipes/" },
          {
            text: "One Permission",
            collapsed: false,
            items: [
              { text: "Camera from a Button", link: "/recipes/imperative-camera-access" },
              { text: "Voice Notes", link: "/recipes/voice-note-composer" },
              { text: "Limited Photo Access", link: "/recipes/limited-photo-upgrade" },
              { text: "Limited Contacts Access", link: "/recipes/limited-contacts" },
              { text: "Precise or Approximate Location", link: "/recipes/location-accuracy" },
            ],
          },
          {
            text: "Several Permissions",
            collapsed: false,
            items: [
              { text: "Several in One Flow", link: "/recipes/onboarding-wall" },
              { text: "Background Location", link: "/recipes/background-location" },
              { text: "Speech Recognition", link: "/recipes/speech-recognition" },
              { text: "Bluetooth Pairing", link: "/recipes/ble-device-pairing" },
            ],
          },
          {
            text: "Reliability and Testing",
            collapsed: false,
            items: [
              { text: "Changes Outside the App", link: "/recipes/recheck-on-foreground" },
              {
                text: "Background Location After a Restart",
                link: "/recipes/stale-permission-state",
              },
              { text: "Android Normalization", link: "/recipes/android-normalization" },
              { text: "Testing", link: "/recipes/testing-with-testing-engine" },
            ],
          },
        ],
      },
    ],
    search: { provider: "local" },
    socialLinks: [
      {
        icon: "github",
        link: "https://github.com/radughitescu/react-native-permission-handler",
      },
    ],
    editLink: {
      pattern:
        "https://github.com/radughitescu/react-native-permission-handler/edit/main/docs/:path",
      text: "Edit this page on GitHub",
    },
    outline: [2, 3],
  },
});
