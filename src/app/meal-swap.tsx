import { router, Stack, useLocalSearchParams } from "expo-router";
import { Alert } from "react-native";
import { getDB } from "@/core/db";
import { formatDay } from "@/core/time";
import { mealPlannedNutrients } from "@/core/mealLog";
import { slotTitle, swapMeal, swapOptionsFor, type MealOption } from "@/core/mealSwaps";
import { useLive } from "@/state/live";
import { dietAllow, loadDietContext } from "@/core/diet/engine";
import { run } from "@/state/ui";
import { MealOptionCard } from "@/ui/nutrition/MealOptionCard";
import { Card, Empty, Note, Screen, T } from "@/ui/kit";

/** Swap a whole meal for another meal of the SAME meal time. */
export default function MealSwap() {
  const { mealId } = useLocalSearchParams<{ mealId: string }>();
  const d = useLive(async (db) => {
    const meal = await db.mealLogs.get(mealId);
    if (!meal) return null;
    const templates = await db.mealTemplates.toArray();
    const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
    return { meal, options: swapOptionsFor(meal, templates, foods, dietAllow(await loadDietContext(db))) };
  }, [mealId]);
  if (d === undefined) return <Screen><T c="text2">Loading…</T></Screen>;
  if (!d) return <Screen><Note tone="warn">This meal no longer exists.</Note></Screen>;
  const { meal, options } = d;
  const title = slotTitle(meal.slot);
  const current = mealPlannedNutrients(meal);
  const eatenAny = meal.items.some((i) => i.status !== "planned");

  const choose = (o: MealOption) => {
    const go = () => run(() => swapMeal(getDB(), meal.id, o), `${title} swapped`).then((ok) => { if (ok) router.back(); });
    if (eatenAny) {
      Alert.alert("Replace this meal?", "You've already ticked or changed some foods in this meal. Swapping clears those and puts in the new meal as planned.", [
        { text: "Cancel", style: "cancel" }, { text: "Swap", style: "destructive", onPress: go },
      ]);
    } else go();
  };

  return (
    <Screen padBottom={false}>
      <Stack.Screen options={{ title: `Swap ${title.toLowerCase()}` }} />
      <T v="sub" c="text2">Only {title.toLowerCase()} options are shown. Calories and protein are compared with the meal you have now. Only {formatDay(meal.date, { weekday: "long", day: "numeric", month: "short" })} changes; your weekly plan stays the same.</T>
      {options.length === 0
        ? <Card><Empty title="No other options" body={`There are no other ${title.toLowerCase()} meals yet.`} /></Card>
        : options.map((o) => <MealOptionCard key={o.id} option={o} compareTo={current} actionLabel="Use this meal" onAction={() => choose(o)} />)}
    </Screen>
  );
}
