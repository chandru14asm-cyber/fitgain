import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { getDB } from "@/core/db";
import { BUDGET_SWAPS, CATEGORY_TA, type GroceryRow } from "@/core/grocery";
import { checkKey, loadGrocery, setActualPaid, togglePurchased, type GroceryPeriod } from "@/core/groceryActions";
import { GROCERY_CATEGORIES, type PriceEntry } from "@/core/types";
import { useClock } from "@/state/hooks";
import { useT } from "@/state/i18n";
import { useLive } from "@/state/live";
import { haptic, run } from "@/state/ui";
import { Button, Card, Chip, Group, IconButton, Input, Note, Row, Screen, Segmented, Stat, T, ToggleRow } from "@/ui/kit";
import { useColors } from "@/ui/theme";

const fmtQty = (q: number, u: GroceryRow["unit"]) => (u === "piece" ? `${q} pc` : u === "ml" ? (q >= 1000 ? `${(q / 1000).toFixed(2)} L` : `${q} ml`) : q >= 1000 ? `${(q / 1000).toFixed(2)} kg` : `${q} g`);
const inr = (n: number | null) => (n === null ? "–" : `₹${Math.round(n).toLocaleString("en-IN")}`);

export default function Grocery() {
  const c = useColors();
  const { today } = useClock();
  const { lang } = useT();
  const [period, setPeriod] = useState<GroceryPeriod>("week");
  const [useInv, setUseInv] = useState(true);
  const [edit, setEdit] = useState<string | null>(null);
  const d = useLive((db) => loadGrocery(db, period, today, useInv), [period, today, useInv]);
  if (!d) return null;
  const key = (r: GroceryRow) => checkKey(period, d.start, r.foodId);
  const total = d.rows.reduce((a, r) => a + (r.estPrice ?? 0), 0);
  const remaining = d.rows.filter((r) => r.toBuy > 0 && !d.checks.get(key(r))?.purchased);
  const remainingCost = remaining.reduce((a, r) => a + (r.estPrice ?? 0), 0);
  const expensive = d.rows.filter((r) => (r.estPrice ?? 0) > 0).sort((a, b) => (b.estPrice ?? 0) - (a.estPrice ?? 0)).slice(0, 5).map((r) => r.foodId);
  const swaps = BUDGET_SWAPS.filter((s) => expensive.includes(s.from));
  const monthlyEst = period === "week" ? total * 4.35 : total * 30.4;
  const overBudget = d.budget !== null && (d.spentMonth > d.budget || monthlyEst > d.budget);
  const rising = d.spentLastWeek > 0 && d.spentWeek > d.spentLastWeek * 1.15;

  return (
    <Screen>
      <Segmented<GroceryPeriod> value={period} onChange={setPeriod} options={[{ key: "today", label: "Today" }, { key: "tomorrow", label: "Tomorrow" }, { key: "week", label: "Next 7 days" }]} />
      <Row gap={10}>
        <Stat label="Still to buy" value={inr(remainingCost)} sub={`${remaining.length} items`} />
        <Stat label="List estimate" value={inr(total)} sub={`≈ ${inr(monthlyEst)} / month`} />
      </Row>
      <Row gap={10}>
        <Stat label="Spent this week" value={inr(d.spentWeek)} sub={`last week ${inr(d.spentLastWeek)}`} />
        <Stat label="Spent this month" value={inr(d.spentMonth)} sub={`today ${inr(d.spentToday)}${d.budget ? ` · budget ${inr(d.budget)}` : ""}`} tone={overBudget ? "danger" : undefined} />
      </Row>
      <Group>
        <ToggleRow icon="file-tray-stacked-outline" title="Subtract kitchen inventory" subtitle="Don't buy what you already have" value={useInv} onChange={setUseInv} />
      </Group>
      {period === "week" && d.extras.length > 0 && (
        <Card style={{ gap: 8 }}>
          <T v="sub">Includes {d.extras.length} recipe(s) you added from Recipes.</T>
          <Button small kind="secondary" title="Remove added recipes" onPress={() => run(() => getDB().meta.delete("groceryExtras"), "Cleared")} />
        </Card>
      )}
      {GROCERY_CATEGORIES.map((cat) => {
        const list = d.rows.filter((r) => r.category === cat);
        if (!list.length) return null;
        return (
          <Group key={cat} title={`${cat}${lang === "ta" ? ` · ${CATEGORY_TA[cat]}` : ""}`}>
            {list.map((r) => {
              const chk = d.checks.get(key(r));
              const done = !!chk?.purchased;
              return (
                <View key={r.foodId}>
                  <Row gap={12} style={{ paddingVertical: 10, paddingHorizontal: 16, minHeight: 56 }}>
                    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={`${r.name}, ${done ? "purchased" : "not purchased"}`} hitSlop={8}
                      onPress={() => { haptic.tap(); run(() => togglePurchased(getDB(), r, key(r), today, chk?.actualPrice ?? null), done ? `${r.name} unmarked` : `${r.name} purchased`); }}>
                      <Ionicons name={done ? "checkmark-circle" : "ellipse-outline"} size={28} color={done ? c.accent : c.text3} />
                    </Pressable>
                    <View style={{ flex: 1 }}>
                      <T v="callout" c={done ? "text3" : "text"} style={done ? { textDecorationLine: "line-through" } : undefined}>{lang === "ta" && r.nameTa ? r.nameTa : r.name}</T>
                      <T v="caption" c="text2">Need {fmtQty(r.required, r.unit)}{r.available ? ` · have ${fmtQty(r.available, r.unit)}` : ""} · buy {fmtQty(r.toBuy, r.unit)}</T>
                    </View>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Edit price of ${r.name}`} onPress={() => setEdit(edit === r.foodId ? null : r.foodId)} style={{ alignItems: "flex-end" }}>
                      <T v="num" style={{ fontSize: 15 }}>{inr(chk?.actualPrice ?? r.estPrice)}</T>
                      <T v="caption" c="text3">{chk?.actualPrice != null ? "paid" : r.priceEstimated ? "estimate" : "your price"} ✎</T>
                    </Pressable>
                  </Row>
                  {edit === r.foodId && <PriceEditor row={r} price={d.prices.get(r.foodId)} checkId={key(r)} onClose={() => setEdit(null)} />}
                </View>
              );
            })}
          </Group>
        );
      })}
      {swaps.length > 0 && (
        <Card style={{ gap: 6 }}>
          <T v="headline">Budget-friendly alternatives</T>
          {(overBudget || rising) && <Note tone="warn">{overBudget ? "You are above your monthly budget." : "Spending is up more than 15% on last week."}</Note>}
          {swaps.map((s) => <T key={s.from + s.to} v="sub">• {s.tip}</T>)}
        </Card>
      )}
      <BudgetCard budget={d.budget} />
      <Note>Raw amounts are calculated from your planned cooked dishes using recipe yields. Prices start as rough Tamil Nadu estimates marked "estimate"; tap a price to enter yours in INR. Ticking an item records the purchase and adds it to your kitchen inventory.</Note>
    </Screen>
  );
}

function BudgetCard({ budget }: { budget: number | null }) {
  const [v, setV] = useState(budget ? String(budget) : "");
  return (
    <Card style={{ gap: 8 }}>
      <Input label="Monthly food budget (₹)" hint="Optional. Used to flag overspending and suggest cheaper swaps." keyboardType="number-pad" value={v} onChangeText={setV} />
      <Button small kind="secondary" title="Save budget" onPress={() => run(async () => {
        const n = v.trim() ? Number(v) : null;
        if (n !== null && !(n >= 0)) throw new Error("Enter a budget of 0 or more");
        await getDB().meta.put({ key: "monthlyBudget", value: n });
      }, "Budget saved")} />
    </Card>
  );
}

function PriceEditor({ row, price, checkId, onClose }: { row: GroceryRow; price?: PriceEntry; checkId: string; onClose: () => void }) {
  const c = useColors();
  const [p, setP] = useState(price ? String(price.price) : "");
  const [per, setPer] = useState<PriceEntry["per"]>(price?.per ?? (row.unit === "piece" ? "piece" : row.unit === "ml" ? "litre" : "kg"));
  const [paid, setPaid] = useState("");
  return (
    <View style={{ backgroundColor: c.cardAlt, padding: 14, gap: 10 }}>
      <Row gap={8} style={{ alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}><Input label="Local price (₹)" keyboardType="decimal-pad" value={p} onChangeText={setP} /></View>
        {(["kg", "litre", "piece"] as const).map((x) => <Chip key={x} label={`per ${x}`} on={per === x} onPress={() => setPer(x)} />)}
      </Row>
      <Button small title="Save price" onPress={async () => {
        const v = Number(p);
        const ok = await run(async () => { if (p.trim() === "" || !(v >= 0)) throw new Error("Enter a price of 0 or more"); await getDB().prices.put({ foodId: row.foodId, price: v, per, estimated: false, updatedAt: Date.now() }); }, "Price saved");
        if (ok) onClose();
      }} />
      <Row gap={8} style={{ alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}><Input label="Actual amount paid (₹)" keyboardType="decimal-pad" value={paid} onChangeText={setPaid} /></View>
        <Button small kind="secondary" title="Save paid" disabled={!paid} onPress={async () => { const ok = await run(() => setActualPaid(getDB(), checkId, Number(paid)), "Saved"); if (ok) onClose(); }} />
      </Row>
      <Row><T v="caption" c="text2" style={{ flex: 1 }}>Paid amounts count towards spending once the item is ticked.</T><IconButton icon="close" label="Close price editor" onPress={onClose} /></Row>
    </View>
  );
}
