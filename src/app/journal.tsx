import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { getDB } from "@/core/db";
import { allTags, exportJournalText, SCALE_LABEL, searchJournal, weeklySummary } from "@/core/journal";
import { addDays, formatDay, parseKey, weekStart } from "@/core/time";
import { JOURNAL_SCALES } from "@/core/types3";
import { shareText } from "@/services/files";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Badge, Button, Card, Chip, Empty, IconButton, Input, Note, Row, Screen, Segmented, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";

type View_ = "list" | "calendar";

/** Private fitness journal. Entries never leave the phone unless you export them. */
export default function Journal() {
  const { today } = useClock();
  const c = useColors();
  const entries = useLive((db) => db.journal.toArray(), []);
  const [view, setView] = useState<View_>("list");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const list = useMemo(() => searchJournal(entries ?? [], q, tag), [entries, q, tag]);
  if (!entries) return null;
  const tags = allTags(entries);
  const wk = weeklySummary(entries, weekStart(today));
  const togglePick = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const doExport = () => run(async () => {
    const chosen = entries.filter((e) => picked.has(e.id));
    if (!chosen.length) throw new Error("Tick the entries you want to export first");
    await shareText(`fitgain-journal-${today}.txt`, exportJournalText(chosen), "text/plain", "public.plain-text");
    setPicking(false); setPicked(new Set());
  });

  const byDate = new Map<string, number>();
  for (const e of entries) byDate.set(e.date, (byDate.get(e.date) ?? 0) + 1);
  const [y, mo] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1));
  const daysIn = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  const shiftMonth = (n: number) => { const d = new Date(Date.UTC(y, mo - 1 + n, 1)); setMonth(d.toISOString().slice(0, 7)); };

  return (
    <Screen right={<IconButton icon="add-circle" size={28} label="New journal entry" onPress={() => router.push({ pathname: "/journal-edit", params: { date: today } })} />}>
      <Card style={{ gap: 6 }}>
        <T v="headline">This week</T>
        {wk.entries === 0 ? <T v="sub" c="text2">No entries yet this week. A few words a day is plenty.</T> : (
          <>
            <T v="sub" c="text2">{wk.entries} entr{wk.entries === 1 ? "y" : "ies"} on {wk.days} day{wk.days === 1 ? "" : "s"}. Averages of what you rated (1 to 5):</T>
            <Row wrap gap={6}>
              {JOURNAL_SCALES.filter((k) => wk.averages[k] !== undefined).map((k) => <Badge key={k} tone="muted" label={`${SCALE_LABEL[k]} ${wk.averages[k]}`} />)}
            </Row>
            {wk.achievements.length > 0 && <T v="sub">Wins: {wk.achievements.join(" · ")}</T>}
            {wk.challenges.length > 0 && <T v="sub" c="text2">Challenges: {wk.challenges.join(" · ")}</T>}
          </>
        )}
      </Card>
      <Input placeholder="Search entries and tags" value={q} onChangeText={setQ} returnKeyType="search" />
      {tags.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {tags.map((t) => <Chip key={t.tag} label={`#${t.tag} ${t.count}`} on={tag === t.tag} onPress={() => setTag(tag === t.tag ? null : t.tag)} />)}
        </ScrollView>
      )}
      <Row style={{ justifyContent: "space-between" }}>
        <View style={{ flex: 1 }}><Segmented<View_> value={view} onChange={setView} options={[{ key: "list", label: "List" }, { key: "calendar", label: "Calendar" }]} /></View>
        <Button small kind="ghost" icon="share-outline" title={picking ? "Cancel" : "Export"} onPress={() => { setPicking(!picking); setPicked(new Set()); }} />
      </Row>
      {picking && (
        <Card style={{ gap: 8 }}>
          <T v="sub" c="text2">Tick the entries to export as a text file. Private entries are only included if you tick them.</T>
          <Button icon="share" title={`Export ${picked.size} selected`} onPress={doExport} />
        </Card>
      )}

      {view === "calendar" && (
        <Card style={{ gap: 8 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <IconButton icon="chevron-back" label="Previous month" onPress={() => shiftMonth(-1)} />
            <T v="headline">{new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</T>
            <IconButton icon="chevron-forward" label="Next month" onPress={() => shiftMonth(1)} />
          </Row>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <View key={i} style={{ width: "14.28%", alignItems: "center", paddingVertical: 4 }}><T v="caption" c="text3">{d}</T></View>)}
            {cells.map((k, i) => (
              <View key={i} style={{ width: "14.28%", alignItems: "center", paddingVertical: 3 }}>
                {k && (
                  <Pressable accessibilityRole="button" accessibilityLabel={`${formatDay(k)}${byDate.has(k) ? `, ${byDate.get(k)} entries` : ", no entries"}`}
                    onPress={() => { setQ(""); setTag(null); router.push({ pathname: "/journal-edit", params: { date: k } }); }}
                    style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: byDate.has(k) ? c.accentSoft : "transparent", borderWidth: k === today ? 1.5 : 0, borderColor: c.accent }}>
                    <T v="callout" c={byDate.has(k) ? "accent" : "text"}>{parseKey(k).getUTCDate()}</T>
                  </Pressable>
                )}
              </View>
            ))}
          </View>
          <T v="caption" c="text2">Shaded days have entries. Tap a day to add one.</T>
        </Card>
      )}

      {view === "list" && (list.length === 0 ? (
        <Empty icon="journal-outline" title={entries.length ? "No matching entries" : "Your journal is empty"} body={entries.length ? "Try different words or clear the tag filter." : "Note how your appetite, energy, sleep and workouts feel. Everything stays on this phone."} />
      ) : list.map((e) => {
        const ratings = JOURNAL_SCALES.filter((k) => e[k] !== null).map((k) => `${SCALE_LABEL[k]} ${e[k]}`);
        return (
          <Card key={e.id} onPress={() => (picking ? togglePick(e.id) : router.push({ pathname: "/journal-edit", params: { id: e.id } }))} style={{ gap: 4 }} accessibilityLabel={`Entry ${e.date}`}>
            <Row style={{ justifyContent: "space-between" }}>
              <T v="callout" style={{ fontWeight: "600" }}>{formatDay(e.date, { weekday: "short", day: "numeric", month: "short" })}{e.private ? "  🔒" : ""}</T>
              {picking && <T v="callout" c={picked.has(e.id) ? "accent" : "text3"}>{picked.has(e.id) ? "Selected" : "Tap to select"}</T>}
            </Row>
            {e.text.trim() !== "" && <T v="sub" numberOfLines={3}>{e.text.trim()}</T>}
            {ratings.length > 0 && <T v="caption" c="text2">{ratings.join(" · ")}</T>}
            {e.tags.length > 0 && <T v="caption" c="accent">{e.tags.map((t) => `#${t}`).join(" ")}</T>}
          </Card>
        );
      }))}
      <Note icon="lock-closed-outline">Journal entries stay on this phone and are included in your backup file. Ratings are your own impressions, not measurements.</Note>
    </Screen>
  );
}
