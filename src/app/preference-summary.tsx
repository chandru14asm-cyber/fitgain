import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { View } from "react-native";
import { GROUP_INFO } from "@/core/diet/categories";
import { loadDietContext, PRESET_INFO, summarize } from "@/core/diet/engine";
import { catName, CROSS_CONTAMINATION_WARNING, foodName, freqText, tr, type Lang } from "@/core/diet/prefsUi";
import { ALLERGEN_INFO, RESTRICTION_INFO } from "@/core/diet/types";
import { useLive } from "@/state/live";
import { useT } from "@/state/i18n";
import { Badge, Button, Card, Note, Row, Screen, Section, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";
import type { IconName } from "@/ui/kit";

/** Read-only overview of everything the planner is told about your food choices. */
export default function PreferenceSummary() {
  const c = useColors();
  const { lang: l } = useT();
  const lang = l as Lang;
  const L = (en: string, ta: string) => tr(lang, en, ta);
  const ctx = useLive((db) => loadDietContext(db), []);
  if (!ctx) return <Screen><T c="text2">Loading…</T></Screen>;
  const s = summarize(ctx);
  const info = PRESET_INFO[s.preset];
  const byGroup = new Map<string, typeof s.enabledCategories>();
  for (const cat of s.enabledCategories) byGroup.set(cat.group, [...(byGroup.get(cat.group) ?? []), cat]);
  const mandatory = s.excluded.filter((x) => x.mandatory);
  const chosen = s.excluded.filter((x) => !x.mandatory);
  return (
    <Screen>
      <Row><View style={{ flex: 1 }}><T c="text2">{L("What the planner is told about your food choices.", "உணவுத் திட்டம் உங்கள் தேர்வுகளை இப்படி அறியும்.")}</T></View><Button small kind="secondary" icon="create-outline" title={L("Edit", "திருத்து")} onPress={() => router.push("/food-preferences")} /></Row>

      <Card style={{ gap: 4 }}>
        <T v="caption" c="text2">{L("Diet type", "உணவு வகை")}</T>
        <T v="title2">{lang === "ta" ? info.nameTa : info.name}</T>
        <T v="sub" c="text2">{lang === "ta" ? info.detailTa : info.detail}</T>
      </Card>

      <Section title={L("Food groups switched on", "இயக்கத்தில் உள்ள உணவுக் குழுக்கள்")}>
        <Card style={{ gap: 10 }}>
          {[...byGroup.entries()].map(([g, cats]) => (
            <View key={g} style={{ gap: 4 }}>
              <Row gap={6}><Ionicons name={GROUP_INFO[g as keyof typeof GROUP_INFO].icon as IconName} size={15} color={c.accent} /><T v="callout" style={{ fontWeight: "700" }}>{lang === "ta" ? GROUP_INFO[g as keyof typeof GROUP_INFO].nameTa : GROUP_INFO[g as keyof typeof GROUP_INFO].name}</T></Row>
              <T v="sub" c="text2">{cats.map((x) => catName(x, lang)).join(", ")}</T>
            </View>
          ))}
          {byGroup.size === 0 && <T c="text2">{L("Nothing is switched on.", "எதுவும் இயக்கத்தில் இல்லை.")}</T>}
        </Card>
      </Section>

      <Section title={L("Preferred foods", "விருப்பமான உணவுகள்")}>
        <Card>{s.preferred.length ? <Row gap={6} wrap>{s.preferred.map((f) => <Badge key={f.id} label={"★ " + foodName(f, lang)} />)}</Row> : <T c="text2">{L("None picked. Hold a food in Food preferences and mark it Preferred.", "எதுவும் இல்லை. உணவுகளை விருப்பம் என குறியிடுங்கள்.")}</T>}</Card>
      </Section>

      <Section title={L("Excluded foods", "விலக்கிய உணவுகள்")}>
        <Card style={{ gap: 8 }}>
          {mandatory.length > 0 && <><T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Mandatory (allergy, intolerance, restriction)", "கட்டாயம் (ஒவ்வாமை, சகிப்பின்மை, கட்டுப்பாடு)")}</T><Row gap={6} wrap>{mandatory.map((x) => <Badge key={x.food.id} tone="danger" label={foodName(x.food, lang)} />)}</Row></>}
          {chosen.length > 0 && <><T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Your choice", "உங்கள் தேர்வு")}</T><Row gap={6} wrap>{chosen.map((x) => <Badge key={x.food.id} tone="muted" label={foodName(x.food, lang)} />)}</Row></>}
          {!mandatory.length && !chosen.length && <T c="text2">{L("No individual foods excluded.", "தனிப்பட்ட உணவுகள் எதுவும் விலக்கப்படவில்லை.")}</T>}
        </Card>
      </Section>

      <Section title={L("How often", "எத்தனை முறை")}>
        <Card style={{ gap: 8 }}>
          {s.frequency.length ? s.frequency.map((f, i) => (
            <Row key={i}><T style={{ flex: 1 }}>{f.label}</T><T c="text2">{freqText(lang, f)}</T></Row>
          )) : <T c="text2">{L("No limits set. Everything switched on can appear on any day, at any meal.", "வரம்புகள் இல்லை. இயக்கத்தில் உள்ளவை எந்த நாளும் எந்த வேளையும் வரலாம்.")}</T>}
        </Card>
      </Section>

      <Section title={L("Allergies, intolerances and restrictions", "ஒவ்வாமை, சகிப்பின்மை, கட்டுப்பாடுகள்")}>
        <Card style={{ gap: 8 }}>
          <Row gap={6} wrap>
            {s.allergies.map((a) => <Badge key={"a" + a} tone="danger" label={L("Allergy: ", "ஒவ்வாமை: ") + (lang === "ta" ? ALLERGEN_INFO[a].labelTa : ALLERGEN_INFO[a].label)} />)}
            {s.intolerances.map((a) => <Badge key={"i" + a} tone="warn" label={L("Intolerance: ", "சகிப்பின்மை: ") + (lang === "ta" ? ALLERGEN_INFO[a].labelTa : ALLERGEN_INFO[a].label)} />)}
            {s.restrictions.map((r) => <Badge key={r} tone="muted" label={lang === "ta" ? RESTRICTION_INFO[r].labelTa : RESTRICTION_INFO[r].label} />)}
          </Row>
          {!s.allergies.length && !s.intolerances.length && !s.restrictions.length && <T c="text2">{L("None set.", "எதுவும் இல்லை.")}</T>}
          <Note tone="warn" icon="warning-outline">{CROSS_CONTAMINATION_WARNING[lang === "ta" ? 1 : 0]}</Note>
        </Card>
      </Section>

      <Section title={L("Budget and cooking", "பட்ஜெட் மற்றும் சமையல்")}>
        <Card style={{ gap: 4 }}>
          <T>{ctx.settings.weeklyBudget ? `₹${ctx.settings.weeklyBudget} ${L("a week", "ஒரு வாரத்துக்கு")}` : L("No weekly budget limit", "வார பட்ஜெட் வரம்பு இல்லை")}{ctx.settings.budgetMode ? ` · ${L("cheaper protein preferred", "குறைந்த விலை புரதம்")}` : ""}</T>
          <T c="text2">{ctx.settings.maxCookMinutes ? `${L("Up to", "அதிகபட்சம்")} ${ctx.settings.maxCookMinutes} ${L("min cooking", "நிமிட சமையல்")}` : L("Any cooking time", "எந்த சமையல் நேரமும்")}</T>
        </Card>
      </Section>
    </Screen>
  );
}
