import { Platform } from "react-native";
import type { FitGainDB } from "@/core/db";
import { localHM, localKey, uid } from "@/core/time";

/**
 * Optional Apple Health (iOS) / Health Connect (Android) bridge.
 * - Nothing runs until the user turns it on in More → Apple Health and grants permission.
 * - Reads stay on the phone; nothing is uploaded. Writes go only to the phone's own health store.
 * - NOT VERIFIED on a physical device in this build (no iPhone or Android phone was available).
 */
export interface HealthSummary {
  latestWeightKg: number | null;
  latestWeightAt: string | null;
  heightCm: number | null;
  stepsToday: number | null;
  activeKcalToday: number | null;
  sleepLastNightH: number | null;
  workouts7d: number | null;
}

export const healthPlatformName = Platform.OS === "ios" ? "Apple Health" : "Health Connect";

/* ------------------------------ iOS ------------------------------ */
type HK = typeof import("@kingstinct/react-native-healthkit");
const hk = (): HK => require("@kingstinct/react-native-healthkit") as HK;

const HK_READ = [
  "HKQuantityTypeIdentifierBodyMass", "HKQuantityTypeIdentifierHeight", "HKQuantityTypeIdentifierStepCount",
  "HKQuantityTypeIdentifierActiveEnergyBurned", "HKCategoryTypeIdentifierSleepAnalysis", "HKWorkoutTypeIdentifier",
  "HKQuantityTypeIdentifierDietaryWater", "HKQuantityTypeIdentifierDietaryEnergyConsumed", "HKQuantityTypeIdentifierDietaryProtein",
] as const;
const HK_WRITE = [
  "HKQuantityTypeIdentifierBodyMass", "HKQuantityTypeIdentifierDietaryWater",
  "HKQuantityTypeIdentifierDietaryEnergyConsumed", "HKQuantityTypeIdentifierDietaryProtein",
] as const;

/* ---------------------------- Android ---------------------------- */
type HC = typeof import("react-native-health-connect");
const hc = (): HC => require("react-native-health-connect") as HC;
const HC_PERMS = [
  { accessType: "read", recordType: "Weight" }, { accessType: "read", recordType: "Height" }, { accessType: "read", recordType: "Steps" },
  { accessType: "read", recordType: "ActiveCaloriesBurned" }, { accessType: "read", recordType: "SleepSession" }, { accessType: "read", recordType: "ExerciseSession" },
  { accessType: "read", recordType: "Hydration" }, { accessType: "read", recordType: "Nutrition" },
  { accessType: "write", recordType: "Weight" }, { accessType: "write", recordType: "Hydration" }, { accessType: "write", recordType: "Nutrition" },
] as const;

export async function healthAvailable(): Promise<{ ok: boolean; reason?: string }> {
  try {
    if (Platform.OS === "ios") return (await hk().isHealthDataAvailableAsync()) ? { ok: true } : { ok: false, reason: "Health data isn't available on this device." };
    if (Platform.OS === "android") {
      const status = await hc().getSdkStatus();
      if (status !== 3) return { ok: false, reason: "Health Connect isn't installed or needs an update (Play Store)." };
      return (await hc().initialize()) ? { ok: true } : { ok: false, reason: "Health Connect couldn't start." };
    }
    return { ok: false, reason: "Not available on this platform." };
  } catch (e) {
    return { ok: false, reason: `Health module not available in this build (${(e as Error).message}). It needs a development or release build, not Expo Go.` };
  }
}

/** Shows the system permission sheet. Returns true if the request completed (iOS never reveals read grants). */
export async function requestHealthAccess(): Promise<boolean> {
  if (Platform.OS === "ios") return hk().requestAuthorization({ toRead: HK_READ, toShare: HK_WRITE });
  if (Platform.OS === "android") {
    const granted = await hc().requestPermission(HC_PERMS as unknown as Parameters<HC["requestPermission"]>[0]);
    return granted.length > 0;
  }
  return false;
}

const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

export async function readHealthSummary(): Promise<HealthSummary> {
  const now = new Date();
  const today0 = startOfToday();
  const lastNight = new Date(today0.getTime() - 6 * 3600_000); // 6 PM yesterday
  const weekAgo = new Date(now.getTime() - 7 * 86400_000);
  if (Platform.OS === "ios") {
    const h = hk();
    const [w] = await h.queryQuantitySamples("HKQuantityTypeIdentifierBodyMass", { limit: 1, ascending: false, unit: "kg" });
    const [ht] = await h.queryQuantitySamples("HKQuantityTypeIdentifierHeight", { limit: 1, ascending: false, unit: "cm" });
    const steps = await h.queryStatisticsForQuantity("HKQuantityTypeIdentifierStepCount", ["cumulativeSum"], { filter: { date: { startDate: today0, endDate: now } }, unit: "count" });
    const active = await h.queryStatisticsForQuantity("HKQuantityTypeIdentifierActiveEnergyBurned", ["cumulativeSum"], { filter: { date: { startDate: today0, endDate: now } }, unit: "kcal" });
    const sleep = await h.queryCategorySamples("HKCategoryTypeIdentifierSleepAnalysis", { limit: 0, filter: { date: { startDate: lastNight, endDate: now } } });
    // values 3,4,5 = asleep core / deep / REM; 1 = asleep unspecified
    const asleepMs = sleep.filter((s) => [1, 3, 4, 5].includes(Number(s.value))).reduce((a, s) => a + (new Date(s.endDate).getTime() - new Date(s.startDate).getTime()), 0);
    const workouts = await h.queryWorkoutSamples({ limit: 0, filter: { date: { startDate: weekAgo, endDate: now } } });
    return {
      latestWeightKg: w ? Math.round(w.quantity * 10) / 10 : null,
      latestWeightAt: w ? new Date(w.startDate).toISOString() : null,
      heightCm: ht ? Math.round(ht.quantity) : null,
      stepsToday: steps.sumQuantity ? Math.round(steps.sumQuantity.quantity) : 0,
      activeKcalToday: active.sumQuantity ? Math.round(active.sumQuantity.quantity) : 0,
      sleepLastNightH: asleepMs ? Math.round((asleepMs / 3600_000) * 10) / 10 : null,
      workouts7d: workouts.length,
    };
  }
  const c = hc();
  const range = (a: Date, b: Date) => ({ operator: "between" as const, startTime: a.toISOString(), endTime: b.toISOString() });
  const weights = await c.readRecords("Weight", { timeRangeFilter: range(new Date(now.getTime() - 90 * 86400_000), now), ascendingOrder: false, pageSize: 1 });
  const heights = await c.readRecords("Height", { timeRangeFilter: range(new Date(now.getTime() - 3650 * 86400_000), now), ascendingOrder: false, pageSize: 1 });
  const steps = await c.aggregateRecord({ recordType: "Steps", timeRangeFilter: range(today0, now) });
  const active = await c.aggregateRecord({ recordType: "ActiveCaloriesBurned", timeRangeFilter: range(today0, now) });
  const sleep = await c.readRecords("SleepSession", { timeRangeFilter: range(lastNight, now) });
  const ex = await c.readRecords("ExerciseSession", { timeRangeFilter: range(weekAgo, now) });
  const w = weights.records[0];
  const sleepMs = sleep.records.reduce((a, s) => a + (new Date(s.endTime).getTime() - new Date(s.startTime).getTime()), 0);
  return {
    latestWeightKg: w ? Math.round(w.weight.inKilograms * 10) / 10 : null,
    latestWeightAt: w ? w.time : null,
    heightCm: heights.records[0] ? Math.round(heights.records[0].height.inMeters * 100) : null,
    stepsToday: steps.COUNT_TOTAL ?? 0,
    activeKcalToday: Math.round(active.ACTIVE_CALORIES_TOTAL?.inKilocalories ?? 0),
    sleepLastNightH: sleepMs ? Math.round((sleepMs / 3600_000) * 10) / 10 : null,
    workouts7d: ex.records.length,
  };
}

/** Import body-weight samples from the last `days` into FitGain, skipping ones already present. */
export async function importHealthWeights(db: FitGainDB, days = 90): Promise<number> {
  const now = new Date();
  const from = new Date(now.getTime() - days * 86400_000);
  let samples: { kg: number; at: Date }[] = [];
  if (Platform.OS === "ios") {
    const rows = await hk().queryQuantitySamples("HKQuantityTypeIdentifierBodyMass", { limit: 0, ascending: true, unit: "kg", filter: { date: { startDate: from, endDate: now } } });
    samples = rows.map((r) => ({ kg: r.quantity, at: new Date(r.startDate) }));
  } else if (Platform.OS === "android") {
    const rows = await hc().readRecords("Weight", { timeRangeFilter: { operator: "between", startTime: from.toISOString(), endTime: now.toISOString() } });
    samples = rows.records.map((r) => ({ kg: r.weight.inKilograms, at: new Date(r.time) }));
  }
  const existing = await db.weights.toArray();
  const seen = new Set(existing.map((w) => `${w.date} ${w.time} ${w.kg}`));
  let added = 0;
  await db.transaction("rw", db.weights, async () => {
    for (const s of samples) {
      const kg = Math.round(s.kg * 10) / 10;
      if (!(kg >= 25 && kg <= 300)) continue;
      const date = localKey(s.at), time = localHM(s.at);
      if (seen.has(`${date} ${time} ${kg}`)) continue;
      seen.add(`${date} ${time} ${kg}`);
      await db.weights.add({ id: uid("w"), date, time, kg, note: `From ${healthPlatformName}` });
      added++;
    }
  });
  return added;
}

/** Write today's FitGain weight (latest), water and eaten energy/protein to the phone's health store. */
export async function writeTodayToHealth(input: { weightKg: number | null; waterMl: number; kcal: number; proteinG: number }) {
  const now = new Date();
  const start = startOfToday();
  if (Platform.OS === "ios") {
    const h = hk();
    if (input.weightKg) await h.saveQuantitySample("HKQuantityTypeIdentifierBodyMass", "kg", input.weightKg, now, now);
    if (input.waterMl > 0) await h.saveQuantitySample("HKQuantityTypeIdentifierDietaryWater", "mL", input.waterMl, start, now);
    if (input.kcal > 0) await h.saveQuantitySample("HKQuantityTypeIdentifierDietaryEnergyConsumed", "kcal", Math.round(input.kcal), start, now);
    if (input.proteinG > 0) await h.saveQuantitySample("HKQuantityTypeIdentifierDietaryProtein", "g", Math.round(input.proteinG), start, now);
    return;
  }
  const c = hc();
  const recs: Parameters<HC["insertRecords"]>[0] = [];
  const meta = { clientRecordId: `fitgain-${localKey(now)}` };
  if (input.weightKg) recs.push({ recordType: "Weight", time: now.toISOString(), weight: { value: input.weightKg, unit: "kilograms" } } as never);
  if (input.waterMl > 0) recs.push({ recordType: "Hydration", startTime: start.toISOString(), endTime: now.toISOString(), volume: { value: input.waterMl, unit: "milliliters" }, metadata: { ...meta, clientRecordId: `${meta.clientRecordId}-water` } } as never);
  if (input.kcal > 0) recs.push({ recordType: "Nutrition", startTime: start.toISOString(), endTime: now.toISOString(), energy: { value: Math.round(input.kcal), unit: "kilocalories" }, protein: { value: Math.round(input.proteinG), unit: "grams" }, metadata: { ...meta, clientRecordId: `${meta.clientRecordId}-food` } } as never);
  if (recs.length) await c.insertRecords(recs);
}

export function openHealthSettings() {
  if (Platform.OS === "android") hc().openHealthConnectSettings();
}
