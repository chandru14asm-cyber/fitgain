import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Image, Pressable, View } from "react-native";
import { getDB } from "@/core/db";
import type { ProgressPhoto } from "@/core/types";
import { formatDay } from "@/core/time";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { removeProgressPhoto, storeProgressPhoto } from "@/services/photos";
import { Button, Card, Empty, Note, Row, Screen, Segmented, T } from "@/ui/kit";
import { DateField } from "@/ui/DateField";
import { radius } from "@/ui/theme";

type V = ProgressPhoto["view"];

export default function Photos() {
  const { today } = useClock();
  const [view, setView] = useState<V>("front");
  const [date, setDate] = useState(today);
  const photos = useLive((db) => db.photos.orderBy("date").reverse().toArray(), []);
  const ofView = (photos ?? []).filter((p) => p.view === view);

  const importPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85, allowsEditing: true, aspect: [3, 4] });
    if (res.canceled || !res.assets[0]) return;
    await run(() => storeProgressPhoto(getDB(), date, view, res.assets[0].uri), "Photo saved privately on this phone");
  };
  const confirmDelete = (p: ProgressPhoto) => Alert.alert("Delete this photo?", `${p.view} view, ${formatDay(p.date)}. This cannot be undone unless you have a backup that includes photos.`, [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => run(() => removeProgressPhoto(getDB(), p), "Photo deleted") },
  ]);

  return (
    <Screen>
      <Note icon="lock-closed-outline" tone="accent">Photos are stored only inside FitGain on this phone, never uploaded. They are not added to your Photos library. Backups include them only if you choose that.</Note>
      <Segmented<V> value={view} onChange={setView} options={[{ key: "front", label: "Front" }, { key: "side", label: "Side" }, { key: "back", label: "Back" }]} />
      <Card style={{ gap: 10 }}>
        <DateField label="Photo date" value={date} onChange={setDate} max={today} />
        <Row gap={10}>
          <View style={{ flex: 1 }}><Button title="Take photo" icon="camera" onPress={() => router.push({ pathname: "/camera", params: { view, date } })} /></View>
          <View style={{ flex: 1 }}><Button title="From library" icon="images" kind="secondary" onPress={importPhoto} /></View>
        </Row>
        <T v="caption" c="text2">Same light, same distance and same time of day make comparisons fair. One photo per view per day; a new one replaces the old.</T>
      </Card>
      {ofView.length >= 2 && <Button title={`Compare ${view} photos`} icon="git-compare" kind="secondary" onPress={() => router.push({ pathname: "/compare", params: { view } })} />}
      {ofView.length === 0 ? <Card><Empty icon="camera-outline" title={`No ${view} photos yet`} body="Take one every 2–4 weeks to see visual change." /></Card> : (
        <Row wrap gap={0} style={{ marginHorizontal: -4 }}>
          {ofView.map((p) => (
            <View key={p.id} style={{ width: "33.33%", padding: 4 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${p.view} photo from ${formatDay(p.date)}. Long press to delete.`}
                onPress={() => router.push({ pathname: "/compare", params: { view, b: p.id } })} onLongPress={() => confirmDelete(p)}>
                <Image source={{ uri: p.uri }} style={{ width: "100%", aspectRatio: 3 / 4, borderRadius: radius.md, backgroundColor: "#0002" }} />
              </Pressable>
              <T v="caption" c="text2" center>{formatDay(p.date)}{p.weightKg ? ` · ${p.weightKg} kg` : ""}</T>
            </View>
          ))}
        </Row>
      )}
      {ofView.length > 0 && <T v="caption" c="text2" center>Tap to compare · long-press to delete</T>}
      <Note>Photos show visual change only. FitGain does not estimate body fat or muscle from photos.</Note>
    </Screen>
  );
}
