import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { useLive } from "@/state/live";
import { loadGoalFocus } from "@/core/personal/goalFocus";
import { bmi, bmiCategory, estimateMaintenance } from "@/core/analytics";
import { setTimeZone } from "@/core/time";
import { Profile, type ActivityLevel } from "@/core/types";
import { useProfile } from "@/state/hooks";
import { run } from "@/state/ui";
import { Badge, Button, Card, Chip, Input, Note, Row, Screen, T } from "@/ui/kit";
import { DateField } from "@/ui/DateField";

const ACT: [ActivityLevel, string][] = [["sedentary", "Sedentary"], ["light", "Light"], ["moderate", "Moderate"], ["active", "Active"], ["very_active", "Very active"]];

export default function ProfileScreen() {
  const p = useProfile();
  const focus = useLive((db) => loadGoalFocus(db), []);
  const [v, setV] = useState<Profile | null>(null);
  const [raw, setRaw] = useState<Record<string, string>>({});
  useEffect(() => { if (p && !v) setV(p); }, [p, v]);
  if (!v) return null;
  const numField = (k: "age" | "heightCm" | "startWeightKg" | "dumbbellKg", label: string, suffix?: string) => (
    <View style={{ width: "47%" }}>
      <Input label={label} suffix={suffix} keyboardType="decimal-pad" value={raw[k] ?? (v[k] === null ? "" : String(v[k]))}
        onChangeText={(t) => { setRaw({ ...raw, [k]: t }); const n = t.trim() === "" ? null : Number(t.replace(",", ".")); setV({ ...v, [k]: n } as Profile); }} />
    </View>
  );
  const tw = (k: keyof Profile["targetWeights"], label: string) => (
    <View style={{ flex: 1 }}>
      <Input label={label} suffix="kg" keyboardType="decimal-pad" value={raw[`tw_${k}`] ?? String(v.targetWeights[k])}
        onChangeText={(t) => { setRaw({ ...raw, [`tw_${k}`]: t }); setV({ ...v, targetWeights: { ...v.targetWeights, [k]: Number(t.replace(",", ".")) } }); }} />
    </View>
  );
  const save = () => run(async () => {
    const r = Profile.safeParse({ ...v, name: v.name.trim(), dietRules: v.dietRules.map((x) => x.trim()).filter(Boolean) });
    if (!r.success) throw new Error(`${r.error.issues[0].path.join(".")}: ${r.error.issues[0].message}`);
    try { new Intl.DateTimeFormat("en", { timeZone: r.data.timezone }); } catch { throw new Error("Time zone not recognised (example: Asia/Kolkata)"); }
    await getDB().profile.put(r.data);
    setTimeZone(r.data.timezone);
  }, "Profile saved");
  const b = v.heightCm && v.startWeightKg ? bmi(v.startWeightKg, v.heightCm) : null;
  const est = estimateMaintenance(v, v.startWeightKg);
  return (
    <Screen>
      <Button kind="secondary" icon="color-wand-outline" title="Goals, food, workouts and schedule: Personalization" onPress={() => router.push("/personalization")} />
      <Card style={{ gap: 12 }}>
        <Input label="Name" value={v.name} onChangeText={(name) => setV({ ...v, name })} />
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>Gender</T>
        <Row gap={6}>{(["male", "female", "other"] as const).map((g) => <Chip key={g} label={g[0].toUpperCase() + g.slice(1)} on={v.gender === g} onPress={() => setV({ ...v, gender: g })} />)}</Row>
        <Row wrap gap={10}>
          {numField("age", "Age")}
          {numField("heightCm", "Height", "cm")}
          {numField("startWeightKg", "Starting weight", "kg")}
          {v.dumbbellKg > 0 && numField("dumbbellKg", "Dumbbell (each)", "kg")}
        </Row>
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>Activity level</T>
        <Row gap={6} wrap>{ACT.map(([k, l]) => <Chip key={k} label={l} on={v.activityLevel === k} onPress={() => setV({ ...v, activityLevel: v.activityLevel === k ? null : k })} />)}</Row>
        <DateField label="Start date" value={v.startDate} onChange={(startDate) => setV({ ...v, startDate })} />
        {focus?.weight ? (
          <>
            <T v="sub" c="text2" style={{ fontWeight: "600" }}>Target weights</T>
            <Row gap={8}>{tw("initial", "Initial")}{tw("intermediate", "Middle")}{tw("longTerm", "Long-term")}</Row>
          </>
        ) : null}
        <Input label="Primary goal" value={v.primaryGoal} onChangeText={(primaryGoal) => setV({ ...v, primaryGoal })} />
        <Input label="Secondary goal" value={v.secondaryGoal} onChangeText={(secondaryGoal) => setV({ ...v, secondaryGoal })} />
        <Input label="Body type" value={v.bodyType} onChangeText={(bodyType) => setV({ ...v, bodyType })} />
        <Input label="Workout location" value={v.workoutLocation} onChangeText={(workoutLocation) => setV({ ...v, workoutLocation })} />
        <Input label="Equipment" value={v.equipment} onChangeText={(equipment) => setV({ ...v, equipment })} />
        <Input label="Diet preference" value={v.dietPreference} onChangeText={(dietPreference) => setV({ ...v, dietPreference })} />
        <Input label="Diet rules (one per line)" multiline value={v.dietRules.join("\n")} onChangeText={(t) => setV({ ...v, dietRules: t.split("\n") })} />
        <Input label="Time zone" hint="IANA name, e.g. Asia/Kolkata" autoCapitalize="none" value={v.timezone} onChangeText={(timezone) => setV({ ...v, timezone })} />
        <Input label="Currency" value={v.currency} onChangeText={(currency) => setV({ ...v, currency })} />
        <Button title="Save profile" icon="checkmark" onPress={save} />
      </Card>
      {b !== null && (
        <Card style={{ gap: 4 }}>
          <Row gap={8}><T v="callout">Starting BMI {b.toFixed(1)}</T><Badge label={bmiCategory(b).label} tone={bmiCategory(b).tone === "ok" ? "accent" : "warn"} /></Row>
          {est && <T v="sub" c="text2">Reference energy estimate at starting weight: ≈{est.tdee} kcal/day (Mifflin–St Jeor × activity).</T>}
        </Card>
      )}
      <Note>Changing your profile does not change your nutrition targets. Edit those in Nutrition targets.</Note>
    </Screen>
  );
}
