import { usePermission } from "react-native-permission-handler";
import { Card, Placeholder, PrimaryButton, Statuses } from "./shared";

export function HookDemo() {
  const camera = usePermission("camera", {
    prePrompt: {
      title: "Scan QR codes",
      message: "The app uses the camera to read QR codes.",
    },
  });

  return (
    <Card title="usePermission" description="Asks when you tap the button">
      <Statuses of={camera.statuses} />
      {camera.isGranted ? (
        <Placeholder text="The scanner goes here." />
      ) : (
        <PrimaryButton title="Scan a QR code" onPress={camera.request} />
      )}
      {camera.prompt}
    </Card>
  );
}
