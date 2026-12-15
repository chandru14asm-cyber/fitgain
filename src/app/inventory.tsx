import { useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { buyUnitFor, toBuyUnits } from "@/core/grocery";
import { deductEaten } from "@/core/groceryActions";
import { GROCERY_CATEGORIES, type Food } from "@/core/types";
import { useClock } from "@/state/hooks";
import { useT } from "@/state/i18n";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Button, Card, Chip, Group, Input, ListItem, Row, Screen, Stepper, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";

const fmt = (n: number, u: string) => (u === "piece" ? `${Math.round(n * 10) / 10} pc` : n >= 1000 ? `${(n / 1000).toFixed(2)} ${u === "ml" ? "L" : "kg"}` : `${Math.round(n)} ${u}`);

export default function Inventory() {
  const { today } = useClock();
  const { lang } = useT();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const d = useLive(async (db) => {
    const [foods, inv, prices, deducted] = await Promise.all([db.foods.toArray(), db.inventory.toArray(), db.prices.toArray(), db.meta.get(`deducted:${today}`)]);
    return { foods: foods.filter((f) => f.groceryCategory), inv: new Map(inv.map((i) => [i.foodId, i])), prices: new Map(prices.map((p) => [p.foodId, p])), deducted: !!deducted };
  }, [today]);
  if (!d) return null;
  const list = d.foods.filter((f) => !q || `${f.name} ${f.nameTa} ${f.aliases.join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  const stocked = d.foods.filter((f) => (d.inv.get(f.id)?.qty ?? 0) > 0).length;
  return (
    <Screen>
      <Card style={{ gap: 8 }}>
        <T v="sub">Keep rough amounts of what you have at home. The grocery list subtracts these so you don't buy twice, and "What should I eat now?" prefers them. {stocked} items in stock.</T>
        <Button kind="secondary" icon="remove-circle-outline" disabled={d.deducted} title={d.deducted ? "Today's meals already deducted" : "Deduct today's eaten meals"}
          onPress={() => run(() => deductEaten(getDB(), today), "Inventory updated from today's eaten meals")} />
      </Card>
      <Input placeholder="Search ingredients" value={q} onChangeText={setQ} clearButtonMode="while-editing" accessibilityLabel="Search ingredients" />
      {GROCERY_CATEGORIES.map((cat) => {
        const items = list.filter((f) => f.groceryCategory === cat);
        if (!items.length) return null;
        return (
          <Group key={cat} title={cat}>
            {items.map((f) => {
              const inv = d.inv.get(f.id);
              return (
                <View key={f.id}>
                  <ListItem title={lang === "ta" && f.nameTa ? f.nameTa : f.name} chevron={false}
                    right={<T v="sub" c={inv && inv.qty > 0 ? "text" : "text3"} style={{ fontWeight: inv && inv.qty > 0 ? "600" : "400" }}>{inv && inv.qty > 0 ? fmt(inv.qty, inv.unit) : "none"}</T>}
                    onPress={() => setEdit(edit === f.id ? null : f.id)} />
                  {edit === f.id && <Editor food={f} unit={buyUnitFor(f, d.prices.get(f.id))} current={inv?.unit === buyUnitFor(f, d.prices.get(f.id)) ? inv.qty : 0} onClose={() => setEdit(null)} />}
                </View>
              );
            })}
          </Group>
        );
      })}
    </Screen>
  );
}

function Editor({ food, unit, current, onClose }: { food: Food; unit: "g" | "ml" | "piece"; current: number; onClose: () => void }) {
  const c = useColors();
  const [v, setV] = useState(current);
  return (
    <View style={{ backgroundColor: c.cardAlt, padding: 14, gap: 10 }}>
      <Stepper label={`Amount (${unit === "piece" ? "pieces" : unit})`} value={v} onChange={setV} step={unit === "piece" ? 1 : 100} min={0} max={100000} unit={unit === "piece" ? "pc" : unit} />
      <Row gap={6} wrap>{(unit === "piece" ? [0, 6, 12, 30] : [0, 250, 500, 1000, 5000]).map((x) => <Chip key={x} label={unit === "piece" ? `${x} pc` : x >= 1000 ? `${x / 1000} ${unit === "ml" ? "L" : "kg"}` : `${x} ${unit}`} on={v === x} onPress={() => setV(x)} />)}</Row>
      <T v="caption" c="text2">{food.state === "raw" ? "Enter the raw (uncooked) amount. " : ""}{unit !== "piece" && food.unitGrams.piece ? `1 piece ≈ ${toBuyUnits(food, food.unitGrams.piece, unit)} ${unit}.` : ""}</T>
      <Row gap={8}>
        <View style={{ flex: 1 }}><Button small kind="secondary" title="Cancel" onPress={onClose} /></View>
        <View style={{ flex: 1 }}><Button small title="Save" onPress={async () => { const ok = await run(() => getDB().inventory.put({ foodId: food.id, qty: v, unit, updatedAt: Date.now() }), "Saved"); if (ok) onClose(); }} /></View>
      </Row>
    </View>
  );
}
