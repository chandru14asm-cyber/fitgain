import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { getDB } from "@/core/db";
import type { OnboardingDraft } from "@/core/personal/onboarding";
import { changedSections, draftFromRecords, saveSection, SECTION_AREAS, type Section } from "@/core/personal/settings";
import type { ChangeArea } from "@/core/personal/impact";
import { run } from "@/state/ui";
import { Button, Note, Screen, T } from "@/ui/kit";
import { Wiz } from "@/ui/onboarding/parts";
import { StepCondition, StepLifestyle, StepPersonal, StepWelcome, StepWorkout } from "@/ui/onboarding/StepsA";
import { AskMeals, StepHealth } from "@/ui/onboarding/StepsB";
import { ImpactCard } from "@/ui/personalization/ImpactCard";

const TITLE: Record<Section, [string, string]> = {
  units: ["Language and units", "மொழி, அலகுகள்"], personal: ["Personal information", "தனிப்பட்ட தகவல்"], fitness: ["Fitness today", "இன்றைய ஃபிட்னஸ்"],
  meals: ["Meals, cooking and budget", "உணவு வேளைகள், சமையல், பட்ஜெட்"], workout: ["Workout preferences", "பயிற்சி விருப்பங்கள்"], lifestyle: ["Lifestyle schedule", "வாழ்க்கை அட்டவணை"], health: ["Health considerations", "சுகாதார கருத்துகள்"],
};

/** Edits one section with the same forms as onboarding. Saves only that section, then asks what to do about affected plans. */
export default function PersonalizationEdit() {
  const { section } = useLocalSearchParams<{ section: Section }>();
  const sec = (section in TITLE ? section : "personal") as Section;
  const [orig, setOrig] = useState<OnboardingDraft | null>(null);
  const [d, setD] = useState<OnboardingDraft | null>(null);
  const [areas, setAreas] = useState<ChangeArea[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { draftFromRecords(getDB()).then((x) => { setOrig(x); setD(x); }); }, []);
  if (!d || !orig) return null;
  const L = (en: string, ta: string) => (d.language === "ta" ? ta : en);
  const ctx = { d, set: (p: Partial<OnboardingDraft>) => { setErr(null); setD({ ...d, ...p }); }, L, goTo: () => {} };
  const save = async () => {
    setErr(null);
    const changed = changedSections(orig, d).includes(sec);
    const ok = await run(async () => { await saveSection(getDB(), sec, d); }, L("Saved", "சேமிக்கப்பட்டது")).catch((e) => { setErr(String(e)); return false; });
    if (ok === false) return;
    setOrig(d);
    setAreas(changed ? SECTION_AREAS[sec] : null);
  };
  return (
    <Wiz.Provider value={ctx}>
      <Screen>
        <T v="title2">{L(...TITLE[sec])}</T>
        {sec === "units" && <StepWelcome />}
        {sec === "personal" && <StepPersonal settings />}
        {sec === "fitness" && <StepCondition settings />}
        {sec === "meals" && <AskMeals />}
        {sec === "workout" && <StepWorkout settings />}
        {sec === "lifestyle" && <StepLifestyle />}
        {sec === "health" && <StepHealth />}
        {err && <Note tone="danger" icon="alert-circle">{err}</Note>}
        <Button icon="checkmark" title={L("Save", "சேமி")} onPress={save} />
        {areas && <ImpactCard areas={areas} lang={d.language} onDone={() => setAreas(null)} />}
      </Screen>
    </Wiz.Provider>
  );
}
