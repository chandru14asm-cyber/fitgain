/**
 * What the iPhone Live Activities show. Pure functions, so they're tested
 * without a phone; src/services/liveActivity.ts sends the result to ActivityKit.
 * Props are plain JSON (times as epoch ms) because they cross into the widget extension.
 */
import type { SetLog, WorkoutSession } from "./types";

export type WorkoutActivityProps = {
  title: string;
  exercise: string;
  setLabel: string;
  target: string;
  /** epoch ms; 0 = not resting */
  restEndsAt: number;
  restStartedAt: number;
  startedAt: number;
  next: string;
  doneCount: number;
  total: number;
};

export type CookingActivityProps = {
  recipe: string;
  stepNo: number;
  steps: number;
  step: string;
  next: string;
  timerLabel: string;
  /** epoch ms; 0 = no running timer */
  timerEndsAt: number;
  timerStartedAt: number;
};

const unit = (m: string) => (m === "seconds" ? "s" : m === "minutes" ? " min" : " reps");

export function workoutActivityProps(session: WorkoutSession, sets: SetLog[], rest: { endsAt: number; startedAt: number; exercise: string } | null, now = Date.now()): WorkoutActivityProps {
  const list = session.exercises;
  const idx = list.findIndex((e) => e.status === "pending");
  const cur = idx >= 0 ? list[idx] : null;
  const after = idx >= 0 ? list.slice(idx + 1).find((e) => e.status === "pending") : undefined;
  const logged = cur ? sets.filter((s) => s.exerciseId === cur.exerciseId).length : 0;
  const resting = rest && rest.endsAt > now ? rest : null;
  return {
    title: session.title,
    exercise: resting ? `Rest, then ${rest!.exercise}` : cur ? cur.name : "All exercises done",
    setLabel: cur ? `Set ${Math.min(logged + 1, cur.sets)} of ${cur.sets}` : "Finish when ready",
    target: cur ? `${cur.min === cur.max ? cur.min : `${cur.min}–${cur.max}`}${unit(cur.measure)}${cur.perSide ? " each side" : ""}` : "",
    restEndsAt: resting ? resting.endsAt : 0,
    restStartedAt: resting ? resting.startedAt : 0,
    startedAt: session.startedAt,
    next: after ? after.name : cur ? "Cool-down done after this" : "",
    doneCount: list.filter((e) => e.status !== "pending").length,
    total: list.length,
  };
}

export function cookingActivityProps(recipe: { name: string; steps: string[] }, step: number, timer: { label: string; endsAt: number | null; totalMs: number } | null, now = Date.now()): CookingActivityProps {
  const finished = step >= recipe.steps.length;
  const running = timer && timer.endsAt && timer.endsAt > now ? timer : null;
  return {
    recipe: recipe.name,
    stepNo: Math.min(step + 1, recipe.steps.length),
    steps: recipe.steps.length,
    step: finished ? "Done cooking" : recipe.steps[step],
    next: !finished && step + 1 < recipe.steps.length ? recipe.steps[step + 1] : "",
    timerLabel: running ? running.label : "",
    timerEndsAt: running ? running.endsAt! : 0,
    timerStartedAt: running ? running.endsAt! - running.totalMs : 0,
  };
}

/** The timer that ends soonest (for the cooking activity). */
export function soonestTimer<T extends { endsAt: number | null }>(timers: T[], now = Date.now()): T | null {
  return timers.filter((t) => t.endsAt && t.endsAt > now).sort((a, b) => a.endsAt! - b.endsAt!)[0] ?? null;
}
