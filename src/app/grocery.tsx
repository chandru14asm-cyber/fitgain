import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { getDB } from "@/core/db";
import { BUDGET_SWAPS, CATEGORY_TA, type GroceryRow } from "@/core/grocery";
import { foodEconomics, summariseCost } from "@/core/costMetrics";
import { perishableAlerts, STORAGE_LABEL, storageFor, buyFreshAdvice, type StorageClass } from "@/core/storage";
import { router } from "expo-router";
import { checkKey, loadGrocery, setActualPaid, togglePurchased, type GroceryPeriod } from "@/core/groceryActions";
import { GROCERY_CATEGORIES, type Food, type PriceEntry } from "@/core/types";
import { useClock } from "@/state/hooks";
import { useT } from "@/state/i18n";
import { useLive } from "@/state/live";
import { haptic, run } from "@/state/ui";
import { Button, Card, Chip, Group, IconButton, Input, ListItem, Note, Row, Screen, Segmented, Stat, T, ToggleRow } from "@/ui/kit";
import { useColors } from "@/ui/theme";

/** g/kg, ml/L, pieces, or packets, whichever suits the amount. */
export const fmtQty = (q: number, u: GroceryRow["unit"], packets?: number) => {
  const base = u === "piece" ? `${q} pc` : u === "ml" ? (q >= 1000 ? `${(q / 1000).toFixed(2)} L` : `${q} ml`) : q >= 1000 ? `${(q / 1000).toFixed(2)} kg` : `${q} g`;
  return packets ? `${packets} packet${packets === 1 ? "" : "s"} (${base})` : base;
};
const inr = (n: number | null) => (n === null ? "–" : `₹${Math.round(n).toLocaleString("en-IN")}`);
const inr2 = (n: number) => `₹${n >= 100 ? Math.round(n) : n.toFixed(1)}`;

export default function Grocery() {
  const c = useColors();
  const { today } = useClock();
  const { lang } = useT();
  const [period, setPeriod] = useState<GroceryPeriod>("week");
  const [useInv, setUseInv] = useState(true);
  const [edit, setEdit] = useState<string | null>(null);
  const [by, setBy] = useState<"category" | "storage">("category");
  const L = (en: string, ta: string) => (lang === "ta" ? ta : en);
  const d = useLive((db) => loadGrocery(db, period, today, useInv), [period, today, useInv]);
  if (!d) return null;
  const key = (r: GroceryRow) => checkKey(period, d.start, r.foodId);
  const total = d.rows.reduce((a, r) => a + (r.estPrice ?? 0), 0);
  const remaining = d.rows.filter((r) => r.toBuy > 0 && !d.checks.get(key(r))?.purchased);
  const remainingCost = remaining.reduce((a, r) => a + (r.estPrice ?? 0), 0);
  const expensive = d.rows.filter((r) => (r.estPrice ?? 0) > 0).sort((a, b) => (b.estPrice ?? 0) - (a.estPrice ?? 0)).slice(0, 5).map((r) => r.foodId);
  const swaps = BUDGET_SWAPS.filter((s) => expensive.includes(s.from));
  const summary = summariseCost(total, d.days);
  const monthlyEst = summary.monthly;
  const overBudget = d.budget !== null && (d.spentMonth > d.budget || monthlyEst > d.budget);
  const alerts = perishableAlerts(d.foods, d.inventory, d.stockedAt, Date.now());
  const missing = d.rows.filter((r) => r.estPrice === null);
  const groups: { key: string; title: string; rows: GroceryRow[] }[] = by === "category"
    ? GROCERY_CATEGORIES.map((cat) => ({ key: cat, title: `${cat}${lang === "ta" ? ` · ${CATEGORY_TA[cat]}` : ""}`, rows: d.rows.filter((r) => r.category === cat) }))
    : (["fridge", "freezer", "pantry", "counter"] as StorageClass[]).map((pl) => ({
        key: pl,
        title: lang === "ta" ? STORAGE_LABEL[pl].ta : STORAGE_LABEL[pl].en,
        rows: d.rows.filter((r) => { const f = d.foods.get(r.foodId); return f ? storageFor(f).place === pl : pl === "pantry"; }),
      }));
  const rising = d.spentLastWeek > 0 && d.spentWeek > d.spentLastWeek * 1.15;

  return (
    <Screen>
      <Segmented<GroceryPeriod> value={period} onChange={setPeriod} options={[{ key: "today", label: "Today" }, { key: "tomorrow", label: "Tomorrow" }, { key: "week", label: "Next 7 days" }]} />
      {d.servings > 1 && <Note icon="people-outline">Quantities are for {d.servings} people (household servings in your personal settings).</Note>}
      <Row gap={10}>
        <Stat label="Still to buy" value={inr(remainingCost)} sub={`${remaining.length} items`} />
        <Stat label="List estimate" value={inr(total)} sub={`≈ ${inr(monthlyEst)} / month`} />
      </Row>
      <Row gap={10}>
        <Stat label="Spent this week" value={inr(d.spentWeek)} sub={`last week ${inr(d.spentLastWeek)}`} />
        <Stat label="Spent this month" value={inr(d.spentMonth)} sub={`today ${inr(d.spentToday)}${d.budget ? ` · budget ${inr(d.budget)}` : ""}`} tone={overBudget ? "danger" : undefined} />
      </Row>
      <Card style={{ gap: 8 }}>
        <T v="headline">{L("Cost of this list", "இந்த பட்டியலின் செலவு")}</T>
        <Row gap={10}>
          <Stat label={L("Per day", "ஒரு நாள்")} value={inr(summary.daily)} />
          <Stat label={L("Per week", "ஒரு வாரம்")} value={inr(summary.weekly)} />
          <Stat label={L("Per month", "ஒரு மாதம்")} value={inr(summary.monthly)} />
        </Row>
        {missing.length > 0 && (
          <T v="caption" c="warn">{L(`${missing.length} item(s) have no price yet and are left out of these totals: tap "add price" on them.`, `${missing.length} பொருட்களுக்கு விலை இல்லை; மொத்தத்தில் சேர்க்கப்படவில்லை.`)}</T>
        )}
      </Card>
      {alerts.length > 0 && (
        <Card style={{ gap: 6 }}>
          <T v="headline">{L("Use these soon", "இவற்றை விரைவில் பயன்படுத்துங்கள்")}</T>
          {alerts.map((a) => (
            <T key={a.foodId} v="sub" c={a.level === "past" ? "danger" : "warn"}>
              • {lang === "ta" && a.nameTa ? a.nameTa : a.name}: {a.level === "past" ? L("check before cooking, may be past its best", "சமைக்கும் முன் சரிபார்க்கவும்") : a.level === "use-today" ? L("use today", "இன்றே பயன்படுத்துங்கள்") : L("use by tomorrow", "நாளைக்குள்")} ({STORAGE_LABEL[a.place].en.toLowerCase()}, ~{a.ageDays} {L("days since stocked", "நாள் முன் வாங்கியது")})
            </T>
          ))}
          <T v="caption" c="text3">{L("Estimated from when you last stocked it. General guidance, not a safety guarantee.", "கடைசியாக வாங்கிய நாளிலிருந்து மதிப்பீடு. பொதுவான வழிகாட்டி மட்டுமே.")}</T>
        </Card>
      )}
      <Group>
        <ToggleRow icon="file-tray-stacked-outline" title="Subtract kitchen inventory" subtitle="Don't buy what you already have" value={useInv} onChange={setUseInv} />
      </Group>
      <Segmented<"category" | "storage"> value={by} onChange={setBy} options={[{ key: "category", label: L("By category", "வகை வாரியாக") }, { key: "storage", label: L("By storage", "சேமிப்பு வாரியாக") }]} />
      {period === "week" && d.extras.length > 0 && (
        <Card style={{ gap: 8 }}>
          <T v="sub">Includes {d.extras.length} recipe(s) you added from Recipes.</T>
          <Button small kind="secondary" title="Remove added recipes" onPress={() => run(() => getDB().meta.delete("groceryExtras"), "Cleared")} />
        </Card>
      )}
      {groups.map((grp) => {
        const list = grp.rows;
        if (!list.length) return null;
        return (
          <Group key={grp.key} title={grp.title}>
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
                      <T v="caption" c="text2">Need {fmtQty(r.required, r.unit)}{r.available ? ` · have ${fmtQty(r.available, r.unit)}` : ""} · buy {fmtQty(r.toBuy, r.unit, r.packets)}</T>
                      {r.edibleFraction ? <T v="caption" c="text3">{L(`Includes bone, shell or skin: about ${Math.round(r.edibleFraction * 100)}% is edible.`, `எலும்பு/ஓடு உட்பட: சுமார் ${Math.round(r.edibleFraction * 100)}% உண்ணத்தக்கது.`)}</T> : null}
                      <StorageLine food={d.foods.get(r.foodId)} lang={lang} />
                    </View>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Edit price of ${r.name}`} onPress={() => setEdit(edit === r.foodId ? null : r.foodId)} style={{ alignItems: "flex-end" }}>
                      <T v="num" style={{ fontSize: 15 }} c={chk?.actualPrice == null && r.estPrice === null ? "warn" : "text"}>{chk?.actualPrice == null && r.estPrice === null ? L("add price", "விலை சேர்") : inr(chk?.actualPrice ?? r.estPrice)}</T>
                      <T v="caption" c="text3">{chk?.actualPrice != null ? "paid" : r.estPrice === null ? "" : r.priceEstimated ? "estimate" : "your price"} ✎</T>
                    </Pressable>
                  </Row>
                  {edit === r.foodId && <PriceEditor row={r} food={d.foods.get(r.foodId)} price={d.prices.get(r.foodId)} checkId={key(r)} onClose={() => setEdit(null)} />}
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
      <ListItem icon="nutrition-outline" title={L("Add nuts or seeds to a meal", "நட்ஸ், விதைகளை உணவில் சேர்")} subtitle={L("Grams, pieces, tsp or tbsp with real nutrition", "கிராம், எண்ணிக்கை, தேக்கரண்டி")} onPress={() => router.push("/nuts-seeds")} />
      <BudgetCard budget={d.budget} />
      <Note>Raw amounts are calculated from your planned cooked dishes using recipe yields. Older foods start with rough Tamil Nadu estimates marked "estimate"; newer foods have no price until you enter one (tap "add price"). FitGain never invents market prices. Ticking an item records the purchase and adds it to your kitchen inventory.</Note>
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

function StorageLine({ food, lang }: { food?: Food; lang: string }) {
  if (!food) return null;
  const i = storageFor(food);
  const lab = STORAGE_LABEL[i.place];
  return (
    <T v="caption" c={buyFreshAdvice(food) ? "warn" : "text3"}>
      {lang === "ta" ? lab.ta : lab.en} · {i.days >= 60 ? `${Math.round(i.days / 30)} mo` : `${i.days} d`}{buyFreshAdvice(food) ? (lang === "ta" ? " · சமைக்கும் நாளில் வாங்குங்கள்" : " · buy close to cooking day") : ""}
    </T>
  );
}

const PER_LABEL: Record<PriceEntry["per"], string> = { kg: "per kg", litre: "per litre", piece: "per piece", packet: "per packet" };

function PriceEditor({ row, food, price, checkId, onClose }: { row: GroceryRow; food?: Food; price?: PriceEntry; checkId: string; onClose: () => void }) {
  const c = useColors();
  const [p, setP] = useState(price ? String(price.price) : "");
  const [per, setPer] = useState<PriceEntry["per"]>(price?.per ?? (row.unit === "piece" ? "piece" : row.unit === "ml" ? "litre" : "kg"));
  const [size, setSize] = useState(price?.packetSize ? String(price.packetSize) : "");
  const [paid, setPaid] = useState("");
  const options: PriceEntry["per"][] = ["kg", "litre", "piece", "packet"];
  const preview = food && p.trim() !== "" && Number(p) >= 0 && (per !== "packet" || Number(size) > 0)
    ? foodEconomics(food, { foodId: food.id, price: Number(p), per, packetSize: per === "packet" ? Number(size) : undefined, estimated: false, updatedAt: 0 })
    : null;
  return (
    <View style={{ backgroundColor: c.cardAlt, padding: 14, gap: 10 }}>
      <Row gap={8} style={{ alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}><Input label="Local price (₹)" keyboardType="decimal-pad" value={p} onChangeText={setP} /></View>
      </Row>
      <Row gap={6} wrap>{options.map((x) => <Chip key={x} label={PER_LABEL[x]} on={per === x} onPress={() => setPer(x)} />)}</Row>
      {per === "packet" && <Input label={`Packet size (${food?.baseUnit === "ml" ? "ml" : "g"})`} hint="What is printed on the pack, for example 500" keyboardType="decimal-pad" value={size} onChangeText={setSize} />}
      {preview && (
        <T v="caption" c="text2">
          ≈ ₹{Math.round(preview.perKg)} per {food?.baseUnit === "ml" ? "litre" : "kg"} bought{preview.perKgEdible > preview.perKg * 1.001 ? ` (₹${Math.round(preview.perKgEdible)} per ${food?.baseUnit === "ml" ? "litre" : "kg"} edible)` : ""}
          {preview.per100kcal !== null ? ` · ${inr2(preview.per100kcal)} per 100 kcal` : ""}
          {preview.per10gProtein !== null ? ` · ${inr2(preview.per10gProtein)} per 10 g protein` : ""}
        </T>
      )}
      <Button small title="Save price" onPress={async () => {
        const v = Number(p);
        const ok = await run(async () => {
          if (p.trim() === "" || !(v >= 0)) throw new Error("Enter a price of 0 or more");
          if (per === "packet" && !(Number(size) > 0)) throw new Error("Enter the packet size");
          if (per === "piece" && !food?.unitGrams.piece) throw new Error("This food has no piece weight, so choose per kg or per packet");
          await getDB().prices.put({ foodId: row.foodId, price: v, per, ...(per === "packet" ? { packetSize: Number(size) } : {}), estimated: false, updatedAt: Date.now() });
        }, "Price saved");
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
