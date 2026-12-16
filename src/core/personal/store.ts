import type { FitGainDB } from "../db";
import { defaultPersonalization, Personalization, type FitGoal } from "./types";

/** The active profile's personalization record (defaults until onboarding fills it). */
export async function getPersonalization(db: FitGainDB): Promise<Personalization> {
  return (await db.personalization.get("me")) ?? defaultPersonalization();
}

/** Merges a change into the record, validated. Callers decide what plans to offer to update (never silently). */
export async function savePersonalization(db: FitGainDB, patch: Partial<Omit<Personalization, "id">>): Promise<Personalization> {
  const cur = await getPersonalization(db);
  const next = Personalization.parse({ ...cur, ...patch, id: "me", updatedAt: Date.now() });
  await db.personalization.put(next);
  return next;
}

/** Active fitness goals, primary first, then by priority. */
export async function activeGoals(db: FitGainDB): Promise<FitGoal[]> {
  const all = await db.fitGoals.where("status").equals("active").toArray();
  return all.sort((a, b) => (a.role === b.role ? a.priority - b.priority : a.role === "primary" ? -1 : 1));
}
