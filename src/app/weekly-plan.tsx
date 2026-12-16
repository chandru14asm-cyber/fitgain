import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import { inr, weeklyPlanCost } from "@/core/planCost";
import { analysePlanDay } from "@/core/planAnalysis";
import { formatQty, nutrientsFor } from "@/core/nutrition";
import { formatTime12, timeToMinutes, todayKey, weekday, WEEKDAYS, WEEKDAYS_SHORT } from "@/core/time";
import { useLive } from "@/state/live";
import { useTargets } from "@/state/hooks";
import { run } from "@/state/ui";
import { Badge, Button, Card, Row, Screen, T } from "@/ui/kit";
import { MacroLine } from "@/ui/food";
import { useColors } from "@/ui/theme";
import { PlanPdfCard } from "@/ui/PlanPdfCard";

const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function WeeklyPlan() {
  const c = useColors();
  const [wd, setWd] = useState(weekday(todayKey()));
  const targets = useTargets(todayKey());
  const data = useLive(async (db) => {
    const [templates, foods, recipes, prices, inventory] = await Promise.all([db.mealTemplates.toArray(), db.foods.toArray(), db.recipes.toArray(), db.prices.toArray(), db.inventory.toArray()]);
    const fm = new Map(foods.map((f) => [f.id, f]));
    const cost = weeklyPlanCost(templates, fm, new Map(recipes.map((r) => [r.id, r])), new Map(prices.map((p) => [p.foodId, p])), new Map(inventory.map((i) => [i.foodId, i])));
    return { templates, foods: fm, cost };
  }, []);
  if (!data || !targets) return <Screen><T c="text2">Loading…</T></Screen>;
  const all = ORDER.map((d) => analysePlanDay(d, data.templates, data.foods, targets));
  const day = all.find((a) => a.weekday === wd)!;
  const cost = data.cost;
  const dayCost = cost.days[wd];
  const mealCost = new Map(dayCost.meals.map((m) => [m.templateId, m.cost]));
  const meals = data.templates.filter((t) => t.weekday === wd).sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));

  return (
    <Screen>
      <PlanPdfCard />
      <Card style={{ gap: 8 }}>
        <T v="sub" c="text2">Plan totals vs your targets ({targets.kcal} kcal · {targets.protein} g protein). Repeats every week.</T>
        <Row gap={4}>
          {all.map((a) => {
            const on = a.weekday === wd;
            return (
              <Pressable key={a.weekday} onPress={() => setWd(a.weekday)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${WEEKDAYS[a.weekday]}: ${Math.round(a.totals.kcal)} kcal, ${Math.round(a.totals.protein)} g protein`}
                style={{ flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10, backgroundColor: on ? c.accentSoft : c.cardAlt, borderWidth: on ? 1.5 : 0, borderColor: c.accent }}>
                <T v="caption" style={{ fontWeight: "700" }}>{WEEKDAYS_SHORT[a.weekday]}</T>
                <T v="caption">{Math.round(a.totals.kcal)}</T>
                <T v="caption" c={a.proteinStatus === "below" ? "warn" : "text2"}>{Math.round(a.totals.protein)}g</T>
                <T v="caption" c="text3">{inr(cost.days[a.weekday].cost)}</T>
              </Pressable>
            );
          })}
        </Row>
        <T v="caption" c="text3">Estimated from IFCT 2017 ingredients and standard recipes. Amber protein = below target. ₹ = approx food cost of that day.</T>
      </Card>

      <Card style={{ gap: 8 }} accessibilityLabel={`Approximate weekly grocery expense ${inr(cost.shopCost)}`}>
        <Row>
          <View style={{ flex: 1 }}>
            <T v="caption" c="text2">Approx weekly grocery expense</T>
            <T v="title2">{inr(cost.shopCost)}</T>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <T v="caption" c="text2">To buy after kitchen stock</T>
            <T v="headline">{inr(cost.toBuyCost)}</T>
          </View>
        </Row>
        <T v="caption" c="text2">Food actually eaten this week ≈ {inr(cost.eatCost)} (≈ {inr(cost.eatPerDay)} a day, ≈ {inr(cost.eatPerMonth)} a month). The shopping figure is higher because amounts are rounded up to what you can buy.</T>
        {(cost.perMeal !== null || cost.per100kcal !== null) && (
          <T v="caption" c="text2">
            {cost.perMeal !== null ? `≈ ${inr(cost.perMeal)} per meal` : ""}
            {cost.per100kcal !== null ? ` · ₹${cost.per100kcal.toFixed(1)} per 100 kcal` : ""}
            {cost.per10gProtein !== null ? ` · ₹${cost.per10gProtein.toFixed(1)} per 10 g protein` : ""}
            {cost.priceCoverage < 0.995 ? ` (priced foods only: ${Math.round(cost.priceCoverage * 100)}% of the plan's calories have a price)` : ""}
          </T>
        )}
        {cost.byCategory.length > 0 && (
          <Row gap={6} wrap>
            {cost.byCategory.map((b) => <Badge key={b.category} tone="muted" label={`${b.category} ${inr(b.cost)}`} />)}
          </Row>
        )}
        <T v="caption" c={cost.usesEstimates ? "warn" : "text3"}>
          {cost.usesEstimates
            ? `${cost.estimatedCount} of ${cost.pricedCount} prices are starting estimates (Tamil Nadu retail), not your prices. Enter what you pay in Grocery for a better figure.`
            : "All prices are ones you entered."}
          {cost.unpriced.length > 0 ? ` No price yet for: ${cost.unpriced.map((u) => u.name).join(", ")}. These are left out, so the real total is a bit higher.` : ""}
        </T>
        <Row gap={8}>
          <Button small kind="secondary" icon="cart-outline" title="Grocery list" style={{ flex: 1 }} onPress={() => router.push("/grocery")} />
          <Button small kind="secondary" icon="sparkles-outline" title="Plan next week" style={{ flex: 1 }} onPress={() => router.push("/weekly-planner")} />
        </Row>
      </Card>

      <Card style={{ gap: 8 }}>
        <T v="title2">{WEEKDAYS[wd]}</T>
        <Row gap={6} wrap>
          <Badge tone={day.kcalStatus === "meets" ? "accent" : "warn"} label={day.kcalStatus === "meets" ? "Calories on target" : day.kcalStatus === "below" ? "Calories below target" : "Calories above target"} />
          <Badge tone={day.proteinStatus === "meets" ? "accent" : "warn"} label={day.proteinStatus === "meets" ? "Protein met" : "Protein short"} />
        </Row>
        <MacroLine n={day.totals} />
        <T v="caption" c="text2">Approx food cost for {WEEKDAYS[wd]}: {inr(dayCost.cost)}</T>
        {day.additions.length > 0 && (
          <View style={{ backgroundColor: c.accentSoft, borderRadius: 12, padding: 10, gap: 4 }}>
            <T v="sub" style={{ fontWeight: "700" }}>Optional additions to close the gap</T>
            {day.additions.map((a) => <T key={a.foodId} v="sub">• {a.label} (+{Math.round(a.n.kcal)} kcal, +{a.n.protein.toFixed(1)} g protein)</T>)}
          </View>
        )}
        {day.notes.map((n) => <T key={n} v="caption" c="text2">{n}</T>)}
      </Card>

      {meals.map((m) => (
        <Card key={m.id} pad={false} onPress={() => router.push({ pathname: "/template/[id]", params: { id: m.id } })} accessibilityLabel={`Edit ${m.title}`}>
          <Row style={{ padding: 14, paddingBottom: 6 }}>
            <View style={{ flex: 1 }}>
              <T v="caption" c="text2">{formatTime12(m.time)}</T>
              <T v="headline">{m.title}</T>
            </View>
            {mealCost.get(m.id) != null && <T v="caption" c="text2" style={{ marginRight: 8 }}>≈ {inr(mealCost.get(m.id)!)}</T>}
            <Ionicons name="create-outline" size={20} color={c.accent} />
          </Row>
          {m.items.map((it, idx) => {
            const f = data.foods.get(it.foodId);
            let kcal = 0, p = 0;
            try { if (f) { const n = nutrientsFor(f, it.qty, it.unit); kcal = n.kcal; p = n.protein; } } catch { /* shown as 0 */ }
            return (
              <Row key={idx} style={{ paddingHorizontal: 14, paddingVertical: 6 }}>
                <T v="sub" style={{ flex: 1 }} numberOfLines={1}>{f?.name ?? `Missing food (${it.foodId})`} · {formatQty(it.qty, it.unit)}</T>
                <T v="caption" c="text2">{Math.round(kcal)} kcal · {p.toFixed(1)} g P</T>
              </Row>
            );
          })}
          <View style={{ height: 10 }} />
        </Card>
      ))}
      <Button kind="secondary" icon="add" title={`Add a meal to ${WEEKDAYS[wd]}`} onPress={async () => {
        const id = `${wd}-extra-${Date.now().toString(36)}`;
        if (await run(() => getDB().mealTemplates.put({ id, weekday: wd, slot: "extra", time: "16:00", title: "Snack", items: [], order: 99 }))) router.push({ pathname: "/template/[id]", params: { id } });
      }} />
      <T v="caption" c="text2">Edits apply to this weekday every week from now on. Days you already logged keep exactly what you logged.</T>
    </Screen>
  );
}
