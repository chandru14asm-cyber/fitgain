import { Ionicons } from "@expo/vector-icons";
import { router, useNavigation } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getDB } from "@/core/db";
import { judge, loadDietContext, PRESET_INFO, type DietContext, type Verdict } from "@/core/diet/engine";
import {
  catName, categoryCounts, CROSS_CONTAMINATION_WARNING, diffDraft, draftApplyPreset, draftCtx, foodName, FREQ_LABEL, freqText, groupedCategories,
  matchesFilter, matchesQuery, MEAL_LABEL, newDraft, nextState, saveDraft, setCategoryAll, setFoodState, STATE_LABEL, tr, WEEKDAYS, withoutRule, withRule,
  type Draft, type FoodFilter, type Lang,
} from "@/core/diet/prefsUi";
import {
  ALLERGEN_INFO, ALLERGENS, DIET_PRESETS, EXCLUDE_REASONS, FREQ_MODES, MEAL_KINDS, RESTRICTION_INFO, RESTRICTIONS,
  type Allergen, type DietPreset, type FoodRule, type MealKind, type PrefState, type Restriction,
} from "@/core/diet/types";
import type { Food } from "@/core/types";
import { useLive } from "@/state/live";
import { useT } from "@/state/i18n";
import { haptic, run } from "@/state/ui";
import { Button, Card, Chip, IconButton, Input, Note, Row, Screen, Section, Segmented, Stepper, T, ToggleRow, type IconName } from "@/ui/kit";
import { radius, space, useColors } from "@/ui/theme";

const PRESET_ICON: Record<DietPreset, IconName> = {
  vegetarian: "leaf-outline", vegan: "flower-outline", eggetarian: "egg-outline", non_vegetarian: "restaurant-outline",
  pescatarian: "fish-outline", mixed: "shuffle-outline", custom: "options-outline",
};

type Editing = { key: string; title: string; isFood: boolean } | null;

/** Food preferences: diet type, allergies and restrictions, per-food and per-category choices. Edits are a draft until Save. */
export default function FoodPreferences() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  const { lang } = useT();
  const L = (en: string, ta: string) => tr(lang as Lang, en, ta);
  const base = useLive((db) => loadDietContext(db), []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<FoodFilter>("all");
  const [editing, setEditing] = useState<Editing>(null);
  const [planDialog, setPlanDialog] = useState(false);
  const [saving, setSaving] = useState(false);
  const leaving = useRef(false);

  useEffect(() => { if (base && !draft) setDraft(newDraft(base)); }, [base, draft]);
  const ctx: DietContext | null = base && draft ? draftCtx(base, draft) : null;
  const diff = base && draft ? diffDraft(base, draft) : null;
  const dirty = (diff?.count ?? 0) > 0;
  const groups = useMemo(() => (ctx ? groupedCategories(ctx) : []), [base, draft?.settings.preset]); // eslint-disable-line react-hooks/exhaustive-deps

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const sub = (nav as unknown as { addListener: (n: string, cb: (e: { preventDefault: () => void; data: { action: unknown } }) => void) => () => void }).addListener("beforeRemove", (e) => {
      if (!dirty || leaving.current) return;
      e.preventDefault();
      Alert.alert(L("Discard changes?", "மாற்றங்களை நீக்கவா?"), L("Your food preference changes are not saved yet.", "உங்கள் மாற்றங்கள் இன்னும் சேமிக்கப்படவில்லை."), [
        { text: L("Keep editing", "தொடர்ந்து திருத்து"), style: "cancel" },
        { text: L("Discard", "நீக்கு"), style: "destructive", onPress: () => nav.dispatch(e.data.action as never) },
      ]);
    });
    return sub;
  }, [nav, dirty, saving, planDialog, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ctx || !draft || !base) return <Screen><T c="text2">Loading…</T></Screen>;
  const upd = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const setSettings = (patch: Partial<Draft["settings"]>) => upd({ settings: { ...draft.settings, ...patch } });
  const toggle = <K,>(list: K[], v: K) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const searching = q.trim().length > 0 || filter !== "all";

  const pickPreset = (p: DietPreset) => {
    if (p === draft.settings.preset) return;
    setDraft(draftApplyPreset(base, draft, p));
  };

  const save = async () => {
    setSaving(true);
    const d = await run(() => saveDraft(getDB(), base, draft));
    if (d && typeof d === "object") {
      leaving.current = true;
      if (d.count > 0) setPlanDialog(true); else router.back();
    }
    setSaving(false);
  };
  const cancel = () => router.back();

  const tapFood = (f: Food, v: Verdict) => {
    const n = nextState(v);
    if (!n) {
      haptic.tap();
      Alert.alert(foodName(f, lang as Lang), `${v.why}.\n\n${L("This is a rule you set (allergy, restriction or diet type), so it cannot be switched here.", "இது நீங்கள் அமைத்த விதி (ஒவ்வாமை, கட்டுப்பாடு அல்லது உணவு வகை), இங்கே மாற்ற முடியாது.")}`);
      return;
    }
    upd({ rules: setFoodState(draft.rules, f.id, n) });
  };

  const visible = (f: Food) => {
    if (!matchesQuery(f, q)) return false;
    return matchesFilter(judge(f, ctx), filter, draft.rules.get(`food:${f.id}`));
  };

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 140 }} keyboardShouldPersistTaps="handled">
        <Row>
          <View style={{ flex: 1 }}>
            <T v="callout" c="text2">{L("Your plans and suggestions follow these choices.", "உங்கள் திட்டங்களும் பரிந்துரைகளும் இவற்றைப் பின்பற்றும்.")}</T>
          </View>
          <IconButton icon="list-outline" label={L("Summary", "சுருக்கம்")} onPress={() => router.push("/preference-summary")} />
        </Row>

        <Section title={L("Diet type", "உணவு வகை")}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {DIET_PRESETS.map((p) => {
              const on = draft.settings.preset === p;
              return (
                <Pressable key={p} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={PRESET_INFO[p].name}
                  onPress={() => { haptic.tap(); pickPreset(p); }}
                  style={{ width: "48.5%", padding: 12, gap: 6, borderRadius: radius.md, backgroundColor: on ? c.accentSoft : c.card, borderWidth: on ? 2 : StyleSheet.hairlineWidth, borderColor: on ? c.accent : c.border }}>
                  <Row><Ionicons name={PRESET_ICON[p]} size={20} color={on ? c.accent : c.text2} /><View style={{ flex: 1 }} />{on && <Ionicons name="checkmark-circle" size={20} color={c.accent} />}</Row>
                  <T v="headline">{lang === "ta" ? PRESET_INFO[p].nameTa : PRESET_INFO[p].name}</T>
                  <T v="caption" c="text2" numberOfLines={3}>{lang === "ta" ? PRESET_INFO[p].detailTa : PRESET_INFO[p].detail}</T>
                </Pressable>
              );
            })}
          </View>
          <Note icon="information-circle-outline">{L("A diet type switches on matching food groups. Red meats (goat, lamb, beef, buffalo, pork) always stay off until you turn each one on below. You can still change any single food.", "உணவு வகை பொருந்தும் உணவுக் குழுக்களை இயக்கும். சிவப்பு இறைச்சிகள் நீங்கள் தனித்தனியாக இயக்கும் வரை அணைந்தே இருக்கும். எந்த உணவையும் தனியாக மாற்றலாம்.")}</Note>
        </Section>

        <Section title={L("Allergies, intolerances and restrictions", "ஒவ்வாமை, சகிப்பின்மை, கட்டுப்பாடுகள்")}>
          <Card style={{ gap: 10 }}>
            <T v="callout" style={{ fontWeight: "700" }}>{L("Food allergies", "உணவு ஒவ்வாமை")}</T>
            <Row gap={6} wrap>{ALLERGENS.map((a) => <Chip key={a} label={lang === "ta" ? ALLERGEN_INFO[a].labelTa : ALLERGEN_INFO[a].label} on={draft.settings.allergies.includes(a)} onPress={() => setSettings({ allergies: toggle<Allergen>(draft.settings.allergies, a) })} />)}</Row>
            <T v="callout" style={{ fontWeight: "700" }}>{L("Food intolerances", "உணவு சகிப்பின்மை")}</T>
            <Row gap={6} wrap>{ALLERGENS.map((a) => <Chip key={a} label={lang === "ta" ? ALLERGEN_INFO[a].labelTa : ALLERGEN_INFO[a].label} on={draft.settings.intolerances.includes(a)} onPress={() => setSettings({ intolerances: toggle<Allergen>(draft.settings.intolerances, a) })} />)}</Row>
            <Note tone="warn" icon="warning-outline">{CROSS_CONTAMINATION_WARNING[lang === "ta" ? 1 : 0]}</Note>
            <T v="caption" c="text2">{L("Allergies, intolerances and restrictions are mandatory: those foods and any dish that contains them are never suggested.", "ஒவ்வாமை, சகிப்பின்மை, கட்டுப்பாடுகள் கட்டாயம்: அந்த உணவுகளும் அவை உள்ள உணவுகளும் ஒருபோதும் பரிந்துரைக்கப்படாது.")}</T>
          </Card>
          <Card style={{ gap: 10 }}>
            <T v="callout" style={{ fontWeight: "700" }}>{L("Religious and cultural restrictions", "மத, கலாச்சாரக் கட்டுப்பாடுகள்")}</T>
            <Row gap={6} wrap>{RESTRICTIONS.map((r) => <Chip key={r} label={lang === "ta" ? RESTRICTION_INFO[r].labelTa : RESTRICTION_INFO[r].label} on={draft.settings.restrictions.includes(r)} onPress={() => setSettings({ restrictions: toggle<Restriction>(draft.settings.restrictions, r) })} />)}</Row>
          </Card>
        </Section>

        <Section title={L("Budget and cooking", "பட்ஜெட் மற்றும் சமையல்")}>
          <Card style={{ gap: 10 }}>
            <Stepper label={L("Weekly food budget (₹, 0 = no limit)", "வார உணவு பட்ஜெட் (₹, 0 = வரம்பில்லை)")} value={draft.settings.weeklyBudget} step={100} max={50000} onChange={(n) => setSettings({ weeklyBudget: n })} />
            <ToggleRow title={L("Prefer cheaper protein", "குறைந்த விலை புரதம் விரும்பு")} subtitle={L("Plans lean towards lower cost per gram of protein.", "ஒரு கிராம் புரதத்துக்கு குறைந்த செலவுள்ளவற்றை நாடும்.")} value={draft.settings.budgetMode} onChange={(v) => setSettings({ budgetMode: v })} />
            <Stepper label={L("Longest cooking time (minutes, 0 = any)", "அதிகபட்ச சமையல் நேரம் (நிமிடம், 0 = எதுவும்)")} value={draft.settings.maxCookMinutes} step={5} max={240} onChange={(n) => setSettings({ maxCookMinutes: n })} />
            <Segmented value={draft.settings.cuisine} onChange={(v) => setSettings({ cuisine: v })} options={[{ key: "south_indian", label: L("South Indian", "தென்னிந்திய") }, { key: "north_indian", label: L("North Indian", "வட இந்திய") }, { key: "any_indian", label: L("Any Indian", "எந்த இந்திய") }]} />
          </Card>
        </Section>

        <Section title={L("Foods", "உணவுகள்")}>
          <Input value={q} onChangeText={setQ} placeholder={L("Search foods (English or Tamil)", "உணவைத் தேடு (ஆங்கிலம் / தமிழ்)")} autoCorrect={false} accessibilityLabel={L("Search foods", "உணவைத் தேடு")} />
          <Segmented<FoodFilter> scroll value={filter} onChange={setFilter} options={[
            { key: "all", label: L("All", "அனைத்தும்") }, { key: "favourites", label: "♥ " + L("Favourites", "பிடித்தவை") }, { key: "preferred", label: "★ " + L("Preferred", "விருப்பம்") },
            { key: "disliked", label: L("Disliked", "பிடிக்காதவை") }, { key: "excluded", label: L("Excluded", "விலக்கியவை") },
          ]} />
          <T v="caption" c="text2">{L("Tap a food to cycle Allowed → Preferred → Excluded. Hold it to set how often, which meals, and favourites.", "தட்டினால் அனுமதி → விருப்பம் → விலக்கு என மாறும். எத்தனை முறை, எந்த வேளை, பிடித்தவை அமைக்க அழுத்திப் பிடியுங்கள்.")}</T>

          {searching ? (
            <Card style={{ gap: 8 }}>
              {(() => {
                const list = [...ctx.foods.values()].filter((f) => f.kind === "ingredient" && visible(f)).slice(0, 80);
                if (!list.length) return <T c="text2">{L("No foods match.", "பொருந்தும் உணவுகள் இல்லை.")}</T>;
                return <Row gap={6} wrap>{list.map((f) => <FoodChip key={f.id} f={f} ctx={ctx} lang={lang as Lang} onTap={tapFood} onHold={() => setEditing({ key: `food:${f.id}`, title: foodName(f, lang as Lang), isFood: true })} />)}</Row>;
              })()}
            </Card>
          ) : groups.map((g) => (
            <View key={g.group} style={{ gap: 8 }}>
              <Row gap={8}>
                <Ionicons name={g.icon as IconName} size={18} color={c.accent} />
                <T v="headline">{lang === "ta" ? g.nameTa : g.name}</T>
              </Row>
              {g.categories.map(({ def, foods }) => {
                const counts = categoryCounts(ctx, foods);
                const isOpen = open.has(def.id);
                const catRule = draft.rules.get(`cat:${def.id}`);
                const freq = catRule ? freqText(lang as Lang, catRule) : "";
                return (
                  <Card key={def.id} pad={false}>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: isOpen }} accessibilityLabel={catName(def, lang as Lang)}
                      onPress={() => { haptic.tap(); setOpen((s) => { const n = new Set(s); n.has(def.id) ? n.delete(def.id) : n.add(def.id); return n; }); }}
                      style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: space.md }}>
                      <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: counts.on ? c.accentSoft : c.cardAlt, alignItems: "center", justifyContent: "center" }}>
                        <Ionicons name={def.icon as IconName} size={17} color={counts.on ? c.accent : c.text3} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <T v="callout" style={{ fontWeight: "600" }}>{catName(def, lang as Lang)}</T>
                        <T v="caption" c="text2">{counts.on} / {counts.total} {L("on", "இயக்கத்தில்")}{counts.preferred ? ` · ${counts.preferred} ★` : ""}{counts.locked ? ` · ${counts.locked} 🔒` : ""}{freq ? ` · ${freq}` : ""}</T>
                      </View>
                      <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={c.text3} />
                    </Pressable>
                    {isOpen && (
                      <View style={{ padding: space.md, paddingTop: 0, gap: 10 }}>
                        <Row gap={6} wrap>
                          <Chip icon="checkmark-done" label={L("Select all", "அனைத்தும்")} onPress={() => setDraft(setCategoryAll(base, draft, def.id, foods, "allowed"))} />
                          <Chip icon="close" label={L("Deselect all", "எதுவும் வேண்டாம்")} onPress={() => setDraft(setCategoryAll(base, draft, def.id, foods, "excluded"))} />
                          <Chip icon="options-outline" label={L("How often", "எத்தனை முறை")} onPress={() => setEditing({ key: `cat:${def.id}`, title: catName(def, lang as Lang), isFood: false })} />
                        </Row>
                        <Row gap={6} wrap>{foods.map((f) => <FoodChip key={f.id} f={f} ctx={ctx} lang={lang as Lang} onTap={tapFood} onHold={() => setEditing({ key: `food:${f.id}`, title: foodName(f, lang as Lang), isFood: true })} />)}</Row>
                      </View>
                    )}
                  </Card>
                );
              })}
            </View>
          ))}
        </Section>
      </ScrollView>

      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: insets.bottom + space.sm, backgroundColor: c.bg, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, gap: 6 }}>
        {dirty && <T v="caption" c="text2" center>{L(`${diff!.count} unsaved change${diff!.count === 1 ? "" : "s"}`, `${diff!.count} சேமிக்காத மாற்றங்கள்`)}</T>}
        <Row gap={10}>
          <View style={{ flex: 1 }}><Button kind="secondary" title={L("Cancel", "ரத்து")} onPress={cancel} /></View>
          <View style={{ flex: 2 }}><Button title={L("Save preferences", "விருப்பங்களை சேமி")} onPress={save} disabled={!dirty} loading={saving} /></View>
        </Row>
      </View>

      {editing && <RuleEditor lang={lang as Lang} editing={editing} draft={draft} onClose={() => setEditing(null)} onChange={(rules) => upd({ rules })} />}
      <PlanDialog visible={planDialog} lang={lang as Lang} onClose={() => { setPlanDialog(false); router.back(); }} />
    </Screen>
  );
}

/* ---------------- Food chip ---------------- */
function FoodChip({ f, ctx, lang, onTap, onHold }: { f: Food; ctx: DietContext; lang: Lang; onTap: (f: Food, v: Verdict) => void; onHold: () => void }) {
  const c = useColors();
  const v = judge(f, ctx);
  const fav = !!ctx.rules.get(`food:${f.id}`)?.favourite;
  const locked = v.mandatory;
  const [bg, fg, border, icon]: [string, string, string, IconName | null] =
    locked ? [c.cardAlt, c.text3, c.border, "lock-closed"] :
    v.state === "preferred" ? [c.accent, c.onAccent, c.accent, "star"] :
    v.state === "excluded" ? [c.dangerSoft, c.danger, c.danger, "ban"] :
    [c.card, c.text, c.border, null];
  const freq = v.freq !== "any" || v.meals.length ? freqText(lang, v) : "";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${foodName(f, lang)}, ${STATE_LABEL[v.state][lang === "ta" ? 1 : 0]}${locked ? ", locked" : ""}`}
      onPress={() => onTap(f, v)} onLongPress={onHold} delayLongPress={350}
      style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, minHeight: 34, borderRadius: 17, backgroundColor: bg, borderWidth: StyleSheet.hairlineWidth, borderColor: border, maxWidth: "100%" }}>
      {icon && <Ionicons name={icon} size={12} color={fg} />}
      <T v="sub" c={fg} style={{ fontWeight: "600", textDecorationLine: v.state === "excluded" && !locked ? "line-through" : "none" }} numberOfLines={1}>{foodName(f, lang)}</T>
      {fav && <Ionicons name="heart" size={12} color={v.state === "preferred" ? c.onAccent : c.danger} />}
      {freq ? <T v="caption" c={fg} numberOfLines={1}>· {freq}</T> : null}
    </Pressable>
  );
}

/* ---------------- Rule editor (frequency, meals, favourite) ---------------- */
function RuleEditor({ lang, editing, draft, onClose, onChange }: { lang: Lang; editing: NonNullable<Editing>; draft: Draft; onClose: () => void; onChange: (rules: Draft["rules"]) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const L = (en: string, ta: string) => tr(lang, en, ta);
  const r = draft.rules.get(editing.key);
  const cur = { state: (r?.state ?? "allowed") as PrefState, freq: r?.freq ?? "any", days: r?.days ?? [], timesPerWeek: r?.timesPerWeek ?? 3, meals: (r?.meals ?? []) as MealKind[], favourite: !!r?.favourite, reason: r?.reason };
  const patch = (p: Partial<Omit<FoodRule, "key" | "updatedAt">>) => onChange(withRule(draft.rules, editing.key, p));
  const toggleIn = <K,>(list: K[], v: K) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const reasons = EXCLUDE_REASONS.filter((x) => x === "dislike" || x === "budget" || x === "other");
  const reasonLabel: Record<string, [string, string]> = { dislike: ["Dislike", "பிடிக்கவில்லை"], budget: ["Budget", "பட்ஜெட்"], other: ["Other", "மற்றவை"] };
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "#0008" }} onPress={onClose} accessibilityLabel={L("Close", "மூடு")} />
      <View style={{ backgroundColor: c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: "82%" }}>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: insets.bottom + space.lg }}>
          <Row><T v="title2" style={{ flex: 1 }}>{editing.title}</T><IconButton icon="close" label={L("Close", "மூடு")} onPress={onClose} /></Row>
          <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Choice", "தேர்வு")}</T>
          <Segmented<PrefState> value={cur.state} onChange={(s) => patch({ state: s, reason: s === "excluded" ? cur.reason ?? "dislike" : undefined })}
            options={(["preferred", "allowed", "excluded"] as PrefState[]).map((s) => ({ key: s, label: STATE_LABEL[s][lang === "ta" ? 1 : 0] }))} />
          {cur.state === "excluded" && <Row gap={6} wrap>{reasons.map((x) => <Chip key={x} label={reasonLabel[x][lang === "ta" ? 1 : 0]} on={(cur.reason ?? "dislike") === x} onPress={() => patch({ reason: x })} />)}</Row>}
          {editing.isFood && <ToggleRow icon="heart-outline" title={L("Favourite", "பிடித்தது")} value={cur.favourite} onChange={(v) => patch({ favourite: v })} />}
          <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("How often it can appear", "எத்தனை முறை வரலாம்")}</T>
          <Row gap={6} wrap>{FREQ_MODES.map((m) => <Chip key={m} label={FREQ_LABEL[m][lang === "ta" ? 1 : 0]} on={cur.freq === m} onPress={() => patch({ freq: m })} />)}</Row>
          {cur.freq === "days" && <Row gap={6} wrap>{WEEKDAYS.map((d, i) => <Chip key={i} label={d[lang === "ta" ? 1 : 0]} on={cur.days.includes(i)} onPress={() => patch({ days: toggleIn(cur.days, i).sort() })} />)}</Row>}
          {cur.freq === "times" && <Stepper label={L("Times per week", "வாரத்துக்கு முறை")} value={cur.timesPerWeek} min={1} max={21} onChange={(n) => patch({ timesPerWeek: n })} />}
          <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Which meals", "எந்த வேளை")}</T>
          <Row gap={6} wrap>
            <Chip label={L("Any meal", "எந்த வேளையும்")} on={cur.meals.length === 0} onPress={() => patch({ meals: [] })} />
            {MEAL_KINDS.map((m) => <Chip key={m} label={MEAL_LABEL[m][lang === "ta" ? 1 : 0]} on={cur.meals.includes(m)} onPress={() => patch({ meals: toggleIn(cur.meals, m) })} />)}
          </Row>
          <Note icon="information-circle-outline">{L("These guide planning. They are limits, not targets: you are never required to eat a food.", "இவை திட்டமிடலுக்கான வழிகாட்டிகள். இலக்கு அல்ல; எந்த உணவையும் சாப்பிட வேண்டிய கட்டாயம் இல்லை.")}</Note>
          <Row gap={10}>
            {r && <View style={{ flex: 1 }}><Button kind="secondary" title={L("Reset", "மீட்டமை")} onPress={() => { onChange(withoutRule(draft.rules, editing.key)); onClose(); }} /></View>}
            <View style={{ flex: 1 }}><Button title={L("Done", "முடிந்தது")} onPress={onClose} /></View>
          </Row>
        </ScrollView>
      </View>
    </Modal>
  );
}

/* ---------------- After saving: what to do with the meal plan ---------------- */
function PlanDialog({ visible, lang, onClose }: { visible: boolean; lang: Lang; onClose: () => void }) {
  const c = useColors();
  const L = (en: string, ta: string) => tr(lang, en, ta);
  const go = (mode: "future" | "new") => { onClose(); setTimeout(() => router.push({ pathname: "/meal-generator", params: { mode } }), 50); };
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#0008", justifyContent: "center", padding: space.lg }}>
        <View style={{ backgroundColor: c.card, borderRadius: radius.lg, padding: space.lg, gap: space.md }}>
          <Row><Ionicons name="checkmark-circle" size={22} color={c.accent} /><T v="title2" style={{ flex: 1 }}>{L("Preferences saved", "விருப்பங்கள் சேமிக்கப்பட்டன")}</T></Row>
          <T c="text2">{L("Your current meal plan has not been changed. What would you like to do with it?", "உங்கள் தற்போதைய உணவுத் திட்டம் மாற்றப்படவில்லை. என்ன செய்ய விரும்புகிறீர்கள்?")}</T>
          <Button kind="secondary" icon="checkmark" title={L("Keep current plan", "தற்போதைய திட்டத்தை வை")} onPress={onClose} />
          <Button kind="secondary" icon="refresh" title={L("Update future meals", "வரவிருக்கும் உணவுகளை புதுப்பி")} onPress={() => go("future")} />
          <Button icon="sparkles" title={L("Generate a new weekly plan", "புதிய வாராந்திர திட்டம் உருவாக்கு")} onPress={() => go("new")} />
          <T v="caption" c="text2">{L("Nothing is replaced until you review and approve it.", "நீங்கள் பார்த்து ஒப்புதல் அளிக்கும் வரை எதுவும் மாற்றப்படாது.")}</T>
        </View>
      </View>
    </Modal>
  );
}
