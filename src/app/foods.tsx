import { router } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { searchFoods } from "@/core/search";
import { useFoods } from "@/state/hooks";
import { useT } from "@/state/i18n";
import { Button, Chip, Row, T } from "@/ui/kit";
import { SourceBadge } from "@/ui/food";
import { radius, useColors } from "@/ui/theme";

export default function Foods() {
  const c = useColors();
  const foods = useFoods();
  const { lang } = useT();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "ingredient" | "dish" | "custom">("all");
  const list = useMemo(() => (foods ? searchFoods(foods, q).filter((f) => kind === "all" || (kind === "custom" ? f.custom : f.kind === kind)) : []), [foods, q, kind]);
  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 60 }}
      data={list}
      keyExtractor={(f) => f.id}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: 10, marginBottom: 10 }}>
          <Row gap={8} style={{ backgroundColor: c.card, borderRadius: radius.md, paddingHorizontal: 12, minHeight: 44, borderWidth: 1, borderColor: c.border }}>
            <Ionicons name="search" size={18} color={c.text3} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search English or Tamil names" placeholderTextColor={c.text3} accessibilityLabel="Search foods" style={{ flex: 1, color: c.text, fontSize: 16 }} clearButtonMode="while-editing" autoCorrect={false} />
          </Row>
          <Row gap={6} wrap>
            {(["all", "ingredient", "dish", "custom"] as const).map((k) => <Chip key={k} label={{ all: "All", ingredient: "Ingredients", dish: "Dishes", custom: "My foods" }[k]} on={kind === k} onPress={() => setKind(k)} />)}
          </Row>
          <Button kind="secondary" icon="add" title="Add custom food" onPress={() => router.push("/custom-food")} />
          <T v="caption" c="text2">{list.length} foods. Raw ingredients use IFCT 2017 (National Institute of Nutrition). Dishes are calculated from their recipes.</T>
        </View>
      }
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.border }} />}
      renderItem={({ item: f }) => (
        <Pressable onPress={() => router.push({ pathname: "/food/[id]", params: { id: f.id } })} accessibilityRole="button" accessibilityLabel={f.name}
          style={({ pressed }) => ({ paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 8, opacity: pressed ? 0.6 : 1 })}>
          <View style={{ flex: 1 }}>
            <T v="callout" style={{ fontWeight: "600" }}>{lang === "ta" && f.nameTa ? f.nameTa : f.name}</T>
            {(lang === "ta" ? f.name : f.nameTa) ? <T v="caption" c="text2">{lang === "ta" ? f.name : f.nameTa}</T> : null}
            <T v="caption" c="text2">per 100 {f.baseUnit}: {f.per100.kcal} kcal · P {f.per100.protein} · C {f.per100.carbs} · F {f.per100.fat} · Fib {f.per100.fibre}</T>
          </View>
          <SourceBadge food={f} />
        </Pressable>
      )}
    />
  );
}
