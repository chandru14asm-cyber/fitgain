import { Ionicons } from "@expo/vector-icons";
import { Alert, Pressable, View } from "react-native";
import * as Haptics from "expo-haptics";
import { getDB } from "@/core/db";
import { loadGoalFocus } from "@/core/personal/goalFocus";
import { layoutKind } from "@/core/personal/metrics";
import { moveWidget, resetDashboard, resolveDashboard, setHideSensitive, setWidgetVisible, WIDGET_INFO } from "@/core/personal/dashboard";
import { phasePrimaryKind } from "@/core/personal/journey";
import { FITNESS_GOAL_INFO } from "@/core/personal/types";
import { useLive } from "@/state/live";
import { useT } from "@/state/i18n";
import { run } from "@/state/ui";
import { Button, Card, Group, ListItem, Note, Row, Screen, T, ToggleRow } from "@/ui/kit";
import { tx } from "@/ui/dashboard/widgets";
import { useColors } from "@/ui/theme";

export default function DashboardEdit() {
  const c = useColors();
  const { lang } = useT();
  const d = useLive(async (db) => {
    const kind = (await phasePrimaryKind(db)) ?? layoutKind(await loadGoalFocus(db));
    return { kind, dash: await resolveDashboard(db, kind) };
  }, []);
  if (!d) return null;
  const { kind, dash } = d;
  const db = () => getDB();
  const vis = dash.widgets.filter((w) => w.visible);
  const hidden = dash.widgets.filter((w) => !w.visible);
  const tap = () => { Haptics.selectionAsync().catch(() => {}); };
  const name = (k: keyof typeof WIDGET_INFO) => tx(lang, WIDGET_INFO[k].title, WIDGET_INFO[k].titleTa);
  const sm = { width: 44, height: 44, alignItems: "center" as const, justifyContent: "center" as const };
  return (
    <Screen title={tx(lang, "Customize dashboard", "டாஷ்போர்டை மாற்று")}>
      <Note icon="information-circle-outline">
        {kind
          ? tx(lang, `This layout is made for your main goal: ${FITNESS_GOAL_INFO[kind].name}. ${dash.followsGoal ? "It updates if your goal changes." : "You changed it, so it stays as you set it."}`, `உங்கள் முதன்மை இலக்கு: ${FITNESS_GOAL_INFO[kind].nameTa}. ${dash.followsGoal ? "இலக்கு மாறினால் இதுவும் மாறும்." : "நீங்கள் மாற்றியதால் அப்படியே இருக்கும்."}`)
          : tx(lang, "No fitness goal is set yet, so this is the standard layout.", "இன்னும் இலக்கு அமைக்கவில்லை, எனவே நிலையான அமைப்பு.")}
      </Note>
      <Group title={tx(lang, "Shown on Home", "முகப்பில் காட்டப்படுபவை")} footer={tx(lang, "Use the arrows to change the order.", "வரிசையை மாற்ற அம்புகளைப் பயன்படுத்தவும்.")}>
        {vis.length === 0 && <ListItem title={tx(lang, "Nothing shown. Add a widget below.", "எதுவும் இல்லை. கீழே சேர்க்கவும்.")} />}
        {vis.map((w, i) => (
          <ListItem key={w.key} icon={WIDGET_INFO[w.key].icon as never} iconColor={c.accent} title={name(w.key)} subtitle={WIDGET_INFO[w.key].hint}
            right={
              <Row gap={0}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Move ${name(w.key)} up`} disabled={i === 0} onPress={() => { tap(); run(() => moveWidget(db(), kind, w.key, -1)); }} style={[sm, i === 0 && { opacity: 0.3 }]}><Ionicons name="arrow-up" size={20} color={c.text} /></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Move ${name(w.key)} down`} disabled={i === vis.length - 1} onPress={() => { tap(); run(() => moveWidget(db(), kind, w.key, 1)); }} style={[sm, i === vis.length - 1 && { opacity: 0.3 }]}><Ionicons name="arrow-down" size={20} color={c.text} /></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${name(w.key)}`} onPress={() => { tap(); run(() => setWidgetVisible(db(), kind, w.key, false)); }} style={sm}><Ionicons name="close-circle" size={22} color={c.danger} /></Pressable>
              </Row>
            } />
        ))}
      </Group>
      <Group title={tx(lang, "Add a widget", "விட்ஜெட் சேர்")}>
        {hidden.map((w) => (
          <ListItem key={w.key} icon={WIDGET_INFO[w.key].icon as never} title={name(w.key)} subtitle={WIDGET_INFO[w.key].hint}
            right={<Pressable accessibilityRole="button" accessibilityLabel={`Add ${name(w.key)}`} onPress={() => { tap(); run(() => setWidgetVisible(db(), kind, w.key, true)); }} style={sm}><Ionicons name="add-circle" size={24} color={c.accent} /></Pressable>} />
        ))}
      </Group>
      <Card>
        <ToggleRow title={tx(lang, "Hide sensitive measurements", "உணர்திறன் அளவீடுகளை மறை")} subtitle={tx(lang, "Hides your weight on Home. You can still open it in Progress.", "முகப்பில் எடையை மறைக்கும்.")} value={dash.hideSensitive} onChange={(v) => run(() => setHideSensitive(db(), kind, v))} />
      </Card>
      <View style={{ gap: 8 }}>
        <Button kind="secondary" icon="refresh" title={tx(lang, "Reset to goal defaults", "இலக்கு இயல்புக்கு மீட்டமை")} onPress={() =>
          Alert.alert(tx(lang, "Reset layout?", "அமைப்பை மீட்டமைக்கவா?"), tx(lang, "Your widgets go back to the layout made for your main goal. No data is deleted.", "தரவு நீக்கப்படாது."), [
            { text: "Cancel", style: "cancel" },
            { text: "Reset", onPress: () => run(() => resetDashboard(db(), kind), "Layout reset") },
          ])} />
      </View>
    </Screen>
  );
}
