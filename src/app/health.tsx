import { useState } from "react";
import { Alert, Linking, Platform } from "react-native";
import { getDB } from "@/core/db";
import { latestWeight } from "@/core/analytics";
import { dayNutrients, getDayMeals } from "@/core/mealLog";
import { useClock, usePrefs } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run, toast } from "@/state/ui";
import { healthAvailable, healthPlatformName, importHealthWeights, openHealthSettings, readHealthSummary, requestHealthAccess, writeTodayToHealth, type HealthSummary } from "@/services/health";
import { Button, Card, Group, ListItem, Note, Screen, T, ToggleRow } from "@/ui/kit";

export default function Health() {
  const { today } = useClock();
  const prefs = usePrefs();
  const sent = useLive(async (db) => !!(await db.meta.get(`healthWritten:${today}`)), [today]);
  const [summary, setSummary] = useState<HealthSummary | null>(null);
  if (!prefs) return null;
  const name = healthPlatformName;

  const turnOn = async () => {
    const a = await healthAvailable();
    if (!a.ok) { Alert.alert(`${name} not available`, a.reason); return; }
    Alert.alert(`Connect ${name}?`, `FitGain will ask ${Platform.OS === "ios" ? "iOS" : "Android"} for permission to read weight, height, steps, sleep, active energy, workouts, water and nutrition, and to write weight, water, calories and protein. Data stays on this phone. You can change any permission later in ${Platform.OS === "ios" ? "Settings → Health → Data Access" : "Health Connect"}.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Continue", onPress: async () => {
        const ok = await run(async () => { await requestHealthAccess(); await getDB().preferences.update("prefs", { healthSync: true }); return true; });
        if (ok) { toast(`${name} connected`); refresh(); }
      } },
    ]);
  };
  const turnOff = () => run(async () => { await getDB().preferences.update("prefs", { healthSync: false }); setSummary(null); }, `${name} turned off in FitGain`);
  const refresh = () => run(async () => setSummary(await readHealthSummary()));
  const importW = () => run(async () => { const n = await importHealthWeights(getDB()); toast(n ? `Imported ${n} weigh-ins` : "No new weigh-ins found"); });
  const sendToday = () => run(async () => {
    const db = getDB();
    const n = dayNutrients(await getDayMeals(db, today));
    const water = (await db.water.where("date").equals(today).toArray()).reduce((a, w) => a + w.ml, 0);
    const w = latestWeight((await db.weights.toArray()).filter((x) => x.date === today));
    await writeTodayToHealth({ weightKg: w?.kg ?? null, waterMl: water, kcal: n.kcal, proteinG: n.protein });
    await db.meta.put({ key: `healthWritten:${today}`, value: Date.now() });
  }, `Sent today's totals to ${name}`);

  return (
    <Screen>
      <Note tone="warn" icon="flask-outline">Optional and off by default. This connection has been built but has not been tested on a real {Platform.OS === "ios" ? "iPhone" : "phone"} yet, so treat it as unverified until you try it.</Note>
      <Group footer={prefs.healthSync ? `Turning this off stops FitGain reading or writing. To remove permissions completely, use ${Platform.OS === "ios" ? "Settings → Health → Data Access & Devices → FitGain" : "Health Connect → App permissions"}.` : undefined}>
        <ToggleRow icon="heart" title={`Use ${name}`} subtitle={prefs.healthSync ? "On" : "Off: nothing is read or written"} value={prefs.healthSync} onChange={(v) => (v ? turnOn() : turnOff())} />
      </Group>
      {prefs.healthSync && (
        <>
          <Card style={{ gap: 8 }}>
            <T v="headline">From {name}</T>
            {summary ? (
              <>
                <ListItem title="Latest weight" right={<T v="callout">{summary.latestWeightKg ? `${summary.latestWeightKg} kg` : "–"}</T>} />
                <ListItem title="Height" right={<T v="callout">{summary.heightCm ? `${summary.heightCm} cm` : "–"}</T>} />
                <ListItem title="Steps today" right={<T v="callout">{summary.stepsToday ?? "–"}</T>} />
                <ListItem title="Active energy today" right={<T v="callout">{summary.activeKcalToday !== null ? `${summary.activeKcalToday} kcal` : "–"}</T>} />
                <ListItem title="Sleep last night" right={<T v="callout">{summary.sleepLastNightH ? `${summary.sleepLastNightH} h` : "–"}</T>} />
                <ListItem title="Workouts, last 7 days" right={<T v="callout">{summary.workouts7d ?? "–"}</T>} />
              </>
            ) : <T v="sub" c="text2">Tap Refresh to read the latest values. {Platform.OS === "ios" ? "iOS doesn't tell apps which read permissions you declined, so a blank value can mean no data or no permission." : ""}</T>}
            <Button small kind="secondary" icon="refresh" title="Refresh" onPress={refresh} />
          </Card>
          <Card style={{ gap: 8 }}>
            <T v="headline">Sync</T>
            <Button small kind="secondary" icon="download-outline" title="Import weigh-ins (last 90 days)" onPress={importW} />
            <Button small kind="secondary" icon="cloud-upload-outline" title={sent ? "Today's totals already sent" : "Send today's weight, water and food"} disabled={!!sent} onPress={sendToday} />
            <T v="caption" c="text2">Sending writes to the health store on this phone only. It is manual so nothing is duplicated.</T>
            {Platform.OS === "android" && <Button small kind="ghost" title="Open Health Connect" onPress={() => openHealthSettings()} />}
            {Platform.OS === "ios" && <Button small kind="ghost" title="Open Settings" onPress={() => Linking.openSettings()} />}
          </Card>
        </>
      )}
    </Screen>
  );
}
