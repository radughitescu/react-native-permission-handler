import { defineConfig } from "vitepress";
import { writeExtraFiles } from "./extra-files.mts";

export default defineConfig({
  title: "react-native-permission-handler",
  description:
    "Ask for permissions in React Native and Expo with one call. The explanation, the system dialog, and the way through Settings are included.",
  base: "/react-native-permission-handler/",
  cleanUrls: true,
  lastUpdated: true,
  sitemap: { hostname: "https://radughitescu.github.io/react-native-permission-handler/" },
  head: [["style", {}, ".vp-doc [class*='language-'] { --vp-code-font-size: 13px }"]],
  buildEnd: writeExtraFiles,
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
      { text: "Guide", link: "/guide/getting-started" },
      { text: "API", link: "/api/" },
      { text: "Recipes", link: "/recipes/" },
      { text: "Changelog", link: "/changelog" },
    ],
    sidebar: [
      {
        text: "Guide",
        items: [
          { text: "Getting Started", link: "/guide/getting-started" },
          { text: "How It Works", link: "/guide/how-it-works" },
          { text: "Prompts", link: "/guide/prompts" },
          { text: "Testing", link: "/guide/testing" },
          { text: "Troubleshooting", link: "/guide/troubleshooting" },
          { text: "App Review", link: "/guides/app-review" },
          { text: "Usage Texts and Privacy Manifest", link: "/guides/ios-privacy-manifest" },
          { text: "With and Without", link: "/before-after" },
        ],
      },
      {
        text: "API Reference",
        items: [
          { text: "Overview", link: "/api/" },
          { text: "usePermission", link: "/api/use-permission" },
          { text: "PermissionGate", link: "/api/permission-gate" },
          { text: "configurePermissions", link: "/api/configure-permissions" },
          { text: "checkPermission, requestPermission", link: "/api/functions" },
          { text: "Permissions", link: "/api/permissions" },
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
              { text: "Notifications", link: "/recipes/notifications" },
              { text: "Tracking", link: "/recipes/tracking" },
              { text: "Limited Photo Access", link: "/recipes/limited-photo-upgrade" },
              { text: "Limited Contacts Access", link: "/recipes/limited-contacts" },
              { text: "Precise or Approximate Location", link: "/recipes/location-accuracy" },
              { text: "Bluetooth Pairing", link: "/recipes/ble-device-pairing" },
            ],
          },
          {
            text: "Several Permissions",
            collapsed: false,
            items: [
              { text: "Video Call", link: "/recipes/video-call" },
              { text: "Background Location", link: "/recipes/background-location" },
              { text: "Speech Recognition", link: "/recipes/speech-recognition" },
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
