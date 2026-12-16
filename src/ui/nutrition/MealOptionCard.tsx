import type { MealOption } from "@/core/mealSwaps";
import type { Nutrients } from "@/core/types";
import { formatQty } from "@/core/nutrition";
import { WEEKDAYS_SHORT } from "@/core/time";
import { useLive } from "@/state/live";
import { Badge, Button, Card, Row, T } from "../kit";
import { MacroLine } from "../food";

export function MealOptionCard({ option, compareTo, actionLabel, onAction }: { option: MealOption; compareTo?: Nutrients; actionLabel?: string; onAction?: () => void }) {
  const names = useLive(async (db) => new Map((await Promise.all(option.items.map((i) => db.foods.get(i.foodId)))).filter((f) => !!f).map((f) => [f!.id, f!.name])), [option.id]);
  const dk = compareTo ? option.nutrients.kcal - compareTo.kcal : 0;
  const dp = compareTo ? option.nutrients.protein - compareTo.protein : 0;
  return (
    <Card style={{ gap: 6 }}>
      <T v="headline">{option.title}</T>
      {option.items.map((i) => <T key={i.foodId + i.qty} v="sub" c="text2">• {formatQty(i.qty, i.unit)} {names?.get(i.foodId) ?? i.foodId}</T>)}
      <MacroLine n={option.nutrients} />
      {compareTo && (
        <T v="caption" c={dk < -80 || dp < -5 ? "warn" : "text2"}>
          {dk >= 0 ? "+" : ""}{Math.round(dk)} kcal · {dp >= 0 ? "+" : ""}{dp.toFixed(1)} g protein vs current meal
        </T>
      )}
      <Row gap={6} wrap>
        {option.source === "plan"
          ? <Badge tone="muted" label={`In your plan: ${option.weekdays.map((w) => WEEKDAYS_SHORT[w]).join(", ")}`} />
          : <Badge tone="accent" label="Alternative" />}
      </Row>
      {onAction && <Button small title={actionLabel ?? "Use"} onPress={onAction} />}
    </Card>
  );
}
