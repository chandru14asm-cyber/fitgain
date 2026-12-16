import type { FitGainDB } from "./db";
import type { Equipment, EquipmentType, Exercise, WorkoutPlanDay } from "./types";
import { Equipment as EquipmentSchema } from "./types";
import { uid } from "./time";

export const EQUIPMENT_LABEL: Record<EquipmentType, string> = {
  bodyweight: "Bodyweight", dumbbell: "Dumbbell", kettlebell: "Kettlebell", band: "Resistance band", barbell: "Barbell",
  bench: "Bench", pullup_bar: "Pull-up bar", mat: "Mat", other: "Other",
};

export function defaultEquipment(now = Date.now()): Equipment[] {
  return [
    { id: "eq_bodyweight", name: "Bodyweight", type: "bodyweight", weightKg: null, quantity: 1, resistance: "", purchaseDate: null, costInr: null, active: true, createdAt: now },
    { id: "eq_db5", name: "5 kg dumbbells", type: "dumbbell", weightKg: 5, quantity: 2, resistance: "", purchaseDate: null, costInr: null, active: true, createdAt: now },
  ];
}

/** Adds the starting equipment (two 5 kg dumbbells + bodyweight) once. Never overwrites your list. */
export async function ensureEquipment(db: FitGainDB, starter: "original" | "neutral" = "original") {
  if ((await db.meta.get("equipmentSeeded")) || (await db.equipment.count()) > 0) return;
  const list = defaultEquipment();
  await db.transaction(async () => {
    // a new user starts with bodyweight only; their own equipment comes from onboarding
    await db.equipment.bulkPut(starter === "original" ? list : list.filter((e) => e.type === "bodyweight"));
    await db.meta.put({ key: "equipmentSeeded", value: true });
  });
}

export async function saveEquipment(db: FitGainDB, input: Omit<Equipment, "id" | "createdAt" | "active"> & { id?: string; active?: boolean }) {
  const all = await db.equipment.toArray();
  const prev = input.id ? all.find((e) => e.id === input.id) : undefined;
  if (input.type === "bodyweight" && all.some((e) => e.type === "bodyweight" && e.id !== input.id)) throw new Error("Bodyweight is already on your list");
  const dup = all.find((e) => e.id !== input.id && e.type === input.type && (e.weightKg ?? null) === (input.weightKg ?? null) && e.resistance.trim().toLowerCase() === (input.resistance ?? "").trim().toLowerCase());
  if (dup) throw new Error(`You already have "${dup.name}". Change its quantity instead.`);
  const rec = EquipmentSchema.parse({ ...prev, ...input, id: input.id ?? uid("eq"), active: input.active ?? prev?.active ?? true, createdAt: prev?.createdAt ?? Date.now() });
  await db.equipment.put(rec);
  return rec;
}

export async function deleteEquipment(db: FitGainDB, id: string) {
  await db.equipment.delete(id);
}

/* ---------------- What each exercise needs ---------------- */

export interface Need { type: EquipmentType; count: number; label: string; /** for type "other": names that count, e.g. machine or rack */ match?: RegExp }

/** Gym access (training place set to gym) makes machines and racks available. */
export interface Access { gymAccess?: boolean }

/**
 * Reads the exercise's equipment text. Household items (chair, towel, door,
 * mat, wall, bed, table, shoes) are assumed available and never block an exercise.
 */
export function exerciseNeeds(ex: Pick<Exercise, "equipment" | "usesDumbbells">): Need[] {
  const t = ex.equipment.toLowerCase();
  if (/optional/.test(t) && !ex.usesDumbbells) return [];
  const out: Need[] = [];
  if (/dumbbell/.test(t) || ex.usesDumbbells) {
    const n = /\bone\b[^,;]*dumbbell/.test(t) ? 1 : /\btwo\b|dumbbells/.test(t) ? 2 : 1;
    out.push({ type: "dumbbell", count: n, label: n > 1 ? `${n} dumbbells` : "dumbbell" });
  }
  if (/kettlebell/.test(t)) out.push({ type: "kettlebell", count: 1, label: "kettlebell" });
  if (/\bband\b/.test(t)) out.push({ type: "band", count: 1, label: "resistance band" });
  if (/barbell/.test(t)) out.push({ type: "barbell", count: 1, label: "barbell" });
  if (/\bbench\b/.test(t)) out.push({ type: "bench", count: 1, label: "bench" });
  if (/pull-?up bar/.test(t)) out.push({ type: "pullup_bar", count: 1, label: "pull-up bar" });
  if (/^gym |\bmachine\b|\bcable\b/.test(t)) out.push({ type: "other", count: 1, label: "gym machine", match: /machine|cable|gym|treadmill|bike|cycle/ });
  if (/\brack\b/.test(t)) out.push({ type: "other", count: 1, label: "squat rack", match: /rack|cage|power|gym/ });
  return out;
}

export function missingFor(ex: Pick<Exercise, "equipment" | "usesDumbbells">, gear: Equipment[], access: Access = {}): Need[] {
  const have = new Map<EquipmentType, number>();
  for (const g of gear) if (g.active) have.set(g.type, (have.get(g.type) ?? 0) + g.quantity);
  const others = gear.filter((g) => g.active && g.type === "other").map((g) => g.name.toLowerCase());
  return exerciseNeeds(ex).filter((n) => {
    if (n.match) return !access.gymAccess && !others.some((x) => n.match!.test(x));
    return (have.get(n.type) ?? 0) < n.count;
  });
}

export interface Eligibility {
  doable: Exercise[];
  blocked: { exercise: Exercise; missing: Need[]; alternatives: Exercise[] }[];
}

export function eligibility(exercises: Exercise[], gear: Equipment[], access: Access = {}): Eligibility {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const ok = (e: Exercise) => missingFor(e, gear, access).length === 0;
  const doable: Exercise[] = [];
  const blocked: Eligibility["blocked"] = [];
  for (const e of exercises) {
    const missing = missingFor(e, gear, access);
    if (!missing.length) { doable.push(e); continue; }
    const alternatives = e.alternatives.map((id) => byId.get(id)).filter((x): x is Exercise => !!x && ok(x));
    blocked.push({ exercise: e, missing, alternatives });
  }
  return { doable, blocked };
}

/** Exercises in the weekly plan you can't do with the active equipment. Suggestions only; the plan is never changed. */
export function planGaps(plan: WorkoutPlanDay[], exercises: Exercise[], gear: Equipment[], access: Access = {}) {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const elig = eligibility(exercises, gear, access);
  const blocked = new Map(elig.blocked.map((b) => [b.exercise.id, b]));
  const out: { weekday: number; exercise: Exercise; missing: Need[]; alternatives: Exercise[] }[] = [];
  for (const d of plan) for (const pe of [...d.warmup, ...d.main, ...d.cooldown]) {
    const b = blocked.get(pe.exerciseId);
    if (b && byId.has(pe.exerciseId)) out.push({ weekday: d.weekday, ...b });
  }
  return out;
}

export function describeGear(g: Equipment) {
  if (g.type === "bodyweight") return "Bodyweight";
  const w = g.weightKg ? `${g.weightKg} kg ` : "";
  const r = g.resistance ? ` (${g.resistance})` : "";
  return `${g.quantity > 1 ? `${g.quantity} × ` : ""}${w}${EQUIPMENT_LABEL[g.type].toLowerCase()}${r}`;
}
