import type { FitGainDB } from "./db";
import type { MealLog, MealSlot } from "./types";
import { getDayMeals, isMaterialized, mealPlannedNutrients, previewDay } from "./mealLog";
import { formatQty } from "./nutrition";
import { SLOT_INFO } from "./seed/mealPlan";
import { addDays, formatDay, todayKey } from "./time";

/**
 * Meal plan as a table: one row per day, one column per meal time, with what
 * to eat in each cell. Built from the plan the app will actually serve on
 * those dates (including per-day changes and swaps), not just the template.
 * Rendered to PDF on the phone; nothing is uploaded.
 */
export interface PlanCell { time: string; items: string[]; kcal: number; protein: number; status: MealLog["status"] }
export interface PlanRow { date: string; label: string; cells: Partial<Record<MealSlot, PlanCell>>; kcal: number; protein: number }
export interface PlanTable { title: string; from: string; to: string; slots: MealSlot[]; rows: PlanRow[]; lang: "en" | "ta"; generatedOn: string; profileName: string }

const ORDER: MealSlot[] = ["morning", "breakfast", "midmorning", "lunch", "evening", "dinner", "bedtime", "extra"];

export async function buildPlanTable(db: FitGainDB, start: string, days: number, lang: "en" | "ta" = "en"): Promise<PlanTable> {
  if (days < 1 || days > 31) throw new Error("Choose between 1 and 31 days.");
  const today = todayKey();
  const rows: PlanRow[] = [];
  const used = new Set<MealSlot>();
  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    // days already started use their real log (with your changes); later days use the plan
    const meals = (await isMaterialized(db, date)) ? await getDayMeals(db, date) : await previewDay(db, date);
    const cells: PlanRow["cells"] = {};
    let kcal = 0, protein = 0;
    for (const m of meals) {
      const items = m.items.filter((x) => x.plannedQty > 0 && x.status !== "skipped").map((x) => `${lang === "ta" && x.nameTa ? x.nameTa : x.name} – ${formatQty(x.plannedQty, x.unit)}`);
      if (!items.length) continue;
      const n = mealPlannedNutrients(m);
      const prev = cells[m.slot];
      cells[m.slot] = prev
        ? { ...prev, items: [...prev.items, ...items], kcal: prev.kcal + n.kcal, protein: prev.protein + n.protein }
        : { time: m.time, items, kcal: n.kcal, protein: n.protein, status: m.status };
      used.add(m.slot);
      kcal += n.kcal;
      protein += n.protein;
    }
    rows.push({ date, label: formatDay(date, { weekday: "short", day: "numeric", month: "short" }), cells, kcal: Math.round(kcal), protein: Math.round(protein) });
  }
  const profile = await db.profile.get("me");
  return {
    title: lang === "ta" ? "உணவுத் திட்டம்" : "Meal plan",
    from: start, to: addDays(start, days - 1),
    slots: ORDER.filter((s) => used.has(s)), rows, lang, generatedOn: today, profileName: profile?.name ?? "",
  };
}

const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Landscape A4 HTML table for expo-print. */
export function planTableHtml(t: PlanTable): string {
  const ta = t.lang === "ta";
  const slotName = (s: MealSlot) => (ta ? SLOT_INFO[s].titleTa : SLOT_INFO[s].title);
  const head = `<tr><th class="day">${ta ? "நாள்" : "Day"}</th>${t.slots.map((s) => `<th>${esc(slotName(s))}</th>`).join("")}<th class="tot">${ta ? "மொத்தம்" : "Day total"}</th></tr>`;
  const body = t.rows.map((r) => `<tr><td class="day">${esc(r.label)}</td>${t.slots.map((s) => {
    const c = r.cells[s];
    if (!c) return `<td class="empty">–</td>`;
    return `<td><div class="time">${esc(c.time)}</div><ul>${c.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul><div class="n">${Math.round(c.kcal)} kcal · ${Math.round(c.protein)} g ${ta ? "புரதம்" : "protein"}</div></td>`;
  }).join("")}<td class="tot">${r.kcal} kcal<br>${r.protein} g ${ta ? "புரதம்" : "protein"}</td></tr>`).join("");
  const range = `${formatDay(t.from, { day: "numeric", month: "short", year: "numeric" })} – ${formatDay(t.to, { day: "numeric", month: "short", year: "numeric" })}`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@page { size: A4 landscape; margin: 10mm; }
body { font-family: -apple-system, Roboto, "Noto Sans Tamil", sans-serif; color: #111; font-size: 8.5pt; }
h1 { font-size: 15pt; margin: 0 0 2px; } .muted { color: #555; margin-bottom: 8px; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th { background: #0b8f61; color: #fff; padding: 5px 4px; font-size: 8.5pt; text-align: left; }
td { border: 1px solid #cfd8d3; padding: 4px; vertical-align: top; }
tr:nth-child(even) td { background: #f3f7f5; }
td.day, th.day { width: 62px; font-weight: 600; } td.tot, th.tot { width: 66px; font-weight: 600; }
ul { margin: 2px 0; padding-left: 12px; } li { margin: 0 0 1px; }
.time { color: #0b8f61; font-weight: 600; } .n { color: #555; margin-top: 2px; } .empty { color: #999; text-align: center; }
tr { page-break-inside: avoid; } .foot { margin-top: 8px; color: #555; font-size: 7.5pt; }
</style></head><body>
<h1>${esc(t.title)}${t.profileName ? ` – ${esc(t.profileName)}` : ""}</h1>
<div class="muted">${esc(range)} · ${ta ? "தயாரித்த தேதி" : "Prepared on"} ${esc(formatDay(t.generatedOn, { day: "numeric", month: "short", year: "numeric" }))}</div>
<table>${head}${body}</table>
<div class="foot">${ta ? "கலோரி மற்றும் புரதம் மதிப்பீடுகள் (IFCT 2017 / USDA). இது மருத்துவ ஆலோசனை அல்ல." : "Calories and protein are estimates from IFCT 2017 and USDA food data. General guidance, not medical advice."} FitGain</div>
</body></html>`;
}
