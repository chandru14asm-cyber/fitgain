import { router, Stack } from "expo-router";
import { getDB } from "@/core/db";
import { getMediaSettings, saveMediaSettings } from "@/core/media/store";
import { MEDIA_ANGLES, MEDIA_QUALITIES, type MediaSettings } from "@/core/media/types";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Group, ListItem, Note, Screen, Segmented, T, ToggleRow } from "@/ui/kit";

const SPEEDS = [0.5, 0.75, 1, 1.5] as const;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export default function MediaSettingsScreen() {
  const s = useLive((db) => getMediaSettings(db), []);
  if (!s) return null;
  const save = (p: Partial<MediaSettings>) => run(() => saveMediaSettings(getDB(), p));
  const voice = (p: Partial<MediaSettings["voice"]>) => save({ voice: { ...s.voice, ...p } });
  return (
    <Screen>
      <Stack.Screen options={{ title: "Video and voice settings" }} />
      <Group title="Demonstrations">
        <ToggleRow title="Autoplay demonstrations" subtitle="Start the looping demo when a screen opens" value={s.autoplay} onChange={(v) => save({ autoplay: v })} />
        <ToggleRow title="Mute video sound" subtitle="Filmed clips only; animated diagrams have no sound" value={s.videoMuted} onChange={(v) => save({ videoMuted: v })} />
      </Group>
      <T v="headline">Default speed</T>
      <Segmented value={String(s.defaultSpeed)} options={SPEEDS.map((x) => ({ key: String(x), label: `${x}x` }))} onChange={(k) => save({ defaultSpeed: Number(k) as MediaSettings["defaultSpeed"] })} />
      <T v="headline">Preferred viewing angle</T>
      <Segmented value={s.preferredAngle} options={MEDIA_ANGLES.map((a) => ({ key: a, label: cap(a) }))} onChange={(a) => save({ preferredAngle: a })} />
      <Note icon="information-circle-outline">If an exercise has no clip for that angle, FitGain shows the nearest one and says so.</Note>

      <Group title="Offline downloads">
        <ListItem icon="download-outline" title="Manage downloads" subtitle="Save clips, see storage, delete" onPress={() => router.push("/media-downloads")} />
        <ToggleRow title="Download on Wi-Fi only" subtitle="Cellular data is never used while this is on" value={s.wifiOnly} onChange={(v) => save({ wifiOnly: v })} />
      </Group>
      <T v="headline">Download quality</T>
      <Segmented value={s.downloadQuality} options={MEDIA_QUALITIES.map((q) => ({ key: q, label: cap(q) }))} onChange={(q) => save({ downloadQuality: q })} />
      <Note>Lower quality uses less storage. It applies to the next download; saved clips are unchanged.</Note>

      <Group title="Voice guidance">
        <ToggleRow title="Voice guidance" subtitle="Spoken exercise name, instructions, countdowns, rest and next exercise" value={s.voice.enabled} onChange={(v) => voice({ enabled: v })} />
        <ToggleRow title="Mute voice" subtitle="Silences the voice only; video sound is separate" value={s.voice.muted} onChange={(v) => voice({ muted: v })} />
        <ToggleRow title="Starting countdown" value={s.voice.countdown} onChange={(v) => voice({ countdown: v })} />
        <ToggleRow title="Tempo cues" subtitle="e.g. “down, two, three, up”" value={s.voice.tempo} onChange={(v) => voice({ tempo: v })} />
      </Group>
      <T v="headline">Voice language</T>
      <Segmented value={s.voice.lang} options={[{ key: "en", label: "English" }, { key: "ta", label: "தமிழ் (Tamil)" }]} onChange={(l) => voice({ lang: l })} />
      <Note>Tamil voice needs a Tamil voice installed on your phone; otherwise your phone may read it in English.</Note>
    </Screen>
  );
}
