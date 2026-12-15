import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import type { Recipe, RecipeIngredient } from "@/core/types";
import { formatQty, gramsFor, recipeNutrition } from "@/core/nutrition";
import { saveRecipe } from "@/core/recipes";
import { uid } from "@/core/time";
import { useLive } from "@/state/live";
import { useFoodMap } from "@/state/hooks";
import { run } from "@/state/ui";
import { Button, Card, IconButton, Input, Note, Row, Screen, Stepper, T } from "@/ui/kit";
import { FoodPicker, MacroLine } from "@/ui/food";
import { useColors } from "@/ui/theme";

export default function RecipeBuilder() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const c = useColors();
  const initial = useLive((db) => (id ? db.recipes.get(id) : Promise.resolve(null)), [id]);
  const foods = useFoodMap();
  const [name, setName] = useState("");
  const [nameTa, setNameTa] = useState("");
  const [ings, setIngs] = useState<RecipeIngredient[]>([]);
  const [oil, setOil] = useState(0);
  const [yieldG, setYieldG] = useState("");
  const [servings, setServings] = useState(1);
  const [label, setLabel] = useState("1 serving");
  const [steps, setSteps] = useState("");
  const [cook, setCook] = useState(15);
  const [picking, setPicking] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (loaded || initial === undefined) return;
    if (initial) {
      setName(initial.name); setNameTa(initial.nameTa); setIngs(initial.ingredients); setYieldG(initial.cookedYieldG ? String(initial.cookedYieldG) : "");
      setServings(initial.servings); setLabel(initial.servingLabel); setSteps(initial.steps.join("\n")); setCook(initial.cookMinutes);
    }
    setLoaded(true);
  }, [initial, loaded]);
  if (!foods || !loaded) return <Screen><T c="text2">Loading…</T></Screen>;
  const allIngs = oil > 0 ? [...ings, { foodId: "oil", qty: oil, unit: "g" as const }] : ings;
  let n = null;
  let err: string | null = null;
  try {
    if (allIngs.length) n = recipeNutrition({ ingredients: allIngs, cookedYieldG: yieldG ? Number(yieldG) : null, servings }, foods);
  } catch (e) { err = (e as Error).message; }
  const save = async () => {
    const r: Recipe = {
      id: initial?.id ?? uid("r"), name: name.trim(), nameTa: nameTa.trim(), ingredients: allIngs, cookedYieldG: yieldG ? Number(yieldG) : null,
      servings, servingLabel: label, prepMinutes: initial?.prepMinutes ?? 10, cookMinutes: cook, steps: steps.split("\n").map((s) => s.trim()).filter(Boolean),
      inCollection: initial?.inCollection ?? false, foodId: initial?.foodId, custom: initial?.custom ?? true, tags: initial?.tags ?? [],
    };
    const ok = await run(async () => {
      if (!r.name) throw new Error("Give the recipe a name");
      if (!r.ingredients.length) throw new Error("Add at least one ingredient");
      if (r.cookedYieldG !== null && !(r.cookedYieldG > 0)) throw new Error("Cooked yield must be more than 0 g");
      if (!(servings > 0)) throw new Error("Servings must be more than 0");
      await saveRecipe(getDB(), r);
    }, "Recipe saved. It's now in the food database.");
    if (ok) router.back();
  };
  return (
    <Screen padBottom={false}>
      <T v="title2">{initial ? `Edit ${initial.name}` : "Recipe builder"}</T>
      <T v="sub" c="text2">Add raw ingredients, oil and the cooked weight. FitGain calculates nutrition per serving and adds the dish to your food database.</T>
      <Card style={{ gap: 10 }}>
        <Input label="Name" value={name} onChangeText={setName} />
        <Input label="Tamil name (optional)" value={nameTa} onChangeText={setNameTa} />
      </Card>
      <Card style={{ gap: 6 }}>
        <T v="headline">Ingredients (raw weights)</T>
        {ings.map((i, k) => {
          const f = foods.get(i.foodId);
          return (
            <Row key={k} style={{ backgroundColor: c.cardAlt, borderRadius: 10, paddingLeft: 10 }}>
              <T v="sub" style={{ flex: 1 }}>{formatQty(i.qty, i.unit)} {f?.name ?? i.foodId}</T>
              <T v="caption" c="text2">{f ? Math.round(gramsFor(f, i.qty, i.unit)) : "?"} g</T>
              <IconButton icon="trash-outline" label={`Remove ${f?.name ?? "ingredient"}`} onPress={() => setIngs(ings.filter((_, j) => j !== k))} />
            </Row>
          );
        })}
        {picking ? (
          <FoodPicker confirmLabel="Add ingredient" onPick={(f, q, u) => { setIngs([...ings, { foodId: f.id, qty: q, unit: u }]); setPicking(false); }} />
        ) : (
          <Button small kind="secondary" icon="add" title="Add ingredient" onPress={() => setPicking(true)} />
        )}
      </Card>
      <Card style={{ gap: 12 }}>
        <Stepper label="Extra cooking oil (g) · 1 tsp ≈ 4.5 g" value={oil} onChange={setOil} step={5} />
        <Input label="Total cooked weight (g)" keyboardType="decimal-pad" value={yieldG} onChangeText={setYieldG} hint="Weigh the finished dish. Leave blank to use the sum of ingredients." />
        <Stepper label="Number of servings" value={servings} onChange={setServings} step={1} min={1} />
        <Input label="Serving description" value={label} onChangeText={setLabel} />
        <Stepper label="Cooking minutes" value={cook} onChange={setCook} step={5} />
        <Input label="Steps (one per line)" value={steps} onChangeText={setSteps} multiline style={{ minHeight: 90, textAlignVertical: "top" }} />
      </Card>
      {n && (
        <View style={{ backgroundColor: c.accentSoft, borderRadius: 14, padding: 12, gap: 2 }}>
          <T v="sub" style={{ fontWeight: "700" }}>Per serving (≈{Math.round(n.servingGrams)} g cooked)</T>
          <MacroLine n={n.perServing} />
          <T v="caption" c="text2">Whole recipe: raw {Math.round(n.rawGrams)} g → cooked {Math.round(n.cookedGrams)} g · {Math.round(n.total.kcal)} kcal</T>
        </View>
      )}
      {err && <Note tone="danger" icon="alert-circle">{err}</Note>}
      <Button title="Save recipe" onPress={save} />
      <View style={{ height: 30 }} />
    </Screen>
  );
}
