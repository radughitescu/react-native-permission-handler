import { Text } from "react-native";
import { PermissionGate } from "react-native-permission-handler";
import { Card, LinkButton, Placeholder } from "./shared";

export function GateDemo() {
  return (
    <Card title="<PermissionGate>" description="Shows its content when the app can use the camera">
      <PermissionGate
        permission="camera"
        prePrompt={{
          title: "Scan QR codes",
          message: "The app uses the camera to read QR codes.",
        }}
        fallback={({ request }) => (
          <>
            <Text>You can also type the code.</Text>
            <LinkButton title="Scan instead" onPress={request} />
          </>
        )}
      >
        <Placeholder text="The scanner goes here." />
      </PermissionGate>
    </Card>
  );
}
