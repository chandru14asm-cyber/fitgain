import { CameraView, useCameraPermissions, type CameraType } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Image, Linking, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getDB } from "@/core/db";
import type { ProgressPhoto } from "@/core/types";
import { formatDay } from "@/core/time";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { haptic, run } from "@/state/ui";
import { storeProgressPhoto } from "@/services/photos";
import { Button, Chip, IconButton, Row, T } from "@/ui/kit";

type V = ProgressPhoto["view"];

export default function Camera() {
  const insets = useSafeAreaInsets();
  const { today } = useClock();
  const p = useLocalSearchParams<{ view?: V; date?: string }>();
  const [view, setView] = useState<V>(p.view ?? "front");
  const date = p.date ?? today;
  const [perm, request] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>("back");
  const [grid, setGrid] = useState(true);
  const [ghost, setGhost] = useState(true);
  const [timer, setTimer] = useState<0 | 3 | 10>(0);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const cam = useRef<CameraView>(null);
  const prev = useLive((db) => db.photos.where("view").equals(view).filter((x) => x.date < date).sortBy("date").then((xs) => xs.at(-1)), [view, date]);

  useEffect(() => {
    if (count === null) return;
    if (count === 0) { setCount(null); void shoot(); return; }
    haptic.tap();
    const t = setTimeout(() => setCount((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const shoot = async () => {
    if (!cam.current || busy) return;
    setBusy(true);
    haptic.impact();
    try {
      const pic = await cam.current.takePictureAsync({ quality: 0.85, shutterSound: true });
      if (!pic?.uri) throw new Error("The camera did not return a photo");
      const ok = await run(() => storeProgressPhoto(getDB(), date, view, pic.uri), `${view[0].toUpperCase()}${view.slice(1)} photo saved`);
      if (ok) {
        const next: V | null = view === "front" ? "side" : view === "side" ? "back" : null;
        if (next) setView(next); else router.back();
      }
    } catch (e) {
      await run(() => Promise.reject(e));
    } finally {
      setBusy(false);
    }
  };

  if (!perm) return <View style={{ flex: 1, backgroundColor: "#000" }} />;
  if (!perm.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: "#000", padding: 24, paddingTop: insets.top + 24, gap: 16, justifyContent: "center" }}>
        <T v="title2" c="#fff">Camera access</T>
        <T c="#ccc">FitGain uses the camera only to take progress photos that stay on this phone.</T>
        {perm.canAskAgain ? <Button title="Allow camera" icon="camera" onPress={request} /> : <Button title="Open Settings" icon="settings" onPress={() => Linking.openSettings()} />}
        <Button title="Not now" kind="secondary" onPress={() => router.back()} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <View style={{ paddingTop: insets.top, paddingHorizontal: 12 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <IconButton icon="close" label="Close camera" color="#fff" onPress={() => router.back()} />
          <T v="headline" c="#fff">{view[0].toUpperCase() + view.slice(1)} · {formatDay(date)}</T>
          <IconButton icon="camera-reverse-outline" label="Switch camera" color="#fff" onPress={() => setFacing((f) => (f === "back" ? "front" : "back"))} />
        </Row>
      </View>
      <View style={{ flex: 1, marginHorizontal: 8, borderRadius: 16, overflow: "hidden" }}>
        <CameraView ref={cam} style={StyleSheet.absoluteFill} facing={facing} mirror={false} />
        {ghost && prev && <Image source={{ uri: prev.uri }} style={[StyleSheet.absoluteFill, { opacity: 0.3 }]} resizeMode="cover" accessibilityLabel={`Previous ${view} photo from ${formatDay(prev.date)} as overlay`} />}
        {grid && (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {[1, 2].map((i) => <View key={`v${i}`} style={{ position: "absolute", top: 0, bottom: 0, left: `${(i * 100) / 3}%`, width: StyleSheet.hairlineWidth, backgroundColor: "#ffffff88" }} />)}
            {[1, 2].map((i) => <View key={`h${i}`} style={{ position: "absolute", left: 0, right: 0, top: `${(i * 100) / 3}%`, height: StyleSheet.hairlineWidth, backgroundColor: "#ffffff88" }} />)}
            {/* framing guide: head near the top line, feet near the bottom */}
            <View style={{ position: "absolute", left: "30%", right: "30%", top: "6%", bottom: "4%", borderWidth: 1.5, borderColor: "#10B981AA", borderRadius: 999, borderStyle: "dashed" }} />
          </View>
        )}
        {count !== null && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}><T v="bigNum" c="#fff" style={{ fontSize: 96 }}>{count}</T></View>}
      </View>
      <View style={{ paddingBottom: insets.bottom + 12, paddingTop: 12, gap: 12 }}>
        <Row gap={8} style={{ justifyContent: "center" }}>
          {(["front", "side", "back"] as V[]).map((v) => <Chip key={v} label={v[0].toUpperCase() + v.slice(1)} on={view === v} onPress={() => setView(v)} />)}
        </Row>
        <Row style={{ justifyContent: "space-around", alignItems: "center" }}>
          <View style={{ gap: 6, alignItems: "center" }}>
            <IconButton icon={grid ? "grid" : "grid-outline"} label={grid ? "Hide grid" : "Show grid"} color="#fff" onPress={() => setGrid(!grid)} />
            <IconButton icon={ghost ? "layers" : "layers-outline"} label={ghost ? "Hide previous photo overlay" : "Show previous photo overlay"} color={prev ? "#fff" : "#666"} onPress={() => setGhost(!ghost)} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Take photo" disabled={busy || count !== null}
            onPress={() => (timer ? setCount(timer) : void shoot())}
            style={() => ({ width: 78, height: 78, borderRadius: 39, borderWidth: 5, borderColor: "#fff", alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 })}>
            {({ pressed }) => <View style={{ width: pressed ? 56 : 62, height: pressed ? 56 : 62, borderRadius: 31, backgroundColor: "#fff" }} />}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Self-timer ${timer ? `${timer} seconds` : "off"}`} onPress={() => setTimer(timer === 0 ? 3 : timer === 3 ? 10 : 0)}
            style={{ width: 52, alignItems: "center" }}>
            <T v="headline" c="#fff">{timer ? `${timer}s` : "Timer"}</T>
          </Pressable>
        </Row>
        <T v="caption" c="#aaa" center>{prev ? `Overlay: ${formatDay(prev.date)}` : "No earlier photo for this view yet"} · Saved photos stay private in FitGain</T>
      </View>
    </View>
  );
}
