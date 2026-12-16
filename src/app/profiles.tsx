import { useState } from "react";
import { Alert, View } from "react-native";
import { router } from "expo-router";
import { KIND_LABEL, type UserRecord } from "@/core/accounts";
import { addProfile, removeProfile, renameProfile, switchTo, useSession } from "@/services/bootstrap";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Badge, Button, Card, Group, Input, ListItem, Note, Row, Screen, T } from "@/ui/kit";

/** Profiles on this phone: switch, add, rename, delete. Each one has its own private data. */
export default function Profiles() {
  const me = useSession((s) => s.user);
  const users = useSession((s) => s.users);
  const lang = useLive(async (db) => (await db.preferences.get("prefs"))?.language ?? "en", []) ?? "en";
  const L = (k: keyof typeof KIND_LABEL) => KIND_LABEL[k][lang === "ta" ? 1 : 0];
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const hasGuest = users.some((u) => u.kind === "guest");

  const confirmSwitch = (u: UserRecord) => Alert.alert(`Switch to ${u.name || L(u.kind)}?`, "FitGain closes this profile and opens theirs. Reminders on this phone change to theirs.", [
    { text: "Cancel", style: "cancel" },
    { text: "Switch", onPress: () => void run(() => switchTo(u.id)) },
  ]);
  const confirmDelete = (u: UserRecord) => Alert.alert(`Delete ${u.name || L(u.kind)}?`, "This permanently deletes that profile's records, photos and settings from this phone. Export a backup from their profile first if they might need it. Other profiles are not affected.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete profile", style: "destructive", onPress: () => Alert.alert("Are you sure?", "This cannot be undone.", [
      { text: "Keep it", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void run(() => removeProfile(u.id), "Profile deleted") },
    ]) },
  ]);

  return (
    <Screen>
      <Note icon="lock-closed-outline">
        Every profile keeps its own private data in a separate file on this phone: logs, plans, photos, reminders and backups. One profile cannot see another's records. Profiles are not protected from each other by a password; use the phone's own lock and FitGain's app lock if you share this phone.
      </Note>
      <Group title="Profiles on this phone">
        {users.map((u) => (
          <View key={u.id}>
            <ListItem icon={u.kind === "guest" ? "person-outline" : "person-circle"} title={u.name || L(u.kind)}
              subtitle={`${L(u.kind)}${u.onboarding !== "done" ? " · setup not finished" : ""}`}
              right={u.id === me?.id ? <Badge label="Active" /> : undefined}
              onPress={u.id === me?.id ? () => router.push("/profile") : () => confirmSwitch(u)} />
            {editing === u.id ? (
              <Card style={{ gap: 8, marginHorizontal: 12, marginBottom: 8 }}>
                <Input label="Name" value={editName} onChangeText={setEditName} />
                <Row gap={8}>
                  <Button small title="Save" onPress={async () => { if (await run(() => renameProfile(u.id, editName), "Renamed")) setEditing(null); }} />
                  <Button small kind="ghost" title="Cancel" onPress={() => setEditing(null)} />
                </Row>
              </Card>
            ) : (
              <Row gap={8} style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
                <Button small kind="ghost" icon="create-outline" title="Rename" onPress={() => { setEditing(u.id); setEditName(u.name); }} />
                {u.id !== me?.id && users.length > 1 && <Button small kind="danger" icon="trash-outline" title="Delete" onPress={() => confirmDelete(u)} />}
              </Row>
            )}
          </View>
        ))}
      </Group>
      <Card style={{ gap: 10 }}>
        <T v="headline">Add a profile</T>
        <T v="sub" c="text2">A new profile starts with an empty history and its own setup. Your data stays in your profile.</T>
        <Input label="Name (optional)" value={newName} onChangeText={setNewName} />
        <Button title="Add profile" icon="person-add-outline" onPress={() => Alert.alert("Add and switch?", "FitGain switches to the new profile so they can set it up.", [
          { text: "Cancel", style: "cancel" },
          { text: "Add", onPress: () => void run(async () => { await addProfile(newName, "local"); setNewName(""); }) },
        ])} />
        {!hasGuest && <Button title="Add a guest" kind="secondary" icon="person-outline" onPress={() => void run(() => addProfile("Guest", "guest"))} />}
      </Card>
      <T v="caption" c="text2">Signing in with Apple or Google, and syncing between phones, need an online server. None has been set up, so profiles live only on this phone. Uninstalling FitGain deletes every profile unless you export backups.</T>
    </Screen>
  );
}
