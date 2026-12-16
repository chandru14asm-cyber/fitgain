import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ageFromDob, cmToFtIn, ftInToCm, kgToLb, lbToKg, draftAge, EQUIPMENT_CHOICES, EQUIPMENT_CHOICE_INFO, type EquipmentChoice } from "@/core/personal/onboarding";
import { EXPERIENCE, LOCATIONS, TRAINING_STYLES } from "@/core/personal/types";
import { todayKey } from "@/core/time";
import { Segmented, Input, Note, Row, Stepper, T } from "../kit";
import { DateField } from "../DateField";
import { useColors } from "../theme";
import { GoalPicker } from "./GoalPicker";
import { Ask, DayPicker, NumField, Opt, Pills, useWiz } from "./parts";
import type { GoalChoice } from "@/core/personal/goals";

const r1 = (n: number) => Math.round(n * 10) / 10;

/* Step 1 */
export function StepWelcome() {
  const { d, set, L } = useWiz();
  const c = useColors();
  return (
    <>
      <View style={{ alignItems: "center", paddingVertical: 8 }}>
        <View style={{ width: 72, height: 72, borderRadius: 22, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="sparkles-outline" size={36} color={c.accent} />
        </View>
      </View>
      <T v="body">{L("FitGain builds food, workouts and reminders around you: your body, goals, food choices, equipment and schedule. A few questions first. You can go back at any time, and stop and continue later.", "FitGain உங்கள் உடல், இலக்கு, உணவு விருப்பம், உபகரணம், நேரத்துக்கு ஏற்ப உணவு, பயிற்சி, நினைவூட்டல்களை அமைக்கும். சில கேள்விகள் முதலில். எப்போது வேண்டுமானாலும் பின் செல்லலாம்; நிறுத்தி பிறகு தொடரலாம்.")}</T>
      <Ask title={L("Language", "மொழி")}>
        <Segmented value={d.language} onChange={(language) => set({ language })} options={[{ key: "en", label: "English" }, { key: "ta", label: "தமிழ்" }]} />
      </Ask>
      <Ask title={L("Units", "அலகுகள்")} why={L("Used for what you type and what is shown. Stored values are always kept in kg and cm.", "நீங்கள் உள்ளிடுவதற்கும் காட்டுவதற்கும். சேமிப்பு எப்போதும் கிலோ, செ.மீ.")}>
        <Segmented value={d.units.weight} onChange={(weight) => set({ units: { ...d.units, weight } })} options={[{ key: "kg", label: "kg" }, { key: "lb", label: "lb" }]} />
        <Segmented value={d.units.height} onChange={(height) => set({ units: { ...d.units, height } })} options={[{ key: "cm", label: "cm" }, { key: "ft_in", label: "ft / in" }]} />
      </Ask>
      <Note icon="lock-closed-outline">{L("Everything you enter stays on this phone, in your own profile. Nothing is uploaded. Health questions are optional and only asked with your consent. FitGain gives general fitness and nutrition estimates, not medical advice.", "நீங்கள் உள்ளிடுவது அனைத்தும் இந்த போனில், உங்கள் சொந்த சுயவிவரத்தில் மட்டும். எதுவும் பதிவேற்றப்படாது. சுகாதார கேள்விகள் விருப்பமானவை; உங்கள் ஒப்புதலுடன் மட்டுமே. FitGain பொதுவான மதிப்பீடுகளையே தரும், மருத்துவ ஆலோசனை அல்ல.")}</Note>
    </>
  );
}

/* Step 2 */
export function StepPersonal({ settings }: { settings?: boolean } = {}) {
  const { d, set, L } = useWiz();
  const age = draftAge(d);
  const ftIn = d.heightCm ? cmToFtIn(d.heightCm) : { ft: 0, inch: 0 };
  return (
    <>
      <Ask title={L("About you", "உங்களைப் பற்றி")}>
        <Input label={L("Name (optional)", "பெயர் (விருப்பம்)")} value={d.name} onChangeText={(name) => set({ name })} autoComplete="given-name" textContentType="givenName" />
        <Segmented value={d.dob ? "dob" : "age"} onChange={(k) => set(k === "dob" ? { dob: d.dob ?? "2000-01-01", ageYears: null } : { dob: null })}
          options={[{ key: "age", label: L("Enter age", "வயது") }, { key: "dob", label: L("Date of birth", "பிறந்த தேதி") }]} />
        {d.dob ? (
          <DateField label={L("Date of birth", "பிறந்த தேதி")} value={d.dob} max={todayKey()} onChange={(dob) => set({ dob })} />
        ) : (
          <NumField label={L("Age (years)", "வயது (ஆண்டுகள்)")} value={d.ageYears} decimals={false} onChange={(ageYears) => set({ ageYears })} />
        )}
        {d.dob && age !== null ? <T v="caption" c="text2">{L(`Age ${ageFromDob(d.dob)}`, `வயது ${ageFromDob(d.dob)}`)}</T> : null}
      </Ask>
      <Ask title={L("Body measurements", "உடல் அளவுகள்")} why={L("Height and weight are needed for the starting energy estimate.", "தொடக்க ஆற்றல் மதிப்பீட்டுக்கு உயரமும் எடையும் தேவை.")}>
        {d.units.height === "cm" ? (
          <NumField label={L("Height", "உயரம்")} suffix="cm" value={d.heightCm} onChange={(heightCm) => set({ heightCm })} />
        ) : (
          <Row gap={12}>
            <View style={{ flex: 1 }}><NumField label={L("Feet", "அடி")} decimals={false} value={d.heightCm ? ftIn.ft : null} onChange={(ft) => set({ heightCm: ft === null ? null : r1(ftInToCm(ft, ftIn.inch)) })} /></View>
            <View style={{ flex: 1 }}><NumField label={L("Inches", "அங்குலம்")} decimals={false} value={d.heightCm ? ftIn.inch : null} onChange={(inch) => set({ heightCm: r1(ftInToCm(ftIn.ft, inch ?? 0)) })} /></View>
          </Row>
        )}
        {settings ? <T v="caption" c="text2">{L("To record a new weight, use Log weight. Your history is kept.", "புதிய எடையைப் பதிவிட 'எடை பதிவு' பயன்படுத்துங்கள். வரலாறு பாதுகாக்கப்படும்.")}</T> : (
          <NumField label={L("Current weight", "தற்போதைய எடை")} suffix={d.units.weight}
            value={d.weightKg === null ? null : d.units.weight === "kg" ? d.weightKg : r1(kgToLb(d.weightKg))}
            onChange={(v) => set({ weightKg: v === null ? null : d.units.weight === "kg" ? v : r1(lbToKg(v)) })} />
        )}
      </Ask>
      <Ask title={L("Which formula for the energy estimate?", "ஆற்றல் மதிப்பீட்டுக்கு எந்த சூத்திரம்?")} why={L("Resting energy formulas differ by sex. This is used only for that estimate. 'Prefer not to say' uses the average of both.", "ஓய்வு ஆற்றல் சூத்திரங்கள் பாலினத்தால் வேறுபடும். மதிப்பீட்டுக்கு மட்டும் பயன்படும். 'சொல்ல விரும்பவில்லை' இரண்டின் சராசரியைப் பயன்படுத்தும்.")}>
        <Opt radio label={L("Male", "ஆண்")} on={d.sex === "male"} onPress={() => set({ sex: "male" })} />
        <Opt radio label={L("Female", "பெண்")} on={d.sex === "female"} onPress={() => set({ sex: "female" })} />
        <Opt radio label={L("Prefer not to say", "சொல்ல விரும்பவில்லை")} on={d.sex === "other"} onPress={() => set({ sex: "other" })} />
      </Ask>
      <Ask title={L("Where you are", "நீங்கள் இருக்கும் இடம்")}>
        <Input label={L("Country (optional)", "நாடு (விருப்பம்)")} value={d.country} onChangeText={(country) => set({ country })} />
        <Input label={L("Time zone", "நேர மண்டலம்")} hint={L("Used for reminders and your daily reset. Example: Asia/Kolkata", "நினைவூட்டல்கள், தினசரி மீட்டமைப்புக்கு. எ.கா. Asia/Kolkata")} autoCapitalize="none" autoCorrect={false} value={d.timezone} onChangeText={(timezone) => set({ timezone })} />
      </Ask>
    </>
  );
}

/* Step 3 */
const ACT: [string, string, string, string, string][] = [
  ["sedentary", "Sedentary", "Mostly sitting, little walking", "அதிகம் உட்கார்ந்து, குறைவான நடை", "சோம்பல்"],
  ["light", "Light", "Some walking, light exercise 1–3 days a week", "சிறிது நடை, வாரம் 1–3 நாள் லேசான பயிற்சி", "லேசான"],
  ["moderate", "Moderate", "On your feet a lot, or exercise 3–5 days a week", "அதிகம் நடமாட்டம் அல்லது வாரம் 3–5 நாள் பயிற்சி", "மிதமான"],
  ["active", "Active", "Physical job, or hard exercise 6–7 days a week", "உடல் உழைப்பு வேலை அல்லது வாரம் 6–7 நாள் கடின பயிற்சி", "சுறுசுறுப்பான"],
  ["very_active", "Very active", "Heavy physical work plus training", "கடின உடல் உழைப்புடன் பயிற்சி", "மிகவும் சுறுசுறுப்பான"],
];
const EXP_LABEL: Record<string, [string, string, string]> = {
  none: ["Never trained", "இதுவரை பயிற்சி செய்ததில்லை", "I have not exercised regularly before"],
  beginner: ["Beginner", "தொடக்கநிலை", "Less than a year of regular training"],
  intermediate: ["Intermediate", "இடைநிலை", "1–3 years of fairly regular training"],
  advanced: ["Advanced", "மேம்பட்ட", "More than 3 years of structured training"],
};
export function StepCondition({ settings }: { settings?: boolean } = {}) {
  const { d, set, L } = useWiz();
  return (
    <>
      <Ask title={L("Daily activity outside workouts", "பயிற்சிக்கு வெளியே தினசரி செயல்பாடு")} why={L("Sets the reference energy estimate.", "குறிப்பு ஆற்றல் மதிப்பீட்டை அமைக்கும்.")}>
        {ACT.map(([k, en, den, dta, ta]) => <Opt key={k} radio label={L(en, ta)} detail={L(den, dta)} on={d.activity === k} onPress={() => set({ activity: k as never })} />)}
      </Ask>
      <Ask title={L("Exercise experience", "உடற்பயிற்சி அனுபவம்")} why={L("Plans start at a level that matches what you have actually done.", "நீங்கள் உண்மையில் செய்த அளவுக்கு ஏற்ப திட்டம் தொடங்கும்.")}>
        {EXPERIENCE.map((k) => <Opt key={k} radio label={L(EXP_LABEL[k][0], EXP_LABEL[k][1])} detail={EXP_LABEL[k][2]} on={d.experience === k} onPress={() => set({ experience: k })} />)}
        <Stepper label={L("Workouts per week right now", "தற்போது வாரத்துக்கு பயிற்சிகள்")} value={d.workoutsPerWeekNow ?? 0} min={0} max={14} onChange={(n) => set({ workoutsPerWeekNow: n })} />
      </Ask>
      <Ask title={L("How fit do you feel?", "நீங்கள் எவ்வளவு ஃபிட்டாக உணர்கிறீர்கள்?")} why={L("Your own view, 1 (low) to 5 (high). It is never used to label your body.", "உங்கள் கருத்து, 1 (குறைவு) முதல் 5 (அதிகம்). உங்கள் உடலை வகைப்படுத்த பயன்படுத்தப்படாது.")}>
        <Pills<number> single options={[1, 2, 3, 4, 5].map((n) => ({ key: n, label: String(n) }))} value={d.selfRating} onToggle={(n) => set({ selfRating: d.selfRating === n ? null : n })} />
        <Input label={L("Your daily life in a few words (optional)", "உங்கள் தினசரி வாழ்க்கை (விருப்பம்)")} value={d.lifestyleText} maxLength={200} onChangeText={(lifestyleText) => set({ lifestyleText })} />
        <Input label={L("Physical limitations (optional, one per line)", "உடல் வரம்புகள் (விருப்பம், ஒரு வரிக்கு ஒன்று)")} multiline value={d.limitations.join("\n")} onChangeText={(t) => set({ limitations: t.split("\n").slice(0, 10) })} />
      </Ask>
      {!settings && <Ask title={L("Body measurements (optional)", "உடல் அளவுகள் (விருப்பம்)")} why={L("Tape measurements can show progress that the scale doesn't. Skip them if you prefer.", "முள் காட்டாத முன்னேற்றத்தை அளவுகள் காட்டலாம். விருப்பமில்லையெனில் தவிர்க்கலாம்.")}>
        <Row gap={12}>
          <View style={{ flex: 1 }}><NumField label={L("Waist", "இடுப்பு")} suffix="cm" value={d.waistCm} onChange={(waistCm) => set({ waistCm })} /></View>
          <View style={{ flex: 1 }}><NumField label={L("Chest", "மார்பு")} suffix="cm" value={d.chestCm} onChange={(chestCm) => set({ chestCm })} /></View>
        </Row>
      </Ask>}
    </>
  );
}

/* Step 4 */
export function StepGoals() {
  const { d, set, L } = useWiz();
  return (
    <>
      <T v="body">{L("Choose what you want from FitGain. Pick one main goal, and as many others as you like. You can change them any time.", "FitGain-இடமிருந்து என்ன வேண்டும் என்று தேர்ந்தெடுங்கள். ஒரு முதன்மை இலக்கு, மேலும் விரும்பிய அளவு மற்றவை. எப்போது வேண்டுமானாலும் மாற்றலாம்.")}</T>
      <GoalPicker lang={d.language} value={d.goals as GoalChoice[]} onChange={(goals) => set({ goals: goals as never })} />
      {d.goals.length === 0 && <Note icon="information-circle">{L("You can also skip goals and just track. Nothing is assumed about your weight.", "இலக்குகளைத் தவிர்த்து கண்காணிப்பு மட்டும் செய்யலாம். உங்கள் எடை பற்றி எதுவும் கருதப்படாது.")}</Note>}
    </>
  );
}

/* Step 6 */
export function StepWorkout({ settings }: { settings?: boolean } = {}) {
  const { d, set, L } = useWiz();
  const LOC: Record<string, [string, string]> = { home: ["Home", "வீடு"], gym: ["Gym", "ஜிம்"], outdoors: ["Outdoors", "வெளியிடம்"], mixed: ["Mixed", "கலப்பு"] };
  const STY: Record<string, [string, string]> = {
    full_body: ["Full body", "முழு உடல்"], upper_lower: ["Upper / lower", "மேல் / கீழ்"], ppl: ["Push / pull / legs", "புஷ் / புல் / லெக்ஸ்"], bodyweight: ["Bodyweight", "உடல் எடை"],
    dumbbell: ["Dumbbells", "டம்பெல்ஸ்"], gym: ["Gym machines & barbells", "ஜிம் கருவிகள்"], bands: ["Resistance bands", "பேண்ட்"], mobility: ["Mobility", "இயக்கத்திறன்"],
    flexibility: ["Flexibility", "நெகிழ்வு"], walking: ["Walking", "நடை"], running: ["Running", "ஓட்டம்"], cardio: ["Cardio", "கார்டியோ"], active_recovery: ["Active recovery", "செயலில் ஓய்வு"],
  };
  const eq = (c: EquipmentChoice) => d.equipment.find((e) => e.choice === c);
  const toggleEq = (c: EquipmentChoice) => {
    if (c === "none") return set({ equipment: eq("none") ? [] : [{ choice: "none", weightKg: null, quantity: 1, label: "" }] });
    const rest = d.equipment.filter((e) => e.choice !== "none");
    set({ equipment: eq(c) ? rest.filter((e) => e.choice !== c) : [...rest, { choice: c, weightKg: null, quantity: c === "dumbbell" || c === "kettlebell" ? 2 : 1, label: "" }] });
  };
  const patchEq = (c: EquipmentChoice, p: Partial<(typeof d.equipment)[number]>) => set({ equipment: d.equipment.map((e) => (e.choice === c ? { ...e, ...p } : e)) });
  return (
    <>
      <Ask title={L("Where do you work out?", "எங்கே பயிற்சி செய்கிறீர்கள்?")}>
        {LOCATIONS.map((k) => <Opt key={k} radio label={L(LOC[k][0], LOC[k][1])} on={d.location === k} onPress={() => set({ location: k })} />)}
      </Ask>
      {!settings && <Ask title={L("Equipment you have", "உங்களிடம் உள்ள உபகரணம்")} why={L("Exercises are chosen only from what you can actually do. Enter real weights.", "நீங்கள் உண்மையில் செய்யக்கூடியவற்றிலிருந்து மட்டுமே பயிற்சிகள் தேர்வாகும். உண்மையான எடையை உள்ளிடுங்கள்.")}>
        {EQUIPMENT_CHOICES.map((k) => {
          const info = EQUIPMENT_CHOICE_INFO[k];
          const e = eq(k);
          return (
            <View key={k} style={{ gap: 8 }}>
              <Opt label={L(info.en, info.ta)} on={!!e} onPress={() => toggleEq(k)} />
              {e && (info.hasWeight || k === "custom" || ["band", "machines"].includes(k)) && (
                <View style={{ paddingLeft: 12, gap: 8 }}>
                  {k === "custom" && <Input label={L("Name", "பெயர்")} value={e.label} maxLength={60} onChangeText={(label) => patchEq(k, { label })} />}
                  {info.hasWeight && <NumField label={k === "adjustable_dumbbell" ? L("Heaviest each", "ஒவ்வொன்றின் அதிகபட்சம்") : L("Weight of each", "ஒவ்வொன்றின் எடை")} suffix="kg" value={e.weightKg} onChange={(weightKg) => patchEq(k, { weightKg })} />}
                  {k !== "none" && <Stepper label={L("How many", "எத்தனை")} value={e.quantity} min={1} max={20} onChange={(quantity) => patchEq(k, { quantity })} />}
                </View>
              )}
            </View>
          );
        })}
      </Ask>}
      <Ask title={L("When can you train?", "எப்போது பயிற்சி செய்யலாம்?")}>
        <DayPicker value={d.workoutDays} onChange={(workoutDays) => set({ workoutDays })} L={L} />
        <T v="caption" c="text2">{L("Pick the days you could train. FitGain won't use more than you choose, and keeps the rest as rest days.", "பயிற்சி செய்யக்கூடிய நாட்களைத் தேர்ந்தெடுங்கள். நீங்கள் தேர்ந்ததற்கு மேல் பயன்படுத்தாது; மற்றவை ஓய்வு நாட்கள்.")}</T>
        <Stepper label={L("Longest workout", "அதிகபட்ச பயிற்சி நேரம்")} unit="min" value={d.maxMinutes ?? 30} min={10} max={180} step={5} onChange={(maxMinutes) => set({ maxMinutes })} />
        <Input label={L("Preferred time (24 h, e.g. 18:00)", "விருப்ப நேரம் (24 மணி, எ.கா. 18:00)")} value={d.workoutTime ?? ""} maxLength={5} keyboardType="numbers-and-punctuation"
          onChangeText={(t) => set({ workoutTime: /^\d{2}:\d{2}$/.test(t) ? t : null })} />
      </Ask>
      <Ask title={L("Training style", "பயிற்சி வகை")}>
        <Pills<string> options={TRAINING_STYLES.map((k) => ({ key: k, label: L(STY[k][0], STY[k][1]) }))} value={d.styles}
          onToggle={(k) => set({ styles: (d.styles.includes(k as never) ? d.styles.filter((x) => x !== k) : [...d.styles, k]) as never })} />
        <Input label={L("Exercises you enjoy (optional, comma separated)", "விரும்பும் பயிற்சிகள் (விருப்பம், காற்புள்ளியால்)")} value={d.enjoys} maxLength={300} onChangeText={(enjoys) => set({ enjoys })} />
        <Input label={L("Exercises to avoid (optional)", "தவிர்க்க வேண்டிய பயிற்சிகள் (விருப்பம்)")} value={d.avoids} maxLength={300} onChangeText={(avoids) => set({ avoids })} />
      </Ask>
    </>
  );
}

/* Step 7 */
export function StepLifestyle() {
  const { d, set, L } = useWiz();
  const SH: Record<string, [string, string]> = { day: ["Day shift", "பகல் ஷிஃப்ட்"], night: ["Night shift", "இரவு ஷிஃப்ட்"], rotating: ["Rotating shifts", "மாறும் ஷிஃப்ட்"], none: ["No fixed work hours", "நிலையான வேலை நேரம் இல்லை"] };
  const hm = (v: string | null, f: (x: string | null) => void, label: string) => (
    <View style={{ flex: 1 }}><Input label={label} value={v ?? ""} maxLength={5} keyboardType="numbers-and-punctuation" placeholder="HH:MM" onChangeText={(t) => f(/^\d{2}:\d{2}$/.test(t) ? t : null)} /></View>
  );
  return (
    <>
      <T v="body">{L("All optional. Skip anything you'd rather not share. This only shapes when reminders and meals are suggested.", "அனைத்தும் விருப்பமானவை. பகிர விரும்பாததைத் தவிர்க்கலாம். நினைவூட்டல், உணவு நேரங்களை அமைக்க மட்டுமே பயன்படும்.")}</T>
      <Ask title={L("Work", "வேலை")}>
        <Input label={L("Occupation", "தொழில்")} value={d.occupation} maxLength={80} onChangeText={(occupation) => set({ occupation })} />
        {(Object.keys(SH) as (keyof typeof SH)[]).map((k) => <Opt key={k} radio label={L(SH[k][0], SH[k][1])} on={d.shift === k} onPress={() => set({ shift: d.shift === k ? null : (k as never) })} />)}
        <Row gap={12}>{hm(d.workStart, (workStart) => set({ workStart }), L("Work starts", "வேலை தொடக்கம்"))}{hm(d.workEnd, (workEnd) => set({ workEnd }), L("Work ends", "வேலை முடிவு"))}</Row>
        <NumField label={L("Commute each way", "பயண நேரம் (ஒரு வழி)")} suffix="min" decimals={false} value={d.commuteMinutes} onChange={(commuteMinutes) => set({ commuteMinutes })} />
      </Ask>
      <Ask title={L("Sleep", "தூக்கம்")}>
        <Row gap={12}>{hm(d.wake, (wake) => set({ wake }), L("Wake up", "எழுந்திருக்கும் நேரம்"))}{hm(d.bed, (bed) => set({ bed }), L("Bedtime", "தூங்கும் நேரம்"))}</Row>
      </Ask>
      <Ask title={L("Rest days and weekends", "ஓய்வு நாட்கள், வார இறுதி")}>
        <DayPicker value={d.restDays} onChange={(restDays) => set({ restDays })} L={L} />
        <Input label={L("Weekend routine (optional)", "வார இறுதி வழக்கம் (விருப்பம்)")} value={d.weekend} maxLength={200} onChangeText={(weekend) => set({ weekend })} />
      </Ask>
    </>
  );
}
