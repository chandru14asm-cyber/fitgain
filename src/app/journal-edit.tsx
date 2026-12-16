import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, View } from "react-native";
import { getDB } from "@/core/db";
import { dayLinks, deleteJournalEntry, restoreJournalEntry, saveJournalEntry, SCALE_HINT, SCALE_LABEL } from "@/core/journal";
import { formatDay } from "@/core/time";
import { JOURNAL_SCALES, type JournalScale } from "@/core/types3";
import { useLive } from "@/state/live";
import { run, runUndo } from "@/state/ui";
import { Button, Card, Chip, Input, Note, Row, Screen, T, ToggleRow } from "@/ui/kit";
import { DateField } from "@/ui/DateField";
import { todayKey } from "@/core/time";

type Ratings = Record<JournalScale, number | null>;
const blank = (): Ratings => ({ appetite: null, energy: null, mood: null, sleepQuality: null, workoutDifficulty: null, soreness: null, digestion: null });

export default function JournalEdit() {
  const { id, date: dateParam } = useLocalSearchParams<{ id?: string; date?: string }>();
  const db = getDB();
  const [date, setDate] = useState(dateParam ?? todayKey());
  const [text, setText] = useState("");
  const [ratings, setRatings] = useState<Ratings>(blank());
  const [meals, setMeals] = useState("");
  const [challenges, setChallenges] = useState("");
  const [wins, setWins] = useState("");
  const [tags, setTags] = useState("");
  const [priv, setPriv] = useState(false);
  const [loaded, setLoaded] = useState(!id);
  useEffect(() => {
    if (!id) return;
    void db.journal.get(id).then((e) => {
      if (e) { setDate(e.date); setText(e.text); setRatings({ appetite: e.appetite, energy: e.energy, mood: e.mood, sleepQuality: e.sleepQuality, workoutDifficulty: e.workoutDifficulty, soreness: e.soreness, digestion: e.digestion }); setMeals(e.mealExperience); setChallenges(e.challenges); setWins(e.achievements); setTags(e.tags.join(", ")); setPriv(e.private); }
      setLoaded(true);
    });
  }, [id, db]);
  const links = useLive((d) => dayLinks(d, date), [date]);
  if (!loaded) return null;

  const save = async () => {
    const ok = await run(() => saveJournalEntry(db, { id, date, text, ...ratings, mealExperience: meals, challenges, achievements: wins, tags, private: priv }), "Saved");
    if (ok) router.back();
  };
  const remove = async () => {
    const prev = id ? await db.journal.get(id) : undefined;
    if (!prev) return;
    Alert.alert("Delete this entry?", "You can undo right after.", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: async () => {
      await runUndo(() => deleteJournalEntry(db, prev.id), "Entry deleted", () => restoreJournalEntry(db, prev));
      router.back();
    } }]);
  };

  return (
    <Screen title={id ? "Edit entry" : "New entry"}>
      <Card><DateField label="Date" value={date} max={todayKey()} onChange={setDate} /></Card>
      {links && (links.meals > 0 || links.workout || links.weightKg) && (
        <Card style={{ gap: 4 }}>
          <T v="sub" c="text2" style={{ fontWeight: "600" }}>From your logs on {formatDay(date)}</T>
          {links.meals > 0 && <T v="sub">{links.mealsDone} of {links.meals} meals logged, about {links.kcal} kcal</T>}
          {links.workout && <T v="sub">Workout: {links.workout} ({links.workoutStatus?.replace("_", " ")})</T>}
          {links.weightKg !== null && <T v="sub">Weight: {links.weightKg} kg</T>}
        </Card>
      )}
      <Input label="How was your day?" value={text} onChangeText={setText} multiline numberOfLines={5} style={{ minHeight: 100, textAlignVertical: "top" }} placeholder="Observations, how you felt, anything worth remembering"
        hint={Platform.OS === "ios" ? "Tip: tap the microphone on the keyboard to dictate." : "Tip: tap the microphone on your keyboard to dictate."} />
      {JOURNAL_SCALES.map((k) => (
        <Card key={k} style={{ gap: 6 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <T v="callout" style={{ fontWeight: "600" }}>{SCALE_LABEL[k]}</T>
            <T v="caption" c="text3">{ratings[k] === null ? "not rated" : ratings[k] === 1 ? SCALE_HINT[k][0] : ratings[k] === 5 ? SCALE_HINT[k][1] : `${ratings[k]} of 5`}</T>
          </Row>
          <Row gap={8}>
            {[1, 2, 3, 4, 5].map((n) => <Chip key={n} label={String(n)} on={ratings[k] === n} onPress={() => setRatings({ ...ratings, [k]: ratings[k] === n ? null : n })} />)}
          </Row>
          <Row style={{ justifyContent: "space-between" }}><T v="caption" c="text3">1 = {SCALE_HINT[k][0]}</T><T v="caption" c="text3">5 = {SCALE_HINT[k][1]}</T></Row>
        </Card>
      ))}
      <Input label="Meal experiences" value={meals} onChangeText={setMeals} multiline placeholder="What worked, what was hard to finish" />
      <Input label="Challenges" value={challenges} onChangeText={setChallenges} multiline />
      <Input label="Personal achievements" value={wins} onChangeText={setWins} multiline />
      <Input label="Tags" value={tags} onChangeText={setTags} autoCapitalize="none" placeholder="e.g. travel, low-appetite, new-recipe" hint="Separate with commas" />
      <Card pad={false}><ToggleRow title="Private note" subtitle="Left out of exports unless you tick it" icon="lock-closed-outline" value={priv} onChange={setPriv} /></Card>
      <Note icon="information-circle-outline">If something hurts or feels wrong repeatedly, speak to a doctor. This journal is for your own notes and doesn't diagnose anything.</Note>
      <Button icon="checkmark" title="Save entry" onPress={save} />
      {id && <Button kind="ghost" icon="trash-outline" title="Delete entry" onPress={remove} />}
      <View style={{ height: 24 }} />
    </Screen>
  );
}
