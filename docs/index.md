---
layout: home
hero:
  name: react-native-permission-handler
  text: Ask for permissions the right way
  tagline: For React Native and Expo. Call request() and get true or false. The explanation, the system dialog, and the way through Settings are included.
  image:
    src: /prompt.png
    alt: A card over an app with the title "Scan your ticket", one sentence, and the button "Continue"
  actions:
    - theme: brand
      text: Get Started
      link: /guide/getting-started
    - theme: alt
      text: Recipes
      link: /recipes/
    - theme: alt
      text: GitHub
      link: https://github.com/radughitescu/react-native-permission-handler
features:
  - title: One call
    details: Await request() in the handler of a button. It resolves with true when the app has access.
    link: /api/use-permission
  - title: Prompts included
    details: An explanation before the dialog, and a prompt that offers Settings when no dialog can appear. In your colors, or as your own components.
    link: /guide/prompts
  - title: Follows the store guidelines
    details: One button before the iOS dialog, a way out on Android, and no second question after a refusal.
    link: /guides/app-review
  - title: One name for all platforms
    details: The name "bluetooth" asks for the right permissions on iOS and on each Android version. Finds the Expo modules or react-native-permissions by itself.
    link: /api/permissions
  - title: Always up to date
    details: Components share the status, and it is read again when the user returns from Settings.
    link: /guide/how-it-works
  - title: Easy to test
    details: mockPermissions() stands in for the dialogs and for Settings. No native mocks.
    link: /guide/testing
---
