import type { FitGainDB } from "../db";
import { DashboardPrefs, FITNESS_GOALS, WIDGET_KEYS, type FitGoal, type FitnessGoal, type WidgetKey } from "./types";

/**
 * Goal-aware dashboard layout (section 11). The widget list, order and
 * visibility are stored per profile in the `dashboard` table. Nothing here
 * assumes the person wants to gain weight: weight is one widget among many.
 */

export interface WidgetInfo { title: string; titleTa: string; icon: string; /** hidden when "hide sensitive" is on */ sensitive: boolean; hint: string }
export const WIDGET_INFO: Record<WidgetKey, WidgetInfo> = {
  weight_trend: { title: "Weight", titleTa: "எடை", icon: "scale-outline", sensitive: true, hint: "Latest weight and 7-day trend" },
  nutrition_today: { title: "Nutrition today", titleTa: "இன்றைய ஊட்டச்சத்து", icon: "nutrition-outline", sensitive: false, hint: "Calories, protein and macros against your targets" },
  protein: { title: "Protein", titleTa: "புரதம்", icon: "egg-outline", sensitive: false, hint: "Protein eaten so far today" },
  meal_adherence: { title: "Meals", titleTa: "உணவு", icon: "restaurant-outline", sensitive: false, hint: "Today's meal timeline" },
  strength: { title: "Strength progress", titleTa: "வலிமை முன்னேற்றம்", icon: "barbell-outline", sensitive: false, hint: "Personal bests and strength sessions this week" },
  recovery: { title: "Recovery", titleTa: "மீட்பு", icon: "bed-outline", sensitive: false, hint: "Sleep, rest days and any pain you reported" },
  workout_volume: { title: "Workout volume", titleTa: "பயிற்சி அளவு", icon: "layers-outline", sensitive: false, hint: "Sets and total weight lifted this week" },
  exercise_history: { title: "Recent sessions", titleTa: "சமீபத்திய பயிற்சிகள்", icon: "time-outline", sensitive: false, hint: "Your last completed sessions" },
  muscle_groups: { title: "Muscle groups", titleTa: "தசைக் குழுக்கள்", icon: "body-outline", sensitive: false, hint: "Sets per muscle group, last 7 days" },
  habits: { title: "Daily completion", titleTa: "தினசரி நிறைவு", icon: "checkmark-circle-outline", sensitive: false, hint: "Today's score and this week" },
  activity: { title: "Daily movement", titleTa: "தினசரி இயக்கம்", icon: "footsteps-outline", sensitive: false, hint: "Active minutes today and this week" },
  workout_consistency: { title: "Workout consistency", titleTa: "பயிற்சி தொடர்ச்சி", icon: "calendar-outline", sensitive: false, hint: "Completed sessions per week, last 4 weeks" },
  sleep: { title: "Sleep", titleTa: "தூக்கம்", icon: "moon-outline", sensitive: false, hint: "Last night against your target" },
  training_time: { title: "Training time", titleTa: "பயிற்சி நேரம்", icon: "stopwatch-outline", sensitive: false, hint: "Minutes trained this week" },
  distance: { title: "Distance", titleTa: "தூரம்", icon: "map-outline", sensitive: false, hint: "Only when you log a distance in a session note" },
  cardio_sessions: { title: "Cardio sessions", titleTa: "இதய பயிற்சிகள்", icon: "heart-outline", sensitive: false, hint: "Walks and runs this week" },
  hydration: { title: "Water", titleTa: "தண்ணீர்", icon: "water-outline", sensitive: false, hint: "Water today with quick add" },
  mobility: { title: "Mobility", titleTa: "இயக்கத்திறன்", icon: "accessibility-outline", sensitive: false, hint: "Mobility and recovery sessions this week" },
  next_meal: { title: "Next meal", titleTa: "அடுத்த உணவு", icon: "time-outline", sensitive: false, hint: "What is coming up next" },
  next_workout: { title: "Today's workout", titleTa: "இன்றைய பயிற்சி", icon: "fitness-outline", sensitive: false, hint: "Today's plan with a start button" },
  grocery: { title: "Groceries", titleTa: "மளிகை", icon: "cart-outline", sensitive: false, hint: "Spending this month and shopping list" },
  journey: { title: "Fitness journey", titleTa: "உடற்பயண நிலை", icon: "trail-sign-outline", sensitive: false, hint: "Current phase and review date" },
};

export type LayoutGroup = "weight_gain" | "muscle" | "weight_management" | "endurance" | "wellness";

/** The goal kind decides which default group a layout belongs to. */
export const GOAL_GROUP: Record<FitnessGoal, LayoutGroup> = {
  healthy_weight_gain: "weight_gain", muscle: "muscle", strength: "muscle", recomposition: "muscle",
  maintenance: "weight_management", weight_management: "weight_management",
  endurance: "endurance", cardio: "endurance", sport: "endurance",
  flexibility: "wellness", mobility: "wellness", sleep: "wellness", wellness: "wellness", activity: "wellness", custom: "wellness",
};

export const GROUP_LAYOUT: Record<LayoutGroup, WidgetKey[]> = {
  weight_gain: ["weight_trend", "nutrition_today", "protein", "meal_adherence", "strength", "recovery", "next_workout", "hydration", "journey"],
  muscle: ["workout_volume", "strength", "protein", "nutrition_today", "exercise_history", "muscle_groups", "recovery", "next_workout", "hydration", "journey"],
  weight_management: ["habits", "nutrition_today", "weight_trend", "activity", "workout_consistency", "sleep", "hydration", "journey"],
  endurance: ["training_time", "distance", "cardio_sessions", "next_workout", "recovery", "hydration", "nutrition_today", "workout_consistency", "journey"],
  wellness: ["activity", "nutrition_today", "sleep", "hydration", "mobility", "habits", "next_meal", "journey"],
};

/** Layout when no fitness goal is stored yet: exactly how Home looked before 2.0. */
export const LEGACY_LAYOUT: WidgetKey[] = ["weight_trend", "nutrition_today", "meal_adherence", "next_workout", "sleep", "hydration", "habits"];

/** Primary active goal drives the layout. null when no goal exists. */
export function primaryGoalKind(goals: Pick<FitGoal, "kind" | "role" | "priority" | "status">[]): FitnessGoal | null {
  const act = goals.filter((g) => g.status === "active").sort((a, b) => (a.role === b.role ? a.priority - b.priority : a.role === "primary" ? -1 : 1));
  return act[0]?.kind ?? null;
}

/** Full widget list (every key once): the visible ones first, in order, then the hidden ones. */
export function layoutFor(kind: FitnessGoal | null): { key: WidgetKey; visible: boolean }[] {
  const shown = kind ? GROUP_LAYOUT[GOAL_GROUP[kind]] : LEGACY_LAYOUT;
  return [...shown.map((key) => ({ key, visible: true })), ...WIDGET_KEYS.filter((k) => !shown.includes(k)).map((key) => ({ key, visible: false }))];
}

export interface ResolvedDashboard {
  widgets: { key: WidgetKey; visible: boolean }[];
  hideSensitive: boolean;
  goalKind: FitnessGoal | null;
  /** true while the layout simply follows the goal (not edited by the person) */
  followsGoal: boolean;
}

/** Fills in any widget keys missing from a stored list (new keys added by later versions) as hidden. */
function complete(list: { key: WidgetKey; visible: boolean }[]) {
  const seen = new Set<WidgetKey>();
  const out = list.filter((w) => (WIDGET_KEYS as readonly string[]).includes(w.key) && !seen.has(w.key) && !!seen.add(w.key));
  for (const k of WIDGET_KEYS) if (!seen.has(k)) out.push({ key: k, visible: false });
  return out;
}

/**
 * The layout to draw. A layout the person never edited follows the primary goal
 * (and changes when the goal changes); an edited layout is kept as it is.
 */
export async function resolveDashboard(db: FitGainDB, goalKind: FitnessGoal | null): Promise<ResolvedDashboard> {
  const stored = await db.dashboard.get("dashboard");
  if (stored && stored.defaultsFor === null) {
    return { widgets: complete(stored.widgets), hideSensitive: stored.hideSensitive, goalKind, followsGoal: false };
  }
  return { widgets: layoutFor(goalKind), hideSensitive: stored?.hideSensitive ?? false, goalKind, followsGoal: true };
}

async function write(db: FitGainDB, widgets: { key: WidgetKey; visible: boolean }[], hideSensitive: boolean, defaultsFor: FitnessGoal | null) {
  const rec = DashboardPrefs.parse({ id: "dashboard", widgets: complete(widgets), hideSensitive, defaultsFor, updatedAt: Date.now() });
  await db.dashboard.put(rec);
  return rec;
}

/** Any edit marks the layout as the person's own. */
async function edit(db: FitGainDB, goalKind: FitnessGoal | null, fn: (w: { key: WidgetKey; visible: boolean }[]) => { key: WidgetKey; visible: boolean }[]) {
  const cur = await resolveDashboard(db, goalKind);
  return write(db, fn(cur.widgets.map((w) => ({ ...w }))), cur.hideSensitive, null);
}

export const setWidgetVisible = (db: FitGainDB, goalKind: FitnessGoal | null, key: WidgetKey, visible: boolean) =>
  edit(db, goalKind, (w) => {
    const i = w.findIndex((x) => x.key === key);
    if (i < 0) return w;
    w[i].visible = visible;
    // a newly added widget goes to the end of the visible ones
    if (visible) { const [it] = w.splice(i, 1); const last = w.map((x) => x.visible).lastIndexOf(true); w.splice(last + 1, 0, it); }
    return w;
  });

/** Moves a visible widget up (-1) or down (+1) among the visible widgets. */
export const moveWidget = (db: FitGainDB, goalKind: FitnessGoal | null, key: WidgetKey, dir: -1 | 1) =>
  edit(db, goalKind, (w) => {
    const vis = w.filter((x) => x.visible);
    const i = vis.findIndex((x) => x.key === key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= vis.length) return w;
    const a = w.findIndex((x) => x.key === vis[i].key), b = w.findIndex((x) => x.key === vis[j].key);
    [w[a], w[b]] = [w[b], w[a]];
    return w;
  });

export async function setHideSensitive(db: FitGainDB, goalKind: FitnessGoal | null, hide: boolean) {
  const cur = await resolveDashboard(db, goalKind);
  return write(db, cur.widgets, hide, cur.followsGoal ? (goalKind ?? "custom") : null);
}

/** Back to the layout made for the current primary goal. Keeps the "hide sensitive" choice. */
export async function resetDashboard(db: FitGainDB, goalKind: FitnessGoal | null) {
  const cur = await db.dashboard.get("dashboard");
  await db.dashboard.delete("dashboard");
  if (cur?.hideSensitive) await write(db, layoutFor(goalKind), true, goalKind ?? "custom");
}

/** Widgets to draw: visible ones, minus sensitive ones when they are hidden. */
export function visibleWidgets(d: ResolvedDashboard): WidgetKey[] {
  return d.widgets.filter((w) => w.visible && !(d.hideSensitive && WIDGET_INFO[w.key].sensitive)).map((w) => w.key);
}

export { FITNESS_GOALS };
