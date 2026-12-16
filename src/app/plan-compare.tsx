import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { currentSnapshot, comparePlans, type PlanSnapshot } from "@/core/planHistory";
import { inr } from "@/core/planCost";
import { WEEKDAYS_SHORT } from "@/core/time";
import { useLive } from "@/state/live";
import { Badge, Card, Empty, Note, Row, Screen, T } from "@/ui/kit";

const sign = (n: number) => (n > 0 ? `+${n}` : String(n));

export default function PlanCompare() {
  const { a, b } = useLocalSearchParams<{ a: string; b: string }>();
  const d = useLive(async (db) => {
    const load = async (id: string): Promise<{ name: string; snap: PlanSnapshot } | null> => {
      if (id === "current") return { name: "Plan in use now", snap: await currentSnapshot(db) };
      const v = await db.planVersions.get(id);
      return v ? { name: v.name, snap: v } : null;
    };
    const [A, B] = await Promise.all([load(a), load(b)]);
    if (!A || !B) return null;
    const ctx = { foods: await db.foods.toArray(), recipes: await db.recipes.toArray(), prices: await db.prices.toArray(), exercises: await db.exercises.toArray() };
    return { A, B, cmp: comparePlans(A.snap, B.snap, ctx) };
  }, [a, b]);
  if (d === undefined) return null;
  if (d === null) return <Screen><Empty title="Version not found" /></Screen>;
  const { A, B, cmp } = d;
  const none = cmp.meals.length === 0 && cmp.workouts.length === 0;
  return (
    <Screen>
      <Card style={{ gap: 4 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}><T v="caption" c="text2">Earlier / left</T><T v="callout" style={{ fontWeight: "600" }}>{A.name}</T></View>
          <View style={{ flex: 1, alignItems: "flex-end" }}><T v="caption" c="text2">Other / right</T><T v="callout" style={{ fontWeight: "600" }} center>{B.name}</T></View>
        </Row>
      </Card>
      {none && <Note icon="checkmark-circle-outline">These two plans have the same meals and exercises.</Note>}

      {cmp.nutrition && (
        <Card style={{ gap: 6 }}>
          <T v="headline">Planned nutrition, average day</T>
          {(["kcal", "protein", "carbs", "fat", "fibre"] as const).map((k) => (
            <Row key={k} style={{ justifyContent: "space-between" }}>
              <T v="sub" c="text2" style={{ width: 70 }}>{k === "kcal" ? "Calories" : k[0].toUpperCase() + k.slice(1)}</T>
              <T v="sub">{cmp.nutrition!.a[k]}</T><T v="sub" c="text3">to</T><T v="sub">{cmp.nutrition!.b[k]}{k === "kcal" ? "" : " g"}</T>
              <Badge tone="muted" label={sign(cmp.nutrition!.b[k] - cmp.nutrition!.a[k])} />
            </Row>
          ))}
          <T v="caption" c="text3">Estimated from the plan's foods, not from what you ate.</T>
        </Card>
      )}
      {cmp.sets && (
        <Card style={{ gap: 4 }}>
          <T v="headline">Workout volume</T>
          <T v="sub">Planned working sets per week: {cmp.sets.a} to {cmp.sets.b} ({sign(cmp.sets.b - cmp.sets.a)})</T>
        </Card>
      )}
      {cmp.cost && (
        <Card style={{ gap: 4 }}>
          <T v="headline">Estimated weekly grocery cost</T>
          <T v="sub">{inr(cmp.cost.a)} to {inr(cmp.cost.b)} ({cmp.cost.b - cmp.cost.a >= 0 ? "+" : "-"}{inr(Math.abs(cmp.cost.b - cmp.cost.a))})</T>
          <T v="caption" c="text3">Uses your current prices. {cmp.cost.unpricedA + cmp.cost.unpricedB > 0 ? "Some foods have no price and are left out, so these are lower bounds." : "All foods have a price."}</T>
        </Card>
      )}
      {cmp.meals.length > 0 && (
        <Card style={{ gap: 6 }}>
          <T v="headline">Meal differences ({cmp.meals.length})</T>
          {cmp.meals.map((m, i) => <T key={i} v="sub"><T v="sub" style={{ fontWeight: "600" }}>{WEEKDAYS_SHORT[m.weekday]} {m.title}: </T>{m.summary}</T>)}
        </Card>
      )}
      {cmp.workouts.length > 0 && (
        <Card style={{ gap: 6 }}>
          <T v="headline">Exercise differences ({cmp.workouts.length})</T>
          {cmp.workouts.map((w, i) => <T key={i} v="sub"><T v="sub" style={{ fontWeight: "600" }}>{WEEKDAYS_SHORT[w.weekday]}: </T>{w.summary}</T>)}
        </Card>
      )}
    </Screen>
  );
}
