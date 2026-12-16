import { POSES, type Pose, type Pt, type PoseName } from "../library/poses";
import type { LibExercise } from "../library/catalog";
import { tempoOf } from "../library/meta";

/**
 * Animation engine for FitGain's own diagrams. Pure functions: a timeline built from a pose pair
 * (start -> movement -> end -> return), poses interpolated at any moment, phase labels, speed and seek.
 * This is an animated diagram, not filmed video.
 */
export const SPEEDS = [0.5, 0.75, 1, 1.5] as const;
export type Speed = (typeof SPEEDS)[number];

export type PhaseKey = "start" | "move" | "end" | "return";
export const PHASE_LABEL: Record<PhaseKey, string> = {
  start: "Starting position", move: "Movement", end: "Ending position", return: "Returning",
};

export interface Tempo { down: number; pause: number; up: number; startHold: number }
export const DEFAULT_TEMPO: Tempo = { down: 2, pause: 1, up: 1.5, startHold: 0.8 };
const clampSec = (n: number) => Math.min(8, Math.max(0.4, n));

/** Reads seconds from text such as "2 s down, 1 s pause, 1 s up" or "3 s lowering, 2-3 s lifting". Unreadable text gives the defaults. */
export function parseTempo(text?: string): Tempo {
  if (!text) return { ...DEFAULT_TEMPO };
  const nums = [...text.matchAll(/(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*(?:s|sec|seconds?)\b/gi)]
    .map((m) => (m[2] ? (Number(m[1]) + Number(m[2])) / 2 : Number(m[1])));
  if (nums.length >= 3) return { ...DEFAULT_TEMPO, down: clampSec(nums[0]), pause: clampSec(nums[1]), up: clampSec(nums[2]) };
  if (nums.length === 2) return { ...DEFAULT_TEMPO, down: clampSec(nums[0]), up: clampSec(nums[1]) };
  if (nums.length === 1) return { ...DEFAULT_TEMPO, down: clampSec(nums[0]), up: clampSec(nums[0]) };
  return { ...DEFAULT_TEMPO };
}

export interface Segment { key: PhaseKey; from: number; to: number; /** seconds at normal speed */ start: number; end: number }
export interface Timeline { start: Pose; end: Pose; segments: Segment[]; duration: number }

export function buildTimeline(start: Pose, end: Pose, tempo: Tempo = DEFAULT_TEMPO): Timeline {
  const spec: [PhaseKey, number, number, number][] = [
    ["start", 0, 0, tempo.startHold],
    ["move", 0, 1, tempo.down],
    ["end", 1, 1, Math.max(0.4, tempo.pause)],
    ["return", 1, 0, tempo.up],
  ];
  let t = 0;
  const segments = spec.map(([key, from, to, len]) => { const s: Segment = { key, from, to, start: t, end: t + len }; t += len; return s; });
  return { start, end, segments, duration: t };
}

export function timelineFor(ex: LibExercise, which: "demo" | "mistake" = "demo"): Timeline | null {
  const names: [PoseName, PoseName] | undefined = which === "mistake" ? ex.mistakePoses : ex.poses;
  if (!names) return null;
  return buildTimeline(POSES[names[0]], POSES[names[1]], parseTempo(tempoOf(ex)));
}

const ease = (x: number) => x * x * (3 - 2 * x);
const lerpPt = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const KEYS = ["head", "neck", "hip", "elbow", "hand", "knee", "ankle"] as const;
const OPT = ["knee2", "ankle2", "elbow2", "hand2", "mid"] as const;

/** k = 0 is pose a, k = 1 is pose b. A joint only one pose has switches at the half way point. */
export function lerpPose(a: Pose, b: Pose, k: number): Pose {
  const out = {} as Pose;
  for (const key of KEYS) out[key] = lerpPt(a[key], b[key], k);
  for (const key of OPT) {
    const pa = a[key], pb = b[key];
    if (pa && pb) out[key] = lerpPt(pa, pb, k);
    else if (pa && k < 0.5) out[key] = pa;
    else if (pb && k >= 0.5) out[key] = pb;
  }
  return out;
}

export interface Frame { pose: Pose; phase: PhaseKey; label: string; /** 0..1 along the whole cycle */ progress: number }

/** Pose at a position (0..1) of the whole cycle: this is also what the seek bar sets. */
export function frameAt(tl: Timeline, progress: number): Frame {
  const p = Math.min(1, Math.max(0, progress));
  const sec = Math.min(p * tl.duration, tl.duration - 1e-6);
  const seg = tl.segments.find((s) => sec >= s.start && sec < s.end) ?? tl.segments[tl.segments.length - 1];
  const local = (sec - seg.start) / (seg.end - seg.start);
  const k = seg.from + (seg.to - seg.from) * ease(local);
  return { pose: lerpPose(tl.start, tl.end, k), phase: seg.key, label: PHASE_LABEL[seg.key], progress: p };
}

/** Moves the position forward by dtMs of wall time at the chosen speed; loops. */
export function advance(tl: Timeline, progress: number, dtMs: number, speed: number): number {
  const next = progress + (dtMs / 1000) * speed / tl.duration;
  return next - Math.floor(next);
}

export const cycleSeconds = (tl: Timeline, speed: number) => tl.duration / speed;
