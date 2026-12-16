import { Ionicons } from "@expo/vector-icons";
import { VideoView, isPictureInPictureSupported, useVideoPlayer } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { T } from "../kit";
import { useColors } from "../theme";
import { SeekBar } from "./SeekBar";
import { SpeedChips } from "./SpeedChips";

/**
 * Native player for filmed clips (expo-video): loops, play/pause, mute, speed, seek, full screen, picture-in-picture.
 * Plays the downloaded file when there is one, otherwise streams the https URL (.m3u8 streams work too).
 */
export function VideoPlayer({ uri, offline, autoplay = true, muted: muted0 = true, speed: speed0 = 1, name, onSpeedChange, onMutedChange }: {
  uri: string; offline: boolean; autoplay?: boolean; muted?: boolean; speed?: number; name: string;
  onSpeedChange?: (s: number) => void; onMutedChange?: (m: boolean) => void;
}) {
  const c = useColors();
  const view = useRef<VideoView>(null);
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = true;
    p.muted = muted0;
    p.playbackRate = speed0;
    p.timeUpdateEventInterval = 0.2;
    if (autoplay) p.play();
  });
  const [playing, setPlaying] = useState(autoplay);
  const [muted, setMuted] = useState(muted0);
  const [speed, setSpeed] = useState(speed0);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const seeking = useRef(false);
  const pip = isPictureInPictureSupported();

  useEffect(() => {
    const subs = [
      player.addListener("playingChange", (e) => setPlaying(e.isPlaying)),
      player.addListener("timeUpdate", (e) => { if (!seeking.current) { setPos(e.currentTime); setDur(player.duration || 0); } }),
      player.addListener("statusChange", (e) => {
        if (e.status === "error") setError(offline ? "This downloaded file could not be played. Delete it in Downloads and download again." : "The video could not be loaded. Check your connection, or download it to watch offline.");
        else if (e.status === "readyToPlay") { setError(null); setDur(player.duration || 0); }
      }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [player, offline]);

  const toggle = () => { if (playing) player.pause(); else player.play(); };
  const frac = dur > 0 ? pos / dur : 0;
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const btn = { width: 40, height: 40, borderRadius: 20, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: c.accentSoft };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ borderRadius: 14, overflow: "hidden", backgroundColor: "#000", aspectRatio: 16 / 9 }}>
        <VideoView ref={view} player={player} style={{ flex: 1 }} nativeControls={false} contentFit="contain" allowsPictureInPicture={pip} accessibilityLabel={`${name} demonstration video`} />
        {error && <View style={{ ...({ position: "absolute", inset: 0 } as object), alignItems: "center", justifyContent: "center", padding: 16, backgroundColor: "rgba(0,0,0,0.7)" }}><T v="callout" c="#FFFFFF" center>{error}</T></View>}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={playing ? "Pause" : "Play"} onPress={toggle} style={{ ...btn, width: 44, height: 44, borderRadius: 22, backgroundColor: c.accent }}>
          <Ionicons name={playing ? "pause" : "play"} size={22} color={c.onAccent} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <SeekBar value={frac} label="Seek in video"
            onSeekStart={() => { seeking.current = true; }}
            onSeek={(v) => { if (dur > 0) { player.currentTime = v * dur; setPos(v * dur); } }}
            onSeekEnd={() => { seeking.current = false; }} />
        </View>
        <T v="caption" c="text2">{fmt(pos)} / {fmt(dur)}</T>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={muted ? "Unmute" : "Mute"} onPress={() => { player.muted = !muted; setMuted(!muted); onMutedChange?.(!muted); }} style={btn}>
          <Ionicons name={muted ? "volume-mute" : "volume-high"} size={20} color={c.accent} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Full screen" onPress={() => view.current?.enterFullscreen()} style={btn}>
          <Ionicons name="expand" size={20} color={c.accent} />
        </Pressable>
        {pip && (
          <Pressable accessibilityRole="button" accessibilityLabel="Picture in picture" onPress={() => view.current?.startPictureInPicture()} style={btn}>
            <Ionicons name="albums-outline" size={20} color={c.accent} />
          </Pressable>
        )}
        <View style={{ flex: 1 }} />
        {offline && <T v="caption" c="accent">Offline copy</T>}
      </View>
      <SpeedChips value={speed} onChange={(s) => { player.playbackRate = s; setSpeed(s); onSpeedChange?.(s); }} />
    </View>
  );
}
