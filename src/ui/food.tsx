import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { FlatList, Pressable, TextInput, View } from "react-native";
import type { Food, Nutrients, Unit } from "@/core/types";
import { availableUnits, formatQty, nutrientsFor, UNIT_LABEL } from "@/core/nutrition";
import { searchFoods } from "@/core/search";
import { useFoods } from "@/state/hooks";
import { useLive } from "@/state/live";
import { favouriteFoods, foodUsage, toggleFavouriteFood } from "@/core/presets";
import { getDB } from "@/core/db";
import { run } from "@/state/ui";
import { useT } from "@/state/i18n";
import { Badge, Button, Chip, Row, Stepper, T } from "./kit";
import { radius, useColors } from "./theme";

export function SourceBadge({ food }: { food: Pick<Food, "sourceType"> }) {
  const map = { reference: ["IFCT 2017", "accent"], label: ["Label value", "muted"], "recipe-estimate": ["Recipe estimate", "warn"], user: ["Your entry", "muted"] } as const;
  const [l, tone] = map[food.sourceType];
  return <Badge label={l} tone={tone} />;
}

/** Calories, protein, carbs, fat and fibre on one line. */
export function MacroLine({ n, muted }: { n: Nutrients; muted?: boolean }) {
  return (
    <T v="caption" c={muted ? "text3" : "text2"} style={{ fontVariant: ["tabular-nums"] }}>
      {Math.round(n.kcal)} kcal · P {n.protein.toFixed(1)} · C {n.carbs.toFixed(0)} · F {n.fat.toFixed(1)} · Fib {n.fibre.toFixed(1)} g
    </T>
  );
}

export const stepFor = (u: Unit) => (u === "g" || u === "ml" ? 10 : u === "cup" || u === "serving" ? 0.25 : 0.5);

export function QtyPicker({ food, qty, unit, setQty, setUnit }: { food: Food; qty: number; unit: Unit; setQty: (n: number) => void; setUnit: (u: Unit) => void }) {
  const units = availableUnits(food);
  return (
    <View style={{ gap: 12 }}>
      <Stepper label="Quantity" value={qty} onChange={setQty} step={stepFor(unit)} decimals={unit === "g" || unit === "ml" ? 0 : 2} max={5000} />
      <Row wrap gap={6}>
        {units.map((u) => {
          const per = u === "g" || u === "ml" ? "" : ` (${Math.round(((food.unitGrams as Record<string, number | undefined>)[u] ?? (u === "cup" ? 240 : u === "tbsp" ? 15 : 5)))} ${food.baseUnit})`;
          return <Chip key={u} label={`${UNIT_LABEL[u]}${per}`} on={u === unit} onPress={() => setUnit(u)} />;
        })}
      </Row>
    </View>
  );
}

/** Search the food database, then choose a quantity and unit. */
export function FoodPicker({ onPick, confirmLabel = "Add", initial }: { onPick: (f: Food, qty: number, unit: Unit) => void | Promise<unknown>; confirmLabel?: string; initial?: { food: Food; qty: number; unit: Unit } }) {
  const c = useColors();
  const foods = useFoods();
  const { lang } = useT();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Food | null>(initial?.food ?? null);
  const [qty, setQty] = useState(initial?.qty ?? 1);
  const [unit, setUnit] = useState<Unit>(initial?.unit ?? "g");
  const list = useMemo(() => (foods ? searchFoods(foods, q).slice(0, 60) : []), [foods, q]);
  const quick = useLive(async (db) => ({ fav: await favouriteFoods(db), usage: await foodUsage(db) }), []);
  const byId = useMemo(() => new Map((foods ?? []).map((f) => [f.id, f])), [foods]);
  const choose = (f: Food) => { setSel(f); setQty(f.defaultQty); setUnit(availableUnits(f).includes(f.defaultUnit) ? f.defaultUnit : availableUnits(f)[0]); };
  const isFav = !!sel && !!quick?.fav.includes(sel.id);

  if (sel) {
    let n: Nutrients | null = null;
    let err: string | null = null;
    try {
      if (!Number.isFinite(qty) || qty <= 0) throw new Error("Enter a quantity above zero");
      n = nutrientsFor(sel, qty, unit);
    } catch (e) { err = (e as Error).message; }
    return (
      <View style={{ gap: 14 }}>
        <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <View style={{ flex: 1, gap: 4 }}>
            <T v="headline">{sel.name}</T>
            {sel.nameTa ? <T v="sub" c="text2">{sel.nameTa}</T> : null}
            <Row gap={6}><SourceBadge food={sel} /><Badge tone="muted" label={sel.state === "raw" ? "Raw weight" : sel.state === "cooked" || sel.state === "prepared" ? "Cooked weight" : "As eaten"} /></Row>
          </View>
          <IconFav on={isFav} name={sel.name} onPress={() => run(() => toggleFavouriteFood(getDB(), sel.id))} />
          <Button small kind="ghost" title="Change" onPress={() => setSel(null)} />
        </Row>
        <QtyPicker food={sel} qty={qty} unit={unit} setQty={setQty} setUnit={setUnit} />
        {n && <View style={{ backgroundColor: c.cardAlt, borderRadius: radius.md, padding: 12, gap: 2 }}><T v="callout" style={{ fontWeight: "600" }}>{formatQty(qty, unit)}</T><MacroLine n={n} /></View>}
        {err && <T v="sub" c="danger">{err}</T>}
        <T v="caption" c="text3">Source: {sel.source}</T>
        <Button title={confirmLabel} disabled={!n} onPress={() => { if (n) return onPick(sel, qty, unit); }} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, gap: 10 }}>
      <Row gap={8} style={{ backgroundColor: c.cardAlt, borderRadius: radius.md, paddingHorizontal: 12, minHeight: 44, borderWidth: 1, borderColor: c.border }}>
        <Ionicons name="search" size={18} color={c.text3} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search foods (English or Tamil)" placeholderTextColor={c.text3} accessibilityLabel="Search foods"
          style={{ flex: 1, color: c.text, fontSize: 16 }} autoCorrect={false} clearButtonMode="while-editing" />
      </Row>
      {!q && quick && (quick.fav.length > 0 || quick.usage.recent.length > 0) && (
        <View style={{ gap: 6 }}>
          {quick.fav.length > 0 && <T v="caption" c="text2" style={{ fontWeight: "700" }}>★ Favourites</T>}
          {quick.fav.length > 0 && <Row wrap gap={6}>{quick.fav.map((id) => byId.get(id)).filter((f): f is Food => !!f).map((f) => <Chip key={f.id} icon="star" label={f.name} onPress={() => choose(f)} />)}</Row>}
          {quick.usage.recent.length > 0 && <T v="caption" c="text2" style={{ fontWeight: "700" }}>Recent</T>}
          {quick.usage.recent.length > 0 && <Row wrap gap={6}>{quick.usage.recent.slice(0, 8).map((id) => byId.get(id)).filter((f): f is Food => !!f).map((f) => <Chip key={f.id} label={f.name} onPress={() => choose(f)} />)}</Row>}
        </View>
      )}
      <FlatList
        data={list}
        keyExtractor={(f) => f.id}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={false}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.border }} />}
        ListEmptyComponent={<T c="text2" center style={{ padding: 20 }}>No foods match "{q}". Add it as a custom food in Nutrition → Foods.</T>}
        renderItem={({ item: f }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={f.name}
            onPress={() => choose(f)}
            style={({ pressed }) => ({ paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ flex: 1 }}>
              <T v="callout" style={{ fontWeight: "600" }} numberOfLines={1}>{lang === "ta" && f.nameTa ? f.nameTa : f.name}</T>
              <T v="caption" c="text2" numberOfLines={1}>{f.per100.kcal} kcal · {f.per100.protein} g protein per 100 {f.baseUnit}</T>
            </View>
            <SourceBadge food={f} />
          </Pressable>
        )}
      />
    </View>
  );
}

function IconFav({ on, name, onPress }: { on: boolean; name: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={on ? `Remove ${name} from favourites` : `Add ${name} to favourites`} hitSlop={10} style={{ padding: 6 }}>
      <Ionicons name={on ? "star" : "star-outline"} size={22} color={on ? c.warn : c.text3} />
    </Pressable>
  );
}
