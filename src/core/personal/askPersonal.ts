import type { FitGainDB } from "../db";
import { personalBasis, safetyInputOf } from "./recommend";
import { assessSafety, bmiOf, checkGoals } from "./safety";
import { addDays, rangeKeys, todayKey, uid } from "../time";
import { avg7, dailyWeights, latestWeight } from "../analytics";
import { dayNutrients } from "../mealLog";
import { EQUIPMENT_LABEL } from "../equipment";
import { PRESET_INFO } from "../diet/engine";
import { activeGoals, getPersonalization, savePersonalization } from "./store";
import { focusFrom } from "./goalFocus";
import { FITNESS_GOAL_INFO, FitGoal, type FitnessGoal, type LOCATIONS } from "./types";

/**
 * Ask FitGain questions about the person themselves: their goals, where they
 * train, and how the last weeks went. Everything is read from the active
 * profile's own data. Changes are proposals that the person confirms, and they
 * can be undone. No AI service is used.
 */
export type PersonalIntent = "me_goals" | "me_goal_change" | "me_location" | "me_review";
export interface PersonalParsed { intent: PersonalIntent; args: Record<string, unknown> }
export interface PersonalReply { answer: string; reasoning: string[]; proposal: { summary: string; action: string; args: Record<string, unknown> } | null }

export const PERSONAL_EXAMPLES = [
  "What are my goals?", "Change my goal to strength", "I joined a gym", "Review my progress over the last month",
];

const GOAL_WORDS: [RegExp, FitnessGoal][] = [
  [/weight gain|gain weight|put on weight|bulk/, "healthy_weight_gain"], [/muscle/, "muscle"], [/strength|stronger/, "strength"],
  [/maintain|maintenance|keep (my )?weight/, "maintenance"], [/lose weight|weight loss|weight management|cut\b/, "weight_management"],
  [/recomp/, "recomposition"], [/endurance|stamina|marathon/, "endurance"], [/cardio|heart health/, "cardio"],
  [/flexib/, "flexibility"], [/mobility/, "mobility"], [/sleep/, "sleep"], [/wellness|healthy lifestyle|general health/, "wellness"],
  [/more active|activity|steps/, "activity"], [/sport|cricket|football|badminton/, "sport"],
];

export function parsePersonalCommand(t: string): PersonalParsed | null {
  if (/\b(what|show|list)\b.*\bmy (fitness )?goals?\b/.test(t) || /\bmy goals\b\s*\??\s*$/.test(t)) return { intent: "me_goals", args: {} };
  const change = t.match(/\b(change|switch|set|make)\b.*\b(my )?(main |primary |fitness )?goal\b.*\bto\b(.*)$/) ?? t.match(/\bmy (new |main )?goal is\b(.*)$/);
  if (change) {
    const rest = change[change.length - 1] ?? "";
    const kind = GOAL_WORDS.find(([re]) => re.test(rest))?.[1];
    if (kind) return { intent: "me_goal_change", args: { kind } };
  }
  const loc: [RegExp, (typeof LOCATIONS)[number]][] = [
    [/\b(joined|join|go to|going to|started at|train at|training at) (a |the )?gym\b|\bgym membership\b/, "gym"],
    [/\b(train|training|work out|workout|exercise)s? (at|from) home\b|\bhome workouts?\b|\bleft the gym\b/, "home"],
    [/\b(train|training|work out|workout|exercise)s? outdoors?\b|\boutdoor training\b/, "outdoors"],
  ];
  for (const [re, l] of loc) if (re.test(t)) return { intent: "me_location", args: { location: l } };
  const review = t.match(/\b(review|summar|how did i do|how am i doing|progress)\b.*\b(last|past|this) (month|30 days|4 weeks|two weeks|2 weeks|week)\b/);
  if (review) return { intent: "me_review", args: { days: /week/.test(review[3]) ? (/two|2/.test(t) ? 14 : 7) : 30 } };
  return null;
}

const LOC_NAME: Record<string, string> = { home: "home", gym: "a gym", outdoors: "outdoors", mixed: "mixed places" };

export async function respondPersonal(db: FitGainDB, p: PersonalParsed, today = todayKey()): Promise<PersonalReply> {
  const out = (answer: string, reasoning: string[] = [], proposal: PersonalReply["proposal"] = null): PersonalReply => ({ answer, reasoning, proposal });
  const [goals, profile, pers, diet, equipment] = await Promise.all([activeGoals(db), db.profile.get("me"), getPersonalization(db), db.dietSettings.get("diet"), db.equipment.toArray()]);
  const focus = focusFrom(goals, profile);
  const goalNames = focus.kinds.map((k) => FITNESS_GOAL_INFO[k].name);

  switch (p.intent) {
    case "me_goals": {
      const eq = equipment.filter((e) => e.active).map((e) => (e.weightKg ? `${e.quantity}× ${e.weightKg} kg ${EQUIPMENT_LABEL[e.type].toLowerCase()}` : e.name));
      const parts = [
        goalNames.length ? `Goals: ${goalNames.join(", ")}${focus.source === "legacy" ? " (from your original profile)" : ""}.` : "You haven't chosen a fitness goal yet.",
        diet ? `Food: ${PRESET_INFO[diet.preset].name.toLowerCase()}${diet.allergies.length ? `, allergies: ${diet.allergies.join(", ")}` : ""}.` : "",
        pers.workout.location ? `You train at ${LOC_NAME[pers.workout.location]}.` : "",
        eq.length ? `Equipment: ${eq.join(", ")}.` : "",
      ].filter(Boolean);
      return out(parts.join(" "), ["From your profile, fitness goals, food settings and equipment list on this phone."]);
    }
    case "me_goal_change": {
      const kind = p.args.kind as FitnessGoal;
      const name = FITNESS_GOAL_INFO[kind].name;
      if (focus.primary === kind && focus.source === "goals") return out(`${name} is already your main goal.`);
      // the shared safety layer decides; e.g. a weight-loss goal is never set up for someone underweight
      {
        const b = await personalBasis(db);
        const si = safetyInputOf(b);
        const goalsAfter = [...si.goals.filter((g) => g !== focus.primary), kind];
        const issues = checkGoals(goalsAfter, assessSafety({ ...si, goals: goalsAfter, primaryGoal: kind })).filter((i) => i.kind === "blocked");
        if (issues.length) {
          const bmi = bmiOf(b.heightCm, b.weightKg);
          return out(`I can't set that goal for you. ${issues.map((i) => i.en).join(" ")} Please talk to a doctor or registered dietitian about what's right for you. You can still track food, sleep and activity.`,
            bmi != null ? [`BMI from your latest weigh-in: ${bmi.toFixed(1)}.`] : []);
        }
      }
      const current = goals.find((g) => g.role === "primary");
      return out(
        `Make ${name.toLowerCase()} your main goal${current ? ` instead of ${FITNESS_GOAL_INFO[current.kind].name.toLowerCase()}` : ""}?`,
        [current ? "The old goal is kept in your goal history as replaced, with its records." : "Your other goals stay as they are.", "Your targets, meal plan and workout plan are not changed by this. Review them afterwards in Your personal plan."],
        { summary: `Main goal: ${name}`, action: "me_goal_change", args: { kind } },
      );
    }
    case "me_location": {
      const loc = p.args.location as string;
      if (pers.workout.location === loc) return out(`Your training place is already set to ${LOC_NAME[loc]}.`);
      return out(
        `Set your training place to ${LOC_NAME[loc]}?`,
        [loc === "gym" ? "Add the machines and weights you can use in Equipment, so exercises can use them." : "Your equipment list stays as it is.", "Your current workout plan is not changed by this."],
        { summary: `Training place: ${LOC_NAME[loc]}`, action: "me_location", args: { location: loc } },
      );
    }
    case "me_review": {
      const days = Number(p.args.days) || 30;
      const from = addDays(today, -days);
      const keys = rangeKeys(from, addDays(today, -1));
      const [meals, sessions, water, sleep, ws] = await Promise.all([
        db.mealLogs.where("date").between(from, today, true, false).toArray(),
        db.workoutSessions.where("date").between(from, today, true, false).toArray(),
        db.water.where("date").between(from, today, true, false).toArray(),
        db.sleep.where("date").between(from, today, true, false).toArray(),
        db.weights.toArray(),
      ]);
      const byDay = new Map<string, typeof meals>();
      for (const m of meals) byDay.set(m.date, [...(byDay.get(m.date) ?? []), m]);
      const foodDays = keys.filter((d) => dayNutrients(byDay.get(d) ?? []).kcal > 0);
      const done = sessions.filter((s) => s.status === "completed");
      const waterDays = new Set(water.map((w) => w.date)).size;
      const sleepAvg = sleep.length ? sleep.reduce((a, s) => a + s.minutes, 0) / sleep.length / 60 : null;
      const lines: string[] = [];
      lines.push(`Over the last ${days} days: food logged on ${foodDays.length} days, ${done.length} workout${done.length === 1 ? "" : "s"} completed${sleepAvg !== null ? `, ${sleepAvg.toFixed(1)} h average sleep on ${sleep.length} logged nights` : ""}, water logged on ${waterDays} days.`);
      if (foodDays.length) {
        const avg = foodDays.reduce((a, d) => a + dayNutrients(byDay.get(d) ?? []).protein, 0) / foodDays.length;
        lines.push(`Protein averaged ${Math.round(avg)} g on logged days.`);
      }
      const daily = dailyWeights(ws);
      const a1 = avg7(daily, addDays(today, -1));
      const a0 = avg7(daily, addDays(from, 6));
      if (focus.weight && a0 !== null && a1 !== null) {
        const diff = Math.round((a1 - a0) * 10) / 10;
        lines.push(`Weight (7-day average) went from ${a0.toFixed(1)} to ${a1.toFixed(1)} kg (${diff >= 0 ? "+" : ""}${diff} kg).`);
      }
      return out(lines.join(" "), [
        "Only what you logged is counted. A day with nothing logged is unknown, not a missed day.",
        goalNames.length ? `Read against your goals: ${goalNames.join(", ")}.` : "No fitness goal is set, so this is a plain summary.",
      ]);
    }
  }
}

type Tracked = (keys: { table: string; key: string | number }[], fn: () => Promise<{ table: string; key: string | number }[] | void>) => Promise<{ table: string; key: string | number; before: unknown; after: unknown }[]>;

/** Applies a confirmed proposal, recording every row it touches so Ask FitGain can undo it. */
export async function confirmPersonal(db: FitGainDB, action: string, args: Record<string, unknown>, tracked: Tracked) {
  if (action === "me_goal_change") {
    const kind = args.kind as FitnessGoal;
    const all = await db.fitGoals.toArray();
    const oldPrimary = all.filter((g) => g.status === "active" && g.role === "primary");
    const sameSecondary = all.filter((g) => g.status === "active" && g.role === "secondary" && g.kind === kind);
    return tracked([...oldPrimary, ...sameSecondary].map((g) => ({ table: "fitGoals", key: g.id })), async () => {
      const now = Date.now();
      const id = uid("fg");
      const today = todayKey();
      for (const g of [...oldPrimary, ...sameSecondary]) {
        await db.fitGoals.put({ ...g, status: "replaced", replacedBy: id, history: [...g.history, { at: now, status: "replaced", note: "Changed in Ask FitGain" }] });
      }
      await db.fitGoals.put(FitGoal.parse({ id, kind, role: "primary", priority: 1, startDate: today, status: "active", history: [{ at: now, status: "active", note: "Set in Ask FitGain" }], createdAt: now }));
      return [{ table: "fitGoals", key: id }];
    });
  }
  if (action === "me_location") {
    return tracked([{ table: "personalization", key: "me" }], async () => {
      const cur = await getPersonalization(db);
      await savePersonalization(db, { workout: { ...cur.workout, location: args.location as (typeof LOCATIONS)[number] } });
    });
  }
  throw new Error(`Unknown action ${action}`);
}
