import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { addProfile } from "@/services/bootstrap";
import { run } from "@/state/ui";
import { Button, Card, Input, Note, Screen, T } from "./kit";
import { useColors } from "./theme";

/**
 * First screen on a phone with no FitGain profile yet. Profiles are stored on
 * this phone only. There is no online account: signing in to sync between
 * phones needs a server, which has not been set up.
 */
export function Welcome() {
  const c = useColors();
  const [name, setName] = useState("");
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen title="FitGain" subtitle="Personal fitness, food and progress tracking that stays on your phone.">
        <View style={{ alignItems: "center", paddingVertical: 12 }}>
          <View style={{ width: 72, height: 72, borderRadius: 22, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="barbell-outline" size={36} color={c.accent} />
          </View>
        </View>
        <Card style={{ gap: 12 }}>
          <T v="headline">Create your profile</T>
          <Input label="Your name (optional)" value={name} onChangeText={setName} autoComplete="given-name" textContentType="givenName" returnKeyType="done" />
          <Button title="Create my profile" icon="person-add-outline" onPress={() => run(() => addProfile(name, "local"))} />
          <Button title="Continue as guest" kind="secondary" icon="person-outline" onPress={() => run(() => addProfile("Guest", "guest"))} />
        </Card>
        <Note icon="lock-closed-outline">
          Each profile has its own private data on this phone. Nothing is uploaded and no account is needed. Signing in to sync between phones isn't available, because it needs an online server that hasn't been set up.
        </Note>
      </Screen>
    </KeyboardAvoidingView>
  );
}
