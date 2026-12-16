import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import type { NutritionPlan } from "@/core/personal/nutritionEngine";
import { applyNutritionTargets, applyWorkoutPlan, recommendNutrition, recommendWorkout, restoreWorkoutVersion, undoNutritionTargets } from "@/core/personal/recommend";
import type { WorkoutResult } from "@/core/personal/workoutEngine";
import type { Targets, WorkoutPlanDay } from "@/core/types";
import { WEEKDAYS } from "@/core/time";
import { useT } from "@/state/i18n";
import { runUndo } from "@/state/ui";
import { Badge, Button, Card, Note, Row, Screen, T } from "@/ui/kit";

/**
 * Your personal plan: targets and a weekly workout plan worked out from your
 * own profile, goals, equipment and schedule. Shown as a draft next to what
 * you use now; nothing changes until you tap a "Use" button, and each change
 * can be undone.
 */
export default function MyPlan() {
  const { lang } = useT();
  const L = (en: string, ta: string) => (lang === "ta" ? ta : en);
  const [n, setN] = useState<{ plan: NutritionPlan; current: Targets | null } | null>(null);
  const [w, setW] = useState<{ result: WorkoutResult; current: WorkoutPlanDay[] } | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [tick, setTick] = useState(0);
  useEffect(() => {
    (async () => {
      const db = getDB();
      const [a, b, ex] = await Promise.all([recommendNutrition(db), recommendWorkout(db), db.exercises.toArray()]);
      setN(a); setW(b); setNames(new Map(ex.map((e) => [e.id, lang === "ta" && e.nameTa ? e.nameTa : e.name])));
    })().catch(() => undefined);
  }, [tick, lang]);
  if (!n || !w) return <Screen title={L("Your personal plan", "உங்கள் தனிப்பட்ட திட்டம்")}><T c="text2">{L("Working it out…", "கணக்கிடுகிறது…")}</T></Screen>;

  const p = n.plan, t = p.targets, cur = n.current;
  const reasons = p.safety.reasons.filter((r) => r.level !== "info").map((r) => (lang === "ta" ? r.ta : r.en));
  const same = t && cur && t.kcal === cur.kcal && t.protein === cur.protein && t.fat === cur.fat && t.carbs === cur.carbs && t.waterMl === cur.waterMl;
  const row = (label: string, a: number | undefined, b: number | undefined, unit: string) => (
    <Row key={label} style={{ justifyContent: "space-between" }}>
      <T v="sub" style={{ flex: 1 }}>{label}</T>
      <T v="sub" c="text2" style={{ width: 90, textAlign: "right" }}>{a != null ? `${a} ${unit}` : "–"}</T>
      <T v="sub" style={{ width: 90, textAlign: "right", fontWeight: a !== b ? "700" : "400" }}>{b != null ? `${b} ${unit}` : "–"}</T>
    </Row>
  );
  const applyTargets = () => runUndo(() => applyNutritionTargets(getDB(), p), L("New targets apply from today", "புதிய இலக்குகள் இன்று முதல்"),
    async (res) => { await undoNutritionTargets(getDB(), res); setTick((x) => x + 1); }).then(() => setTick((x) => x + 1));

  const r = w.result;
  const applyWorkout = () => runUndo(() => applyWorkoutPlan(getDB(), r), L("Your weekly workout plan was updated", "உங்கள் வாராந்திர பயிற்சித் திட்டம் புதுப்பிக்கப்பட்டது"),
    async (res) => { if (res.savedBeforeId) await restoreWorkoutVersion(getDB(), res.savedBeforeId); setTick((x) => x + 1); }).then(() => setTick((x) => x + 1));

  return (
    <Screen title={L("Your personal plan", "உங்கள் தனிப்பட்ட திட்டம்")} subtitle={L("A draft from your own records. Nothing changes until you choose.", "உங்கள் பதிவுகளிலிருந்து வரைவு. நீங்கள் தேர்வு செய்யும் வரை எதுவும் மாறாது.")}>
      {reasons.length > 0 && (
        <Note tone="warn" icon="shield-checkmark-outline">{reasons.join("\n\n")}</Note>
      )}

      <Card style={{ gap: 8 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <T v="headline">{L("Daily targets", "தினசரி இலக்குகள்")}</T>
          <Badge tone={p.status === "calculated" ? "accent" : "warn"} label={
            p.status === "calculated" ? L("Estimate", "மதிப்பீடு") : p.status === "manual" ? L("Your own targets", "உங்கள் இலக்குகள்") : p.status === "professional" ? L("Ask a professional", "நிபுணரிடம் கேளுங்கள்") : L("Needs details", "விவரங்கள் தேவை")
          } />
        </Row>
        {p.status === "calculated" && t ? (
          <>
            <Row style={{ justifyContent: "space-between" }}>
              <T v="caption" c="text2" style={{ flex: 1 }} />
              <T v="caption" c="text2" style={{ width: 90, textAlign: "right" }}>{L("Now", "இப்போது")}</T>
              <T v="caption" c="text2" style={{ width: 90, textAlign: "right" }}>{L("Suggested", "பரிந்துரை")}</T>
            </Row>
            {row(L("Energy", "ஆற்றல்"), cur?.kcal, t.kcal, "kcal")}
            {row(L("Protein", "புரதம்"), cur?.protein, t.protein, "g")}
            {row(L("Carbs", "மாவுச்சத்து"), cur?.carbs, t.carbs, "g")}
            {row(L("Fat", "கொழுப்பு"), cur?.fat, t.fat, "g")}
            {row(L("Fibre (min)", "நார்ச்சத்து"), cur?.fibreMin, t.fibreMin, "g")}
            {row(L("Water", "நீர்"), cur?.waterMl, t.waterMl, "ml")}
            {row(L("Strength days a week", "வலிமை நாட்கள்"), cur?.strengthDaysPerWeek, t.strengthDaysPerWeek, "")}
            {p.energy && <T v="caption" c="text2">{L(
              `Resting about ${p.energy.bmr} kcal, everyday about ${p.energy.tdee} kcal, ${p.energy.adjustment >= 0 ? "+" : ""}${p.energy.adjustment} kcal for your goal. Expected change about ${p.energy.expectedWeeklyChangeKg} kg a week: an estimate, not a promise.`,
              `ஓய்வில் சுமார் ${p.energy.bmr} கலோரி, தினசரி சுமார் ${p.energy.tdee} கலோரி, உங்கள் இலக்குக்கு ${p.energy.adjustment >= 0 ? "+" : ""}${p.energy.adjustment}. வாரத்துக்கு சுமார் ${p.energy.expectedWeeklyChangeKg} கிலோ மாற்றம்: மதிப்பீடு மட்டுமே.`)}</T>}
            {p.explanations.map((x, i) => <T key={`e${i}`} v="caption" c="text2">• {x}</T>)}
            {p.assumptions.map((x, i) => <T key={`a${i}`} v="caption" c="text2">• {x}</T>)}
            {p.warnings.map((x, i) => <Note key={`w${i}`} tone="warn">{x}</Note>)}
            {same
              ? <Badge label={L("You already use these targets", "இந்த இலக்குகளை ஏற்கனவே பயன்படுத்துகிறீர்கள்")} />
              : <Button icon="checkmark" title={L("Use these targets from today", "இன்று முதல் இவற்றைப் பயன்படுத்து")} onPress={applyTargets} />}
            <T v="caption" c="text2">{L("Past days keep the targets that applied then. You can change any number later in Targets.", "கடந்த நாட்கள் அப்போதைய இலக்குகளையே வைத்திருக்கும். பின்னர் இலக்குகள் பகுதியில் மாற்றலாம்.")}</T>
          </>
        ) : (
          <>
            {p.explanations.map((x, i) => <T key={i} v="sub" c="text2">{x}</T>)}
            {p.status === "unavailable" && <Button small icon="person-outline" title={L("Add my details", "என் விவரங்களைச் சேர்")} onPress={() => router.push("/personalization-edit?section=personal" as never)} />}
            {p.status === "unavailable" && <Button small kind="secondary" icon="pulse-outline" title={L("Add my activity level", "செயல்பாட்டு நிலையைச் சேர்")} onPress={() => router.push("/personalization-edit?section=fitness" as never)} />}
          </>
        )}
        <Button kind="secondary" small icon="create-outline" title={L("Edit targets yourself", "இலக்குகளை நீங்களே மாற்று")} onPress={() => router.push("/targets")} />
      </Card>

      <Card style={{ gap: 8 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <T v="headline">{L("Weekly workout plan", "வாராந்திர பயிற்சித் திட்டம்")}</T>
          <Badge tone={r.status === "generated" ? "accent" : "warn"} label={r.status === "generated" ? r.summary.split.replace(/_/g, " ") : L("Ask a professional", "நிபுணரிடம் கேளுங்கள்")} />
        </Row>
        {r.status === "generated" ? (
          <>
            <T v="caption" c="text2">{L(
              `${r.summary.strengthDays} strength, ${r.summary.cardioDays} cardio, ${r.summary.mobilityDays} mobility and ${r.summary.restDays} rest days, about ${r.summary.weeklyMinutes} minutes a week.`,
              `${r.summary.strengthDays} வலிமை, ${r.summary.cardioDays} இதயப் பயிற்சி, ${r.summary.mobilityDays} நெகிழ்வு, ${r.summary.restDays} ஓய்வு நாட்கள், வாரத்துக்கு சுமார் ${r.summary.weeklyMinutes} நிமிடம்.`)}</T>
            {[...r.days].sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7)).map((d) => {
              const before = w.current.find((c) => c.weekday === d.weekday);
              const main = d.items.filter((i) => i.role === "main");
              return (
                <View key={d.weekday} style={{ gap: 2, paddingVertical: 4 }}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <T v="sub" style={{ fontWeight: "700" }}>{WEEKDAYS[d.weekday]}: {d.title}</T>
                    {d.estimatedMinutes > 0 && <T v="caption" c="text2">~{d.estimatedMinutes} min</T>}
                  </Row>
                  {main.length > 0 && <T v="caption" c="text2">{main.map((i) => `${names.get(i.exerciseId) ?? i.exerciseId} (${i.gear})`).join(", ")}</T>}
                  {before && before.title !== d.title && <T v="caption" c="text2">{L(`Now: ${before.title}`, `இப்போது: ${before.title}`)}</T>}
                </View>
              );
            })}
            {r.explanations.map((x, i) => <T key={`e${i}`} v="caption" c="text2">• {x}</T>)}
            {r.assumptions.map((x, i) => <T key={`a${i}`} v="caption" c="text2">• {x}</T>)}
            {r.warnings.map((x, i) => <Note key={`w${i}`} tone="warn">{x}</Note>)}
            {r.recovery.slice(0, 3).map((x, i) => <T key={`r${i}`} v="caption" c="text2">• {x}</T>)}
            <Button icon="checkmark" title={L("Use this weekly plan", "இந்த வாராந்திரத் திட்டத்தைப் பயன்படுத்து")} onPress={applyWorkout} />
            <T v="caption" c="text2">{L("Your current plan is saved first, so you can go back to it from Plan history. Past workouts are not changed.", "தற்போதைய திட்டம் முதலில் சேமிக்கப்படும்; திட்ட வரலாற்றிலிருந்து திரும்பலாம். கடந்த பயிற்சிகள் மாறாது.")}</T>
          </>
        ) : (
          r.explanations.map((x, i) => <T key={i} v="sub" c="text2">{x}</T>)
        )}
      </Card>

      <Card style={{ gap: 8 }}>
        <T v="headline">{L("Meals", "உணவு")}</T>
        <T v="sub" c="text2">{L("Meal plans follow your targets and food preferences. Generate a draft and approve it before it replaces anything.", "உணவுத் திட்டங்கள் உங்கள் இலக்குகள், உணவு விருப்பங்களைப் பின்பற்றும். வரைவை உருவாக்கி ஒப்புதல் அளித்த பிறகே மாறும்.")}</T>
        <Button kind="secondary" icon="restaurant-outline" title={L("Generate meals", "உணவு உருவாக்கு")} onPress={() => router.push("/meal-generator")} />
      </Card>
      <T v="caption" c="text2">{L("Estimates for healthy adults. Not medical advice, a diagnosis or a treatment plan. If anything hurts, or you feel dizzy, chest pain or unusual breathlessness, stop and see a doctor.", "ஆரோக்கியமான பெரியவர்களுக்கான மதிப்பீடுகள். மருத்துவ ஆலோசனை அல்ல. வலி, தலைச்சுற்றல், நெஞ்சுவலி அல்லது அசாதாரண மூச்சுத்திணறல் இருந்தால் நிறுத்தி மருத்துவரைப் பாருங்கள்.")}</T>
    </Screen>
  );
}
