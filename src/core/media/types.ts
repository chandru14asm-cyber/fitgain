import { z } from "zod";

/**
 * Visual workout trainer: shared media contract (split threads build on this).
 * Add fields only as optional; never rename or remove one.
 *
 * Content sources:
 * - "animation": FitGain's own original animated diagram, generated on the phone
 *   from the pose data in src/core/library/poses.ts. No file, no licence issue.
 *   Only the side view exists. It is a diagram, not a filmed video, and the UI
 *   must say so.
 * - "video": a filmed clip added later through a media manifest (imported file or
 *   a URL the person enters). Must carry licence information. None are bundled:
 *   the app ships with zero videos, so missing filmed videos are listed honestly.
 */

export const MEDIA_ANGLES = ["front", "side", "rear"] as const;
export type MediaAngle = (typeof MEDIA_ANGLES)[number];

/** demo: the normal demonstration; correct / mistake: form guidance pair. */
export const MEDIA_KINDS = ["demo", "correct", "mistake"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const MEDIA_QUALITIES = ["low", "standard", "high"] as const;
export type MediaQuality = (typeof MEDIA_QUALITIES)[number];

export const MediaLicense = z.object({
  /** e.g. "Original FitGain animation", "CC BY 4.0", "Licensed from <vendor>" */
  license: z.string().min(1).max(120),
  author: z.string().max(120).default(""),
  sourceUrl: z.string().max(500).default(""),
  /** the person confirmed they have the right to use this clip */
  confirmedByUser: z.boolean().default(false),
});
export type MediaLicense = z.infer<typeof MediaLicense>;

export const ExerciseMedia = z.object({
  /** unique per exercise + kind + angle + quality, e.g. "lib_goblet_squat:demo:side:standard" */
  id: z.string().min(1),
  /** library exercise id (src/core/library/catalog.ts) */
  exerciseId: z.string().min(1),
  source: z.enum(["animation", "video"]),
  kind: z.enum(MEDIA_KINDS).default("demo"),
  angle: z.enum(MEDIA_ANGLES).default("side"),
  quality: z.enum(MEDIA_QUALITIES).default("standard"),
  /** remote https URL (video only). Adaptive streams (.m3u8) allowed for streaming; downloads need a file URL. */
  url: z.string().max(1000).default(""),
  /** file on this phone once downloaded (video only) */
  localPath: z.string().max(1000).nullable().default(null),
  thumbnailUrl: z.string().max(1000).default(""),
  durationSec: z.number().min(0).max(3600).nullable().default(null),
  /** size reported by the manifest, then the real size after download */
  bytes: z.number().int().min(0).default(0),
  downloadedAt: z.number().nullable().default(null),
  license: MediaLicense,
  /** raises when the content changes; a higher version replaces the old record and drops its download */
  contentVersion: z.number().int().min(1).default(1),
  /** manifest the record came from, so it can be removed together */
  manifestId: z.string().max(120).default(""),
  addedAt: z.number(),
});
export type ExerciseMedia = z.infer<typeof ExerciseMedia>;

export const mediaId = (exerciseId: string, kind: MediaKind, angle: MediaAngle, quality: MediaQuality) => `${exerciseId}:${kind}:${angle}:${quality}`;

/** Per-profile settings, stored in meta "mediaSettings". */
export const MediaSettings = z.object({
  autoplay: z.boolean().default(true),
  /** video sound (filmed clips only; animations are silent) */
  videoMuted: z.boolean().default(true),
  defaultSpeed: z.union([z.literal(0.5), z.literal(0.75), z.literal(1), z.literal(1.5)]).default(1),
  preferredAngle: z.enum(MEDIA_ANGLES).default("side"),
  downloadQuality: z.enum(MEDIA_QUALITIES).default("standard"),
  wifiOnly: z.boolean().default(true),
  /** show FitGain's 3D muscle figure (all angles); off = the flat line diagram (side view) */
  figure3d: z.boolean().default(true),
  voice: z.object({
    enabled: z.boolean().default(false),
    /** independent of videoMuted */
    muted: z.boolean().default(false),
    lang: z.enum(["en", "ta"]).default("en"),
    countdown: z.boolean().default(true),
    tempo: z.boolean().default(true),
  }).default({ enabled: false, muted: false, lang: "en", countdown: true, tempo: true }),
});
export type MediaSettings = z.infer<typeof MediaSettings>;
export const MEDIA_SETTINGS_KEY = "mediaSettings";
