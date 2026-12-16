/**
 * Ask FitGain: an offline, rule-based command centre.
 *
 * - Every answer is computed from the local database, never invented.
 * - Anything that would change data is returned as a *proposal*; nothing is
 *   written until the user confirms it.
 * - Applied changes store the affected rows before and after, so they can be
 *   undone exactly (and undo is refused if the row has changed since).
 * - Nothing leaves the phone. An optional AI provider could be plugged in via
 *   `AssistantProvider`, but none is configured and none is required.
 */
import type { FitGainDB, TableName } from "./db";
import { ALL_TABLES } from "./db";
import type { AssistantEntry, ChangeSnapshot, EquipmentType, MealLog, MealPreset, MealSlot, ModeKind, WorkoutDayType } from "./types";
import { addDays, formatDay, formatTime12, minutesNow, todayKey, uid, weekday, weekStart, WEEKDAYS } from "./time";
import { dayNutrients, getDayMeals, isMaterialized, materializeDay, nextMeal, previewDay, completeMeal, skipMeal } from "./mealLog";
import { loadRange, targetsFor } from "./dayData";
import { effectivePlan, scheduleRange, setDayPlan, choiceLabel } from "./schedule";
import { avg7, dailyWeights, latestWeight, weeklyChange } from "./analytics";
import { inr, weeklyPlanCost } from "./planCost";
import { loadGrocery } from "./groceryActions";
import { analysePlanDay } from "./planAnalysis";
import { scoreRange, streaks } from "./consistency";
import { addWater, logWeight } from "./quick";
import { logPreset } from "./presets";
import { describeGear, eligibility, EQUIPMENT_LABEL, planGaps, saveEquipment } from "./equipment";
import { SLOT_INFO } from "./seed/mealPlan";
import { MODE_INFO, startMode } from "./modes";
import { confirmFood, FOOD_EXAMPLES, parseFoodCommand, respondFood, type FoodIntent, type FoodParsed } from "./diet/askFood";
import { confirmPersonal, parsePersonalCommand, PERSONAL_EXAMPLES, respondPersonal, type PersonalIntent, type PersonalParsed } from "./personal/askPersonal";
import { loadGoalFocus } from "./personal/goalFocus";

/** Optional, off by default. Would only be called after the user enables it and approves what is sent. */
export interface AssistantProvider { name: string; ask(question: string, context: string): Promise<string> }

export type Intent =
  | "help" | "today" | "next_meal" | "workout_day" | "week_schedule" | "set_day" | "missed_workout"
  | "water_status" | "add_water" | "log_weight" | "weight_trend" | "grocery_cost" | "grocery_list"
  | "protein_plan" | "mark_meal" | "log_preset" | "equipment" | "add_equipment" | "streak" | "sleep" | "start_mode" | "unknown"
  | FoodIntent | PersonalIntent;

export interface Parsed { intent: Intent; args: Record<string, unknown> }

export const EXAMPLES: { group: string; items: string[] }[] = [
  { group: "Nutrition", items: ["How much protein is left today?", "What should I eat next?", "Mark breakfast eaten", "I skipped lunch", "Which plan days are low in protein?"] },
  { group: "Workout", items: ["What is my workout tomorrow?", "Make Saturday a rest day", "Change Friday to a run", "I missed my workout yesterday", "Show this week's schedule"] },
  { group: "Progress", items: ["How is my weight trend?", "Log weight 62.4 kg", "What's my streak?", "How did I sleep?"] },
  { group: "Food choices", items: FOOD_EXAMPLES },
  { group: "About you", items: PERSONAL_EXAMPLES },
  { group: "Grocery", items: ["How much will groceries cost this week?", "What do I need to buy?"] },
  { group: "Modes", items: ["I'm travelling until Sunday", "Busy days until Friday", "I'm sick, rest until tomorrow"] },
  { group: "Home", items: ["Add 500 ml water", "What can I do with my equipment?", "Add a 10 kg kettlebell"] },
];

/* ---------------- Parsing ---------------- */

const DAY_WORDS: Record<string, number> = { sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6 };

export function parseDate(text: string, today: string): string | null {
  const t = text.toLowerCase();
  if (/day after tomorrow/.test(t)) return addDays(today, 2);
  if (/\btomorrow\b|\btmrw\b|நாளை/.test(t)) return addDays(today, 1);
  if (/\byesterday\b|நேற்று/.test(t)) return addDays(today, -1);
  if (/\btoday\b|\btonight\b|இன்று/.test(t)) return today;
  const m = t.match(/\b(next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)\b/);
  if (m) {
    const target = DAY_WORDS[m[2]];
    let diff = (target - weekday(today) + 7) % 7;
    if (m[1] && diff === 0) diff = 7;
    if (/\blast\b/.test(t)) diff = diff === 0 ? -7 : diff - 7;
    return addDays(today, diff);
  }
  const iso = t.match(/\b(20\d\d-\d\d-\d\d)\b/);
  return iso ? iso[1] : null;
}

const SLOT_WORDS: [RegExp, MealSlot][] = [
  [/mid[\s-]?morning/, "midmorning"], [/early morning|morning (banana|milk)/, "morning"], [/breakfast|tiffin/, "breakfast"],
  [/lunch/, "lunch"], [/evening snack|evening/, "evening"], [/dinner|supper/, "dinner"], [/bed\s?time|night milk/, "bedtime"],
];
export function parseSlot(t: string): MealSlot | null {
  for (const [re, s] of SLOT_WORDS) if (re.test(t)) return s;
  return null;
}

const TYPE_WORDS: [RegExp, WorkoutDayType][] = [
  [/\brest\b|day off|off day/, "rest"], [/\brun(ning)?\b|\bjog/, "run"], [/\bwalk/, "walk_mobility"],
  [/recovery|stretch|yoga|light day/, "active_recovery"], [/strength|weights?\b|workout day|gym day|training day/, "strength"],
];

const EQUIP_WORDS: [RegExp, EquipmentType][] = [
  [/dumbbells?/, "dumbbell"], [/kettlebells?/, "kettlebell"], [/(resistance )?bands?/, "band"], [/barbell/, "barbell"],
  [/bench/, "bench"], [/pull-?up bar/, "pullup_bar"], [/\bmat\b/, "mat"],
];

const num = (s: string | undefined) => (s === undefined ? NaN : Number(s));

export function parseCommand(input: string, today: string, presets: Pick<MealPreset, "id" | "name" | "archived">[] = []): Parsed {
  const t = ` ${input.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim()} `;
  const date = parseDate(t, today);
  const has = (re: RegExp) => re.test(t);

  if (!t.trim() || has(/^\s*(help|\?|what can you do|commands)\b/)) return { intent: "help", args: {} };
  const me = parsePersonalCommand(t);
  if (me) return me;
  const food = parseFoodCommand(t, today, date);
  if (food) return food;

  // log a saved preset by name ("log my oats shake", "I had peanut bowl")
  if (has(/\b(log|ate|had|eat|add)\b/)) {
    const p = presets.filter((x) => !x.archived).sort((a, b) => b.name.length - a.name.length).find((x) => t.includes(x.name.toLowerCase()));
    if (p) return { intent: "log_preset", args: { presetId: p.id, name: p.name, date: date ?? today } };
  }

  // water
  const wm = t.match(/(\d+(?:\.\d+)?)\s*(ml|millilit(?:re|er)s?|l\b|lit(?:re|er)s?|glass(?:es)?|cups?|bottles?)/);
  if (has(/water|drank|drink/) && has(/\b(add|drank|drink|had|log)\b/)) {
    let ml = 250;
    if (wm) {
      const n = num(wm[1]);
      const u = wm[2];
      ml = /^ml|^milli/.test(u) ? n : /^l\b|^lit/.test(u) ? n * 1000 : /^bottle/.test(u) ? n * 1000 : n * 250;
    }
    return { intent: "add_water", args: { ml: Math.round(ml), date: date ?? today } };
  }

  // weight
  const kg = t.match(/(\d{2,3}(?:\.\d+)?)\s*(kg|kgs|kilo)?/);
  if (has(/weigh|weight/) && kg && (has(/\b(log|record|is|was|add|save|today|weighed)\b/) || kg[2])) {
    const v = num(kg[1]);
    if (v >= 25 && v <= 300) return { intent: "log_weight", args: { kg: v, date: date ?? today } };
  }

  // meals
  const slot = parseSlot(t);
  if (slot && has(/\b(skip|skipped|missed|didn't eat|did not eat)\b/)) return { intent: "mark_meal", args: { slot, action: "skip", date: date ?? today } };
  if (slot && has(/\b(ate|eaten|had|done|finished|completed|log|mark)\b/) && !has(/what|should/)) return { intent: "mark_meal", args: { slot, action: "complete", date: date ?? today } };

  // travel / busy / recovery modes ("I'm travelling until Sunday")
  const modeKind = has(/travel|trip|out of town|away from home/) ? "travel" : has(/\bbusy\b|no time/) ? "busy" : has(/\bsick\b|unwell|\bill\b|fever|recovery|rest week|injur/) ? "recovery" : null;
  if (modeKind && has(/\b(until|till|for|from|mode|this week|next week)\b/)) {
    const until = t.match(/\b(?:until|till|to)\b(.*)$/);
    const days = t.match(/for (\d+) days?/);
    const end = until ? parseDate(until[1], today) : days ? addDays(today, Number(days[1]) - 1) : has(/this week/) ? addDays(weekStart(today), 6) : null;
    return { intent: "start_mode", args: { kind: modeKind, start: today, end: end ?? addDays(today, 2), guessedEnd: !end } };
  }

  // workouts
  const isWorkout = has(/workout|exercise|training|gym|strength|session/);
  if (isWorkout && has(/\b(missed|skipped|couldn't|could not|didn't|did not)\b/) && (!date || date <= today)) return { intent: "missed_workout", args: { date: date ?? today } };
  const type = TYPE_WORDS.find(([re]) => re.test(t))?.[1];
  if (date && type && has(/\b(make|change|set|switch|turn|mark|plan|move|swap|want)\b/)) return { intent: "set_day", args: { date, type } };
  if (date && has(/\bskip\b/) && isWorkout && date >= today) return { intent: "set_day", args: { date, type: "rest" } };
  if (has(/this week|week's|weekly|next 7 days/) && (isWorkout || has(/schedule|plan/)) && !has(/grocer|cost|expense|protein/)) return { intent: "week_schedule", args: {} };
  if (isWorkout || has(/\b(walk|run)\b.*\b(today|tomorrow)\b/)) return { intent: "workout_day", args: { date: date ?? today } };

  // grocery
  if (has(/grocer|shopping|food bill|expense|spend|budget/) && has(/cost|expense|spend|how much|price|budget|bill/)) return { intent: "grocery_cost", args: {} };
  if (has(/\bbuy\b|grocery list|shopping list|groceries/)) return { intent: "grocery_list", args: {} };

  if (has(/protein/) && has(/plan|week|days|short|low|which/)) return { intent: "protein_plan", args: {} };

  // equipment
  const eq = EQUIP_WORDS.find(([re]) => re.test(t))?.[1];
  if (eq && has(/\b(add|bought|got|have a new|purchased)\b/)) {
    const w = t.match(/(\d+(?:\.\d+)?)\s*kg/);
    const q = t.match(/\b(two|pair|2)\b/);
    return { intent: "add_equipment", args: { type: eq, weightKg: w ? num(w[1]) : null, quantity: q ? 2 : 1 } };
  }
  if (has(/equipment|what can i do with|exercises can i do/)) return { intent: "equipment", args: {} };

  if (has(/next meal|what should i eat|eat now|what's for|what to eat/)) return { intent: "next_meal", args: { date: date ?? today } };
  if (has(/calorie|kcal|protein|carb|macro|left today|remaining|how am i doing|today's (summary|progress)|on track/)) return { intent: "today", args: { date: date ?? today } };
  if (has(/water|hydrat/)) return { intent: "water_status", args: { date: date ?? today } };
  if (has(/streak|consisten|score/)) return { intent: "streak", args: {} };
  if (has(/sleep|slept/)) return { intent: "sleep", args: { date: date ?? today } };
  if (has(/weight|progress|gain|trend|heavier/)) return { intent: "weight_trend", args: {} };
  return { intent: "unknown", args: {} };
}

/* ---------------- Answers ---------------- */

export interface Reply { intent: Intent; answer: string; reasoning: string[]; proposal: AssistantEntry["proposal"] }

const r1 = (n: number) => Math.round(n * 10) / 10;
const dayName = (date: string, today: string) =>
  date === today ? "today" : date === addDays(today, 1) ? "tomorrow" : date === addDays(today, -1) ? "yesterday" : `${WEEKDAYS[weekday(date)]} ${formatDay(date)}`;

async function mealsFor(db: FitGainDB, date: string): Promise<MealLog[]> {
  return (await isMaterialized(db, date)) ? getDayMeals(db, date) : previewDay(db, date);
}

async function planText(db: FitGainDB, date: string) {
  const p = await effectivePlan(db, date);
  if (!p) return { p, text: "nothing planned" };
  const ex = new Map((await db.exercises.toArray()).map((e) => [e.id, e.name]));
  const main = p.main.map((m) => ex.get(m.exerciseId) ?? m.exerciseId);
  return { p, text: `${p.title}${main.length ? `: ${main.slice(0, 6).join(", ")}${main.length > 6 ? "…" : ""}` : ""}` };
}

export async function respond(db: FitGainDB, parsed: Parsed, now = new Date()): Promise<Reply> {
  const today = todayKey();
  const a = parsed.args;
  const out = (answer: string, reasoning: string[] = [], proposal: Reply["proposal"] = null): Reply => ({ intent: parsed.intent, answer, reasoning, proposal });

  if (parsed.intent.startsWith("me_")) {
    const r = await respondPersonal(db, parsed as PersonalParsed, today);
    return out(r.answer, r.reasoning, r.proposal);
  }
  if (parsed.intent.startsWith("food_")) {
    const r = await respondFood(db, parsed as FoodParsed, today);
    return out(r.answer, r.reasoning, r.proposal);
  }
  switch (parsed.intent) {
    case "help":
      return out("I answer from your own data on this phone and work offline. Try one of the examples below. Anything that changes your data is shown to you first, and you can undo it.", ["No internet or AI service is used."]);

    case "today": {
      const date = a.date as string;
      const meals = await mealsFor(db, date);
      const n = dayNutrients(meals);
      const t = targetsFor(await db.targets.toArray(), date);
      const logged = meals.filter((m) => m.status !== "upcoming").length;
      return out(
        `${dayName(date, today)[0].toUpperCase()}${dayName(date, today).slice(1)} so far: ${Math.round(n.kcal)} of ${t.kcal} kcal and ${r1(n.protein)} of ${t.protein} g protein. ` +
          `${Math.max(0, Math.round(t.kcal - n.kcal))} kcal and ${Math.max(0, r1(t.protein - n.protein))} g protein left.`,
        [`Counted only food you logged as eaten (${logged} of ${meals.length} meals logged).`, `Targets in effect from ${formatDay(t.effectiveFrom)}.`],
      );
    }

    case "next_meal": {
      const meals = await mealsFor(db, today);
      const m = nextMeal(meals, minutesNow(now));
      if (!m) return out("No more planned meals are waiting today.", ["Looked for meals still marked upcoming at or after the current time."]);
      const items = m.items.map((i) => i.name).join(", ");
      return out(`Next is ${m.title} at ${formatTime12(m.time)}: ${items}.`, ["From today's meal plan, first meal still upcoming."]);
    }

    case "workout_day": {
      const date = a.date as string;
      const { text } = await planText(db, date);
      const ov = await db.meta.get(`wday:${date}`);
      return out(`Plan for ${dayName(date, today)}: ${text}.`, [ov ? "This day was changed from your usual weekly plan." : `From your weekly plan for ${WEEKDAYS[weekday(date)]}.`]);
    }

    case "week_schedule": {
      const days = await scheduleRange(db, weekStart(today), 7);
      const lines = days.map((d) => `${WEEKDAYS[weekday(d.date)].slice(0, 3)}: ${d.plan ? choiceLabel(d.plan.type) : "—"}${d.changed ? " (changed)" : ""}${d.session?.status === "completed" ? " ✓" : ""}`);
      return out(lines.join("\n"), ["Weekly plan plus any day you changed. ✓ = workout logged."]);
    }

    case "set_day": {
      const date = a.date as string, type = a.type as WorkoutDayType;
      if (date < today) return out("I only change today or future days, so your past history stays as it was.");
      const cur = await effectivePlan(db, date);
      if (cur?.type === type) return out(`${dayName(date, today)} is already a ${choiceLabel(type).toLowerCase()}.`);
      const s = await db.workoutSessions.where("date").equals(date).filter((x) => x.status !== "abandoned").first();
      if (s) return out(s.status === "completed" ? "That day already has a logged workout, so I won't change it." : "Finish or cancel the workout in progress first.");
      return out(`Change ${dayName(date, today)} from ${cur ? choiceLabel(cur.type).toLowerCase() : "nothing"} to ${choiceLabel(type).toLowerCase()}?`,
        ["Only this one date changes. Your weekly plan and meals stay the same."],
        { summary: `${dayName(date, today)}: ${cur ? choiceLabel(cur.type) : "—"} → ${choiceLabel(type)}`, action: "set_day", args: { date, type } });
    }

    case "missed_workout": {
      const date = a.date as string;
      const reasoning = ["Your food targets stay the same: missing a workout is not a reason to eat less while you are trying to gain."];
      const tmr = addDays(today, 1);
      const [tp, mp] = await Promise.all([effectivePlan(db, today), effectivePlan(db, tmr)]);
      const answer = `That's okay. One missed ${dayName(date, today)} workout doesn't undo your progress. Keep eating as planned.`;
      if (date === today && tp?.type === "strength") return out(`${answer} If you can, a shorter session later today still counts.`, reasoning);
      if (tp?.type !== "strength") {
        reasoning.push("Doing it today keeps your weekly strength count. Skip it if you are sore or in pain.");
        return out(`${answer} Want to do it today instead?`, reasoning, { summary: `Today: ${tp ? choiceLabel(tp.type) : "—"} → Strength`, action: "set_day", args: { date: today, type: "strength" } });
      }
      if (mp?.type !== "strength") return out(`${answer} Want to move it to tomorrow?`, reasoning, { summary: `Tomorrow: ${mp ? choiceLabel(mp.type) : "—"} → Strength`, action: "set_day", args: { date: tmr, type: "strength" } });
      return out(answer, reasoning);
    }

    case "add_water": {
      const ml = a.ml as number;
      if (!(ml > 0 && ml <= 3000)) return out("Tell me an amount between 1 and 3000 ml.");
      return out(`Add ${ml} ml of water for ${dayName(a.date as string, today)}?`, [], { summary: `+${ml} ml water`, action: "add_water", args: { ml, date: a.date } });
    }

    case "water_status": {
      const date = a.date as string;
      const ml = (await db.water.where("date").equals(date).toArray()).reduce((s, w) => s + w.ml, 0);
      const t = targetsFor(await db.targets.toArray(), date);
      return out(`${ml} of ${t.waterMl} ml water ${dayName(date, today)} (${Math.round((ml / t.waterMl) * 100)}%).`, ["Sum of water you logged for that date."]);
    }

    case "log_weight":
      return out(`Log ${a.kg} kg for ${dayName(a.date as string, today)}?`, ["Weigh at the same time each day (morning, after the toilet, before food) for a fair trend."], { summary: `Weight ${a.kg} kg`, action: "log_weight", args: { kg: a.kg, date: a.date } });

    case "weight_trend": {
      const ws = await db.weights.toArray();
      const daily = dailyWeights(ws);
      const last = latestWeight(ws);
      if (!last) return out("No weigh-ins yet. Log your weight a few mornings this week and I can show a trend.");
      const avg = avg7(daily, today);
      const wk = weeklyChange(daily, today);
      const t = targetsFor(await db.targets.toArray(), today);
      const reasoning = [`${daily.size} days with a weigh-in.`, "Trend uses 7-day averages (at least 3 weigh-ins) because daily weight swings with water and food."];
      if (avg === null || wk === null) return out(`Latest: ${last.kg} kg on ${formatDay(last.date)}. I need at least 3 weigh-ins in each of the last two weeks for a trend.`, reasoning);
      const g = Math.round(wk * 1000);
      const focus = await loadGoalFocus(db);
      // only compare against a gain range when gaining weight is a goal and a range is set
      if (focus.weight !== "gain" || t.weeklyGainMaxG <= 0) {
        return out(`7-day average ${r1(avg)} kg, ${g >= 0 ? "+" : ""}${g} g versus the week before.${focus.weight === "maintain" ? (Math.abs(g) <= 250 ? " That's steady." : " That's a bigger change than usual; check again next week, as water and salt cause swings.") : ""}`, reasoning);
      }
      const verdict = g < t.weeklyGainMinG ? "slower than your target range" : g > t.weeklyGainMaxG ? "faster than your target range" : "inside your target range";
      return out(`7-day average ${r1(avg)} kg, ${g >= 0 ? "+" : ""}${g} g versus the week before, which is ${verdict} (${t.weeklyGainMinG}–${t.weeklyGainMaxG} g a week).`, reasoning);
    }

    case "grocery_cost": {
      const [templates, foods, recipes, prices, inventory] = await Promise.all([db.mealTemplates.toArray(), db.foods.toArray(), db.recipes.toArray(), db.prices.toArray(), db.inventory.toArray()]);
      const c = weeklyPlanCost(templates, new Map(foods.map((f) => [f.id, f])), new Map(recipes.map((r) => [r.id, r])), new Map(prices.map((p) => [p.foodId, p])), new Map(inventory.map((i) => [i.foodId, i])));
      const reasoning = [`${c.pricedCount} ingredients priced from the grocery price list.`];
      if (c.usesEstimates) reasoning.push(`${c.estimatedCount} of those are starting estimates, not prices you entered.`);
      if (c.unpriced.length) reasoning.push(`No price for ${c.unpriced.map((u) => u.name).join(", ")}; left out.`);
      return out(`Your weekly meal plan needs about ${inr(c.shopCost)} of groceries (${inr(c.toBuyCost)} after what's already in your kitchen). The food itself is about ${inr(c.eatCost / 7)} a day.`, reasoning);
    }

    case "grocery_list": {
      const g = await loadGrocery(db, "week", today, true);
      const rows = g.rows.filter((r) => r.toBuy > 0);
      if (!rows.length) return out("Your kitchen stock covers the next 7 days.");
      const top = rows.slice(0, 10).map((r) => `${r.name} ${r.toBuy} ${r.unit === "piece" ? "pcs" : r.unit}`);
      return out(`For the next 7 days, buy: ${top.join(", ")}${rows.length > 10 ? `, and ${rows.length - 10} more (see Grocery)` : ""}.`, ["Planned meals for the next 7 days minus kitchen stock."]);
    }

    case "protein_plan": {
      const [templates, foods] = await Promise.all([db.mealTemplates.toArray(), db.foods.toArray()]);
      const t = targetsFor(await db.targets.toArray(), today);
      const fm = new Map(foods.map((f) => [f.id, f]));
      const low = [0, 1, 2, 3, 4, 5, 6].map((d) => analysePlanDay(d, templates, fm, t)).filter((d) => d.proteinStatus === "below");
      if (!low.length) return out(`Every day of your weekly plan meets ${t.protein} g protein.`, ["Planned meals per weekday, from the food database."]);
      return out(`${low.map((d) => `${WEEKDAYS[d.weekday]} (${Math.round(d.totals.protein)} g)`).join(", ")} ${low.length === 1 ? "is" : "are"} below ${t.protein} g protein. The weekly plan screen shows optional additions.`, ["Planned meals per weekday, from the food database."]);
    }

    case "mark_meal": {
      const date = a.date as string, slot = a.slot as MealSlot, action = a.action as "complete" | "skip";
      if (date > today) return out("I can only log meals for today or earlier.");
      const meals = await mealsFor(db, date);
      const m = meals.find((x) => x.slot === slot);
      if (!m) return out(`There's no ${SLOT_INFO[slot].title.toLowerCase()} in the plan for ${dayName(date, today)}.`);
      if (action === "complete" && m.status !== "upcoming") return out(`${m.title} is already logged as ${m.status}.`);
      if (action === "skip" && m.status === "skipped") return out(`${m.title} is already marked skipped.`);
      return out(action === "complete" ? `Log ${m.title} (${dayName(date, today)}) as eaten as planned?` : `Mark ${m.title} (${dayName(date, today)}) as skipped?`,
        [action === "skip" ? "Your targets don't change. Your evening summary will show the gap so you can make it up if you want." : `Items: ${m.items.map((i) => i.name).join(", ")}.`],
        { summary: `${m.title}: ${action === "complete" ? "eaten as planned" : "skipped"}`, action: "mark_meal", args: { date, key: m.key, action } });
    }

    case "log_preset":
      return out(`Log your "${a.name}" preset for ${dayName(a.date as string, today)}?`, ["It is added as an extra meal with the preset's foods and amounts."], { summary: `Log preset: ${a.name}`, action: "log_preset", args: { presetId: a.presetId, date: a.date } });

    case "equipment": {
      const [gear, exercises, plan, per] = await Promise.all([db.equipment.toArray(), db.exercises.toArray(), db.workoutPlan.toArray(), db.personalization.get("me")]);
      const active = gear.filter((g) => g.active);
      const access = { gymAccess: per?.workout.location === "gym" };
      const e = eligibility(exercises.filter((x) => x.kind === "strength"), active, access);
      const gaps = planGaps(plan, exercises, active, access);
      return out(`With ${active.map(describeGear).join(", ") || "no equipment"}, you can do ${e.doable.length} of ${e.doable.length + e.blocked.length} strength exercises in the app.${gaps.length ? ` ${gaps.length} exercise${gaps.length > 1 ? "s" : ""} in your plan need equipment you don't have; see Equipment for alternatives.` : " Everything in your plan fits your equipment."}`,
        ["Based on each exercise's listed equipment. Household items like a chair, towel or mat are assumed."]);
    }

    case "add_equipment": {
      const type = a.type as EquipmentType;
      const w = a.weightKg as number | null;
      const name = `${w ? `${w} kg ` : ""}${EQUIPMENT_LABEL[type].toLowerCase()}${(a.quantity as number) > 1 ? "s" : ""}`;
      return out(`Add ${(a.quantity as number) > 1 ? `${a.quantity} × ` : ""}${name} to your equipment?`, ["This only updates your equipment list. Your workout plan is not changed."], { summary: `Add equipment: ${name}`, action: "add_equipment", args: { type, weightKg: w, quantity: a.quantity, name } });
    }

    case "streak": {
      const from = addDays(today, -60);
      const data = await loadRange(db, from, today);
      const scores = scoreRange(data, today);
      const s = streaks(scores, today);
      const t = scores.find((x) => x.date === today);
      return out(`Current streak: ${s.current} day${s.current === 1 ? "" : "s"} (best ${s.best}). Today's consistency score so far: ${t ? Math.round(t.score) : 0}.`, ["A day counts toward the streak at a score of 60 or more, from meals, calories, protein, workout, water and sleep."]);
    }

    case "sleep": {
      const date = a.date as string;
      const s = await db.sleep.where("date").equals(date).first();
      if (!s) return out(`No sleep logged for ${dayName(date, today)}.`);
      const t = targetsFor(await db.targets.toArray(), date);
      return out(`${dayName(date, today)}: bed ${formatTime12(s.bedtime)}, up ${formatTime12(s.wake)} (${r1(s.minutes / 60)} h of your ${t.sleepHours} h target)${s.quality ? `, quality ${s.quality}/5` : ""}.`, ["From your sleep log."]);
    }

    case "start_mode": {
      const kind = a.kind as ModeKind, end = a.end as string;
      if (end < today) return out("That end date is in the past. Tell me until when, e.g. \"until Sunday\".");
      const info = MODE_INFO[kind];
      return out(`Turn on ${info.label} mode from today until ${dayName(end, today)}?${a.guessedEnd ? " (I assumed 3 days; say \"until <day>\" to change it.)" : ""}`,
        [...info.effects], { summary: `${info.label} mode: ${formatDay(today)} to ${formatDay(end)}`, action: "start_mode", args: { kind, start: today, end } });
    }

    default:
      return out("I didn't understand that yet. I work offline with a fixed set of commands, so try one of the examples below.", []);
  }
}

/* ---------------- Ask, confirm, undo ---------------- */

export async function ask(db: FitGainDB, input: string, now = new Date()): Promise<AssistantEntry> {
  const text = input.trim().slice(0, 300);
  const presets = await db.mealPresets.toArray();
  const parsed = parseCommand(text, todayKey(), presets);
  let reply: Reply;
  try {
    reply = await respond(db, parsed, now);
  } catch (e) {
    reply = { intent: parsed.intent, answer: `Something went wrong: ${(e as Error).message}`, reasoning: [], proposal: null };
  }
  const entry: AssistantEntry = {
    id: uid("ask"), createdAt: now.getTime(), input: text, intent: reply.intent, answer: reply.answer, reasoning: reply.reasoning,
    proposal: reply.proposal, status: reply.proposal ? "proposed" : "answered", snapshots: [], appliedAt: null,
  };
  await db.assistantLog.add(entry);
  return entry;
}

function tableOf(db: FitGainDB, name: string) {
  if (!(ALL_TABLES as readonly string[]).includes(name)) throw new Error(`Unknown table ${name}`);
  return db.table(name as TableName);
}

/** Runs `fn`, recording the listed rows before and after. `fn` may return extra keys it created. */
async function tracked(db: FitGainDB, keys: { table: string; key: string | number }[], fn: () => Promise<{ table: string; key: string | number }[] | void>): Promise<ChangeSnapshot[]> {
  const before = await Promise.all(keys.map(async (k) => ({ ...k, before: (await tableOf(db, k.table).get(k.key)) ?? null })));
  const created = (await fn()) ?? [];
  const all = [...before, ...created.map((k) => ({ ...k, before: null }))];
  return Promise.all(all.map(async (s) => ({ ...s, after: (await tableOf(db, s.table).get(s.key)) ?? null })));
}

export async function confirmEntry(db: FitGainDB, id: string): Promise<AssistantEntry> {
  const e = await db.assistantLog.get(id);
  if (!e?.proposal) throw new Error("Nothing to confirm");
  if (e.status !== "proposed") throw new Error(e.status === "applied" ? "Already applied" : "This suggestion is closed");
  const { action, args } = e.proposal;
  let snapshots: ChangeSnapshot[] = [];
  switch (action) {
    case "set_day": {
      const date = args.date as string;
      snapshots = await tracked(db, [{ table: "meta", key: `wday:${date}` }], async () => { await setDayPlan(db, date, args.type as WorkoutDayType); });
      break;
    }
    case "add_water":
      snapshots = await tracked(db, [], async () => [{ table: "water", key: await addWater(db, args.ml as number, args.date as string) }]);
      break;
    case "log_weight":
      snapshots = await tracked(db, [], async () => [{ table: "weights", key: await logWeight(db, args.kg as number, args.date as string) }]);
      break;
    case "mark_meal": {
      const date = args.date as string;
      if (date === todayKey() || date < todayKey()) await materializeDay(db, date);
      const m = (await db.mealLogs.where("date").equals(date).toArray()).find((x) => x.key === args.key);
      if (!m) throw new Error("That meal is no longer in your log");
      snapshots = await tracked(db, [{ table: "mealLogs", key: m.id }], async () => {
        if (args.action === "skip") await skipMeal(db, m.id);
        else await completeMeal(db, m.id);
      });
      break;
    }
    case "log_preset": {
      const pid = args.presetId as string;
      snapshots = await tracked(db, [{ table: "mealPresets", key: pid }], async () => [{ table: "mealLogs", key: (await logPreset(db, pid, args.date as string)).id }]);
      break;
    }
    case "start_mode":
      snapshots = await tracked(db, [], async () => [{ table: "modes", key: (await startMode(db, { kind: args.kind as ModeKind, start: args.start as string, end: args.end as string })).id }]);
      break;
    case "add_equipment":
      snapshots = await tracked(db, [], async () => [{ table: "equipment", key: (await saveEquipment(db, { name: String(args.name), type: args.type as EquipmentType, weightKg: (args.weightKg as number | null) ?? null, quantity: Number(args.quantity) || 1, resistance: "", purchaseDate: null, costInr: null })).id }]);
      break;
    default:
      if (action.startsWith("food_")) { snapshots = await confirmFood(db, action, args, (k, fn) => tracked(db, k, fn)); break; }
      if (action.startsWith("me_")) { snapshots = await confirmPersonal(db, action, args, (k, fn) => tracked(db, k, fn)); break; }
      throw new Error(`Unknown action ${action}`);
  }
  const next: AssistantEntry = { ...e, status: "applied", snapshots, appliedAt: Date.now() };
  await db.assistantLog.put(next);
  return next;
}

export async function declineEntry(db: FitGainDB, id: string) {
  const e = await db.assistantLog.get(id);
  if (!e || e.status !== "proposed") return;
  await db.assistantLog.put({ ...e, status: "declined" });
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Puts every row back exactly as it was. Refused if any of them changed after the command. */
export async function undoEntry(db: FitGainDB, id: string): Promise<void> {
  await db.transaction(async () => {
    const e = await db.assistantLog.get(id);
    if (!e || e.status !== "applied") throw new Error("Only applied changes can be undone");
    for (const s of e.snapshots) {
      const cur = (await tableOf(db, s.table).get(s.key)) ?? null;
      if (!same(cur, s.after)) throw new Error("This was changed again after Ask FitGain applied it, so undo could overwrite your newer edit. Change it by hand instead.");
    }
    for (const s of [...e.snapshots].reverse()) {
      const t = tableOf(db, s.table);
      if (s.before === null) await t.delete(s.key);
      else await t.put(s.before);
    }
    await db.assistantLog.put({ ...e, status: "undone" });
  });
}

export async function history(db: FitGainDB, limit = 50) {
  return db.assistantLog.orderBy("createdAt").reverse().limit(limit).toArray();
}

export async function clearHistory(db: FitGainDB) {
  // Applied entries are kept so their undo record survives; only questions and closed suggestions go.
  const all = await db.assistantLog.toArray();
  await db.transaction(async () => { for (const e of all) if (e.status !== "applied") await db.assistantLog.delete(e.id); });
}
