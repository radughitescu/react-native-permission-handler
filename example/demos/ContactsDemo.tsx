import { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { LimitedUpgradePrompt, PermissionGate } from "react-native-permission-handler";
import { styles } from "./shared";

export default function ContactsDemo() {
  return (
    <View style={styles.demoCard}>
      <Text style={styles.demoTitle}>Limited contacts</Text>
      <Text style={styles.demoSubtitle}>On iOS 18 and later, choose "Select Contacts" when iOS asks</Text>

      <PermissionGate
        permission="contacts"
        prePrompt={{ title: "Invite friends", message: "Choose friends from your contacts." }}
        blockedPrompt={{
          title: "Contacts are off",
          message: "You can turn on access to contacts in Settings.",
        }}
        renderDenied={({ check }) => (
          <TouchableOpacity style={styles.outlineBtn} onPress={check}>
            <Text style={styles.outlineBtnText}>Invite friends</Text>
          </TouchableOpacity>
        )}
        renderLimited={(contacts) => <SelectedContacts selectMore={contacts.requestFullAccess} />}
      >
        <View style={styles.grantedBox}>
          <Text style={styles.grantedText}>All contacts go here.</Text>
        </View>
      </PermissionGate>
    </View>
  );
}

function SelectedContacts({ selectMore }: { selectMore: () => Promise<unknown> }) {
  const [isPromptOpen, setIsPromptOpen] = useState(false);

  return (
    <View>
      <View style={styles.limitedBox}>
        <Text style={styles.limitedText}>The contacts that you selected go here.</Text>
      </View>
      <TouchableOpacity style={styles.outlineBtn} onPress={() => setIsPromptOpen(true)}>
        <Text style={styles.outlineBtnText}>Missing a friend?</Text>
      </TouchableOpacity>
      <LimitedUpgradePrompt
        visible={isPromptOpen}
        title="Missing a friend?"
        message="This app sees only the contacts that you selected."
        onUpgrade={() => {
          setIsPromptOpen(false);
          void selectMore();
        }}
        onDismiss={() => setIsPromptOpen(false)}
      />
    </View>
  );
}
