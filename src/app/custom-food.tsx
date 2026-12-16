import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Image, View } from "react-native";
import { getDB } from "@/core/db";
import { CATEGORIES, categoryDef, categoryOf } from "@/core/diet/categories";
import { catName, tr, type Lang } from "@/core/diet/prefsUi";
import { ALLERGEN_INFO, ALLERGENS, DIET_CLASSES, MICRO_INFO, MICRO_KEYS, type Allergen, type DietClass, type MicroKey } from "@/core/diet/types";
import { Food, GROCERY_CATEGORIES, type GroceryCategory } from "@/core/types";
import { uid } from "@/core/time";
import { deleteFoodPhoto, saveFoodPhoto } from "@/services/foodPhotos";
import { useLive } from "@/state/live";
import { useT } from "@/state/i18n";
import { run } from "@/state/ui";
import { Button, Card, Chip, Input, Note, Row, Screen, Segmented, T } from "@/ui/kit";
import { radius } from "@/ui/theme";

type Form = {
  name: string; nameTa: string; regional: string; state: Food["state"]; baseUnit: "g" | "ml"; kcal: string; protein: string; carbs: string; fat: string; fibre: string; piece: string; cup: string;
  category: GroceryCategory | ""; source: string;
  foodCat: string; subcategory: string; allergens: Allergen[]; micros: Partial<Record<MicroKey, string>>; price: string; notes: string; imageUri: string;
};
const CLASS_LABEL: Record<DietClass, [string, string]> = {
  plant: ["Plant-based", "தாவர"], dairy: ["Dairy", "பால் பொருள்"], egg: ["Egg", "முட்டை"], poultry: ["Poultry", "கோழி"], red_meat: ["Red meat", "சிவப்பு இறைச்சி"], fish: ["Fish", "மீன்"], seafood: ["Seafood", "கடல் உணவு"],
};

export default function CustomFood() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const initial = useLive((db) => (id ? db.foods.get(id) : Promise.resolve(null)), [id]);
  const { lang: l } = useT();
  const lang = l as Lang;
  const L = (en: string, ta: string) => tr(lang, en, ta);
  const price = useLive((db) => (id ? db.prices.get(id) : Promise.resolve(null)), [id]);
  const [f, setF] = useState<Form | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (initial === undefined || price === undefined || f) return;
    const i = initial ?? null;
    setF({
      name: i?.name ?? "", nameTa: i?.nameTa ?? "", state: i?.state ?? "ready", baseUnit: i?.baseUnit ?? "g",
      kcal: String(i?.per100.kcal ?? ""), protein: String(i?.per100.protein ?? ""), carbs: String(i?.per100.carbs ?? ""), fat: String(i?.per100.fat ?? ""), fibre: String(i?.per100.fibre ?? "0"),
      piece: String(i?.unitGrams.piece ?? ""), cup: String(i?.unitGrams.cup ?? ""), category: i?.groceryCategory ?? "", source: i?.source ?? "Packet label / my entry",
      regional: (i?.aliases ?? []).join(", "), foodCat: i ? categoryOf(i) : "mixed_dishes", subcategory: i?.subcategory ?? "", allergens: i?.allergens ?? [],
      micros: Object.fromEntries(Object.entries(i?.micros ?? {}).map(([k, v]) => [k, String(v)])), price: price ? String(price.price) : "", notes: i?.notes ?? "", imageUri: i?.imageUri ?? "",
    });
  }, [initial, price, f]);
  if (!f) return <Screen><T c="text2">Loading…</T></Screen>;
  const set = (k: keyof Form) => (v: string) => setF({ ...f, [k]: v });
  const init = initial ?? null;

  const doSave = async (candidate: Food) => {
    const db = getDB();
    const p = Number(f.price.replace(",", "."));
    const ok = await run(async () => {
      await db.foods.put(candidate);
      if (f.price.trim() !== "" && p >= 0) await db.prices.put({ foodId: candidate.id, price: p, per: candidate.baseUnit === "ml" ? "litre" : "kg", estimated: false, updatedAt: Date.now() });
      else if (f.price.trim() === "") await db.prices.delete(candidate.id);
      if (init?.imageUri && init.imageUri !== candidate.imageUri) deleteFoodPhoto(init.imageUri);
    }, "Food saved");
    if (ok) router.back();
  };
  const pickPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, allowsEditing: true, aspect: [1, 1] });
    if (res.canceled || !res.assets[0]) return;
    try { setF({ ...f, imageUri: saveFoodPhoto(init?.id ?? "new", res.assets[0].uri) }); } catch { setErr("Could not save the photo."); }
  };
  const save = async () => {
    const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));
    const per100 = { kcal: num(f.kcal), protein: num(f.protein), carbs: num(f.carbs), fat: num(f.fat), fibre: num(f.fibre || "0") };
    const unitGrams: Food["unitGrams"] = { ...(init?.unitGrams ?? {}) };
    if (f.piece) unitGrams.piece = num(f.piece); else delete unitGrams.piece;
    if (f.cup) unitGrams.cup = num(f.cup); else delete unitGrams.cup;
    const candidate = {
      ...(init ?? {}),
      id: init?.id ?? uid("food"), name: f.name.trim(), nameTa: f.nameTa.trim(), aliases: f.regional.split(",").map((x) => x.trim()).filter(Boolean), kind: init?.kind ?? "ingredient",
      state: f.state, per100, baseUnit: f.baseUnit, unitGrams, defaultUnit: init?.defaultUnit ?? (unitGrams.piece ? "piece" : f.baseUnit), defaultQty: init?.defaultQty ?? (unitGrams.piece ? 1 : 100),
      groceryCategory: f.category || undefined, tags: init?.tags ?? [], costLevel: init?.costLevel ?? 1,
      source: f.source.trim() || "My entry", sourceType: init && !init.custom ? (init.sourceType === "recipe-estimate" ? "recipe-estimate" : "user") : "user",
      custom: init?.custom ?? true, notes: f.notes.trim(),
      category: !init || init.custom ? f.foodCat : init.category, subcategory: f.subcategory.trim() || undefined, allergens: f.allergens,
      micros: Object.fromEntries(Object.entries(f.micros).filter(([, v]) => v !== undefined && v.trim() !== "").map(([k, v]) => [k, Number(v!.replace(",", "."))])),
      imageUri: f.imageUri || undefined, containsEgg: (init?.containsEgg ?? false) || f.allergens.includes("egg"),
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
      { text: "Delete", style: "destructive", onPress: async () => { if (await run(async () => { await getDB().foods.delete(init.id); await getDB().prices.delete(init.id); deleteFoodPhoto(init.imageUri); }, "Deleted")) router.back(); } },
    ]);
  };

  return (
    <Screen padBottom={false}>
      <T v="title2">{init ? `Edit ${init.name}` : "Add custom food"}</T>
      {init && !init.custom && <Note icon="information-circle">Changing a database food affects future logs only. Past logs keep the values they were logged with.</Note>}
      <Card style={{ gap: 12 }}>
        <Input label="Name" value={f.name} onChangeText={set("name")} />
        <Input label="Tamil name (optional)" value={f.nameTa} onChangeText={set("nameTa")} />
        <Input label={L("Regional names (comma separated, optional)", "பிற பெயர்கள் (காற்புள்ளியால் பிரிக்கவும்)")} value={f.regional} onChangeText={set("regional")} />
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
        {(!init || init.custom) && (
          <>
            <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Diet classification", "உணவு வகைப்பாடு")}</T>
            <Row gap={6} wrap>{DIET_CLASSES.map((d) => (
              <Chip key={d} label={CLASS_LABEL[d][lang === "ta" ? 1 : 0]} on={categoryDef(f.foodCat)?.dietClass === d}
                onPress={() => { if (categoryDef(f.foodCat)?.dietClass !== d) setF({ ...f, foodCat: CATEGORIES.find((x) => x.dietClass === d && x.id !== "mixed_dishes")!.id }); }} />
            ))}</Row>
            <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Category", "வகை")}</T>
            <Row gap={6} wrap>{CATEGORIES.filter((x) => x.dietClass === categoryDef(f.foodCat)?.dietClass && x.id !== "mixed_dishes").map((x) => <Chip key={x.id} label={catName(x, lang)} on={f.foodCat === x.id} onPress={() => setF({ ...f, foodCat: x.id })} />)}</Row>
            <Input label={L("Subcategory (optional)", "துணை வகை (விருப்பம்)")} value={f.subcategory} onChangeText={set("subcategory")} />
            <Note icon="information-circle-outline">{L("The category decides which diet types and exclusions apply to this food, so vegetarians never get a meat food.", "வகை தான் இந்த உணவு எந்த உணவு முறைக்கு பொருந்தும் என்பதை தீர்மானிக்கும்.")}</Note>
          </>
        )}
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Allergens it contains", "இதில் உள்ள ஒவ்வாமைப் பொருட்கள்")}</T>
        <Row gap={6} wrap>{ALLERGENS.map((a) => <Chip key={a} label={lang === "ta" ? ALLERGEN_INFO[a].labelTa : ALLERGEN_INFO[a].label} on={f.allergens.includes(a)} onPress={() => setF({ ...f, allergens: f.allergens.includes(a) ? f.allergens.filter((x) => x !== a) : [...f.allergens, a] })} />)}</Row>
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("More nutrients (optional)", "மேலும் சத்துக்கள் (விருப்பம்)")}</T>
        <T v="caption" c="text2">{L("Leave a box empty if you do not know the value. Empty means unknown; type 0 only when it is really zero.", "மதிப்பு தெரியாவிட்டால் காலியாக விடுங்கள். உண்மையில் பூஜ்யம் என்றால் மட்டும் 0 இடுங்கள்.")}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {MICRO_KEYS.map((k) => (
            <View key={k} style={{ width: "31%" }}>
              <Input label={`${lang === "ta" ? MICRO_INFO[k].labelTa : MICRO_INFO[k].label} (${MICRO_INFO[k].unit})`} keyboardType="decimal-pad" value={f.micros[k] ?? ""} onChangeText={(v) => setF({ ...f, micros: { ...f.micros, [k]: v } })} />
            </View>
          ))}
        </View>
        <Input label={L(`Price (₹ per ${f.baseUnit === "ml" ? "litre" : "kg"}, optional)`, `விலை (₹ / ${f.baseUnit === "ml" ? "லிட்டர்" : "கிலோ"}, விருப்பம்)`)} keyboardType="decimal-pad" value={f.price} onChangeText={set("price")} hint={L("Only your own price is stored. Nothing is looked up online.", "உங்கள் சொந்த விலை மட்டுமே சேமிக்கப்படும்.")} />
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>{L("Photo (optional)", "படம் (விருப்பம்)")}</T>
        <Row gap={10}>
          {f.imageUri ? <Image source={{ uri: f.imageUri }} style={{ width: 64, height: 64, borderRadius: radius.md }} accessibilityLabel="Food photo" /> : null}
          <Button small kind="secondary" icon="image-outline" title={f.imageUri ? L("Change photo", "படத்தை மாற்று") : L("Add photo", "படம் சேர்")} onPress={pickPhoto} />
          {f.imageUri ? <Button small kind="ghost" title={L("Remove", "நீக்கு")} onPress={() => setF({ ...f, imageUri: "" })} /> : null}
        </Row>
        <Input label={L("Notes (optional)", "குறிப்புகள் (விருப்பம்)")} value={f.notes} onChangeText={set("notes")} multiline />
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
