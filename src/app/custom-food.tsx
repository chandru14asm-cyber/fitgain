import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { getDB } from "@/core/db";
import { Food, GROCERY_CATEGORIES, type GroceryCategory } from "@/core/types";
import { uid } from "@/core/time";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Button, Card, Chip, Input, Note, Row, Screen, Segmented, T } from "@/ui/kit";

type Form = { name: string; nameTa: string; state: Food["state"]; baseUnit: "g" | "ml"; kcal: string; protein: string; carbs: string; fat: string; fibre: string; piece: string; cup: string; category: GroceryCategory | ""; source: string };

export default function CustomFood() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const initial = useLive((db) => (id ? db.foods.get(id) : Promise.resolve(null)), [id]);
  const [f, setF] = useState<Form | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (initial === undefined || f) return;
    const i = initial ?? null;
    setF({
      name: i?.name ?? "", nameTa: i?.nameTa ?? "", state: i?.state ?? "ready", baseUnit: i?.baseUnit ?? "g",
      kcal: String(i?.per100.kcal ?? ""), protein: String(i?.per100.protein ?? ""), carbs: String(i?.per100.carbs ?? ""), fat: String(i?.per100.fat ?? ""), fibre: String(i?.per100.fibre ?? "0"),
      piece: String(i?.unitGrams.piece ?? ""), cup: String(i?.unitGrams.cup ?? ""), category: i?.groceryCategory ?? "", source: i?.source ?? "Packet label / my entry",
    });
  }, [initial, f]);
  if (!f) return <Screen><T c="text2">Loading…</T></Screen>;
  const set = (k: keyof Form) => (v: string) => setF({ ...f, [k]: v });
  const init = initial ?? null;

  const doSave = async (candidate: Food) => {
    if (await run(() => getDB().foods.put(candidate), "Food saved")) router.back();
  };
  const save = async () => {
    const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));
    const per100 = { kcal: num(f.kcal), protein: num(f.protein), carbs: num(f.carbs), fat: num(f.fat), fibre: num(f.fibre || "0") };
    const unitGrams: Food["unitGrams"] = { ...(init?.unitGrams ?? {}) };
    if (f.piece) unitGrams.piece = num(f.piece); else delete unitGrams.piece;
    if (f.cup) unitGrams.cup = num(f.cup); else delete unitGrams.cup;
    const candidate = {
      ...(init ?? {}),
      id: init?.id ?? uid("food"), name: f.name.trim(), nameTa: f.nameTa.trim(), aliases: init?.aliases ?? [], kind: init?.kind ?? "ingredient",
      state: f.state, per100, baseUnit: f.baseUnit, unitGrams, defaultUnit: init?.defaultUnit ?? (unitGrams.piece ? "piece" : f.baseUnit), defaultQty: init?.defaultQty ?? (unitGrams.piece ? 1 : 100),
      groceryCategory: f.category || undefined, tags: init?.tags ?? [], costLevel: init?.costLevel ?? 1, containsEgg: init?.containsEgg ?? false,
      source: f.source.trim() || "My entry", sourceType: init && !init.custom ? (init.sourceType === "recipe-estimate" ? "recipe-estimate" : "user") : "user",
      custom: init?.custom ?? true, notes: init?.notes ?? "",
    };
    const r = Food.safeParse(candidate);
    if (!r.success) return setErr(`${r.error.issues[0].path.join(".") || "value"}: ${r.error.issues[0].message}`);
    setErr(null);
    const est = per100.protein * 4 + per100.carbs * 4 + per100.fat * 9;
    if (per100.kcal > 0 && Math.abs(est - per100.kcal) / per100.kcal > 0.35 && est > 20) {
      Alert.alert("Check the numbers", `Calories (${per100.kcal}) don't match the macros (≈${Math.round(est)} kcal from protein, carbs and fat). Save anyway?`, [
        { text: "Fix", style: "cancel" }, { text: "Save anyway", onPress: () => doSave(r.data) },
      ]);
      return;
    }
    await doSave(r.data);
  };
  const del = () => {
    if (!init?.custom) return;
    Alert.alert(`Delete ${init.name}?`, "Past logs keep their values.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => { if (await run(() => getDB().foods.delete(init.id), "Deleted")) router.back(); } },
    ]);
  };

  return (
    <Screen padBottom={false}>
      <T v="title2">{init ? `Edit ${init.name}` : "Add custom food"}</T>
      {init && !init.custom && <Note icon="information-circle">Changing a database food affects future logs only. Past logs keep the values they were logged with.</Note>}
      <Card style={{ gap: 12 }}>
        <Input label="Name" value={f.name} onChangeText={set("name")} />
        <Input label="Tamil name (optional)" value={f.nameTa} onChangeText={set("nameTa")} />
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>Values are for</T>
        <Segmented value={f.baseUnit} onChange={(v) => setF({ ...f, baseUnit: v })} options={[{ key: "g", label: "per 100 g" }, { key: "ml", label: "per 100 ml" }]} />
        <Segmented value={f.state} onChange={(v) => setF({ ...f, state: v })} options={[{ key: "raw", label: "Raw" }, { key: "cooked", label: "Cooked" }, { key: "ready", label: "Ready to eat" }]} />
        <Row gap={8}>
          <Input label="kcal" keyboardType="decimal-pad" value={f.kcal} onChangeText={set("kcal")} style={{ flex: 1 }} />
          <Input label="Protein g" keyboardType="decimal-pad" value={f.protein} onChangeText={set("protein")} style={{ flex: 1 }} />
        </Row>
        <Row gap={8}>
          <Input label="Carbs g" keyboardType="decimal-pad" value={f.carbs} onChangeText={set("carbs")} style={{ flex: 1 }} />
          <Input label="Fat g" keyboardType="decimal-pad" value={f.fat} onChangeText={set("fat")} style={{ flex: 1 }} />
          <Input label="Fibre g" keyboardType="decimal-pad" value={f.fibre} onChangeText={set("fibre")} style={{ flex: 1 }} />
        </Row>
        <Row gap={8}>
          <Input label={`1 piece = ? ${f.baseUnit}`} keyboardType="decimal-pad" value={f.piece} onChangeText={set("piece")} style={{ flex: 1 }} hint="optional" />
          <Input label={`1 cup = ? ${f.baseUnit}`} keyboardType="decimal-pad" value={f.cup} onChangeText={set("cup")} style={{ flex: 1 }} hint="optional" />
        </Row>
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>Grocery category</T>
        <Row gap={6} wrap>{GROCERY_CATEGORIES.map((g) => <Chip key={g} label={g} on={f.category === g} onPress={() => setF({ ...f, category: f.category === g ? "" : g })} />)}</Row>
        <Input label="Source" value={f.source} onChangeText={set("source")} />
        {err && <Note tone="danger" icon="alert-circle">{err}</Note>}
        <Button title="Save food" onPress={save} />
        {init?.custom && <Button kind="danger" title="Delete food" onPress={del} />}
      </Card>
      <View style={{ height: 30 }} />
    </Screen>
  );
}
