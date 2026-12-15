import { Ionicons } from "@expo/vector-icons";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { addExtraMeal, dayNutrients, getDayMeals, nextMeal } from "@/core/mealLog";
import { whatToEatNow } from "@/core/replacement";
import { formatQty } from "@/core/nutrition";
import { formatTime12, hhmmNow, timeToMinutes } from "@/core/time";
import { useLive } from "@/state/live";
import { useClock, useTargets } from "@/state/hooks";
import { useFoodCtx } from "@/state/foodCtx";
import { run } from "@/state/ui";
import { Badge, Button, Card, Empty, Note, Row, Screen, T } from "@/ui/kit";
import { MacroLine } from "@/ui/food";
import { useColors } from "@/ui/theme";

export default function EatNow() {
  const c = useColors();
  const { today, minutes } = useClock();
  const targets = useTargets(today);
  const meals = useLive((db) => getDayMeals(db, today), [today]);
  const fc = useFoodCtx();
  if (!meals || !targets || !fc) return <Screen><T c="text2">Loading…</T></Screen>;
  const n = dayNutrients(meals);
  const remaining = { kcal: targets.kcal - n.kcal, protein: targets.protein - n.protein, carbs: targets.carbs - n.carbs, fat: targets.fat - n.fat, fibre: Math.max(0, targets.fibreMin - n.fibre) };
  const nm = nextMeal(meals, minutes);
  const toNext = nm ? timeToMinutes(nm.time) - minutes : null;
  const opts = whatToEatNow(remaining, fc.foods, fc.ctx(remaining), { minutesToNextMeal: toNext });

  return (
    <Screen>
      <Card style={{ gap: 6 }}>
        <Row gap={8}><Ionicons name="sparkles" size={20} color={c.accent} /><T v="headline">Remaining today</T></Row>
        <Row gap={8}>
          <Pill label="Calories" value={`${Math.max(0, Math.round(remaining.kcal))} kcal`} />
          <Pill label="Protein" value={`${Math.max(0, Math.round(remaining.protein))} g`} />
          <Pill label="Carbs" value={`${Math.max(0, Math.round(remaining.carbs))} g`} />
          <Pill label="Fat" value={`${Math.max(0, Math.round(remaining.fat))} g`} />
        </Row>
        {nm && toNext !== null && toNext >= 0 && <T v="sub" c="text2">Next planned meal: {nm.title} at {formatTime12(nm.time)}{toNext < 90 ? ", so these are small snacks." : "."}</T>}
        {fc.im.size === 0 && <Note tone="warn" icon="basket-outline">Add what you have at home in More → Kitchen inventory so suggestions prefer foods already in your kitchen.</Note>}
      </Card>
      {opts.length === 0 ? (
        <Card><Empty icon="checkmark-done-circle-outline" title="You're on target for today" body="Calories and protein targets are met. No extra food needed." /></Card>
      ) : opts.map((o) => (
        <Card key={o.food.id} style={{ gap: 6 }}>
          <T v="headline">{formatQty(o.qty, o.unit)} {o.food.name}</T>
          <MacroLine n={o.nutrients} />
          <Row gap={6} wrap>
            {o.inKitchen && <Badge label="In kitchen" />}
            {o.costInr !== null && <Badge tone="muted" label={`≈ ₹${o.costInr.toFixed(0)}`} />}
          </Row>
          <T v="caption" c="text2">{o.why}</T>
          <Button small title="I ate this" icon="checkmark" onPress={() => run(() => addExtraMeal(getDB(), today, hhmmNow(), "Snack", [{ food: o.food, qty: o.qty, unit: o.unit }]), `Logged ${o.food.name}`)} />
        </Card>
      ))}
      <T v="caption" c="text2">How this works: rule-based, on your phone, no AI service. It fills remaining calories and protein with affordable vegetarian and egg foods, sizes the portion to the time until your next meal, and prefers food in your kitchen. Nothing is logged until you tap "I ate this".</T>
    </Screen>
  );
}

function Pill({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.cardAlt, borderRadius: 12, padding: 8 }}>
      <T v="caption" c="text2">{label}</T>
      <T v="sub" style={{ fontWeight: "700" }}>{value}</T>
    </View>
  );
}
