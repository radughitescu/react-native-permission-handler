import { usePermission } from "react-native-permission-handler";
import { Card, Placeholder, PrimaryButton, Statuses } from "./shared";

export function SeveralDemo() {
  const call = usePermission(["camera", "microphone"], {
    prePrompt: {
      title: "Join the call",
      message: "The others in the call can see and hear you.",
    },
  });

  return (
    <Card title="Several permissions" description="Asks for the camera, then for the microphone">
      <Statuses of={call.statuses} />
      {call.isGranted ? (
        <Placeholder text="The call goes here." />
      ) : (
        <PrimaryButton title="Join the call" onPress={call.request} />
      )}
      {call.prompt}
    </Card>
  );
}
