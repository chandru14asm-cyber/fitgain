import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { getDB } from "@/core/db";
import { categoryOf, categoryDef } from "@/core/diet/categories";
import { judge, loadDietContext } from "@/core/diet/engine";
import { contribution, isTopping, quickAmounts, toppingUnits } from "@/core/nutsSeeds";
import { formatQty, UNIT_LABEL } from "@/core/nutrition";
import { addItemToMeal, getDayMeals } from "@/core/mealLog";
import type { Food, Unit } from "@/core/types";
import { useClock } from "@/state/hooks";
import { useT } from "@/state/i18n";
import { useLive } from "@/state/live";
import { haptic, run } from "@/state/ui";
import { Badge, Button, Card, Chip, Group, Note, Row, Screen, Stepper, T } from "@/ui/kit";
import { MacroLine } from "@/ui/food";

const inr = (n: number) => `₹${n >= 10 ? Math.round(n) : n.toFixed(1)}`;

/** Add nuts, seeds or dried fruit to a meal with exact grams, pieces, teaspoons or tablespoons. */
export default function NutsSeeds() {
  const { today } = useClock();
  const { lang } = useT();
  const L = (en: string, ta: string) => (lang === "ta" ? ta : en);
  const [sel, setSel] = useState<Food | null>(null);
  const [qty, setQty] = useState(10);
  const [unit, setUnit] = useState<Unit>("g");
  const [mealId, setMealId] = useState<string | null>(null);
  const [asEaten, setAsEaten] = useState(false);
  const d = useLive(async (db) => {
    const [foods, recipes, prices, ctx, meals] = await Promise.all([db.foods.toArray(), db.recipes.toArray(), db.prices.toArray(), loadDietContext(db), getDayMeals(db, today)]);
    const all = new Map(foods.map((f) => [f.id, f]));
    const toppings = foods.filter(isTopping);
    const ok: Food[] = [];
    let hidden = 0;
    for (const f of toppings) (judge(f, ctx).state === "excluded" ? hidden++ : ok.push(f));
    return { all, recipes: new Map(recipes.map((r) => [r.id, r])), prices: new Map(prices.map((p) => [p.foodId, p])), ok, hidden, meals };
  }, [today]);
  if (!d) return null;

  const choose = (f: Food) => {
    haptic.tap();
    const units = toppingUnits(f);
    const u = units.includes(f.defaultUnit) ? f.defaultUnit : units[0];
    setSel(f); setUnit(u); setQty(f.defaultQty);
  };
  const groups = ["nuts", "seeds", "dried_fruits"].map((id) => ({ id, def: categoryDef(id), list: d.ok.filter((f) => categoryOf(f) === id) }));
  const contrib = sel && qty > 0 ? contribution(sel, qty, unit, d.all, d.recipes, d.prices) : null;
  const target = d.meals.find((m) => m.id === mealId);

  return (
    <Screen>
      <Note icon="warning-outline" tone="warn">{L("Nuts, peanuts, sesame and other seeds are common allergens. Filtering by your preferences helps but cannot rule out cross-contamination.", "நட்ஸ், வேர்க்கடலை, எள் போன்றவை பொதுவான ஒவ்வாமை பொருட்கள். உங்கள் விருப்பங்களின்படி வடிகட்டினாலும் கலப்பு மாசுபாட்டை தவிர்க்க முடியாது.")}</Note>
      {d.hidden > 0 && <T v="caption" c="text2">{L(`${d.hidden} food(s) are hidden because your food preferences exclude them. New nuts, seeds and dried fruits stay off until you enable them in Food preferences.`, `${d.hidden} உணவுகள் உங்கள் விருப்பங்களால் மறைக்கப்பட்டுள்ளன. புதிய நட்ஸ், விதைகள், உலர் பழங்களை உணவு விருப்பங்களில் இயக்கும் வரை காட்டப்படாது.`)}</T>}
      {groups.map((g) => g.list.length > 0 && (
        <Group key={g.id} title={lang === "ta" && g.def ? g.def.nameTa : g.def?.name ?? g.id}>
          <View style={{ padding: 12 }}>
            <Row gap={6} wrap>{g.list.map((f) => <Chip key={f.id} label={lang === "ta" && f.nameTa ? f.nameTa : f.name} on={sel?.id === f.id} onPress={() => choose(f)} />)}</Row>
          </View>
        </Group>
      ))}
      {sel && (
        <Card style={{ gap: 12 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <T v="headline" style={{ flex: 1 }}>{lang === "ta" && sel.nameTa ? sel.nameTa : sel.name}</T>
            {sel.allergens?.length ? <Badge tone="warn" label={sel.allergens.map((a) => a.replace(/_/g, " ")).join(", ")} /> : null}
          </Row>
          <Row gap={6} wrap>
            {toppingUnits(sel).map((u) => {
              const g = u === "g" ? null : (sel.unitGrams[u as "piece" | "tsp" | "tbsp"] ?? (u === "tsp" && sel.unitGrams.tbsp ? sel.unitGrams.tbsp / 3 : u === "tbsp" && sel.unitGrams.tsp ? sel.unitGrams.tsp * 3 : null));
              return <Chip key={u} label={`${UNIT_LABEL[u]}${g ? ` (${Math.round(g * 10) / 10} g)` : ""}`} on={unit === u} onPress={() => { setUnit(u); setQty(quickAmounts(u)[1] ?? 1); }} />;
            })}
          </Row>
          <Stepper label={L("Quantity", "அளவு")} value={qty} onChange={setQty} step={unit === "g" ? 1 : unit === "piece" ? 1 : 0.5} decimals={unit === "g" || unit === "piece" ? 0 : 1} min={0} max={500} />
          <Row gap={6} wrap>{quickAmounts(unit).map((q) => <Chip key={q} label={formatQty(q, unit)} on={qty === q} onPress={() => setQty(q)} />)}</Row>
          {contrib && (
            <View style={{ gap: 4 }}>
              <T v="callout" style={{ fontWeight: "600" }}>{formatQty(qty, unit)} ≈ {Math.round(contrib.grams * 10) / 10} g</T>
              <MacroLine n={contrib.n} />
              <T v="caption" c="text2">{contrib.omega3 !== null ? `Omega-3 ≈ ${contrib.omega3.toFixed(contrib.omega3 < 0.1 ? 3 : 2)} g` : L("Omega-3: not in the database", "ஒமேகா-3: தரவில்லை")}</T>
              <T v="caption" c={contrib.cost === null ? "warn" : "text2"}>{contrib.cost === null ? L("No price yet: add one in Grocery to see the cost.", "விலை இல்லை: செலவைக் காண Grocery-ல் சேர்க்கவும்.") : `${L("Cost", "செலவு")} ≈ ${inr(contrib.cost)}`}</T>
              {unit !== "g" && <T v="caption" c="text3">{L("Piece and spoon weights are typical averages; weigh in grams for exact values.", "எண்ணிக்கை, கரண்டி எடைகள் சராசரி மதிப்புகள்; துல்லியத்திற்கு கிராமில் எடை போடவும்.")}</T>}
            </View>
          )}
          <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Add to today's meal", "இன்றைய உணவில் சேர்")}</T>
          {d.meals.length === 0 ? <T v="caption" c="text2">{L("No meals planned for today.", "இன்று உணவு திட்டம் இல்லை.")}</T> : (
            <Row gap={6} wrap>{d.meals.map((m) => <Chip key={m.id} label={m.title} on={mealId === m.id} onPress={() => setMealId(m.id)} />)}</Row>
          )}
          <Row gap={6}>
            <Chip label={L("As planned", "திட்டத்தில்")} on={!asEaten} onPress={() => setAsEaten(false)} />
            <Chip label={L("Already eaten", "சாப்பிட்டாயிற்று")} on={asEaten} onPress={() => setAsEaten(true)} />
          </Row>
          <Button title={target ? L(`Add to ${target.title}`, `${target.title}-ல் சேர்`) : L("Choose a meal", "உணவைத் தேர்வு செய்")} disabled={!target || !(qty > 0)}
            onPress={async () => { if (await run(() => addItemToMeal(getDB(), mealId as string, sel, qty, unit, asEaten), L("Added", "சேர்க்கப்பட்டது"))) router.back(); }} />
          <T v="caption" c="text3">{L("Planned toppings flow into the grocery list and kitchen stock; eaten ones count towards today's nutrition.", "திட்டமிட்டவை Grocery பட்டியலில் சேரும்; சாப்பிட்டவை இன்றைய ஊட்டச்சத்தில் சேரும்.")}</T>
        </Card>
      )}
      <Pressable accessibilityRole="button" onPress={() => router.push("/grocery")}><T v="sub" c="accent">{L("Open grocery list", "Grocery பட்டியல்")}</T></Pressable>
    </Screen>
  );
}
