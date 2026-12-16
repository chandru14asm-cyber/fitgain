import type { FitGainDB } from "../db";
import type { Equipment, EquipmentType, ExerciseAsset } from "../types";
import { ExerciseAsset as AssetSchema } from "../types";
import { LIBRARY, LIB_BY_ID, type Difficulty, type LibCategory, type LibExercise, type LibLocation, type LibObjective } from "./catalog";
import { locationsOf, objectivesOf } from "./meta";
import { POSES, exerciseSvg } from "./poses";

/* ---------------- Search and filters ---------------- */

export interface LibFilter {
  query?: string;
  category?: LibCategory | "all";
  difficulty?: Difficulty | "all";
  muscle?: string | "all";
  /** only exercises doable with your active home equipment */
  availableOnly?: boolean;
  gear?: Equipment[];
  /** training place is a gym (personalization): machines and racks are available */
  gymAccess?: boolean;
  location?: LibLocation | "all";
  objective?: LibObjective | "all";
  /** only exercises that need this equipment type (e.g. "kettlebell"); "bodyweight" = none needed */
  equipment?: EquipmentType | "all";
  favouritesOnly?: boolean;
  downloadedOnly?: boolean;
  assets?: Map<string, ExerciseAsset>;
}

/** Gym machines and racks ("other") count as available when training at a gym or when you added such an item. */
export function missingEquipment(ex: Pick<LibExercise, "equipment">, gear: Equipment[], gymAccess = false): EquipmentType[] {
  const have = new Set(gear.filter((g) => g.active).map((g) => g.type));
  return ex.equipment.filter((t) => !have.has(t) && !(t === "other" && gymAccess));
}

export function allMuscles(list: LibExercise[] = LIBRARY): string[] {
  return [...new Set(list.flatMap((e) => e.primary))].sort();
}

export function filterLibrary(f: LibFilter, list: LibExercise[] = LIBRARY): LibExercise[] {
  const q = (f.query ?? "").trim().toLowerCase();
  return list.filter((e) => {
    if (f.category && f.category !== "all" && e.category !== f.category) return false;
    if (f.difficulty && f.difficulty !== "all" && e.difficulty !== f.difficulty) return false;
    if (f.muscle && f.muscle !== "all" && !e.primary.includes(f.muscle) && !e.secondary.includes(f.muscle)) return false;
    if (f.location && f.location !== "all" && !locationsOf(e).includes(f.location)) return false;
    if (f.objective && f.objective !== "all" && !objectivesOf(e).includes(f.objective)) return false;
    if (f.equipment && f.equipment !== "all" && !(f.equipment === "bodyweight" ? e.equipment.length === 0 : e.equipment.includes(f.equipment))) return false;
    if (f.availableOnly && missingEquipment(e, f.gear ?? [], f.gymAccess).length) return false;
    if (f.favouritesOnly && !f.assets?.get(e.id)?.favourite) return false;
    if (f.downloadedOnly && !f.assets?.get(e.id)?.downloaded) return false;
    if (q) {
      const hay = [e.name, e.nameTa ?? "", e.category, ...e.primary, ...e.secondary, ...e.equipment].join(" ").toLowerCase();
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

/** Alternatives to show when equipment is missing: same primary muscle, doable with what you own. */
export function equipmentAlternatives(ex: LibExercise, gear: Equipment[], gymAccess = false): LibExercise[] {
  return LIBRARY.filter((o) => o.id !== ex.id && o.category !== "stretching" && o.category !== "cooldown"
    && o.primary.some((m) => ex.primary.includes(m)) && missingEquipment(o, gear, gymAccess).length === 0).slice(0, 4);
}

/* ---------------- Favourites and offline downloads ---------------- */

export async function toggleFavourite(db: FitGainDB, id: string): Promise<boolean> {
  if (!LIB_BY_ID.has(id)) throw new Error("Unknown exercise");
  return db.transaction(async () => {
    const cur = await db.exerciseAssets.get(id);
    const next = AssetSchema.parse({ ...(cur ?? { id }), id, favourite: !(cur?.favourite ?? false), updatedAt: Date.now() });
    await db.exerciseAssets.put(next);
    return next.favourite;
  });
}

/** Storage for downloaded files. Injected so the core stays platform-free (see src/services/libraryFiles.ts). */
export interface AssetIO {
  /** Writes the file and returns its size in bytes. */
  write(name: string, text: string): Promise<number>;
  remove(name: string): Promise<void>;
  exists(name: string): Promise<boolean>;
}
export const assetFileName = (id: string) => `${id}.svg`;

export function illustrationSvg(ex: LibExercise): string {
  return exerciseSvg(POSES[ex.poses[0]], POSES[ex.poses[1]], ex.prop, ex.name);
}

export interface DownloadProgress { done: number; total: number; current: string }
export interface DownloadResult { downloaded: string[]; failed: { id: string; error: string }[]; cancelled: boolean }

/**
 * Saves the illustration of each exercise on this phone, one at a time, so progress is real and a
 * failure on one exercise (e.g. storage full) never loses the others. Already downloaded ones are skipped.
 */
export async function downloadExercises(db: FitGainDB, ids: string[], io: AssetIO, onProgress?: (p: DownloadProgress) => void, signal?: { cancelled: boolean }): Promise<DownloadResult> {
  const res: DownloadResult = { downloaded: [], failed: [], cancelled: false };
  const todo = ids.filter((id) => LIB_BY_ID.has(id));
  let done = 0;
  for (const id of todo) {
    if (signal?.cancelled) { res.cancelled = true; break; }
    const ex = LIB_BY_ID.get(id)!;
    onProgress?.({ done, total: todo.length, current: ex.name });
    const cur = await db.exerciseAssets.get(id);
    try {
      if (!(cur?.downloaded && (await io.exists(assetFileName(id))))) {
        const bytes = await io.write(assetFileName(id), illustrationSvg(ex));
        await db.exerciseAssets.put(AssetSchema.parse({ ...(cur ?? { id }), id, downloaded: true, downloadedAt: Date.now(), sizeBytes: bytes, updatedAt: Date.now() }));
      }
      res.downloaded.push(id);
    } catch (e) {
      res.failed.push({ id, error: e instanceof Error ? e.message : String(e) });
    }
    done += 1;
    onProgress?.({ done, total: todo.length, current: ex.name });
  }
  return res;
}

/** Deletes downloaded files (favourites are kept). */
export async function deleteDownloads(db: FitGainDB, ids: string[], io: AssetIO): Promise<number> {
  let n = 0;
  for (const id of ids) {
    const cur = await db.exerciseAssets.get(id);
    if (!cur?.downloaded) continue;
    await io.remove(assetFileName(id));
    await db.exerciseAssets.put({ ...cur, downloaded: false, downloadedAt: null, sizeBytes: 0, updatedAt: Date.now() });
    n += 1;
  }
  return n;
}

/**
 * After a backup restore (or if files were cleared by the system) the flags can disagree with the disk.
 * Marks as not downloaded anything whose file is gone. Returns how many were corrected.
 */
export async function reconcileDownloads(db: FitGainDB, io: AssetIO): Promise<number> {
  let fixed = 0;
  for (const a of await db.exerciseAssets.toArray()) {
    if (a.downloaded && !(await io.exists(assetFileName(a.id)))) {
      await db.exerciseAssets.put({ ...a, downloaded: false, downloadedAt: null, sizeBytes: 0, updatedAt: Date.now() });
      fixed += 1;
    }
  }
  return fixed;
}

export function storageSummary(assets: ExerciseAsset[]) {
  const d = assets.filter((a) => a.downloaded);
  return { count: d.length, bytes: d.reduce((s, a) => s + a.sizeBytes, 0), total: LIBRARY.length };
}
export const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
