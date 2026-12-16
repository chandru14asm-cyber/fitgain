import type { FitGainDB } from "../db";

/**
 * Spec section 18: when a personal setting changes, say which plans and
 * modules it touches and let the person choose. Nothing is changed silently:
 * "keep" changes nothing, "update" only touches future reminders and opens the
 * affected screens, "generate" opens the generators, which always show a draft
 * for approval.
 */
export type ChangeArea = "goals" | "body" | "activity" | "diet" | "budget" | "workout" | "equipment" | "schedule" | "health" | "units";

export interface Affected {
  id: string;
  en: string;
  ta: string;
  /** screen where the person reviews or regenerates it */
  route?: string;
  /** true when "Generate new" should open this */
  generator?: boolean;
}

const A = {
  targets: { id: "targets", en: "Nutrition targets (reference estimate only; never changed automatically)", ta: "ஊட்டச்சத்து இலக்குகள் (குறிப்பு மதிப்பீடு மட்டும்; தானாக மாறாது)", route: "/my-plan", generator: true },
  meals: { id: "meals", en: "Weekly meal plan and meal suggestions", ta: "வாராந்திர உணவுத் திட்டம், உணவு பரிந்துரைகள்", route: "/meal-generator", generator: true },
  workoutPlan: { id: "workoutPlan", en: "Workout plan", ta: "பயிற்சித் திட்டம்", route: "/my-plan", generator: true },
  reminders: { id: "reminders", en: "Reminders (rescheduled)", ta: "நினைவூட்டல்கள் (மறுநேரமிடப்படும்)", route: "/reminders" },
  grocery: { id: "grocery", en: "Grocery list and budget", ta: "மளிகைப் பட்டியல், பட்ஜெட்", route: "/grocery" },
  dashboard: { id: "dashboard", en: "Home and progress screens", ta: "முகப்பு, முன்னேற்றத் திரைகள்" },
  recs: { id: "recs", en: "Recommendations and Ask FitGain answers", ta: "பரிந்துரைகள், Ask FitGain பதில்கள்" },
} satisfies Record<string, Affected>;

export function affectedBy(area: ChangeArea): Affected[] {
  switch (area) {
    case "goals": return [A.targets, A.meals, A.workoutPlan, A.reminders, A.dashboard, A.recs];
    case "body": return [A.targets, A.recs];
    case "activity": return [A.targets, A.recs];
    case "diet": return [A.meals, A.grocery, A.recs];
    case "budget": return [A.meals, A.grocery];
    case "workout": return [A.workoutPlan, A.reminders, A.recs];
    case "equipment": return [A.workoutPlan, A.recs];
    case "schedule": return [A.reminders, A.workoutPlan, A.meals];
    case "health": return [A.targets, A.workoutPlan, A.meals, A.recs];
    case "units": return [];
  }
}

/**
 * "Update affected future activities": the part that can be done safely
 * without asking for a new plan. Moves the workout and wind-down reminders to
 * the person's current routine. Returns a plain-language list of what changed.
 */
export async function syncReminderRoutine(db: FitGainDB): Promise<string[]> {
  const out: string[] = [];
  const per = await db.personalization.get("me");
  if (!per) return out;
  const w = await db.reminders.get("rem_workout");
  if (w && per.workout.days.length) {
    const days = [...per.workout.days].sort();
    const time = per.workout.preferredTime ?? w.time;
    if (time !== w.time || days.join() !== w.days.join() || !w.enabled) {
      await db.reminders.put({ ...w, time, days, enabled: true });
      out.push("Workout reminder moved to your training days");
    }
  }
  const s = await db.reminders.get("rem_sleep");
  if (s && per.lifestyle.bed) {
    const [h, m] = per.lifestyle.bed.split(":").map(Number);
    const t = (((h * 60 + m - 30) % 1440) + 1440) % 1440;
    const time = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
    if (time !== s.time) { await db.reminders.put({ ...s, time }); out.push("Wind-down reminder follows your bedtime"); }
  }
  return out;
}

export type PlanChoice = "keep" | "update" | "generate";
/** A small record of what was decided, so the person can see later that nothing changed silently. */
export async function recordPlanChoice(db: FitGainDB, area: ChangeArea, choice: PlanChoice, now = Date.now()) {
  await db.meta.put({ key: `planChoice:${now}`, value: { area, choice, at: now } });
}
