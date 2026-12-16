import { useMemo, useRef, useState } from "react";
import { TextInput, View } from "react-native";
import { router, Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import { CATEGORY_LABEL, LIBRARY, LIB_CATEGORIES, type Difficulty, type LibCategory } from "@/core/library/catalog";
import { allMuscles, deleteDownloads, downloadExercises, filterLibrary, formatBytes, reconcileDownloads, storageSummary, toggleFavourite, type DownloadProgress } from "@/core/library/library";
import { assetIO } from "@/services/libraryFiles";
import { useLive } from "@/state/live";
import { run, toast } from "@/state/ui";
import { Badge, Bar, Button, Card, Chip, Empty, Group, ListItem, Note, Row, Screen, Segmented, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";
import { useEffect } from "react";

const DIFFS: { key: Difficulty | "all"; label: string }[] = [{ key: "all", label: "Any level" }, { key: "beginner", label: "Beginner" }, { key: "intermediate", label: "Intermediate" }, { key: "advanced", label: "Advanced" }];

export default function ExerciseLibrary() {
  const c = useColors();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<LibCategory | "all">("all");
  const [diff, setDiff] = useState<Difficulty | "all">("all");
  const [muscle, setMuscle] = useState("all");
  const [mine, setMine] = useState(false);
  const [favs, setFavs] = useState(false);
  const [dl, setDl] = useState(false);
  const [prog, setProg] = useState<DownloadProgress | null>(null);
  const cancel = useRef({ cancelled: false });
  const d = useLive(async (db) => ({ assets: await db.exerciseAssets.toArray(), gear: await db.equipment.toArray() }), []);
  // After a restore or a system clean-up, make the "downloaded" flags match the files on the phone.
  useEffect(() => { reconcileDownloads(getDB(), assetIO).catch(() => {}); }, []);
  const assets = useMemo(() => new Map((d?.assets ?? []).map((a) => [a.id, a])), [d]);
  const list = useMemo(() => filterLibrary({ query: q, category: cat, difficulty: diff, muscle, availableOnly: mine, gear: d?.gear, favouritesOnly: favs, downloadedOnly: dl, assets }), [q, cat, diff, muscle, mine, favs, dl, d, assets]);
  if (!d) return null;
  const st = storageSummary(d.assets);
  const muscles = allMuscles();

  const downloadAll = (ids: string[]) => {
    cancel.current = { cancelled: false };
    run(async () => {
      const r = await downloadExercises(getDB(), ids, assetIO, setProg, cancel.current);
      setProg(null);
      if (r.failed.length) throw new Error(`${r.failed.length} could not be saved: ${r.failed[0].error}`);
      if (r.cancelled) toast(`Stopped. ${r.downloaded.length} saved.`, "info");
    }, "Saved on this phone").finally(() => setProg(null));
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: "Exercise library" }} />
      <Card style={{ gap: 8 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <T v="headline">Offline illustrations</T>
            <T v="sub" c="text2">{st.count} of {st.total} saved · {formatBytes(st.bytes)} used on this phone</T>
          </View>
          <Badge label={st.count ? "Offline" : "Not saved"} tone={st.count ? "accent" : "muted"} />
        </Row>
        {prog ? (
          <View style={{ gap: 6 }}>
            <Bar value={prog.done} max={Math.max(1, prog.total)} />
            <T v="sub" c="text2">Saving {prog.done} of {prog.total}: {prog.current}</T>
            <Button small kind="secondary" title="Stop" onPress={() => { cancel.current.cancelled = true; }} />
          </View>
        ) : (
          <Row gap={8}>
            <View style={{ flex: 1 }}><Button small icon="download-outline" title={list.length === LIBRARY.length ? "Save all" : `Save these ${list.length}`} disabled={!list.length} onPress={() => downloadAll(list.map((e) => e.id))} /></View>
            <View style={{ flex: 1 }}><Button small kind="secondary" icon="trash-outline" title="Delete saved" disabled={!st.count} onPress={() => run(async () => { const n = await deleteDownloads(getDB(), d.assets.filter((a) => a.downloaded).map((a) => a.id), assetIO); toast(`Removed ${n} from this phone`, "ok"); })} /></View>
          </Row>
        )}
      </Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.card, borderRadius: 12, paddingHorizontal: 12, minHeight: 44 }}>
        <Ionicons name="search" size={18} color={c.text3} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search name, muscle or equipment" placeholderTextColor={c.text3} accessibilityLabel="Search exercises" style={{ flex: 1, color: c.text, fontSize: 16 }} clearButtonMode="while-editing" autoCorrect={false} />
      </View>
      <Segmented scroll value={cat} onChange={setCat} options={[{ key: "all", label: "All" }, ...LIB_CATEGORIES.map((k) => ({ key: k, label: CATEGORY_LABEL[k] }))]} />
      <Row gap={6} wrap>
        <Chip label="My equipment" icon="barbell-outline" on={mine} onPress={() => setMine(!mine)} />
        <Chip label="Favourites" icon="heart" on={favs} onPress={() => setFavs(!favs)} />
        <Chip label="Saved offline" icon="cloud-done-outline" on={dl} onPress={() => setDl(!dl)} />
      </Row>
      <Segmented scroll value={diff} onChange={setDiff} options={DIFFS} />
      <Segmented scroll value={muscle} onChange={setMuscle} options={[{ key: "all", label: "Any muscle" }, ...muscles.map((m) => ({ key: m, label: m }))]} />
      {list.length === 0 ? <Empty icon="search-outline" title="No exercises match" body="Try clearing a filter." /> : (
        <Group>
          {list.map((e) => {
            const a = assets.get(e.id);
            return (
              <ListItem key={e.id} title={e.name} subtitle={`${CATEGORY_LABEL[e.category]} · ${e.primary.join(", ")} · ${e.difficulty}`}
                right={<Row gap={6}>{a?.favourite && <Ionicons name="heart" size={16} color={c.danger} />}{a?.downloaded && <Ionicons name="cloud-done-outline" size={16} color={c.accent} />}</Row>}
                onPress={() => router.push({ pathname: "/lib-exercise/[id]", params: { id: e.id } })} />
            );
          })}
        </Group>
      )}
      <Note icon="information-circle-outline">The diagrams are simple original drawings of the start and end positions, made for FitGain. There is no video. Saving them keeps a copy on this phone; nothing is downloaded from the internet.</Note>
    </Screen>
  );
}
