import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import { starterTargets } from "@/core/analytics";
import { setOnboardingState, switchTo, useSession } from "@/services/bootstrap";
import { useLive } from "@/state/live";
import { hhmmNow, todayKey, uid } from "@/core/time";
import type { ActivityLevel } from "@/core/types";
import { run } from "@/state/ui";
import { Button, Card, Input, Note, Row, Screen, T } from "./kit";
import { useColors } from "./theme";
import { Wizard } from "./onboarding/Wizard";

const ACT: [ActivityLevel, string, string][] = [
  ["sedentary", "Sedentary", "Desk job, little walking"],
  ["light", "Light", "Some walking, light exercise 1–3 days/week"],
  ["moderate", "Moderate", "On your feet a lot or exercise 3–5 days/week"],
  ["active", "Active", "Physical job or hard exercise 6–7 days/week"],
  ["very_active", "Very active", "Heavy physical work plus training"],
];

export function Onboarding() {
  const starter = useLive(async (db) => ((await db.meta.get("starter"))?.value as string | undefined) ?? "original", []);
  if (!starter) return null;
  // a new profile gets the full 10-step setup; the original single-user form stays only for the existing owner profile
  if (starter !== "original") return <Wizard />;
  return <OnboardingForm original />;
}

function OnboardingForm({ original }: { original: boolean }) {
  const c = useColors();
  const me = useSession((st) => st.user);
  const others = useSession((st) => st.users).filter((u) => u.id !== me?.id);
  const [gender, setGender] = useState<"male" | "female" | "other" | null>(original ? "male" : null);
  const [age, setAge] = useState("");
  const [act, setAct] = useState<ActivityLevel | null>(null);
  const [name, setName] = useState("");
  // only the first user's own starting values are filled in; a new person starts blank
  const [height, setHeight] = useState(original ? "185" : "");
  const [weight, setWeight] = useState(original ? "59.5" : "");
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    const a = Number(age), h = Number(height), w = Number(weight);
    if (!Number.isInteger(a) || a < 13 || a > 100) return setErr("Enter your age in whole years (13–100).");
    if (!act) return setErr("Choose your activity level.");
    if (!(h >= 100 && h <= 250)) return setErr("Height must be between 100 and 250 cm.");
    if (!(w >= 25 && w <= 250)) return setErr("Weight must be between 25 and 250 kg.");
    if (!gender) return setErr("Choose the option used for the energy estimate.");
    setErr(null);
    const db = getDB();
    const today = todayKey();
    const ok = await run(() => db.transaction(async () => {
      if (original) {
        await db.profile.update("me", { age: a, activityLevel: act, name: name.trim(), heightCm: h, startWeightKg: w, startDate: today, onboarded: true });
      } else {
        // a new person: their own measurements, maintenance-level starting targets, no weight goal assumed
        const t = starterTargets({ gender, age: a, activityLevel: act, heightCm: h }, w);
        if (!t) throw new Error("Couldn't estimate starting targets. Check age and activity level.");
        await db.targets.clear();
        await db.targets.put(t);
        await db.profile.update("me", { gender, age: a, activityLevel: act, name: name.trim(), heightCm: h, startWeightKg: w, startDate: today, targetWeights: { initial: w, intermediate: w, longTerm: w }, onboarded: true });
      }
      if ((await db.weights.count()) === 0) await db.weights.add({ id: uid("w"), date: today, time: hhmmNow(), kg: w, note: "Starting weight" });
    }));
    if (ok) await setOnboardingState("done").catch(() => {});
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen title="Welcome to FitGain" subtitle={original ? "Healthy weight gain, tracked privately on your phone." : "Your fitness, food and progress, tracked privately on your phone."}>
        {original ? (
          <Note icon="information-circle" tone="accent">
            Your plan is ready: 185 cm, 59.5 kg, goals 65 → 70 → 75 kg, South Indian vegetarian food with eggs and dairy, home workouts with two 5 kg dumbbells. Two things we don't assume:
          </Note>
        ) : (
          <Note icon="information-circle" tone="accent">
            A few details to set up your profile. They stay on this phone and are used only for your own estimates. You can change them any time in Profile.
          </Note>
        )}
        <Card style={{ gap: 14 }}>
          {!original && (
            <View style={{ gap: 8 }}>
              <T v="sub" c="text2" style={{ fontWeight: "600" }}>For the energy estimate, use the formula for</T>
              <Row gap={8} wrap>
                {([["male", "Male"], ["female", "Female"], ["other", "Average of both"]] as const).map(([k, l]) => (
                  <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: gender === k }} onPress={() => setGender(k)}
                    style={{ paddingVertical: 10, paddingHorizontal: 14, minHeight: 44, borderRadius: 12, borderWidth: 1.5, borderColor: gender === k ? c.accent : c.border, backgroundColor: gender === k ? c.accentSoft : "transparent" }}>
                    <T v="callout" style={{ fontWeight: "600" }}>{l}</T>
                  </Pressable>
                ))}
              </Row>
              <T v="caption" c="text2">Resting energy formulas differ by sex. Choose "Average of both" if you prefer not to say.</T>
            </View>
          )}
          <Input label="Age (years)" keyboardType="number-pad" value={age} onChangeText={setAge} placeholder="e.g. 24" returnKeyType="done" />
          <T v="sub" c="text2" style={{ fontWeight: "600" }}>Activity level (outside planned workouts)</T>
          <View style={{ gap: 8 }}>
            {ACT.map(([k, l, d]) => (
              <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: act === k }} accessibilityLabel={`${l}: ${d}`} onPress={() => setAct(k)}
                style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: act === k ? c.accent : c.border, backgroundColor: act === k ? c.accentSoft : "transparent" }}>
                <Ionicons name={act === k ? "radio-button-on" : "radio-button-off"} size={22} color={act === k ? c.accent : c.text3} />
                <View style={{ flex: 1 }}>
                  <T v="callout" style={{ fontWeight: "600" }}>{l}</T>
                  <T v="caption" c="text2">{d}</T>
                </View>
              </Pressable>
            ))}
          </View>
          <T v="caption" c="text2">Used only for a reference energy estimate. Your targets are never changed automatically.</T>
          <Row gap={12}>
            <Input label="Height (cm)" keyboardType="decimal-pad" value={height} onChangeText={setHeight} placeholder={original ? undefined : "e.g. 170"} style={{ flex: 1 }} />
            <Input label="Current weight (kg)" keyboardType="decimal-pad" value={weight} onChangeText={setWeight} placeholder={original ? undefined : "e.g. 65"} style={{ flex: 1 }} />
          </Row>
          <Input label="Name (optional)" value={name} onChangeText={setName} autoComplete="given-name" textContentType="givenName" />
          {err && <Note tone="danger" icon="alert-circle">{err}</Note>}
          <Button title="Start tracking" onPress={save} />
        </Card>
        {others.length > 0 && (
          <Card style={{ gap: 8 }}>
            <T v="sub" c="text2">Not you? Open another profile instead. This one stays here, unfinished, until you come back to it.</T>
            {others.map((u) => (
              <Button key={u.id} small kind="secondary" icon="swap-horizontal" title={`Switch to ${u.name || (u.kind === "owner" ? "main profile" : "profile")}`} onPress={() => run(() => switchTo(u.id))} />
            ))}
          </Card>
        )}
        <T v="caption" c="text2">
          Privacy: everything is stored only on this phone. Nothing is uploaded, there are no ads or trackers, and no account is needed. Deleting the app deletes your data unless you export a backup (More → Backup). FitGain gives general nutrition and fitness estimates, not medical advice.
        </T>
      </Screen>
    </KeyboardAvoidingView>
  );
}
