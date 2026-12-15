import { useEffect, useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { targetsFor } from "@/core/dayData";
import { Targets } from "@/core/types";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Button, Card, Group, Input, ListItem, Note, Row, Screen, T } from "@/ui/kit";

const FIELDS: [keyof Targets, string, string][] = [
  ["kcal", "Calories", "kcal"], ["protein", "Protein", "g"], ["carbs", "Carbs", "g"], ["fat", "Fat", "g"],
  ["fibreMin", "Fibre min", "g"], ["fibreMax", "Fibre max", "g"], ["waterMl", "Water", "ml"], ["sleepHours", "Sleep", "h"],
  ["weeklyGainMinG", "Weekly gain min", "g"], ["weeklyGainMaxG", "Weekly gain max", "g"], ["strengthDaysPerWeek", "Strength days", "/wk"],
];

export default function TargetsScreen() {
  const { today } = useClock();
  const all = useLive((db) => db.targets.toArray(), []);
  const [v, setV] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (all && !v) { const t = targetsFor(all, today); setV(Object.fromEntries(FIELDS.map(([k]) => [k, String(t[k])]))); }
  }, [all, v, today]);
  if (!v || !all) return null;
  const n = (k: string) => Number((v[k] ?? "").replace(",", "."));
  const macroKcal = n("protein") * 4 + n("carbs") * 4 + n("fat") * 9;
  const off = Math.abs(macroKcal - n("kcal")) > n("kcal") * 0.08;
  const save = () => run(async () => {
    const next = { id: `t_${today}`, effectiveFrom: today, ...Object.fromEntries(FIELDS.map(([k]) => [k, n(k)])) };
    const r = Targets.safeParse(next);
    if (!r.success) throw new Error(`${r.error.issues[0].path.join(".")}: ${r.error.issues[0].message}`);
    if (r.data.fibreMax < r.data.fibreMin || r.data.weeklyGainMaxG < r.data.weeklyGainMinG) throw new Error("Maximum must be at least the minimum");
    await getDB().targets.put(r.data);
  }, "Targets saved from today");
  return (
    <Screen>
      <Note icon="information-circle-outline">These are estimated starting targets for healthy weight gain, not medically established requirements. Adjust them with your weight trend or with advice from a doctor or registered dietitian. Changes apply from today; past days keep their old targets.</Note>
      <Card style={{ gap: 10 }}>
        <Row wrap gap={10}>
          {FIELDS.map(([k, l, u]) => (
            <View key={k} style={{ width: "47%" }}>
              <Input label={l} suffix={u} keyboardType="decimal-pad" value={v[k]} onChangeText={(t) => setV({ ...v, [k]: t })} />
            </View>
          ))}
        </Row>
        <T v="caption" c={off ? "warn" : "text2"}>Macros add up to ≈{Math.round(macroKcal)} kcal (protein 4, carbs 4, fat 9 kcal/g){off ? ", more than 8% away from the calorie target." : "."}</T>
        <Button title="Save targets" icon="checkmark" onPress={save} />
      </Card>
      <Group title="Target history">
        {[...all].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom)).map((t) => (
          <ListItem key={t.id} title={t.effectiveFrom === "2000-01-01" ? "Initial" : `From ${t.effectiveFrom}`} right={<T v="sub" c="text2">{t.kcal} kcal · {t.protein} g protein</T>} />
        ))}
      </Group>
    </Screen>
  );
}
