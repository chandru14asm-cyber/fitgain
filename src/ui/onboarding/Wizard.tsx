import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { getDB } from "@/core/db";
import { finishOnboarding, loadDraft, saveDraft, stepError, STEP_COUNT, type OnboardingDraft } from "@/core/personal/onboarding";
import { setOnboardingState, switchTo, useSession } from "@/services/bootstrap";
import { run } from "@/state/ui";
import { Button, Note, Row, Screen, T } from "../kit";
import { useColors } from "../theme";
import { StepCondition, StepGoals, StepLifestyle, StepPersonal, StepWelcome, StepWorkout } from "./StepsA";
import { StepDiet, StepHealth, StepPreview, StepStart } from "./StepsB";
import { ProgressBar, Wiz } from "./parts";

const TITLES: [string, string][] = [
  ["Welcome", "வரவேற்பு"], ["About you", "உங்களைப் பற்றி"], ["Fitness today", "இன்றைய ஃபிட்னஸ்"], ["Your goals", "உங்கள் இலக்குகள்"], ["Food", "உணவு"],
  ["Workouts", "பயிற்சி"], ["Your day", "உங்கள் நாள்"], ["Health (optional)", "சுகாதாரம் (விருப்பம்)"], ["Your plan", "உங்கள் திட்டம்"], ["Start", "தொடங்கு"],
];
const OPTIONAL = new Set([3, 5, 7, 8]);

/**
 * The 10-step setup for a new profile. Answers are saved after every step, and
 * the step number is kept in the profile registry, so closing the app resumes
 * at the same place. Going back never loses an answer.
 */
export function Wizard() {
  const c = useColors();
  const me = useSession((s) => s.user);
  const others = useSession((s) => s.users).filter((u) => u.id !== me?.id);
  const [d, setD] = useState<OnboardingDraft | null>(null);
  const [step, setStep] = useState(Math.min(Math.max(me?.onboardingStep || 1, 1), STEP_COUNT));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    loadDraft(getDB(), { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata" }).then((x) => { if (live) setD(x); }).catch((e) => setErr(String(e)));
    return () => { live = false; };
  }, []);

  const L = useCallback((en: string, ta: string) => (d?.language === "ta" ? ta : en), [d?.language]);
  const set = useCallback((p: Partial<OnboardingDraft>) => { setErr(null); setD((x) => (x ? { ...x, ...p } : x)); }, []);
  const goTo = useCallback(async (n: number) => {
    if (!d) return;
    const to = Math.min(Math.max(n, 1), STEP_COUNT);
    await saveDraft(getDB(), d).catch(() => {});
    await setOnboardingState("in_progress", to).catch(() => {});
    setErr(null);
    setStep(to);
  }, [d]);

  if (!d) return null;
  const ctx = { d, set, L, goTo: (n: number) => { void goTo(n); } };

  const next = async () => {
    const e = stepError(d, step);
    if (e) return setErr(e);
    if (step === 9 && !d.planApproved) return setErr(L("Tick the box to approve your starting set-up, or go back to edit it.", "உங்கள் தொடக்க அமைப்பை ஏற்க பெட்டியைத் தேர்ந்தெடுங்கள், அல்லது திருத்த பின் செல்லுங்கள்."));
    if (step < STEP_COUNT) return goTo(step + 1);
    setBusy(true);
    const ok = await run(async () => {
      await finishOnboarding(getDB(), d);
      await setOnboardingState("done");
    });
    setBusy(false);
    void ok;
  };

  const Step = [StepWelcome, StepPersonal, StepCondition, StepGoals, StepDiet, StepWorkout, StepLifestyle, StepHealth, StepPreview, StepStart][step - 1];
  return (
    <Wiz.Provider value={ctx}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Screen key={step} title={L(TITLES[step - 1][0], TITLES[step - 1][1])} subtitle={step === 1 ? L("Let's set up FitGain for you.", "உங்களுக்காக FitGain-ஐ அமைப்போம்.") : undefined}>
          <ProgressBar step={step} total={STEP_COUNT} label={L(`Step ${step} of ${STEP_COUNT}`, `படி ${step} / ${STEP_COUNT}`) + (OPTIONAL.has(step) ? L(" · optional", " · விருப்பம்") : "")} />
          <Step />
          {err && <Note tone="danger" icon="alert-circle">{err}</Note>}
          <Row gap={10}>
            {step > 1 && <View style={{ flex: 1 }}><Button kind="secondary" icon="chevron-back" title={L("Back", "பின்")} onPress={() => goTo(step - 1)} /></View>}
            <View style={{ flex: 2 }}>
              <Button title={step === STEP_COUNT ? L("Start my journey", "என் பயணத்தைத் தொடங்கு") : OPTIONAL.has(step) && step !== 4 ? L("Next (or skip)", "அடுத்து (அல்லது தவிர்)") : L("Next", "அடுத்து")}
                loading={busy} icon={step === STEP_COUNT ? "checkmark" : undefined} onPress={next} />
            </View>
          </Row>
          {step === 1 && others.length > 0 && (
            <View style={{ gap: 8 }}>
              <T v="sub" c="text2">{L("Not you? Open another profile instead. This setup stays here until you come back.", "நீங்கள் இல்லையா? வேறொரு சுயவிவரத்தைத் திறக்கலாம். இந்த அமைப்பு நீங்கள் திரும்பும் வரை இங்கே இருக்கும்.")}</T>
              {others.map((u) => <Button key={u.id} small kind="secondary" icon="swap-horizontal" title={`${L("Switch to", "மாறு:")} ${u.name || (u.kind === "owner" ? L("main profile", "முதன்மை சுயவிவரம்") : L("profile", "சுயவிவரம்"))}`} onPress={() => run(() => switchTo(u.id))} />)}
            </View>
          )}
        </Screen>
      </KeyboardAvoidingView>
    </Wiz.Provider>
  );
}
