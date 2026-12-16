import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { getDB } from "@/core/db";
import { applyGoalSelection, detectConflicts, goalName, setGoalStatus, updateGoalDetails, type GoalChoice } from "@/core/personal/goals";
import type { FitGoal } from "@/core/personal/types";
import { useLive } from "@/state/live";
import { useT } from "@/state/i18n";
import { run } from "@/state/ui";
import { addDays, todayKey } from "@/core/time";
import { Badge, Button, Card, Empty, Input, Note, Row, Screen, T } from "@/ui/kit";
import { DateField } from "@/ui/DateField";
import { GoalPicker } from "@/ui/onboarding/GoalPicker";
import { ImpactCard } from "@/ui/personalization/ImpactCard";

const toChoices = (gs: FitGoal[]): GoalChoice[] => gs.filter((g) => g.status === "active").sort((a, b) => (a.role === b.role ? a.priority - b.priority : a.role === "primary" ? -1 : 1))
  .map((g) => ({ kind: g.kind, role: g.role, priority: g.priority, customName: g.customName, desiredOutcome: g.desiredOutcome }));

export default function FitnessGoals() {
  const { lang } = useT();
  const L = (en: string, ta: string) => (lang === "ta" ? ta : en);
  const goals = useLive((db) => db.fitGoals.toArray(), []);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<GoalChoice[]>([]);
  const [impact, setImpact] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { if (goals && !editing) setDraft(toChoices(goals)); }, [goals, editing]);
  if (!goals) return null;

  const live = goals.filter((g) => g.status === "active" || g.status === "paused").sort((a, b) => (a.status === b.status ? (a.role === b.role ? a.priority - b.priority : a.role === "primary" ? -1 : 1) : a.status === "active" ? -1 : 1));
  const past = goals.filter((g) => g.status === "completed" || g.status === "archived" || g.status === "replaced").sort((a, b) => b.createdAt - a.createdAt);
  const STATUS: Record<string, [string, string]> = { active: ["Active", "செயலில்"], paused: ["Paused", "இடைநிறுத்தம்"], completed: ["Completed", "முடிந்தது"], archived: ["Archived", "காப்பகம்"], replaced: ["Replaced", "மாற்றப்பட்டது"] };

  const save = async () => {
    const conflicts = detectConflicts(draft);
    const doSave = () => run(async () => {
      await applyGoalSelection(getDB(), draft);
      setEditing(false);
      setImpact(true);
    }, L("Goals saved", "இலக்குகள் சேமிக்கப்பட்டன"));
    if (conflicts.some((c) => c.severity === "conflict")) {
      Alert.alert(L("These goals pull against each other", "இந்த இலக்குகள் ஒன்றுக்கொன்று எதிரானவை"), L(conflicts[0].explain, conflicts[0].explainTa), [
        { text: L("Go back and edit", "திருத்து"), style: "cancel" },
        { text: L("Save anyway", "எப்படியும் சேமி"), onPress: doSave },
      ]);
    } else await doSave();
  };

  const act = (g: FitGoal, status: FitGoal["status"], title: string) => {
    Alert.alert(title, g.role === "primary" && status === "paused" ? L("Your main goal will be paused. Plans stay as they are until you choose.", "உங்கள் முதன்மை இலக்கு இடைநிறுத்தப்படும். நீங்கள் தேர்ந்தெடுக்கும் வரை திட்டங்கள் மாறாது.") : "", [
      { text: L("Cancel", "ரத்து"), style: "cancel" },
      { text: L("Confirm", "உறுதி"), onPress: () => run(async () => { await setGoalStatus(getDB(), g.id, status); setImpact(true); }) },
    ]);
  };

  return (
    <Screen>
      {impact && <ImpactCard areas={["goals"]} lang={lang} onDone={() => setImpact(false)} />}
      {editing ? (
        <>
          <GoalPicker lang={lang} value={draft} onChange={setDraft} />
          <Note icon="information-circle">{L("Dropped goals are archived with their history, not deleted. Changing the main goal marks the old one as replaced.", "நீக்கப்பட்ட இலக்குகள் வரலாற்றுடன் காப்பகப்படுத்தப்படும், அழிக்கப்படாது. முதன்மை இலக்கை மாற்றினால் பழையது 'மாற்றப்பட்டது' என குறிக்கப்படும்.")}</Note>
          <Row gap={10}>
            <View style={{ flex: 1 }}><Button kind="secondary" title={L("Cancel", "ரத்து")} onPress={() => { setEditing(false); setDraft(toChoices(goals)); }} /></View>
            <View style={{ flex: 1 }}><Button icon="checkmark" title={L("Save goals", "சேமி")} onPress={save} /></View>
          </Row>
        </>
      ) : (
        <>
          {live.length === 0 ? (
            <Empty icon="flag-outline" title={L("No fitness goals yet", "இன்னும் இலக்குகள் இல்லை")} body={L("You can track without a goal, or choose what you're working towards.", "இலக்கு இல்லாமலும் கண்காணிக்கலாம், அல்லது உங்கள் இலக்கைத் தேர்ந்தெடுக்கலாம்.")} />
          ) : live.map((g) => <GoalCard key={g.id} g={g} lang={lang} open={open === g.id} onToggle={() => setOpen(open === g.id ? null : g.id)} onAct={act} status={STATUS} />)}
          {detectConflicts(live).map((x) => (
            <Note key={x.kinds.join()} tone={x.severity === "conflict" ? "warn" : "muted"} icon="alert-circle">{L(x.title, x.titleTa)}. {L(x.explain, x.explainTa)}</Note>
          ))}
          <Button icon="create-outline" title={live.length ? L("Change goals and priorities", "இலக்குகள், முன்னுரிமைகளை மாற்று") : L("Choose goals", "இலக்குகளைத் தேர்ந்தெடு")} onPress={() => { setDraft(toChoices(goals)); setEditing(true); }} />
          <Button kind="secondary" icon="speedometer-outline" title={L("Measurable targets (weight, sleep, habits)", "அளவிடக்கூடிய இலக்குகள் (எடை, தூக்கம், பழக்கங்கள்)")} onPress={() => router.push("/goals")} />
          {past.length > 0 && (
            <Card style={{ gap: 10 }}>
              <T v="headline">{L("Earlier goals", "முந்தைய இலக்குகள்")}</T>
              {past.map((g) => (
                <View key={g.id} style={{ gap: 2 }}>
                  <Row gap={8}><T v="callout" style={{ flex: 1 }}>{goalName(g, lang)}</T><Badge tone="muted" label={L(...STATUS[g.status])} /></Row>
                  <T v="caption" c="text2">{g.startDate}{g.history.length ? ` · ${g.history.at(-1)!.note || g.history.at(-1)!.status}` : ""}</T>
                </View>
              ))}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}

function GoalCard({ g, lang, open, onToggle, onAct, status }: { g: FitGoal; lang: "en" | "ta"; open: boolean; onToggle: () => void; onAct: (g: FitGoal, s: FitGoal["status"], t: string) => void; status: Record<string, [string, string]> }) {
  const L = (en: string, ta: string) => (lang === "ta" ? ta : en);
  const [outcome, setOutcome] = useState(g.desiredOutcome);
  const [review, setReview] = useState(g.reviewDate ?? addDays(todayKey(), 56));
  return (
    <Card style={{ gap: 8 }} onPress={onToggle} accessibilityLabel={goalName(g, lang)}>
      <Row gap={8}>
        <T v="num" c="text2">{g.priority}</T>
        <T v="headline" style={{ flex: 1 }}>{goalName(g, lang)}</T>
        {g.role === "primary" && <Badge label={L("Main", "முதன்மை")} />}
        {g.status === "paused" && <Badge tone="warn" label={L(...status.paused)} />}
      </Row>
      {g.desiredOutcome ? <T v="sub" c="text2">{g.desiredOutcome}</T> : null}
      <T v="caption" c="text2">{L("Started", "தொடக்கம்")} {g.startDate}{g.reviewDate ? ` · ${L("review", "மதிப்பாய்வு")} ${g.reviewDate}` : ""}</T>
      {open && (
        <View style={{ gap: 10 }}>
          <Input label={L("What would success look like?", "வெற்றி எப்படி இருக்கும்?")} value={outcome} maxLength={300} onChangeText={setOutcome} />
          <DateField label={L("Review date", "மதிப்பாய்வு தேதி")} value={review} onChange={setReview} min={todayKey()} />
          <Button small icon="checkmark" title={L("Save details", "விவரங்களைச் சேமி")} onPress={() => run(() => updateGoalDetails(getDB(), g.id, { desiredOutcome: outcome, reviewDate: review }).then(() => {}), L("Saved", "சேமிக்கப்பட்டது"))} />
          <Row gap={8} wrap>
            {g.status === "active"
              ? <Button small kind="secondary" title={L("Pause", "இடைநிறுத்து")} onPress={() => onAct(g, "paused", L("Pause this goal?", "இந்த இலக்கை இடைநிறுத்தவா?"))} />
              : <Button small kind="secondary" title={L("Resume", "தொடர்")} onPress={() => onAct(g, "active", L("Resume this goal?", "இந்த இலக்கைத் தொடரவா?"))} />}
            <Button small kind="secondary" title={L("Mark completed", "முடிந்தது")} onPress={() => onAct(g, "completed", L("Mark as completed?", "முடிந்ததாக குறிக்கவா?"))} />
            <Button small kind="secondary" title={L("Archive", "காப்பகப்படுத்து")} onPress={() => onAct(g, "archived", L("Archive this goal? Its history is kept.", "இந்த இலக்கைக் காப்பகப்படுத்தவா? வரலாறு பாதுகாக்கப்படும்."))} />
          </Row>
          <T v="caption" c="text2" style={{ fontWeight: "600" }}>{L("History", "வரலாறு")}</T>
          {[...g.history].reverse().map((h, i) => <T key={i} v="caption" c="text2">{new Date(h.at).toLocaleDateString()} · {h.status}{h.note ? ` · ${h.note}` : ""}</T>)}
        </View>
      )}
    </Card>
  );
}
