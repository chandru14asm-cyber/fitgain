import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, View } from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import type { LogItem, MealLog } from "@/core/types";
import { completeMeal, mealNutrients, mealPlannedNutrients, restoreMeal, setItemStatus } from "@/core/mealLog";
import { formatQty, logItemNutrients, logItemPlanned } from "@/core/nutrition";
import { formatTime12 } from "@/core/time";
import { getDB } from "@/core/db";
import { useT } from "@/state/i18n";
import { haptic, run, runUndo } from "@/state/ui";
import { Badge, Button, Card, Row, T } from "../kit";
import { MacroLine } from "../food";
import { useColors } from "../theme";

const TONE = { upcoming: "muted", completed: "accent", partial: "warn", skipped: "danger", replaced: "accent" } as const;

export function isConsumed(i: LogItem) {
  return i.status === "eaten" || i.status === "partial" || i.status === "replaced";
}

export function MealCard({ meal, readOnly }: { meal: MealLog; readOnly?: boolean }) {
  const c = useColors();
  const { t, lang } = useT();
  const eaten = mealNutrients(meal);
  const planned = mealPlannedNutrients(meal);
  const label = { upcoming: t("upcoming"), completed: t("completed"), partial: t("partial"), skipped: t("skipped"), replaced: t("replaced") }[meal.status];
  const open = (itemId?: string) => !readOnly && router.push({ pathname: "/meal/[id]", params: { id: meal.id, ...(itemId ? { item: itemId } : {}) } });

  return (
    <Card pad={false}>
      <Pressable onPress={() => open()} disabled={readOnly} accessibilityRole="button" accessibilityLabel={`${meal.title}, ${label}. Open meal`}>
        <Row style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 }}>
          <View style={{ flex: 1 }}>
            <Row gap={6}><T v="caption" c="text2">{formatTime12(meal.time)}</T>{meal.source === "extra" && <Badge label="Extra" tone="muted" />}</Row>
            <T v="headline" numberOfLines={1}>{meal.title}</T>
          </View>
          <Badge label={label} tone={TONE[meal.status]} />
          {!readOnly && meal.source === "plan" && (
            <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel={`Swap ${meal.title} for another ${meal.title.toLowerCase()} meal`}
              onPress={() => router.push({ pathname: "/meal-swap", params: { mealId: meal.id } })}
              style={{ marginLeft: 8, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, backgroundColor: c.cardAlt }}>
              <Ionicons name="swap-horizontal" size={14} color={c.accent} />
              <T v="caption" c="accent" style={{ fontWeight: "600" }}>Swap</T>
            </Pressable>
          )}
          {!readOnly && <Ionicons name="chevron-forward" size={18} color={c.text3} style={{ marginLeft: 6 }} />}
        </Row>
      </Pressable>
      {meal.items.map((i) => {
        const consumed = isConsumed(i);
        const n = consumed ? logItemNutrients(i) : logItemPlanned(i);
        const row = (
          <Row gap={12} style={{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.border }}>
            {!readOnly ? (
              <Pressable hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: consumed }} accessibilityLabel={consumed ? `Unmark ${i.name}` : `Mark ${i.name} eaten`}
                onPress={() => { if (consumed) { haptic.tap(); run(() => setItemStatus(getDB(), meal.id, i.id, "planned")); } else { const snap = meal; runUndo(() => setItemStatus(getDB(), meal.id, i.id, "eaten"), `${i.name} marked eaten`, () => restoreMeal(getDB(), snap)); } }}
                style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: "center", justifyContent: "center", borderColor: consumed ? c.accent : i.status === "skipped" ? c.danger : c.border, backgroundColor: consumed ? c.accent : "transparent" }}>
                {consumed && <Ionicons name="checkmark" size={18} color={c.onAccent} />}
                {i.status === "skipped" && <Ionicons name="close" size={16} color={c.danger} />}
              </Pressable>
            ) : <View style={{ width: 30 }} />}
            <Pressable style={{ flex: 1 }} disabled={readOnly} onPress={() => open(i.id)} accessibilityRole="button" accessibilityLabel={`Edit ${i.name}`}>
              <T v="callout" numberOfLines={1} c={i.status === "skipped" ? "text3" : "text"} style={i.status === "skipped" ? { textDecorationLine: "line-through" } : undefined}>
                {lang === "ta" && i.nameTa ? i.nameTa : i.name}
              </T>
              <T v="caption" c="text2" numberOfLines={1}>
                {i.plannedQty > 0 ? `Plan ${formatQty(i.plannedQty, i.unit)}` : "Not planned"}
                {consumed && i.actualQty !== i.plannedQty ? ` · ate ${formatQty(i.actualQty, i.unit)}` : ""}
                {i.replacedFrom ? ` · instead of ${i.replacedFrom}` : ""}
              </T>
              <MacroLine n={n} muted={!consumed} />
            </Pressable>
          </Row>
        );
        if (readOnly) return <View key={i.id}>{row}</View>;
        return (
          <ReanimatedSwipeable key={i.id} friction={2} rightThreshold={40} overshootRight={false}
            renderRightActions={() => (
              <Row gap={0}>
                <SwipeBtn icon="swap-horizontal" label={t("replace")} color={c.protein} onPress={() => router.push({ pathname: "/replace", params: { mealId: meal.id, itemId: i.id } })} />
                <SwipeBtn icon="close" label={t("skip")} color={c.danger} onPress={() => run(() => setItemStatus(getDB(), meal.id, i.id, "skipped"))} />
              </Row>
            )}>
            {row}
          </ReanimatedSwipeable>
        );
      })}
      <Row style={{ justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.cardAlt }}>
        <View style={{ flex: 1 }}>
          <T v="caption" c="text2">{meal.status === "upcoming" ? "Planned" : "Eaten"}</T>
          <MacroLine n={meal.status === "upcoming" ? planned : eaten} />
        </View>
        {!readOnly && meal.status === "upcoming" && <Button small title={t("markDone")} icon="checkmark" onPress={() => { const snap = meal; runUndo(() => completeMeal(getDB(), meal.id), `${meal.title} saved`, () => restoreMeal(getDB(), snap)); }} />}
        {!readOnly && meal.status === "partial" && <Button small kind="secondary" title="Finish rest" onPress={() => run(() => completeMeal(getDB(), meal.id), "Logged")} />}
      </Row>
      {meal.notes ? <T v="caption" c="text2" style={{ paddingHorizontal: 16, paddingBottom: 10 }}>Note: {meal.notes}</T> : null}
    </Card>
  );
}

function SwipeBtn({ icon, label, color, onPress }: { icon: "close" | "swap-horizontal"; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { haptic.tap(); onPress(); }}
      style={{ width: 80, height: "100%", alignItems: "center", justifyContent: "center", backgroundColor: color, gap: 2 }}>
      <Ionicons name={icon} size={20} color="#fff" />
      <T v="caption" c="#fff" style={{ fontWeight: "700" }}>{label}</T>
    </Pressable>
  );
}
