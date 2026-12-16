import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { slotOptions, slotTitle, SWAP_SLOTS } from "@/core/mealSwaps";
import type { MealSlot } from "@/core/types";
import { useLive } from "@/state/live";
import { dietAllow, loadDietContext } from "@/core/diet/engine";
import { useClock } from "@/state/hooks";
import { Button, Card, Empty, Note, Screen, Segmented, T } from "@/ui/kit";
import { MealOptionCard } from "@/ui/nutrition/MealOptionCard";

const SHORT: Record<string, string> = { morning: "Early", breakfast: "Breakfast", midmorning: "Mid-morning", lunch: "Lunch", evening: "Evening", dinner: "Dinner", bedtime: "Bedtime" };

/** Browse replacement meals grouped by meal time. Each meal time shows only its own options. */
export default function MealSwaps() {
  const params = useLocalSearchParams<{ slot?: MealSlot }>();
  const [slot, setSlot] = useState<MealSlot>(params.slot && SWAP_SLOTS.includes(params.slot) ? params.slot : "breakfast");
  const { today } = useClock();
  const d = useLive(async (db) => {
    const templates = await db.mealTemplates.toArray();
    const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
    const allow = dietAllow(await loadDietContext(db));
    const todayMeal = (await db.mealLogs.where("date").equals(today).toArray()).find((m) => m.slot === slot && m.source === "plan");
    return { options: slotOptions(slot, templates, foods, allow), todayMeal };
  }, [slot, today]);
  return (
    <Screen padBottom={false}>
      <Segmented<MealSlot> scroll value={slot} onChange={setSlot} options={SWAP_SLOTS.map((s) => ({ key: s, label: SHORT[s] }))} />
      <T v="sub" c="text2">Replacement meals for {slotTitle(slot).toLowerCase()} only. "In your plan" meals come from your weekly plan; "Alternative" meals are extra choices for the same time.</T>
      {d?.todayMeal && <Button kind="secondary" icon="swap-horizontal" title={`Swap today's ${slotTitle(slot).toLowerCase()}`} onPress={() => router.push({ pathname: "/meal-swap", params: { mealId: d.todayMeal!.id } })} />}
      {!d ? null : d.options.length === 0
        ? <Card><Empty title="No options" /></Card>
        : d.options.map((o) => <MealOptionCard key={o.id} option={o} />)}
      <Note icon="information-circle-outline">To swap a meal on a given day, open that meal on the Nutrition tab and tap "Swap meal".</Note>
    </Screen>
  );
}
