import { router } from "expo-router";
import { getDB } from "@/core/db";
import type { Preferences } from "@/core/types";
import { usePrefs } from "@/state/hooks";
import { run } from "@/state/ui";
import { Group, ListItem, Screen, Segmented, Stepper, T, ToggleRow } from "@/ui/kit";
import { View } from "react-native";

export default function Settings() {
  const prefs = usePrefs();
  if (!prefs) return null;
  const set = (patch: Partial<Preferences>) => run(() => getDB().preferences.update("prefs", patch));
  return (
    <Screen>
      <Group title="Language / மொழி">
        <View style={{ padding: 12 }}>
          <Segmented<Preferences["language"]> value={prefs.language} onChange={(language) => set({ language })} options={[{ key: "en", label: "English" }, { key: "ta", label: "தமிழ்" }]} />
        </View>
      </Group>
      <T v="caption" c="text2" style={{ marginTop: -6, marginHorizontal: 16 }}>Tamil covers main labels and food names; some detailed text is English only.</T>
      <Group title="Appearance">
        <View style={{ padding: 12 }}>
          <Segmented<Preferences["theme"]> value={prefs.theme} onChange={(theme) => set({ theme })} options={[{ key: "system", label: "Automatic" }, { key: "light", label: "Light" }, { key: "dark", label: "Dark" }]} />
        </View>
      </Group>
      <Group title="Workout">
        <ToggleRow icon="fitness-outline" title="Beginner mode" subtitle="Fewer sets per exercise" value={prefs.beginnerMode} onChange={(beginnerMode) => set({ beginnerMode })} />
        <View style={{ padding: 16 }}><Stepper label="Default rest between sets" unit="s" value={prefs.restSeconds} step={15} min={15} max={600} onChange={(restSeconds) => set({ restSeconds })} /></View>
      </Group>
      <Group title="Backup">
        <View style={{ padding: 16 }}><Stepper label="Remind me to back up every (0 = off)" unit="days" value={prefs.backupReminderDays} min={0} max={90} onChange={(backupReminderDays) => set({ backupReminderDays })} /></View>
      </Group>
      <Group>
        <ListItem icon="person-outline" title="Profile" onPress={() => router.push("/profile")} />
        <ListItem icon="nutrition-outline" title="Nutrition targets" onPress={() => router.push("/targets")} />
        <ListItem icon="notifications-outline" title="Notifications" onPress={() => router.push("/reminders")} />
        <ListItem icon="lock-closed-outline" title="Privacy & security" onPress={() => router.push("/privacy")} />
        <ListItem icon="cloud-download-outline" title="Backup & restore" onPress={() => router.push("/backup")} />
      </Group>
    </Screen>
  );
}
