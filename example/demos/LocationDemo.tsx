import { Text } from "react-native";
import { PermissionGate, usePermission } from "react-native-permission-handler";
import { Card, LinkButton, Placeholder, PrimaryButton, Statuses } from "./shared";

export function LocationDemo() {
  return (
    <Card title="Location" description="Asks for the location when the map opens">
      <PermissionGate
        permission="location"
        prePrompt={{
          title: "Your route",
          message: "Your location draws the route of your run.",
        }}
        fallback={({ request }) => <PrimaryButton title="Show my route" onPress={request} />}
      >
        {({ status, requestMore }) => (
          <>
            <Placeholder text="The map goes here." />
            {status === "limited" && (
              <LinkButton title="Use the precise location" onPress={requestMore} />
            )}
            <BackgroundCard />
          </>
        )}
      </PermissionGate>
    </Card>
  );
}

function BackgroundCard() {
  const background = usePermission("backgroundLocation");

  if (background.isGranted) return <Text>Your run is recorded with the screen off.</Text>;

  return (
    <>
      <Statuses of={background.statuses} />
      <Text>
        This app collects location data to record your run even when the app is closed or not in use.
      </Text>
      <PrimaryButton title="Record with the screen off" onPress={background.request} />
      {background.prompt}
    </>
  );
}
