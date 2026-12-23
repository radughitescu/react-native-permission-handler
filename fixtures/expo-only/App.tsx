import { Text, View } from "react-native";
import { PermissionGate } from "react-native-permission-handler";
import { Permissions } from "react-native-permission-handler/expo";

export default function App() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <PermissionGate
        permission={Permissions.CAMERA}
        prePrompt={{
          title: "Scan documents",
          message: "The app uses the camera to scan documents.",
        }}
        blockedPrompt={{
          title: "Camera is off",
          message: "You can turn on camera access in Settings.",
        }}
        fallback={<Text>No camera access</Text>}
      >
        <Text>Camera is available</Text>
      </PermissionGate>
    </View>
  );
}
