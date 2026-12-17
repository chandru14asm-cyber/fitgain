import { useMemo, useRef, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { router, Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import { CATEGORY_LABEL, LIBRARY, LIB_CATEGORIES, LOCATIONS_LIB, OBJECTIVES, type Difficulty, type LibCategory, type LibLocation, type LibObjective } from "@/core/library/catalog";
import { MUSCLE_GROUPS, groupsOf, type MuscleGroup } from "@/core/media/muscles";
import { EQUIPMENT_LABEL } from "@/core/equipment";
import type { EquipmentType } from "@/core/types";
import { deleteDownloads, downloadExercises, filterLibrary, formatBytes, reconcileDownloads, storageSummary, toggleFavourite, type DownloadProgress } from "@/core/library/library";
import { assetIO } from "@/services/libraryFiles";
import { useLive } from "@/state/live";
import { run, toast } from "@/state/ui";
import { Badge, Bar, Button, Card, Chip, Empty, Group, ListItem, Note, Row, Screen, Segmented, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";
import { useEffect } from "react";
import { personalPicks } from "@/core/media/select";
import { activeGoals, getPersonalization } from "@/core/personal/store";

const DIFFS: { key: Difficulty | "all"; label: string }[] = [{ key: "all", label: "Any level" }, { key: "beginner", label: "Beginner" }, { key: "intermediate", label: "Intermediate" }, { key: "advanced", label: "Advanced" }];

const LOC_LABEL: Record<LibLocation | "all", string> = { all: "Any place", home: "Home", gym: "Gym", outdoors: "Outdoors" };
const OBJ_LABEL: Record<LibObjective | "all", string> = { all: "Any goal", strength: "Strength", muscle: "Muscle gain", endurance: "Endurance", mobility: "Mobility", fat_loss_support: "Fat-loss support", general_fitness: "General fitness" };
const GEAR_FILTERS: (EquipmentType | "all")[] = ["all", "bodyweight", "dumbbell", "barbell", "kettlebell", "band", "bench", "pullup_bar", "other"];
const gearLabel = (k: EquipmentType | "all") => (k === "all" ? "Any equipment" : k === "bodyweight" ? "No equipment" : k === "other" ? "Gym machine" : EQUIPMENT_LABEL[k] ?? k);

/** Sections in workout order: warm up, train, stretch, cool down. */
const SECTIONS: { title: string; short: string; cats: LibCategory[] }[] = [
  { title: "Warm-up", short: "Warm-up", cats: ["warmup"] },
  { title: "Strength", short: "Strength", cats: ["bodyweight", "dumbbell", "barbell", "kettlebell", "band", "machine"] },
  { title: "Cardio", short: "Cardio", cats: ["cardio"] },
  { title: "Mobility and stretching", short: "Stretching", cats: ["mobility", "stretching"] },
  { title: "Cool-down", short: "Cool-down", cats: ["cooldown"] },
];

export default function ExerciseLibrary() {
  const c = useColors();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<LibCategory | "all">("all");
  const [sec, setSec] = useState<string>("all");
  const [showFilters, setShowFilters] = useState(false);
  const [diff, setDiff] = useState<Difficulty | "all">("all");
  const [muscle, setMuscle] = useState<MuscleGroup | "all">("all");
  const [loc, setLoc] = useState<LibLocation | "all">("all");
  const [obj, setObj] = useState<LibObjective | "all">("all");
  const [gearKey, setGearKey] = useState<EquipmentType | "all">("all");
  const [mine, setMine] = useState(false);
  const [favs, setFavs] = useState(false);
  const [dl, setDl] = useState(false);
  const [prog, setProg] = useState<DownloadProgress | null>(null);
  const cancel = useRef({ cancelled: false });
  const d = useLive(async (db) => {
    const [assets, gear, per, plan, goals] = await Promise.all([db.exerciseAssets.toArray(), db.equipment.toArray(), getPersonalization(db), db.workoutPlan.toArray(), activeGoals(db)]);
    const limitations = [...per.fitness.limitations, ...(per.health.consentAt ? [...per.health.injuries, per.health.exerciseRestrictions] : [])].filter(Boolean);
    const picks = personalPicks({ equipment: gear, location: per.workout.location, experience: per.fitness.experience, goals: goals.map((g) => g.kind), limitations, avoids: per.workout.avoids, enjoys: per.workout.enjoys, plan }).picks;
    return { assets, gear, gymAccess: per.workout.location === "gym", rank: new Map(picks.map((p, i) => [p.exercise.id, i])) };
  }, []);
  // After a restore or a system clean-up, make the "downloaded" flags match the files on the phone.
  useEffect(() => { reconcileDownloads(getDB(), assetIO).catch(() => {}); }, []);
  const assets = useMemo(() => new Map((d?.assets ?? []).map((a) => [a.id, a])), [d]);
  const list = useMemo(() => filterLibrary({ query: q, category: cat, difficulty: diff, location: loc, objective: obj, equipment: gearKey, availableOnly: mine, gear: d?.gear, gymAccess: d?.gymAccess, favouritesOnly: favs, downloadedOnly: dl, assets })
    .filter((e) => muscle === "all" || groupsOf(e).includes(muscle))
    .filter((e) => sec === "all" || SECTIONS.find((x) => x.title === sec)?.cats.includes(e.category))
    // "For you": only exercises that suit your equipment, place, level, limitations and dislikes, best first
    .filter((e) => !mine || d?.rank.has(e.id))
    .sort((a, b) => (mine ? (d?.rank.get(a.id) ?? 999) - (d?.rank.get(b.id) ?? 999) : 0)), [q, cat, sec, diff, muscle, loc, obj, gearKey, mine, favs, dl, d, assets]);
  if (!d) return null;
  const st = storageSummary(d.assets);
  const active = [cat !== "all", diff !== "all", muscle !== "all", gearKey !== "all", loc !== "all", obj !== "all"].filter(Boolean).length;
  const clearFilters = () => { setCat("all"); setDiff("all"); setMuscle("all"); setGearKey("all"); setLoc("all"); setObj("all"); };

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
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.card, borderRadius: 12, paddingHorizontal: 12, minHeight: 44 }}>
        <Ionicons name="search" size={18} color={c.text3} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search name, muscle or equipment" placeholderTextColor={c.text3} accessibilityLabel="Search exercises" style={{ flex: 1, color: c.text, fontSize: 16 }} clearButtonMode="while-editing" autoCorrect={false} />
      </View>
      <Segmented scroll value={sec} onChange={setSec} options={[{ key: "all", label: "All" }, ...SECTIONS.map((x) => ({ key: x.title, label: x.short }))]} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip label={active ? `Filters (${active})` : "Filters"} icon="options-outline" on={showFilters || active > 0} onPress={() => setShowFilters(!showFilters)} />
        <Chip label="For you" icon="barbell-outline" on={mine} onPress={() => setMine(!mine)} />
        <Chip label="Favourites" icon="heart" on={favs} onPress={() => setFavs(!favs)} />
        <Chip label="Saved" icon="cloud-done-outline" on={dl} onPress={() => setDl(!dl)} />
      </ScrollView>
      {showFilters && (
        <Card style={{ gap: 10 }}>
          <T v="sub" c="text2">Type</T>
          <Segmented scroll value={cat} onChange={setCat} options={[{ key: "all", label: "Any type" }, ...LIB_CATEGORIES.map((k) => ({ key: k, label: CATEGORY_LABEL[k] }))]} />
          <T v="sub" c="text2">Level</T>
          <Segmented scroll value={diff} onChange={setDiff} options={DIFFS} />
          <T v="sub" c="text2">Muscle</T>
          <Segmented scroll value={muscle} onChange={setMuscle} options={[{ key: "all", label: "Any muscle" }, ...MUSCLE_GROUPS.map((m) => ({ key: m, label: m }))]} />
          <T v="sub" c="text2">Equipment</T>
          <Segmented scroll value={gearKey} onChange={setGearKey} options={GEAR_FILTERS.map((k) => ({ key: k, label: gearLabel(k) }))} />
          <T v="sub" c="text2">Place</T>
          <Segmented scroll value={loc} onChange={setLoc} options={(["all", ...LOCATIONS_LIB] as const).map((k) => ({ key: k, label: LOC_LABEL[k] }))} />
          <T v="sub" c="text2">Goal</T>
          <Segmented scroll value={obj} onChange={setObj} options={(["all", ...OBJECTIVES] as const).map((k) => ({ key: k, label: OBJ_LABEL[k] }))} />
          <Row gap={8}>
            <View style={{ flex: 1 }}><Button small kind="secondary" title="Clear filters" disabled={!active} onPress={clearFilters} /></View>
            <View style={{ flex: 1 }}><Button small title={`Show ${list.length}`} onPress={() => setShowFilters(false)} /></View>
          </Row>
        </Card>
      )}
      <T v="sub" c="text2">{list.length} of {LIBRARY.length} exercises</T>
      {list.length === 0 ? <Empty icon="search-outline" title="No exercises match" body="Try clearing a filter." /> : (
        <View style={{ gap: 14 }}>
          {SECTIONS.map((sec) => {
            const cats = sec.cats.filter((k) => list.some((e) => e.category === k));
            if (!cats.length) return null;
            return (
              <View key={sec.title} style={{ gap: 8 }}>
                <T v="title2">{sec.title}</T>
                {cats.map((k) => {
                  const items = list.filter((e) => e.category === k);
                  return (
                    <Group key={k} title={`${CATEGORY_LABEL[k]} (${items.length})`}>
                      {items.map((e) => {
                        const a = assets.get(e.id);
                        return (
                          <ListItem key={e.id} title={e.name} subtitle={`${e.primary.join(", ")} · ${e.difficulty}`}
                            right={<Row gap={6}>{a?.favourite && <Ionicons name="heart" size={16} color={c.danger} />}{a?.downloaded && <Ionicons name="cloud-done-outline" size={16} color={c.accent} />}</Row>}
                            onPress={() => router.push({ pathname: "/lib-exercise/[id]", params: { id: e.id } })} />
                        );
                      })}
                    </Group>
                  );
                })}
              </View>
            );
          })}
        </View>
      )}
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
      <Note icon="information-circle-outline">Demonstrations are FitGain's own 3D figure and line diagrams, drawn on the phone. They are not filmed videos. Saving keeps the diagrams on this phone; nothing is downloaded from the internet.</Note>
    </Screen>
  );
}
