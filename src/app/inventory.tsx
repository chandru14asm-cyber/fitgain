import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { buyUnitFor, packetSizeOf, toBuyUnits } from "@/core/grocery";
import { deductEaten, loadStockedAt, markStocked } from "@/core/groceryActions";
import { perishableAlerts, STORAGE_LABEL, storageFor } from "@/core/storage";
import { GROCERY_CATEGORIES, type Food, type PriceEntry } from "@/core/types";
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
    const [foods, inv, prices, deducted, stockedAt] = await Promise.all([db.foods.toArray(), db.inventory.toArray(), db.prices.toArray(), db.meta.get(`deducted:${today}`), loadStockedAt(db)]);
    return { all: new Map(foods.map((f) => [f.id, f])), foods: foods.filter((f) => f.groceryCategory), inv: new Map(inv.map((i) => [i.foodId, i])), prices: new Map(prices.map((p) => [p.foodId, p])), deducted: !!deducted, stockedAt };
  }, [today]);
  if (!d) return null;
  const list = d.foods.filter((f) => !q || `${f.name} ${f.nameTa} ${f.aliases.join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  const alerts = perishableAlerts(d.all, d.inv, d.stockedAt, Date.now());
  const stocked = d.foods.filter((f) => (d.inv.get(f.id)?.qty ?? 0) > 0).length;
  return (
    <Screen>
      <Card style={{ gap: 8 }}>
        <T v="sub">Keep rough amounts of what you have at home. The grocery list subtracts these so you don't buy twice, and "What should I eat now?" prefers them. {stocked} items in stock.</T>
        <Button kind="secondary" icon="remove-circle-outline" disabled={d.deducted} title={d.deducted ? "Today's meals already deducted" : "Deduct today's eaten meals"}
          onPress={() => run(() => deductEaten(getDB(), today), "Inventory updated from today's eaten meals")} />
      </Card>
      {alerts.length > 0 && (
        <Card style={{ gap: 6 }}>
          <T v="headline">{lang === "ta" ? "விரைவில் பயன்படுத்தவும்" : "Use these soon"}</T>
          {alerts.map((a) => (
            <T key={a.foodId} v="sub" c={a.level === "past" ? "danger" : "warn"}>
              • {lang === "ta" && a.nameTa ? a.nameTa : a.name}: {a.level === "past" ? "check before cooking, may be past its best" : a.level === "use-today" ? "use today" : "use by tomorrow"} ({STORAGE_LABEL[a.place].en.toLowerCase()}, ~{a.ageDays} days since stocked)
            </T>
          ))}
          <T v="caption" c="text3">Estimated from when you last stocked it. General guidance, not a safety guarantee.</T>
        </Card>
      )}
      <Button kind="secondary" icon="nutrition-outline" title="Add nuts or seeds to a meal" onPress={() => router.push("/nuts-seeds")} />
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
                  <ListItem title={lang === "ta" && f.nameTa ? f.nameTa : f.name} subtitle={`${lang === "ta" ? STORAGE_LABEL[storageFor(f).place].ta : STORAGE_LABEL[storageFor(f).place].en}${storageFor(f).perishable ? " · perishable" : ""}`} chevron={false}
                    right={<T v="sub" c={inv && inv.qty > 0 ? "text" : "text3"} style={{ fontWeight: inv && inv.qty > 0 ? "600" : "400" }}>{inv && inv.qty > 0 ? fmt(inv.qty, inv.unit) : "none"}</T>}
                    onPress={() => setEdit(edit === f.id ? null : f.id)} />
                  {edit === f.id && <Editor food={f} price={d.prices.get(f.id)} unit={buyUnitFor(f, d.prices.get(f.id))} current={inv?.unit === buyUnitFor(f, d.prices.get(f.id)) ? inv.qty : 0} onClose={() => setEdit(null)} />}
                </View>
              );
            })}
          </Group>
        );
      })}
    </Screen>
  );
}

type EntryUnit = "base" | "big" | "packet";

function Editor({ food, price, unit, current, onClose }: { food: Food; price?: PriceEntry; unit: "g" | "ml" | "piece"; current: number; onClose: () => void }) {
  const c = useColors();
  const [v, setV] = useState(current);
  const [entry, setEntry] = useState<EntryUnit>("base");
  const size = packetSizeOf(price);
  const big = unit === "g" ? "kg" : unit === "ml" ? "litre" : null;
  // v is always kept in the stock unit (g, ml or pieces); packets and kg/litre are entry shortcuts
  const mult = entry === "packet" && size ? size : entry === "big" ? 1000 : 1;
  const shown = v / mult;
  const label = entry === "packet" ? "packets" : entry === "big" ? big : unit === "piece" ? "pieces" : unit;
  const step = entry === "base" ? (unit === "piece" ? 1 : 100) : entry === "packet" ? 1 : 0.25;
  return (
    <View style={{ backgroundColor: c.cardAlt, padding: 14, gap: 10 }}>
      {(big || size) && (
        <Row gap={6} wrap>
          <Chip label={unit === "piece" ? "Pieces" : unit} on={entry === "base"} onPress={() => setEntry("base")} />
          {big && <Chip label={big === "kg" ? "Kilograms" : "Litres"} on={entry === "big"} onPress={() => setEntry("big")} />}
          {size && <Chip label={`Packets (${size} ${unit})`} on={entry === "packet"} onPress={() => setEntry("packet")} />}
        </Row>
      )}
      <Stepper label={`Amount (${label})`} value={Math.round(shown * 1000) / 1000} onChange={(n) => setV(Math.round(n * mult * 1000) / 1000)} step={step} decimals={entry === "big" ? 2 : 0} min={0} max={100000} unit={entry === "base" ? (unit === "piece" ? "pc" : unit) : entry === "big" ? (big === "kg" ? "kg" : "L") : "pkt"} />
      <Row gap={6} wrap>{(unit === "piece" ? [0, 6, 12, 30] : [0, 250, 500, 1000, 5000]).map((x) => <Chip key={x} label={unit === "piece" ? `${x} pc` : x >= 1000 ? `${x / 1000} ${unit === "ml" ? "L" : "kg"}` : `${x} ${unit}`} on={v === x} onPress={() => setV(x)} />)}</Row>
      <T v="caption" c="text2">{food.state === "raw" ? "Enter the raw (uncooked) amount. " : ""}{food.edibleFraction && food.edibleFraction < 1 ? "Weigh it as bought, with bone, shell or skin. " : ""}{unit !== "piece" && food.unitGrams.piece ? `1 piece ≈ ${toBuyUnits(food, food.unitGrams.piece, unit)} ${unit}.` : ""}</T>
      <Row gap={8}>
        <View style={{ flex: 1 }}><Button small kind="secondary" title="Cancel" onPress={onClose} /></View>
        <View style={{ flex: 1 }}><Button small title="Save" onPress={async () => {
          const ok = await run(async () => {
            await getDB().inventory.put({ foodId: food.id, qty: v, unit, updatedAt: Date.now() });
            if (v > current) await markStocked(getDB(), food.id);
          }, "Saved");
          if (ok) onClose();
        }} /></View>
      </Row>
    </View>
  );
}
