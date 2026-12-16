import { useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { activateTransition, draftFromGoals, PHASE_INFO, proposeTransition, setReviewDate, timeline, toggleMilestone, type PhaseDraft, type TransitionProposal } from "@/core/personal/journey";
import { PHASE_KINDS, FITNESS_GOAL_INFO } from "@/core/personal/types";
import { activeGoals } from "@/core/personal/store";
import { addDays, formatDay } from "@/core/time";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { useT } from "@/state/i18n";
import { run } from "@/state/ui";
import { Badge, Button, Card, Chip, Empty, Input, Note, Row, Screen, T } from "@/ui/kit";
import { tx } from "@/ui/dashboard/widgets";
import { DateField } from "@/ui/DateField";
import { ImpactCard } from "@/ui/personalization/ImpactCard";

export default function Journey() {
  const { today } = useClock();
  const { lang } = useT();
  const d = useLive(async (db) => ({ tl: await timeline(db, today), goals: await activeGoals(db) }), [today]);
  const [draft, setDraft] = useState<PhaseDraft | null>(null);
  const [proposal, setProposal] = useState<TransitionProposal | null>(null);
  const [started, setStarted] = useState(false);
  if (!d) return null;
  const { tl, goals } = d;
  const active = tl.find((x) => x.phase.status === "active");

  const startDraft = () => setDraft({ ...draftFromGoals(goals), reviewDate: addDays(today, 28) });

  if (draft) {
    return (
      <Screen title={active ? tx(lang, "Change phase", "நிலையை மாற்று") : tx(lang, "Start a phase", "நிலையைத் தொடங்கு")}>
        {!proposal ? (
          <>
            <T v="headline">{tx(lang, "Kind of phase", "நிலை வகை")}</T>
            <Row gap={8} wrap>
              {PHASE_KINDS.map((k) => <Chip key={k} label={tx(lang, PHASE_INFO[k].name, PHASE_INFO[k].nameTa)} on={draft.kind === k} onPress={() => setDraft({ ...draft, kind: k, name: undefined })} />)}
            </Row>
            <T v="sub" c="text2">{PHASE_INFO[draft.kind].blurb}</T>
            <Input label={tx(lang, "Name", "பெயர்")} value={draft.name ?? PHASE_INFO[draft.kind].name} onChangeText={(v) => setDraft({ ...draft, name: v })} />
            {goals.length > 0 && (
              <>
                <T v="headline">{tx(lang, "Main goal for this phase", "இந்த நிலையின் முதன்மை இலக்கு")}</T>
                <Row gap={8} wrap>
                  {goals.map((g) => <Chip key={g.id} label={g.kind === "custom" && g.customName ? g.customName : FITNESS_GOAL_INFO[g.kind].name} on={draft.primaryGoalId === g.id}
                    onPress={() => setDraft({ ...draft, primaryGoalId: g.id, secondaryGoalIds: goals.filter((x) => x.id !== g.id).map((x) => x.id) })} />)}
                </Row>
              </>
            )}
            <DateField label={tx(lang, "Review date", "மதிப்பாய்வு தேதி")} value={draft.reviewDate ?? addDays(today, 28)} onChange={(v) => setDraft({ ...draft, reviewDate: v })} />
            <Row gap={10}>
              <Button kind="secondary" title="Cancel" style={{ flex: 1 }} onPress={() => setDraft(null)} />
              <Button title={tx(lang, "Review change", "மாற்றத்தைப் பார்")} style={{ flex: 1 }} onPress={() => run(async () => setProposal(await proposeTransition(getDB(), draft)))} />
            </Row>
          </>
        ) : (
          <>
            <Note tone="accent" icon="shield-checkmark-outline">{tx(lang, "Nothing has changed yet. Check what will happen, then confirm.", "இன்னும் எதுவும் மாறவில்லை. உறுதிசெய்யும் முன் பார்க்கவும்.")}</Note>
            <Card style={{ gap: 6 }}>
              <T v="headline">{tx(lang, "This will", "இது செய்யும்")}</T>
              {proposal.willDo.map((x) => <T key={x} v="sub">• {x}</T>)}
            </Card>
            <Card style={{ gap: 6 }}>
              <T v="headline">{tx(lang, "This stays as it is", "இவை மாறாது")}</T>
              {proposal.willKeep.map((x) => <T key={x} v="sub">• {x}</T>)}
            </Card>
            <Row gap={10}>
              <Button kind="secondary" title="Back" style={{ flex: 1 }} onPress={() => setProposal(null)} />
              <Button title={tx(lang, "Confirm and start", "உறுதிசெய்து தொடங்கு")} style={{ flex: 1 }} onPress={() => run(async () => { await activateTransition(getDB(), proposal, today); setProposal(null); setDraft(null); setStarted(true); }, "Phase started")} />
            </Row>
          </>
        )}
      </Screen>
    );
  }

  return (
    <Screen title={tx(lang, "Fitness journey", "உடற்பயணம்")}>
      {started && <ImpactCard areas={["goals"]} lang={lang} onDone={() => setStarted(false)} />}
      <Note icon="information-circle-outline">{tx(lang, "Phases group your history. Moving to a new phase keeps every record and saves your plans first. Figures below come only from what you logged.", "நிலைகள் உங்கள் வரலாற்றைத் தொகுக்கின்றன. புதிய நிலைக்கு மாறினாலும் பதிவுகள் அப்படியே இருக்கும்.")}</Note>
      {tl.length === 0 ? (
        <Empty icon="trail-sign-outline" title={tx(lang, "No phase yet", "இன்னும் நிலை இல்லை")} body={tx(lang, "Start a phase from your goals. This doesn't add any past activity.", "உங்கள் இலக்குகளிலிருந்து தொடங்குங்கள்.")}
          action={<Button title={tx(lang, "Start my journey", "பயணத்தைத் தொடங்கு")} onPress={startDraft} />} />
      ) : (
        <>
          <Button title={active ? tx(lang, "Change phase", "நிலையை மாற்று") : tx(lang, "Start a phase", "நிலையைத் தொடங்கு")} icon="swap-horizontal" onPress={startDraft} />
          {[...tl].reverse().map(({ phase, from, to, workouts, mealDays, weightChangeKg, reviewDue }) => (
            <Card key={phase.id} style={{ gap: 6 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <T v="headline" style={{ flex: 1 }}>{phase.name}</T>
                {phase.status === "active" ? <Badge label="Current" /> : <Badge label="Ended" tone="muted" />}
              </Row>
              <T v="caption" c="text2">{formatDay(from, { day: "numeric", month: "short", year: "numeric" })} → {phase.status === "active" ? "now" : formatDay(to, { day: "numeric", month: "short", year: "numeric" })}</T>
              <Row gap={8}>
                <MiniFact label="Workouts" value={String(workouts)} />
                <MiniFact label="Days with meals logged" value={String(mealDays)} />
                {weightChangeKg !== null && <MiniFact label="Weight (7-day avg)" value={`${weightChangeKg >= 0 ? "+" : ""}${weightChangeKg} kg`} />}
              </Row>
              {phase.status === "active" && (
                <View style={{ gap: 6 }}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <T v="sub" c="text2">{tx(lang, "Review date", "மதிப்பாய்வு")}: {phase.reviewDate ? formatDay(phase.reviewDate, { day: "numeric", month: "short" }) : "–"}</T>
                    {reviewDue && <Badge label="Review due" tone="warn" />}
                  </Row>
                  <DateField label={tx(lang, "Change review date", "தேதியை மாற்று")} value={phase.reviewDate ?? addDays(today, 28)} onChange={(v) => run(() => setReviewDate(getDB(), phase.id, v))} />
                </View>
              )}
              {phase.milestones.map((m, i) => (
                <Chip key={`${m.label}${i}`} icon={m.done ? "checkmark-circle" : "ellipse-outline"} label={m.label} on={m.done} onPress={() => run(() => toggleMilestone(getDB(), phase.id, i))} />
              ))}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}

function MiniFact({ label, value }: { label: string; value: string }) {
  return <View style={{ flex: 1 }}><T v="caption" c="text2">{label}</T><T v="num">{value}</T></View>;
}
