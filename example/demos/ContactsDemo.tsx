import { PermissionGate } from "react-native-permission-handler";
import { Card, LinkButton, Placeholder, PrimaryButton } from "./shared";

export function ContactsDemo() {
  return (
    <Card title="Limited contacts" description="Choose “Select Contacts” when iOS asks">
      <PermissionGate
        permission="contacts"
        prePrompt={{
          title: "Invite friends",
          message: "Choose friends from your contacts.",
        }}
        fallback={({ request }) => <PrimaryButton title="Invite friends" onPress={request} />}
      >
        {({ status, requestMore }) =>
          status === "limited" ? (
            <>
              <Placeholder text="The contacts that you selected go here." />
              <LinkButton title="Missing a friend?" onPress={requestMore} />
            </>
          ) : (
            <Placeholder text="All contacts go here." />
          )
        }
      </PermissionGate>
    </Card>
  );
}
