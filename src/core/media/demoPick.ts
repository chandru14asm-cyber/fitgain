import type { LibExercise } from "../library/catalog";
import type { ExerciseMedia, MediaAngle, MediaKind, MediaQuality } from "./types";

export type DemoChoice =
  | { type: "video"; media: ExerciseMedia; uri: string; offline: boolean }
  | { type: "animation"; variant: "demo" | "mistake" }
  | { type: "none"; reason: string };

const ANGLE_LABEL: Record<MediaAngle, string> = { front: "Front", side: "Side", rear: "Rear" };
export const angleLabel = (a: MediaAngle) => ANGLE_LABEL[a];

/** Local file first (works offline), then the remote URL. Local paths may or may not carry the file:// prefix. */
export function videoUri(m: ExerciseMedia): { uri: string; offline: boolean } | null {
  if (m.localPath) return { uri: m.localPath.startsWith("/") ? `file://${m.localPath}` : m.localPath, offline: true };
  if (m.url) return { uri: m.url, offline: false };
  return null;
}

/**
 * What to show for an exercise, kind and angle: a filmed clip when one is on this phone's list
 * (downloaded copy, then preferred quality), otherwise the built-in animation (side view only),
 * otherwise an honest "no video yet" reason. Never substitutes another angle silently.
 */
export function pickDemo(ex: LibExercise, media: ExerciseMedia[], kind: MediaKind, angle: MediaAngle, quality: MediaQuality = "standard", threeD = false): DemoChoice {
  const clips = media.filter((m) => m.exerciseId === ex.id && m.source === "video" && m.kind === kind && m.angle === angle && videoUri(m));
  if (clips.length) {
    const rank = (m: ExerciseMedia) => (m.localPath ? 0 : 10) + (m.quality === quality ? 0 : 1);
    const best = [...clips].sort((a, b) => rank(a) - rank(b))[0];
    const v = videoUri(best)!;
    return { type: "video", media: best, ...v };
  }
  if (angle === "side" || threeD) {
    if (kind === "mistake") return ex.mistakePoses ? { type: "animation", variant: "mistake" } : { type: "none", reason: "No common-mistake demonstration is available for this exercise yet." };
    return { type: "animation", variant: "demo" };
  }
  return { type: "none", reason: `${angleLabel(angle)} view: no video has been added for this exercise yet. The animated diagram is available in the side view.` };
}

/** Angles to offer in the selector: every angle is listed, with whether it has something to show. */
export function angleOptions(ex: LibExercise, media: ExerciseMedia[], kind: MediaKind, threeD = false): { angle: MediaAngle; available: boolean }[] {
  return (["front", "side", "rear"] as MediaAngle[]).map((angle) => ({ angle, available: pickDemo(ex, media, kind, angle, "standard", threeD).type !== "none" }));
}
