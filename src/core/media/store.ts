import type { FitGainDB } from "../db";
import { ExerciseMedia, MEDIA_SETTINGS_KEY, MediaSettings, type MediaAngle, type MediaKind } from "./types";

export async function getMediaSettings(db: FitGainDB): Promise<MediaSettings> {
  const row = await db.meta.get(MEDIA_SETTINGS_KEY);
  const r = MediaSettings.safeParse(row?.value ?? {});
  return r.success ? r.data : MediaSettings.parse({});
}

export async function saveMediaSettings(db: FitGainDB, patch: Partial<MediaSettings>): Promise<MediaSettings> {
  const next = MediaSettings.parse({ ...(await getMediaSettings(db)), ...patch });
  await db.meta.put({ key: MEDIA_SETTINGS_KEY, value: next });
  return next;
}

/** All media records for one exercise. */
export async function mediaFor(db: FitGainDB, exerciseId: string): Promise<ExerciseMedia[]> {
  return db.exerciseMedia.where("exerciseId").equals(exerciseId).toArray();
}

/** Angles that have something to show: the built-in animation always covers "side" for kind demo/correct. */
export function availableAngles(media: ExerciseMedia[], kind: MediaKind, hasAnimation: boolean): MediaAngle[] {
  const set = new Set<MediaAngle>(media.filter((m) => m.kind === kind && m.source === "video").map((m) => m.angle));
  if (hasAnimation && (kind === "demo" || kind === "correct")) set.add("side");
  return (["front", "side", "rear"] as MediaAngle[]).filter((a) => set.has(a));
}
