import type { LibExercise } from "../library/catalog";

/**
 * Muscle map model: original simplified front and back body regions (no
 * borrowed anatomy artwork). Every muscle name used by the library or the
 * workout plan maps to one or more regions. Primary muscles are drawn green,
 * secondary orange, everything else neutral grey. Educational only.
 */
export const REGIONS = [
  "delt_front", "delt_side", "chest", "biceps", "forearm_f", "abs", "obliques", "hip_flexors", "quads", "adductors", "calf_f",
  "traps", "delt_rear", "lats", "mid_back", "triceps", "forearm_b", "lower_back", "glutes", "hamstrings", "calves",
] as const;
export type Region = (typeof REGIONS)[number];
export type MapView = "front" | "back";

export const REGION_VIEW: Record<Region, MapView> = {
  delt_front: "front", delt_side: "front", chest: "front", biceps: "front", forearm_f: "front", abs: "front", obliques: "front", hip_flexors: "front", quads: "front", adductors: "front", calf_f: "front",
  traps: "back", delt_rear: "back", lats: "back", mid_back: "back", triceps: "back", forearm_b: "back", lower_back: "back", glutes: "back", hamstrings: "back", calves: "back",
};
/** The side delt is visible from both views. */
export const VIEWS_OF = (r: Region): MapView[] => (r === "delt_side" ? ["front", "back"] : [REGION_VIEW[r]]);

export const REGION_LABEL: Record<Region, string> = {
  delt_front: "Front shoulders", delt_side: "Side shoulders", chest: "Chest", biceps: "Biceps", forearm_f: "Forearms", abs: "Abs", obliques: "Obliques", hip_flexors: "Hip flexors", quads: "Quadriceps", adductors: "Inner thighs", calf_f: "Lower legs",
  traps: "Upper back and traps", delt_rear: "Rear shoulders", lats: "Lats", mid_back: "Mid back", triceps: "Triceps", forearm_b: "Forearms", lower_back: "Lower back", glutes: "Glutes", hamstrings: "Hamstrings", calves: "Calves",
};

const ALL = [...REGIONS] as Region[];
/** Every muscle name used in the library and the seeded workout plan. An empty list means the name is not a skeletal muscle shown on the map. */
export const MUSCLE_REGIONS: Record<string, Region[]> = {
  Adductors: ["adductors"], Ankles: ["calves", "calf_f"], Biceps: ["biceps"], Calves: ["calves", "calf_f"], Chest: ["chest"], "Upper chest": ["chest"],
  Core: ["abs", "obliques"], Obliques: ["obliques"], Forearms: ["forearm_f", "forearm_b"], "Front shoulders": ["delt_front"], "Side shoulders": ["delt_side"], "Rear shoulders": ["delt_rear"],
  Shoulders: ["delt_front", "delt_side", "delt_rear"], Glutes: ["glutes"], Hamstrings: ["hamstrings"], "Hip flexors": ["hip_flexors"], Hips: ["hip_flexors", "glutes", "adductors"],
  Lats: ["lats"], Legs: ["quads", "hamstrings", "calves", "calf_f", "glutes"], "Lower back": ["lower_back"], Quadriceps: ["quads"], Spine: ["lower_back", "mid_back"],
  Triceps: ["triceps"], "Upper back": ["mid_back", "traps"], "Upper traps": ["traps"],
  Brachialis: ["biceps"], Back: ["lats", "mid_back", "traps", "lower_back"],
  Diaphragm: [], Heart: [], Lungs: [], "Whole body": ALL,
};

export const regionsOf = (muscle: string): Region[] | undefined => MUSCLE_REGIONS[muscle];
/** Names with no mapping (should always be empty; tested). */
export const unmappedMuscles = (names: string[]): string[] => [...new Set(names)].filter((m) => !(m in MUSCLE_REGIONS));

export type Level = "primary" | "secondary";
/** Region -> level. A region that is both primary and secondary shows as primary. */
export function highlightFor(ex: Pick<LibExercise, "primary" | "secondary">): Map<Region, Level> {
  const out = new Map<Region, Level>();
  for (const m of ex.secondary) for (const r of regionsOf(m) ?? []) out.set(r, "secondary");
  for (const m of ex.primary) for (const r of regionsOf(m) ?? []) out.set(r, "primary");
  return out;
}

/** True when the exercise has no muscle to show (e.g. breathing). */
export const hasNoMap = (ex: Pick<LibExercise, "primary" | "secondary">) => highlightFor(ex).size === 0;

export const MAP_COLORS = {
  light: { primary: "#16A34A", secondary: "#EA580C", neutral: "#C9D1CE", body: "#E8ECEA", line: "#8A958F" },
  dark: { primary: "#22C55E", secondary: "#FB923C", neutral: "#3A4540", body: "#18201D", line: "#76827C" },
} as const;

/** Simple shapes for the left half of each region (mirrored to the right), in a 100 x 210 box. */
export interface Blob { cx: number; cy: number; rx: number; ry: number; mirror?: boolean }
export const REGION_SHAPES: Record<Region, Blob[]> = {
  delt_front: [{ cx: 27, cy: 36, rx: 6.5, ry: 6.5, mirror: true }],
  delt_side: [{ cx: 20.5, cy: 41, rx: 4.2, ry: 7, mirror: true }],
  chest: [{ cx: 40, cy: 45, rx: 10, ry: 8, mirror: true }],
  biceps: [{ cx: 19, cy: 57, rx: 4.5, ry: 11, mirror: true }],
  forearm_f: [{ cx: 15, cy: 81, rx: 4, ry: 12, mirror: true }],
  abs: [{ cx: 50, cy: 71, rx: 8, ry: 16 }],
  obliques: [{ cx: 36, cy: 72, rx: 4.5, ry: 13, mirror: true }],
  hip_flexors: [{ cx: 42, cy: 96, rx: 6, ry: 5, mirror: true }],
  quads: [{ cx: 40, cy: 126, rx: 8, ry: 22, mirror: true }],
  adductors: [{ cx: 47, cy: 118, rx: 3, ry: 14, mirror: true }],
  calf_f: [{ cx: 39, cy: 170, rx: 5.5, ry: 18, mirror: true }],
  traps: [{ cx: 50, cy: 34, rx: 14, ry: 6 }],
  delt_rear: [{ cx: 27, cy: 37, rx: 6.5, ry: 6, mirror: true }],
  lats: [{ cx: 37, cy: 60, rx: 7, ry: 14, mirror: true }],
  mid_back: [{ cx: 50, cy: 50, rx: 8, ry: 9 }],
  triceps: [{ cx: 19, cy: 57, rx: 4.5, ry: 11, mirror: true }],
  forearm_b: [{ cx: 15, cy: 81, rx: 4, ry: 12, mirror: true }],
  lower_back: [{ cx: 50, cy: 83, rx: 8, ry: 8 }],
  glutes: [{ cx: 41, cy: 102, rx: 8.5, ry: 8, mirror: true }],
  hamstrings: [{ cx: 40, cy: 128, rx: 8, ry: 20, mirror: true }],
  calves: [{ cx: 39, cy: 170, rx: 5.5, ry: 18, mirror: true }],
};
/** The grey body outline pieces (rounded boxes) so the figure reads as a person. */
export const BODY_PARTS = {
  head: { cx: 50, cy: 13, r: 9 },
  neck: { x: 45, y: 20, w: 10, h: 9 },
  torso: { x: 28, y: 28, w: 44, h: 76, r: 14 },
  arm: { x: 10, y: 33, w: 14, h: 64, r: 7, mirrorX: 76 },
  leg: { x: 30, y: 102, w: 19, h: 98, r: 9, mirrorX: 51 },
} as const;

/** Groups for the library filter. */
export const MUSCLE_GROUPS = ["Chest", "Back", "Shoulders", "Arms", "Core", "Legs", "Glutes", "Whole body"] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];
const GROUP_OF: Record<Region, MuscleGroup> = {
  delt_front: "Shoulders", delt_side: "Shoulders", delt_rear: "Shoulders", chest: "Chest", biceps: "Arms", triceps: "Arms", forearm_f: "Arms", forearm_b: "Arms",
  abs: "Core", obliques: "Core", hip_flexors: "Legs", quads: "Legs", adductors: "Legs", calf_f: "Legs", calves: "Legs", hamstrings: "Legs",
  traps: "Back", lats: "Back", mid_back: "Back", lower_back: "Back", glutes: "Glutes",
};
export function groupsOf(ex: Pick<LibExercise, "primary">): MuscleGroup[] {
  if (ex.primary.includes("Whole body")) return ["Whole body"];
  return [...new Set(ex.primary.flatMap((m) => regionsOf(m) ?? []).map((r) => GROUP_OF[r]))];
}
