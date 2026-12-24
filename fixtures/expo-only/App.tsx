import { Pressable, Text, View } from "react-native";
import { PermissionGate, usePermission } from "react-native-permission-handler";

function Album() {
  const photos = usePermission("photos");
  return (
    <Pressable onPress={photos.isGranted ? photos.requestMore : photos.request}>
      {photos.prompt}
      <Text>Photos: {photos.status}</Text>
    </Pressable>
  );
}

export default function App() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <PermissionGate
        permission="camera"
        prePrompt={{
          title: "Scan documents",
          message: "The app uses the camera to scan documents.",
        }}
        fallback={({ status, request }) => <Text onPress={request}>No camera: {status}</Text>}
      >
        <Text>Camera is available</Text>
      </PermissionGate>
      <Album />
    </View>
  );
}
