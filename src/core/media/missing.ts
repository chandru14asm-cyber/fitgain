import { LIBRARY, type LibExercise } from "../library/catalog";
import type { ExerciseMedia, MediaAngle, MediaKind } from "./types";

export interface Slot { kind: MediaKind; angle: MediaAngle }
const BACK_MUSCLES = new Set(["Lats", "Upper back", "Lower back", "Glutes", "Hamstrings", "Calves", "Rear shoulders", "Traps", "Triceps"]);

/** The filmed clips each exercise needs: demo front + side, demo rear where the back of the body works, and a side correct-form and mistake clip. */
export function requiredSlots(ex: LibExercise): Slot[] {
  const s: Slot[] = [{ kind: "demo", angle: "front" }, { kind: "demo", angle: "side" }];
  if ([...ex.primary, ...ex.secondary].some((m) => BACK_MUSCLES.has(m))) s.push({ kind: "demo", angle: "rear" });
  s.push({ kind: "correct", angle: "side" }, { kind: "mistake", angle: "side" });
  return s;
}

export interface MissingRow { exerciseId: string; name: string; category: string; missing: Slot[]; have: number; needed: number }
export interface MissingReport { rows: MissingRow[]; neededClips: number; haveClips: number; missingClips: number; exercisesWithAll: number; exercises: number }

export function missingReport(media: ExerciseMedia[], list: LibExercise[] = LIBRARY): MissingReport {
  const have = new Set(media.filter((m) => m.source === "video").map((m) => `${m.exerciseId}|${m.kind}|${m.angle}`));
  let needed = 0, got = 0, complete = 0;
  const rows = list.map((ex) => {
    const req = requiredSlots(ex);
    const missing = req.filter((s) => !have.has(`${ex.id}|${s.kind}|${s.angle}`));
    needed += req.length; got += req.length - missing.length;
    if (!missing.length) complete++;
    return { exerciseId: ex.id, name: ex.name, category: ex.category, missing, have: req.length - missing.length, needed: req.length };
  });
  return { rows, neededClips: needed, haveClips: got, missingClips: needed - got, exercisesWithAll: complete, exercises: list.length };
}

export const slotLabel = (s: Slot) => `${s.kind === "demo" ? "" : s.kind === "correct" ? "correct form, " : "common mistake, "}${s.angle} view`;

/** Plain-text list for sharing with whoever films or licenses the clips. */
export function missingText(r: MissingReport): string {
  const lines = [`FitGain missing filmed clips: ${r.missingClips} of ${r.neededClips} (${r.exercisesWithAll}/${r.exercises} exercises complete)`, "Built-in animated diagrams (side view) cover the app until these exist.", ""];
  for (const row of r.rows) if (row.missing.length) lines.push(`${row.name} [${row.exerciseId}]: ${row.missing.map(slotLabel).join("; ")}`);
  return lines.join("\n");
}
