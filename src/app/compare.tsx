import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Image, PanResponder, ScrollView, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import type { ProgressPhoto } from "@/core/types";
import { diffDays, formatDay } from "@/core/time";
import { useLive } from "@/state/live";
import { Card, Chip, Empty, Row, Screen, Segmented, T } from "@/ui/kit";
import { radius, useColors } from "@/ui/theme";

type V = ProgressPhoto["view"];

export default function Compare() {
  const c = useColors();
  const p = useLocalSearchParams<{ view?: V; b?: string }>();
  const [view, setView] = useState<V>(p.view ?? "front");
  const [mode, setMode] = useState<"side" | "slider">("side");
  const photos = useLive((db) => db.photos.where("view").equals(view).sortBy("date"), [view]);
  const [aId, setA] = useState<string | null>(null);
  const [bId, setB] = useState<string | null>(p.b ?? null);
  if (!photos) return null;
  const A = photos.find((x) => x.id === aId) ?? photos[0];
  const B = photos.find((x) => x.id === bId) ?? photos.at(-1);
  const picker = (sel: ProgressPhoto | undefined, set: (id: string) => void, label: string) => (
    <View style={{ gap: 4 }}>
      <T v="caption" c="text2">{label}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {photos.map((x) => <Chip key={x.id} label={formatDay(x.date, { day: "numeric", month: "short", year: "2-digit" })} on={sel?.id === x.id} onPress={() => set(x.id)} />)}
      </ScrollView>
    </View>
  );
  return (
    <Screen>
      <Segmented<V> value={view} onChange={(v) => { setView(v); setA(null); setB(null); }} options={[{ key: "front", label: "Front" }, { key: "side", label: "Side" }, { key: "back", label: "Back" }]} />
      {photos.length < 2 || !A || !B ? <Card><Empty icon="images-outline" title="Need two photos" body={`Take ${view} photos on two different dates to compare them.`} /></Card> : (
        <>
          <Segmented value={mode} onChange={setMode} options={[{ key: "side", label: "Side by side" }, { key: "slider", label: "Slider" }]} />
          {picker(A, setA, "Before")}
          {picker(B, setB, "After")}
          <Card style={{ gap: 6 }}>
            <Row><T v="sub" style={{ flex: 1 }}>{formatDay(A.date)}{A.weightKg ? ` · ${A.weightKg} kg` : ""}</T><T v="sub">{formatDay(B.date)}{B.weightKg ? ` · ${B.weightKg} kg` : ""}</T></Row>
            {mode === "side" ? (
              <Row gap={8}>
                <Image source={{ uri: A.uri }} accessibilityLabel={`Before, ${formatDay(A.date)}`} style={{ flex: 1, aspectRatio: 3 / 4, borderRadius: radius.md, backgroundColor: c.track }} />
                <Image source={{ uri: B.uri }} accessibilityLabel={`After, ${formatDay(B.date)}`} style={{ flex: 1, aspectRatio: 3 / 4, borderRadius: radius.md, backgroundColor: c.track }} />
              </Row>
            ) : <Slider a={A.uri} b={B.uri} />}
            <T v="caption" c="text2">
              {Math.abs(diffDays(B.date, A.date))} days apart{A.weightKg && B.weightKg ? ` · ${B.weightKg - A.weightKg >= 0 ? "+" : ""}${(B.weightKg - A.weightKg).toFixed(1)} kg` : ""}. Photos show visual change only; FitGain does not estimate body fat or muscle.
            </T>
          </Card>
        </>
      )}
    </Screen>
  );
}

/** Drag the handle to reveal before (left) vs after (right). */
function Slider({ a, b }: { a: string; b: string }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const [pos, setPos] = useState(0.5);
  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => w && setPos(Math.min(1, Math.max(0, e.nativeEvent.locationX / w))),
    onPanResponderMove: (e) => w && setPos(Math.min(1, Math.max(0, e.nativeEvent.locationX / w))),
  });
  return (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} {...responder.panHandlers}
      accessible accessibilityRole="adjustable" accessibilityLabel="Before and after slider" accessibilityValue={{ min: 0, max: 100, now: Math.round(pos * 100) }}
      onAccessibilityAction={(e) => setPos((p) => Math.min(1, Math.max(0, p + (e.nativeEvent.actionName === "increment" ? 0.1 : -0.1))))}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      style={{ width: "100%", aspectRatio: 3 / 4, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.track }}>
      <Image source={{ uri: b }} style={StyleSheet.absoluteFill} />
      <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: pos * w, overflow: "hidden" }}>
        <Image source={{ uri: a }} style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: w }} />
      </View>
      <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: pos * w - 1, width: 2, backgroundColor: "#fff" }} />
      <View pointerEvents="none" style={{ position: "absolute", top: "50%", left: pos * w - 16, width: 32, height: 32, borderRadius: 16, backgroundColor: "#fff", marginTop: -16, alignItems: "center", justifyContent: "center" }}>
        <T v="caption" c="#000">⇆</T>
      </View>
      <T v="caption" c="#fff" style={{ position: "absolute", left: 8, top: 8, textShadowColor: "#000", textShadowRadius: 4 }}>Before</T>
      <T v="caption" c="#fff" style={{ position: "absolute", right: 8, top: 8, textShadowColor: "#000", textShadowRadius: 4 }}>After</T>
    </View>
  );
}
