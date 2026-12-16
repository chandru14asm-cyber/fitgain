import { router } from "expo-router";
import { useState } from "react";
import { Alert, Switch, View } from "react-native";
import { getDB } from "@/core/db";
import { deleteEquipment, describeGear, eligibility, EQUIPMENT_LABEL, planGaps, saveEquipment } from "@/core/equipment";
import { inr } from "@/core/planCost";
import { EQUIPMENT_TYPES, type Equipment, type EquipmentType } from "@/core/types";
import { WEEKDAYS } from "@/core/time";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Badge, Button, Card, Chip, IconButton, Input, Note, Row, Screen, Stepper, T } from "@/ui/kit";

/** What you own, and which exercises it allows. Never changes your workout plan by itself. */
export default function EquipmentScreen() {
  const db = getDB();
  const d = useLive(async (x) => {
    const [gear, exercises, plan, per] = await Promise.all([x.equipment.toArray(), x.exercises.toArray(), x.workoutPlan.toArray(), x.personalization.get("me")]);
    return { gear: gear.sort((a, b) => a.createdAt - b.createdAt), exercises, plan, gymAccess: per?.workout.location === "gym" };
  }, []);
  const [adding, setAdding] = useState<Partial<Equipment> | null>(null);
  if (!d) return <Screen><T c="text2">Loading…</T></Screen>;
  const active = d.gear.filter((g) => g.active);
  const strength = d.exercises.filter((e) => e.kind === "strength");
  const el = eligibility(strength, active, { gymAccess: d.gymAccess });
  const gaps = planGaps(d.plan, d.exercises, active, { gymAccess: d.gymAccess });

  return (
    <Screen padBottom={false}>
      <Card style={{ gap: 6 }}>
        <T v="title2">{el.doable.length} of {strength.length} strength exercises</T>
        <T v="sub" c="text2">possible with your active equipment. Household items (chair, towel, mat, door, wall) are assumed.</T>
        {gaps.length === 0
          ? <Badge label="Everything in your weekly plan fits your equipment" />
          : <Badge tone="warn" label={`${gaps.length} planned exercise${gaps.length > 1 ? "s" : ""} need equipment you don't have`} />}
      </Card>

      {gaps.length > 0 && (
        <Card style={{ gap: 10 }}>
          <T v="headline">Suggested alternatives</T>
          {gaps.map((g, i) => (
            <View key={i} style={{ gap: 2 }}>
              <T v="sub" style={{ fontWeight: "600" }}>{WEEKDAYS[g.weekday]}: {g.exercise.name}</T>
              <T v="caption" c="text2">Needs {g.missing.map((m) => m.label).join(", ")}. {g.alternatives.length ? `Try: ${g.alternatives.map((a) => a.name).join(", ")}.` : "No listed alternative fits your equipment."}</T>
            </View>
          ))}
          <Note icon="information-circle-outline">These are suggestions only. Your plan isn't changed. To swap an exercise, do it during the workout or edit the plan.</Note>
        </Card>
      )}

      <T v="headline">Your equipment</T>
      {d.gear.map((g) => (
        <Card key={g.id} style={{ gap: 4 }}>
          <Row>
            <View style={{ flex: 1 }}>
              <T v="callout" style={{ fontWeight: "600" }}>{g.name}</T>
              <T v="caption" c="text2">{describeGear(g)}{g.purchaseDate ? ` · bought ${g.purchaseDate}` : ""}{g.costInr != null ? ` · ${inr(g.costInr)}` : ""}</T>
            </View>
            <Switch value={g.active} onValueChange={(v) => { void run(() => saveEquipment(db, { ...g, active: v })); }} accessibilityLabel={`${g.name} available`} />
            {g.type !== "bodyweight" && <IconButton icon="create-outline" label={`Edit ${g.name}`} onPress={() => setAdding(g)} />}
            {g.type !== "bodyweight" && <IconButton icon="trash-outline" label={`Delete ${g.name}`} onPress={() => Alert.alert(`Delete ${g.name}?`, "Turn it off instead if you only lent it out.", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => run(() => deleteEquipment(db, g.id), "Deleted") }])} />}
          </Row>
        </Card>
      ))}

      {adding ? <EquipmentForm initial={adding} onDone={() => setAdding(null)} /> : <Button icon="add" title="Add equipment" onPress={() => setAdding({ type: "dumbbell", quantity: 1 })} />}
      <Button kind="ghost" icon="barbell-outline" title="See all exercises" onPress={() => router.push("/(tabs)/workout")} />
    </Screen>
  );
}

function EquipmentForm({ initial, onDone }: { initial: Partial<Equipment>; onDone: () => void }) {
  const db = getDB();
  const [type, setType] = useState<EquipmentType>(initial.type ?? "dumbbell");
  const [name, setName] = useState(initial.name ?? "");
  const [weight, setWeight] = useState(initial.weightKg != null ? String(initial.weightKg) : "");
  const [qty, setQty] = useState(initial.quantity ?? 1);
  const [resistance, setResistance] = useState(initial.resistance ?? "");
  const [date, setDate] = useState(initial.purchaseDate ?? "");
  const [cost, setCost] = useState(initial.costInr != null ? String(initial.costInr) : "");
  const save = async () => {
    const ok = await run(async () => {
      const w = weight.trim() ? Number(weight) : null;
      const cst = cost.trim() ? Number(cost) : null;
      if (w !== null && !(w > 0 && w <= 200)) throw new Error("Weight must be between 0 and 200 kg");
      if (cst !== null && !(cst >= 0)) throw new Error("Cost can't be negative");
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Purchase date must look like 2026-12-16");
      await saveEquipment(db, {
        id: initial.id, type, name: name.trim() || `${w ? `${w} kg ` : ""}${EQUIPMENT_LABEL[type].toLowerCase()}`,
        weightKg: w, quantity: qty, resistance: resistance.trim(), purchaseDate: date || null, costInr: cst, active: initial.active,
      });
    }, initial.id ? "Saved" : "Added");
    if (ok) onDone();
  };
  return (
    <Card style={{ gap: 10 }}>
      <T v="headline">{initial.id ? "Edit equipment" : "Add equipment"}</T>
      <Row wrap gap={6}>{EQUIPMENT_TYPES.filter((t) => t !== "bodyweight").map((t) => <Chip key={t} label={EQUIPMENT_LABEL[t]} on={t === type} onPress={() => setType(t)} />)}</Row>
      <Input label="Name (optional)" value={name} onChangeText={setName} placeholder={`e.g. 8 kg ${EQUIPMENT_LABEL[type].toLowerCase()}`} />
      {type !== "mat" && type !== "bench" && type !== "pullup_bar" && <Input label="Weight per piece" suffix="kg" keyboardType="decimal-pad" value={weight} onChangeText={setWeight} />}
      <Stepper label="Quantity" value={qty} onChange={setQty} min={1} max={50} />
      {type === "band" && <Input label="Resistance" value={resistance} onChangeText={setResistance} placeholder="light / medium / heavy" />}
      <Input label="Purchase date (optional)" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
      <Input label="Cost (optional)" suffix="₹" keyboardType="decimal-pad" value={cost} onChangeText={setCost} />
      <Row gap={8}>
        <Button kind="secondary" title="Cancel" style={{ flex: 1 }} onPress={onDone} />
        <Button title="Save" icon="checkmark" style={{ flex: 1 }} onPress={save} />
      </Row>
    </Card>
  );
}
