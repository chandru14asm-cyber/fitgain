import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ALLERGENS, ALLERGEN_INFO, DIET_PRESETS, RESTRICTIONS, RESTRICTION_INFO } from "@/core/diet/types";
import { PRESET_INFO } from "@/core/diet/engine";
import { Input, Note, Row, Stepper, T } from "../kit";
import { buildPreview, cautionFor, showWeight } from "@/core/personal/onboarding";
import { WEEKDAYS } from "@/core/diet/prefsUi";
import { Card, Button, Badge } from "../kit";
import { useColors } from "../theme";
import { Ask, NumField, Opt, Pills, useWiz } from "./parts";

/* Step 5 */
export function StepDiet() {
  const { d, set, L } = useWiz();
  const tog = <K extends string>(list: K[], k: K) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  return (
    <>
      <Ask title={L("Diet type", "உணவு வகை")} why={L("Foods outside your diet type are never suggested. You can fine-tune each food group in Food preferences later.", "உங்கள் உணவு வகைக்கு வெளியே உள்ள உணவுகள் பரிந்துரைக்கப்படாது. பிறகு 'உணவு விருப்பங்கள்' பகுதியில் ஒவ்வொரு வகையையும் மாற்றலாம்.")}>
        {DIET_PRESETS.map((p) => <Opt key={p} radio label={L(PRESET_INFO[p].name, PRESET_INFO[p].nameTa)} detail={L(PRESET_INFO[p].detail, PRESET_INFO[p].detailTa)} on={d.preset === p} onPress={() => set({ preset: p })} />)}
      </Ask>
      <Ask title={L("Allergies", "ஒவ்வாமை")} why={L("These foods are removed from every suggestion, always.", "இந்த உணவுகள் எல்லா பரிந்துரைகளிலிருந்தும் எப்போதும் நீக்கப்படும்.")}>
        <Pills<string> options={ALLERGENS.map((a) => ({ key: a, label: L(ALLERGEN_INFO[a].label, ALLERGEN_INFO[a].labelTa) }))} value={d.allergies} onToggle={(k) => set({ allergies: tog(d.allergies, k as never) })} />
        <T v="caption" c="text2">{L("FitGain can't guarantee a food is free from traces. Always read labels.", "ஒரு உணவில் சிறிதளவும் இல்லை என்று FitGain உறுதி அளிக்க முடியாது. எப்போதும் லேபிளைப் படியுங்கள்.")}</T>
      </Ask>
      <Ask title={L("Intolerances", "ஒத்துக்கொள்ளாதவை")}>
        <Pills<string> options={ALLERGENS.map((a) => ({ key: a, label: L(ALLERGEN_INFO[a].label, ALLERGEN_INFO[a].labelTa) }))} value={d.intolerances} onToggle={(k) => set({ intolerances: tog(d.intolerances, k as never) })} />
      </Ask>
      <Ask title={L("Religious, cultural or personal restrictions", "மத, கலாச்சார அல்லது தனிப்பட்ட கட்டுப்பாடுகள்")}>
        {RESTRICTIONS.map((r) => <Opt key={r} label={L(RESTRICTION_INFO[r].label, RESTRICTION_INFO[r].labelTa)} detail={RESTRICTION_INFO[r].detail} on={d.restrictions.includes(r)} onPress={() => set({ restrictions: tog(d.restrictions, r) })} />)}
      </Ask>
      <Ask title={L("Foods you like and dislike", "பிடித்த, பிடிக்காத உணவுகள்")}>
        <Input label={L("Favourite foods (optional, comma separated)", "பிடித்த உணவுகள் (விருப்பம்)")} value={d.likedText} maxLength={300} onChangeText={(likedText) => set({ likedText })} />
        <Input label={L("Foods you dislike (optional)", "பிடிக்காத உணவுகள் (விருப்பம்)")} value={d.dislikedText} maxLength={300} onChangeText={(dislikedText) => set({ dislikedText })} />
      </Ask>
      <AskMeals />
    </>
  );
}

/** Meals, cooking time and budget. Also used on its own in Personalization. */
export function AskMeals() {
  const { d, set, L } = useWiz();
  return (
    <>
      <Ask title={L("Meals, cooking and budget", "உணவு வேளைகள், சமையல், பட்ஜெட்")}>
        <Stepper label={L("Meals per day", "ஒரு நாளில் உணவு வேளைகள்")} value={d.mealsPerDay ?? 3} min={1} max={8} onChange={(mealsPerDay) => set({ mealsPerDay })} />
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Cuisine", "உணவு பாணி")}</T>
        <Pills<string> single options={[{ key: "south_indian", label: L("South Indian", "தென்னிந்திய") }, { key: "north_indian", label: L("North Indian", "வட இந்திய") }, { key: "any_indian", label: L("Mixed Indian", "கலப்பு இந்திய") }]} value={d.cuisine} onToggle={(cuisine) => set({ cuisine: cuisine as never })} />
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Cooking experience", "சமையல் அனுபவம்")}</T>
        <Pills<string> single options={[{ key: "none", label: L("None", "இல்லை") }, { key: "basic", label: L("Basic", "அடிப்படை") }, { key: "comfortable", label: L("Comfortable", "நன்றாக") }, { key: "experienced", label: L("Experienced", "அனுபவம்") }]} value={d.cookingSkill} onToggle={(k) => set({ cookingSkill: d.cookingSkill === k ? null : (k as never) })} />
        <NumField label={L("Time you can cook per day (0 = no limit)", "ஒரு நாளில் சமைக்கக்கூடிய நேரம் (0 = வரம்பில்லை)")} suffix="min" decimals={false} value={d.cookMinutes} onChange={(cookMinutes) => set({ cookMinutes })} />
        <Stepper label={L("People you cook for", "யாருக்காக சமைக்கிறீர்கள்")} value={d.servings} min={1} max={12} onChange={(servings) => set({ servings })} />
        <NumField label={L("Food budget per week (0 = no limit)", "வாரத்துக்கான உணவு பட்ஜெட் (0 = வரம்பில்லை)")} suffix="₹" decimals={false} value={d.weeklyBudget} onChange={(v) => set({ weeklyBudget: v ?? 0 })} />
      </Ask>
    </>
  );
}

/* Step 8 */
export function StepHealth() {
  const { d, set, L } = useWiz();
  return (
    <>
      <Note icon="shield-checkmark-outline">{L("These questions are optional. Your answers stay on this phone. They are used only to tell when automatic food or exercise plans wouldn't be appropriate. FitGain does not diagnose or treat anything.", "இந்தக் கேள்விகள் விருப்பமானவை. பதில்கள் இந்த போனில் மட்டும் இருக்கும். தானியங்கி உணவு, பயிற்சி திட்டங்கள் பொருந்தாத நேரத்தை அறிய மட்டுமே பயன்படும். FitGain நோயைக் கண்டறியவோ சிகிச்சையளிக்கவோ செய்யாது.")}</Note>
      <Opt label={L("I agree to answer these health questions", "இந்த சுகாதார கேள்விகளுக்கு பதிலளிக்க சம்மதிக்கிறேன்")} on={d.healthConsent} onPress={() => set({ healthConsent: !d.healthConsent })} />
      {d.healthConsent ? (
        <>
          <Ask title={L("Health conditions and medicines", "உடல்நிலை, மருந்துகள்")}>
            <Input label={L("Conditions (optional, comma separated)", "நோய்நிலைகள் (விருப்பம்)")} value={d.conditions} maxLength={300} onChangeText={(conditions) => set({ conditions })} />
            <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Do you take regular medication?", "தொடர்ந்து மருந்து எடுக்கிறீர்களா?")}</T>
            <Pills<string> single options={[{ key: "yes", label: L("Yes", "ஆம்") }, { key: "no", label: L("No", "இல்லை") }]} value={d.takesMedication === null ? null : d.takesMedication ? "yes" : "no"} onToggle={(k) => set({ takesMedication: d.takesMedication === (k === "yes") ? null : k === "yes" })} />
          </Ask>
          <Ask title={L("Injuries and exercise limits", "காயங்கள், பயிற்சி வரம்புகள்")}>
            <Input label={L("Injuries (optional)", "காயங்கள் (விருப்பம்)")} value={d.injuries} maxLength={300} onChangeText={(injuries) => set({ injuries })} />
            <Input label={L("Exercise restrictions from a professional (optional)", "நிபுணர் கூறிய பயிற்சி கட்டுப்பாடுகள் (விருப்பம்)")} multiline value={d.exerciseRestrictions} maxLength={300} onChangeText={(exerciseRestrictions) => set({ exerciseRestrictions })} />
          </Ask>
          <Ask title={L("Pregnancy or postpartum", "கர்ப்பம் / பிரசவத்துக்குப் பின்")}>
            <Pills<string> single options={[{ key: "no", label: L("Not applicable", "பொருந்தாது") }, { key: "pregnant", label: L("Pregnant", "கர்ப்பம்") }, { key: "postpartum", label: L("Postpartum", "பிரசவத்துக்குப் பின்") }, { key: "prefer_not", label: L("Prefer not to say", "சொல்ல விரும்பவில்லை") }]} value={d.pregnancy} onToggle={(k) => set({ pregnancy: d.pregnancy === k ? null : (k as never) })} />
          </Ask>
          <Ask title={L("Professional guidance", "நிபுணர் வழிகாட்டுதல்")}>
            <Opt label={L("A doctor or dietitian gives me food or exercise advice", "மருத்துவர் அல்லது உணவியல் நிபுணர் எனக்கு உணவு/பயிற்சி ஆலோசனை தருகிறார்")} on={d.underProfessionalCare} onPress={() => set({ underProfessionalCare: !d.underProfessionalCare })} />
            <Opt label={L("I have had an eating disorder (we'll only track, with no restrictions)", "எனக்கு உணவுக் கோளாறு இருந்தது (கண்காணிப்பு மட்டும், கட்டுப்பாடு இல்லை)")} on={d.eatingDisorderHistory === true} onPress={() => set({ eatingDisorderHistory: d.eatingDisorderHistory ? null : true })} />
          </Ask>
        </>
      ) : (
        <Note icon="information-circle">{L("Skipped. FitGain will use general, cautious defaults. You can add this later in Personalization.", "தவிர்க்கப்பட்டது. FitGain பொதுவான, எச்சரிக்கையான இயல்புநிலையைப் பயன்படுத்தும். பிறகு 'தனிப்பயனாக்கம்' பகுதியில் சேர்க்கலாம்.")}</Note>
      )}
      {cautionFor(d).level !== "ok" && (
        <Note tone="warn" icon="alert-circle">{L(cautionFor(d).reasons.join("\n\n"), cautionFor(d).reasonsTa.join("\n\n"))}</Note>
      )}
    </>
  );
}

/* Step 9 */
export function StepPreview() {
  const { d, set, L, goTo } = useWiz();
  const c = useColors();
  const p = buildPreview(d);
  const days = (xs: number[]) => (xs.length ? xs.map((i) => L(WEEKDAYS[i][0], WEEKDAYS[i][1])).join(", ") : L("none chosen", "தேர்வில்லை"));
  const edit = (step: number) => <Button small kind="secondary" title={L("Edit", "திருத்து")} onPress={() => goTo(step)} />;
  const sec = (title: string, step: number, body: React.ReactNode) => (
    <Card style={{ gap: 8 }}>
      <Row style={{ justifyContent: "space-between" }}><T v="headline">{title}</T>{edit(step)}</Row>
      {body}
    </Card>
  );
  return (
    <>
      <T v="body">{L("This is the starting set-up built from your answers. Nothing is active until you approve it on the next step.", "இது உங்கள் பதில்களிலிருந்து அமைந்த தொடக்க அமைப்பு. அடுத்த படியில் ஒப்புதல் அளிக்கும் வரை எதுவும் செயல்படாது.")}</T>
      {p.caution.level !== "ok" && (
        <Note tone="warn" icon="alert-circle">
          {p.caution.level === "manual"
            ? L("Automatic targets aren't appropriate for your situation, so FitGain will track only, and you can enter targets from a professional.\n\n", "உங்கள் நிலைக்கு தானியங்கி இலக்குகள் பொருந்தாது. FitGain கண்காணிப்பு மட்டும் செய்யும்; நிபுணர் தந்த இலக்குகளை நீங்கள் உள்ளிடலாம்.\n\n")
            : L("Take these figures as general guidance.\n\n", "இந்த எண்களை பொது வழிகாட்டுதலாக எடுத்துக்கொள்ளுங்கள்.\n\n")}
          {L(p.caution.reasons.join("\n\n"), p.caution.reasonsTa.join("\n\n"))}
        </Note>
      )}
      {sec(L("Goals", "இலக்குகள்"), 4, p.goals.length ? p.goals.map((g, i) => <Row key={i} gap={8}><T v="callout">{i + 1}. {g.name}</T>{g.role === "primary" && <Badge label={L("Main", "முதன்மை")} />}</Row>) : <T c="text2">{L("No goal chosen. Tracking only.", "இலக்கு இல்லை. கண்காணிப்பு மட்டும்.")}</T>)}
      {p.conflicts.map((x) => <Note key={x.kinds.join()} tone="warn" icon="alert-circle">{L(x.explain, x.explainTa)}</Note>)}
      {sec(L("Starting energy estimate", "தொடக்க ஆற்றல் மதிப்பீடு"), 3, p.maintenance ? (
        <>
          <T v="callout">{L(`About ${p.maintenance.tdee} kcal a day is roughly what you burn.`, `நீங்கள் எரிப்பது சுமார் ${p.maintenance.tdee} கலோரி/நாள்.`)}</T>
          <T v="caption" c="text2">{L(`Resting about ${p.maintenance.bmr} kcal. Starting targets keep your weight steady (${showWeight(d.weightKg ?? 0, d.units.weight)}). A goal-specific plan, with its own protein, fat and carb targets, is shown for approval before it replaces these.`, `ஓய்வு நிலையில் சுமார் ${p.maintenance.bmr} கலோரி. தொடக்க இலக்குகள் உங்கள் எடையை நிலையாக வைக்கும் (${showWeight(d.weightKg ?? 0, d.units.weight)}). இலக்கு சார்ந்த திட்டம் இவற்றை மாற்றும் முன் ஒப்புதலுக்குக் காட்டப்படும்.`)}</T>
          {p.goalPlan && <T v="callout">{L(`Goal plan offered after setup: about ${p.goalPlan.kcal} kcal and ${p.goalPlan.protein} g protein a day${p.goalPlan.weeklyChangeKg ? `, roughly ${p.goalPlan.weeklyChangeKg > 0 ? "+" : ""}${p.goalPlan.weeklyChangeKg} kg a week (an estimate, not a promise)` : ""}. Review and approve it in More → Your personal plan.`, `அமைப்புக்குப் பின் வழங்கப்படும் இலக்குத் திட்டம்: நாளொன்றுக்கு சுமார் ${p.goalPlan.kcal} கலோரி, ${p.goalPlan.protein} கி புரதம். மேலும் → உங்கள் தனிப்பட்ட திட்டம் பகுதியில் பார்த்து ஒப்புதல் அளிக்கலாம்.`)}</T>}
        </>
      ) : <T c="text2">{L("Not enough information for an estimate.", "மதிப்பீட்டுக்கு போதிய தகவல் இல்லை.")}</T>)}
      {sec(L("Meals", "உணவு"), 5, (
        <>
          <T v="callout">{L(`${p.mealsPerDay ?? 3} meals a day · ${PRESET_INFO[p.diet as keyof typeof PRESET_INFO]?.name ?? p.diet}`, `ஒரு நாளில் ${p.mealsPerDay ?? 3} வேளை · ${PRESET_INFO[p.diet as keyof typeof PRESET_INFO]?.nameTa ?? p.diet}`)}</T>
          {d.allergies.length > 0 && <T v="caption" c="text2">{L("Allergy foods are excluded from everything.", "ஒவ்வாமை உணவுகள் எல்லாவற்றிலிருந்தும் நீக்கப்படும்.")}</T>}
          <T v="caption" c="text2">{L("Meal plans are built from your food choices and shown for approval. Until you approve one, the standard starter week stays, and you can swap any meal.", "உணவுத் திட்டங்கள் உங்கள் உணவு தேர்வுகளிலிருந்து உருவாக்கப்பட்டு ஒப்புதலுக்குக் காட்டப்படும். அதுவரை நிலையான தொடக்க வாரம் இருக்கும்; எந்த உணவையும் மாற்றலாம்.")}</T>
        </>
      ))}
      {sec(L("Workouts and recovery", "பயிற்சி, ஓய்வு"), 6, (
        <>
          <T v="callout">{L(`Training days: ${days(p.workoutDays)}`, `பயிற்சி நாட்கள்: ${days(p.workoutDays)}`)}</T>
          <T v="callout">{L(`Recovery days: ${days(p.recoveryDays)}`, `ஓய்வு நாட்கள்: ${days(p.recoveryDays)}`)}</T>
          <T v="caption" c="text2">{L(`Up to ${p.maxMinutes ?? 30} min a session. Equipment: ${p.equipment.join(", ") || "bodyweight only"}.`, `ஒரு பயிற்சிக்கு அதிகபட்சம் ${p.maxMinutes ?? 30} நிமிடம். உபகரணம்: ${p.equipment.join(", ") || "உடல் எடை மட்டும்"}.`)}</T>
          <T v="caption" c="text2">{L("Exercises are matched to your experience and equipment, and start easy. Stop if anything hurts.", "பயிற்சிகள் உங்கள் அனுபவம், உபகரணத்துக்கு ஏற்ப, எளிதாகத் தொடங்கும். வலித்தால் நிறுத்துங்கள்.")}</T>
        </>
      ))}
      {sec(L("Groceries", "மளிகை"), 5, <T v="callout">{p.weeklyBudget > 0 ? L(`Weekly budget ₹${p.weeklyBudget}. The grocery list is made from the meals you approve.`, `வார பட்ஜெட் ₹${p.weeklyBudget}. நீங்கள் ஏற்கும் உணவுகளிலிருந்து மளிகைப் பட்டியல் உருவாகும்.`) : L("No budget limit. The grocery list is made from the meals you approve.", "பட்ஜெட் வரம்பு இல்லை. நீங்கள் ஏற்கும் உணவுகளிலிருந்து மளிகைப் பட்டியல் உருவாகும்.")}</T>)}
      {sec(L("Reminders", "நினைவூட்டல்கள்"), 7, p.reminders.map((r, i) => <T key={i} v="callout">• {r}</T>))}
      {sec(L("What you'll track", "எதைக் கண்காணிப்பீர்கள்"), 4, (
        <>
          {p.metrics.map((m, i) => <T key={i} v="callout">• {m}</T>)}
          <T v="caption" c="text2">{L("Measured values (what you log) and estimates are always labelled. You don't have to track weight, photos or calories.", "அளவிடப்பட்டவை (நீங்கள் பதிவிடுவது), மதிப்பீடுகள் எப்போதும் குறிக்கப்படும். எடை, புகைப்படம், கலோரி கண்காணிக்க வேண்டிய அவசியமில்லை.")}</T>
        </>
      ))}
      <Card style={{ gap: 6 }}>
        <T v="headline">{L("How to read this", "இதை எப்படி புரிந்துகொள்வது")}</T>
        {p.assumptions.map((a, i) => <T key={i} v="caption" c="text2">• {a}</T>)}
      </Card>
      <Opt label={L("I've read this and want to use it as my starting set-up", "இதைப் படித்தேன்; என் தொடக்க அமைப்பாகப் பயன்படுத்த விரும்புகிறேன்")} on={d.planApproved} onPress={() => set({ planApproved: !d.planApproved })} />
      <View style={{ height: 1, backgroundColor: c.border }} />
    </>
  );
}

/* Step 10 */
export function StepStart() {
  const { d, L } = useWiz();
  const c = useColors();
  return (
    <Card style={{ gap: 10 }}>
      <Row gap={10}><Ionicons name="rocket-outline" size={28} color={c.accent} /><T v="title2">{L("Ready to start", "தொடங்க தயார்")}</T></Row>
      <T v="body">{L("Tapping Start saves your profile, turns on your goals and sets up your dashboard, equipment, food rules and reminders. Nothing is made up: your history starts empty, and the weight you entered becomes your first weigh-in.", "தொடங்கு அழுத்தினால் உங்கள் சுயவிவரம் சேமிக்கப்படும்; இலக்குகள், டாஷ்போர்டு, உபகரணம், உணவு விதிகள், நினைவூட்டல்கள் அமையும். எதுவும் கற்பனையாக சேர்க்கப்படாது: வரலாறு காலியாகத் தொடங்கும்; நீங்கள் உள்ளிட்ட எடை முதல் பதிவாகும்.")}</T>
      <T v="caption" c="text2">{L("Reminders ask for notification permission after you start. Every setting can be changed later in More → Personalization.", "தொடங்கிய பிறகு நினைவூட்டலுக்கு அனுமதி கேட்கப்படும். எல்லா அமைப்புகளையும் பிறகு மேலும் → தனிப்பயனாக்கம் பகுதியில் மாற்றலாம்.")}</T>
      {d.name.trim() ? <T v="callout" c="accent">{L(`Welcome, ${d.name.trim()}.`, `வரவேற்கிறோம், ${d.name.trim()}.`)}</T> : null}
    </Card>
  );
}
