#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
app=$(mktemp -d)
trap 'rm -rf "$app"' EXIT

cd "$root"
npm run build
cp -R fixtures/expo-only/. "$app"
tarball=$(npm pack --silent --pack-destination "$app")

cd "$app"
export CI=1
npm install --no-audit --no-fund expo@latest
npx expo install react react-native typescript @types/react \
  expo-audio expo-brightness expo-calendar expo-camera expo-cellular expo-contacts \
  expo-image-picker expo-location expo-media-library expo-notifications \
  expo-sensors expo-speech-recognition expo-tracking-transparency
npm install --no-audit --no-fund "./$tarball"

if [ -d node_modules/react-native-permissions ]; then
  echo "react-native-permissions must not be installed for this test" >&2
  exit 1
fi

npx tsc --noEmit
npx expo export --platform ios --platform android --no-bytecode --output-dir out

for platform in ios android; do
  if ! grep -q "ExpoCamera" out/_expo/static/js/"$platform"/*.js; then
    echo "expo-camera is missing from the $platform bundle" >&2
    exit 1
  fi
done
echo "Expo $(node -p "require('expo/package.json').version") bundles without react-native-permissions"
