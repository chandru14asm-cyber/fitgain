import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import type { LibExercise } from "@/core/library/catalog";
import { timelineFor } from "@/core/media/animation";
import { angleLabel, angleOptions, pickDemo } from "@/core/media/demoPick";
import { getMediaSettings, mediaFor, saveMediaSettings } from "@/core/media/store";
import type { MediaAngle, MediaKind } from "@/core/media/types";
import { useLive } from "@/state/live";
import { Note, Segmented, T } from "../kit";
import { ExerciseAnimation } from "./ExerciseAnimation";
import { VideoPlayer } from "./VideoPlayer";

/**
 * One demonstration for an exercise: filmed clip when one exists for the chosen angle and kind,
 * else the built-in animated diagram (side view), else a clear notice. The angle selector lists
 * all three angles, and says so when one has no video yet.
 */
export function DemoPlayer({ exercise, kind = "demo", compact, hideAngles, angle: forcedAngle, onAngleChange }: {
  exercise: LibExercise; kind?: MediaKind; compact?: boolean; hideAngles?: boolean; angle?: MediaAngle; onAngleChange?: (a: MediaAngle) => void;
}) {
  const d = useLive(async (db) => ({ media: await mediaFor(db, exercise.id), settings: await getMediaSettings(db) }), [exercise.id]);
  const [angle, setAngle] = useState<MediaAngle | null>(null);
  useEffect(() => { if (d && !angle) setAngle(forcedAngle ?? d.settings.preferredAngle); }, [d, angle, forcedAngle]);
  useEffect(() => { if (forcedAngle) setAngle(forcedAngle); }, [forcedAngle]);

  const media = d?.media ?? [];
  const settings = d?.settings;
  const current = angle ?? "side";
  const [noGL, setNoGL] = useState(false);
  const threeD = !!settings?.figure3d && !noGL;
  const choice = useMemo(() => (settings ? pickDemo(exercise, media, kind, current, settings.downloadQuality, threeD) : null), [exercise, media, kind, current, settings, threeD]);
  const options = useMemo(() => angleOptions(exercise, media, kind, threeD), [exercise, media, kind, threeD]);
  const tl = useMemo(() => (choice?.type === "animation" ? timelineFor(exercise, choice.variant) : null), [choice, exercise]);

  if (!d || !settings || !choice) return <View style={{ height: compact ? 150 : 230 }} />;
  const save = (patch: Parameters<typeof saveMediaSettings>[1]) => { saveMediaSettings(getDB(), patch).catch(() => {}); };
  const pick = (a: MediaAngle) => { setAngle(a); onAngleChange?.(a); save({ preferredAngle: a }); };

  return (
    <View style={{ gap: 10 }}>
      {!hideAngles && (
        <Segmented<MediaAngle> value={current} onChange={pick}
          options={options.map((o) => ({ key: o.angle, label: o.available ? angleLabel(o.angle) : `${angleLabel(o.angle)} · none` }))} />
      )}
      {choice.type === "video" && (
        <VideoPlayer key={choice.uri} uri={choice.uri} offline={choice.offline} name={exercise.name} autoplay={settings.autoplay} muted={settings.videoMuted} speed={settings.defaultSpeed}
          onSpeedChange={(s) => save({ defaultSpeed: s as 0.5 | 0.75 | 1 | 1.5 })} onMutedChange={(m) => save({ videoMuted: m })} />
      )}
      {choice.type === "animation" && tl && (
        <ExerciseAnimation key={`${exercise.id}:${choice.variant}`} timeline={tl} prop={exercise.prop} name={exercise.name} autoplay={settings.autoplay} speed={settings.defaultSpeed}
          tone={choice.variant === "mistake" ? "mistake" : "demo"} compact={compact}
          exercise={exercise} angle={current} threeD={threeD} onNo3D={() => setNoGL(true)}
          onToggle3D={() => save({ figure3d: !settings.figure3d })}
          onSpeedChange={(s) => save({ defaultSpeed: s as 0.5 | 0.75 | 1 | 1.5 })}
          caption={choice.variant === "mistake" ? exercise.mistakeLabel : undefined} />
      )}
      {choice.type === "none" && <Note tone="warn" icon="videocam-off-outline">{choice.reason}</Note>}
      {noGL && <T v="caption" c="text3">This phone couldn't open the 3D view, so the line diagram is shown.</T>}
      {kind === "demo" && <T v="caption" c="text3">FitGain ships no filmed videos. Licensed clips can be added later through a media manifest.</T>}
    </View>
  );
}
