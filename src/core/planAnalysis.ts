import type { Food, MealTemplate, Nutrients, Targets } from "./types";
import { nutrientsFor, sum } from "./nutrition";

export interface PlanDayAnalysis {
  weekday: number;
  totals: Nutrients;
  kcalStatus: "below" | "meets" | "above";
  proteinStatus: "below" | "meets";
  additions: { foodId: string; qty: number; unit: "piece" | "g" | "ml" | "tsp" | "cup" | "serving"; label: string; n: Nutrients }[];
  notes: string[];
}

/** Optional add-ons, cheapest first. */
const KCAL_ADDONS: [string, number, PlanDayAnalysis["additions"][number]["unit"], string][] = [
  ["peanuts", 30, "g", "30 g roasted peanuts"],
  ["banana", 1, "piece", "1 extra banana"],
  ["chapati", 1, "piece", "1 extra chapati"],
  ["ghee", 1, "tsp", "1 tsp ghee"],
  ["milk_toned", 200, "ml", "200 ml milk"],
];
const PROTEIN_ADDONS: [string, number, PlanDayAnalysis["additions"][number]["unit"], string][] = [
  ["egg", 1, "piece", "1 boiled egg"],
  ["milk_toned", 200, "ml", "200 ml milk"],
  ["curd", 100, "g", "100 g curd"],
  ["peanuts", 30, "g", "30 g roasted peanuts"],
  ["soya_chunks", 15, "g", "15 g dry soya chunks added to curry"],
  ["horse_gram_sundal", 0.5, "cup", "½ cup horse gram sundal"],
];

export function analysePlanDay(weekday: number, templates: MealTemplate[], foods: Map<string, Food>, t: Targets, allow?: (f: Food) => boolean): PlanDayAnalysis {
  const items = templates.filter((x) => x.weekday === weekday).flatMap((x) => x.items);
  const totals = sum(items.flatMap((i) => {
    const f = foods.get(i.foodId);
    if (!f) return [];
    try {
      return [nutrientsFor(f, i.qty, i.unit)];
    } catch {
      return [];
    }
  }));
  const kcalStatus = totals.kcal < t.kcal * 0.95 ? "below" : totals.kcal > t.kcal * 1.1 ? "above" : "meets";
  const proteinStatus = totals.protein < t.protein ? "below" : "meets";
  const additions: PlanDayAnalysis["additions"] = [];
  const notes: string[] = [];
  let kcalGap = t.kcal - totals.kcal;
  let protGap = t.protein - totals.protein;
  const add = ([id, qty, unit, label]: (typeof KCAL_ADDONS)[number]) => {
    const f = foods.get(id);
    if (!f || additions.some((a) => a.foodId === id) || (allow && !allow(f))) return;
    const n = nutrientsFor(f, qty, unit);
    additions.push({ foodId: id, qty, unit, label, n });
    kcalGap -= n.kcal;
    protGap -= n.protein;
  };
  if (proteinStatus === "below") for (const a of PROTEIN_ADDONS) if (protGap > 0) add(a);
  if (kcalStatus === "below") for (const a of KCAL_ADDONS) if (kcalGap > t.kcal * 0.03) add(a);
  if (kcalStatus === "above") notes.push(t.weeklyGainMaxG > 0
    ? `Planned food is ${Math.round(totals.kcal - t.kcal)} kcal above the ${t.kcal} kcal target. That supports gain, but if weight rises faster than ${t.weeklyGainMaxG} g/week, trim oil or one chapati.`
    : `Planned food is ${Math.round(totals.kcal - t.kcal)} kcal above the ${t.kcal} kcal target. Smaller portions of oil or grains bring it closer.`);
  if (totals.fibre > t.fibreMax) notes.push(`Fibre is estimated at ${Math.round(totals.fibre)} g, above ${t.fibreMax} g (IFCT reports total dietary fibre, which reads higher than older tables). If you feel too full or bloated, soak and cook pulses well and spread them across the day.`);
  return { weekday, totals, kcalStatus, proteinStatus, additions, notes };
}
