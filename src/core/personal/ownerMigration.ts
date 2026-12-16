import type { FitGainDB } from "../db";
import { todayKey } from "../time";
import { applyGoalSelection, type GoalChoice } from "./goals";
import { getPersonalization, savePersonalization } from "./store";
import type { FitnessGoal } from "./types";

/**
 * FitGain 2.0, section 20: the existing person's data becomes the first
 * profile. Their existing records are authoritative, so this only ADDS the
 * new personalization records (fitness goals, personalization row) derived
 * from what they already have. It never edits, replaces or removes an
 * existing record, and it is safe to run on every start.
 */
export const OWNER_GOALS_KEY = "ownerGoalsMigrated";

/** Reads the free-text goals the original app stored on the profile. */
export function goalKindFromText(text: string): FitnessGoal | null {
  const t = text.toLowerCase();
  if (!t.trim()) return null;
  if (/weight\s*gain|gain\s*weight/.test(t)) return "healthy_weight_gain";
  if (/muscle/.test(t)) return "muscle";
  if (/strength/.test(t)) return "strength";
  if (/maintain|maintenance/.test(t)) return "maintenance";
  if (/lose|loss|manage/.test(t)) return "weight_management";
  if (/endurance|stamina/.test(t)) return "endurance";
  if (/cardio/.test(t)) return "cardio";
  if (/flexib/.test(t)) return "flexibility";
  if (/mobility/.test(t)) return "mobility";
  if (/sleep/.test(t)) return "sleep";
  if (/wellness|health/.test(t)) return "wellness";
  return null;
}

export async function migrateOwnerPersonalization(db: FitGainDB): Promise<{ ran: boolean; goals: number }> {
  if ((await db.meta.get("starter"))?.value !== "original") return { ran: false, goals: 0 };
  if (await db.meta.get(OWNER_GOALS_KEY)) return { ran: false, goals: 0 };
  const p = await db.profile.get("me");
  // not set up yet: wait until the old onboarding has saved the profile
  if (!p?.onboarded) return { ran: false, goals: 0 };
  let goals = 0;
  await db.transaction("rw", [db.fitGoals, db.personalization, db.profile, db.meta], async () => {
    if ((await db.fitGoals.count()) === 0) {
      const choices: GoalChoice[] = [];
      const main = goalKindFromText(p.primaryGoal);
      const second = goalKindFromText(p.secondaryGoal);
      if (main) choices.push({ kind: main, role: "primary", desiredOutcome: p.targetWeights.longTerm ? `Reach ${p.targetWeights.longTerm} kg in stages (${p.targetWeights.initial} → ${p.targetWeights.intermediate} → ${p.targetWeights.longTerm} kg)` : "", startingCondition: `${p.startWeightKg} kg, ${p.heightCm} cm at start` });
      if (second && second !== main) choices.push({ kind: second, role: "secondary" });
      if (main) {
        const r = await applyGoalSelection(db, choices, Date.now(), p.startDate || todayKey(), { syncProfileText: false });
        goals = r.created.length;
      }
    }
    if (!(await db.personalization.get("me"))) {
      const loc = /gym/i.test(p.workoutLocation) ? "gym" : /outdoor|park/i.test(p.workoutLocation) ? "outdoors" : /home/i.test(p.workoutLocation) ? "home" : null;
      await savePersonalization(db, { workout: { ...(await getPersonalization(db)).workout, location: loc } });
    }
    await db.meta.put({ key: OWNER_GOALS_KEY, value: Date.now() });
  });
  return { ran: true, goals };
}
