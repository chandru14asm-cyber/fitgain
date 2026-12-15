import DateTimePicker from "@react-native-community/datetimepicker";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Platform, View } from "react-native";
import { getDB } from "@/core/db";
import { addExtraMeal, addItemToMeal } from "@/core/mealLog";
import type { Food, Unit } from "@/core/types";
import { formatQty } from "@/core/nutrition";
import { hhmmNow, hmToLocalDate, localHM, todayKey } from "@/core/time";
import { run } from "@/state/ui";
import { useLive } from "@/state/live";
import { Button, Card, IconButton, Input, Row, Screen, T } from "@/ui/kit";
import { FoodPicker } from "@/ui/food";

/** Add a food to an existing meal, or log an extra meal/snack. */
export default function AddFood() {
  const { mealId, date } = useLocalSearchParams<{ mealId?: string; date?: string }>();
  const meal = useLive((db) => (mealId ? db.mealLogs.get(mealId) : Promise.resolve(undefined)), [mealId]);
  const [title, setTitle] = useState("Extra snack");
  const [time, setTime] = useState(hhmmNow());
  const [items, setItems] = useState<{ food: Food; qty: number; unit: Unit }[]>([]);
  const [picking, setPicking] = useState(true);
  const db = getDB();

  if (mealId) {
    return (
      <Screen padBottom={false}>
        <T v="title2">Add to {meal?.title ?? "meal"}</T>
        <T v="sub" c="text2">Added foods count as eaten.</T>
        <FoodPicker confirmLabel="Add as eaten" onPick={async (f, q, u) => { if (await run(() => addItemToMeal(db, mealId, f, q, u), `Added ${f.name}`)) router.back(); }} />
      </Screen>
    );
  }
  return (
    <Screen padBottom={false}>
      <T v="title2">Extra meal or snack</T>
      <Card style={{ gap: 10 }}>
        <Input label="Name" value={title} onChangeText={setTitle} />
        <Row gap={8} style={{ justifyContent: "space-between" }}>
          <T v="sub" c="text2" style={{ fontWeight: "600" }}>Time</T>
          <DateTimePicker value={hmToLocalDate(time)} mode="time" display={Platform.OS === "ios" ? "compact" : "default"} onChange={(_, d) => d && setTime(localHM(d))} />
        </Row>
      </Card>
      {items.map((i, k) => (
        <Card key={k} pad={false}>
          <Row style={{ padding: 12 }}>
            <T style={{ flex: 1 }}>{i.food.name}</T>
            <T c="text2">{formatQty(i.qty, i.unit)}</T>
            <IconButton icon="trash-outline" label={`Remove ${i.food.name}`} onPress={() => setItems(items.filter((_, j) => j !== k))} />
          </Row>
        </Card>
      ))}
      {picking ? (
        <FoodPicker confirmLabel="Add to this meal" onPick={(food, qty, unit) => { setItems([...items, { food, qty, unit }]); setPicking(false); }} />
      ) : (
        <View style={{ gap: 8 }}>
          <Button kind="secondary" icon="add" title="Another food" onPress={() => setPicking(true)} />
          <Button title="Save meal" onPress={async () => {
            const ok = await run(async () => {
              if (!items.length) throw new Error("Add at least one food");
              await addExtraMeal(db, date ?? todayKey(), time, title.trim() || "Extra meal", items);
            }, "Extra meal logged");
            if (ok) router.back();
          }} />
        </View>
      )}
    </Screen>
  );
}
