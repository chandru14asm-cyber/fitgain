import { Platform } from "react-native";
import { getDB } from "@/core/db";
import type { CookingActivityProps, WorkoutActivityProps } from "@/core/liveActivityData";

/**
 * Starts, updates and ends the iOS Live Activities. iPhone only (iOS 16.2+);
 * a no-op elsewhere or if the widget extension is missing from the build.
 * The user can switch them off (meta "liveActivities").
 */
type Kind = "workout" | "cooking";
type Handle = { update(p: object): Promise<void>; end(policy?: "default" | "immediate"): Promise<void> };
const live: Partial<Record<Kind, Handle>> = {};
const last: Partial<Record<Kind, string>> = {};

export async function liveActivitiesEnabled() {
  if (Platform.OS !== "ios") return false;
  const v = (await getDB().meta.get("liveActivities"))?.value;
  return v !== false;
}

async function factory(kind: Kind) {
  const m = await import("@/widgets/FitGainLiveActivities");
  return kind === "workout" ? m.workoutActivity : m.cookingActivity;
}

async function sync(kind: Kind, props: object, url: string) {
  try {
    if (!(await liveActivitiesEnabled())) return;
    const json = JSON.stringify(props);
    if (last[kind] === json) return;
    last[kind] = json;
    if (!live[kind]) {
      const f = await factory(kind);
      // reuse one left over from a previous app run instead of starting a second
      const existing = f.getInstances()[0];
      live[kind] = (existing ?? f.start(props as never, `fitgain://${url}`)) as unknown as Handle;
      if (!existing) return;
    }
    await live[kind]!.update(props);
  } catch (e) {
    console.warn("Live Activity unavailable", e);
  }
}

async function end(kind: Kind) {
  try {
    if (Platform.OS !== "ios") return;
    if (!live[kind]) {
      const f = await factory(kind);
      for (const a of f.getInstances()) await a.end("immediate");
    } else await live[kind]!.end("default");
  } catch { /* nothing running */ }
  delete live[kind];
  delete last[kind];
}

export const syncWorkoutActivity = (p: WorkoutActivityProps) => sync("workout", p, "/workout-session");
export const endWorkoutActivity = () => end("workout");
export const syncCookingActivity = (p: CookingActivityProps, recipeId: string) => sync("cooking", p, `/cook/${recipeId}`);
export const endCookingActivity = () => end("cooking");

/** Ends every FitGain Live Activity (used when switching profiles, so nothing of the previous person stays on the Lock Screen). */
export async function endAllLiveActivities() {
  await Promise.all([end("workout"), end("cooking")]);
}
