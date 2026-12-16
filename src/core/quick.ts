import type { FitGainDB } from "./db";
import { targetsFor } from "./dayData";
import type { Rec } from "./recommendations";
import { toRecord } from "./recommendations";
import { hhmmNow, sleepMinutes, todayKey, uid } from "./time";

export async function addWater(db: FitGainDB, ml: number, date = todayKey()) {
  if (!Number.isFinite(ml) || ml <= 0 || ml > 3000) throw new Error("Enter between 1 and 3000 ml");
  const id = uid("wa");
  await db.water.add({ id, date, time: hhmmNow(), ml });
  return id;
}

export async function logWeight(db: FitGainDB, kg: number, date = todayKey(), time = hhmmNow(), note = "") {
  if (!(kg >= 25 && kg <= 300)) throw new Error("Weight must be between 25 and 300 kg");
  if (date > todayKey()) throw new Error("Date can't be in the future");
  const id = uid("w");
  await db.weights.add({ id, date, time, kg: Math.round(kg * 10) / 10, note });
  return id;
}

/** One sleep record per wake-up date; logging again updates it. */
export async function logSleep(db: FitGainDB, bedtime: string, wake: string, quality: number | null, date = todayKey(), note = "") {
  const minutes = sleepMinutes(bedtime, wake);
  if (minutes < 60 || minutes > 16 * 60) throw new Error("Sleep must be between 1 and 16 hours – check bedtime and wake time.");
  if (date > todayKey()) throw new Error("Date can't be in the future");
  const existing = await db.sleep.where("date").equals(date).first();
  await db.sleep.put({ id: existing?.id ?? uid("sl"), date, bedtime, wake, minutes, quality, note });
}

/** Store each shown recommendation once per rule per day (history). */
export async function recordRecs(db: FitGainDB, recs: Rec[], today: string) {
  for (const r of recs) {
    const exists = await db.recommendations.where("date").equals(today).filter((x) => x.ruleId === r.ruleId).first();
    if (!exists) await db.recommendations.add(toRecord(r, today));
  }
}

export async function setRecStatus(db: FitGainDB, ruleId: string, today: string, status: "accepted" | "dismissed") {
  const rec = await db.recommendations.where("date").equals(today).filter((x) => x.ruleId === ruleId).first();
  if (rec) await db.recommendations.update(rec.id, { status });
}

/** Only called after the user approves. Past days keep their old targets. */
export async function applyKcalIncrease(db: FitGainDB, kcal: number, today = todayKey()) {
  if (!(kcal > 0 && kcal <= 500)) throw new Error("Increase must be between 1 and 500 kcal");
  const cur = targetsFor(await db.targets.toArray(), today);
  await db.targets.put({ ...cur, id: `t_${today}`, effectiveFrom: today, kcal: cur.kcal + kcal, carbs: cur.carbs + Math.round((kcal * 0.5) / 4), fat: cur.fat + Math.round((kcal * 0.5) / 9) });
}
