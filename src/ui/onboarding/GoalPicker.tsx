import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { detectConflicts, goalLoadNote, type GoalChoice } from "@/core/personal/goals";
import { FITNESS_GOALS, FITNESS_GOAL_INFO, type FitnessGoal } from "@/core/personal/types";
import { Badge, Card, Input, Note, Row, T } from "../kit";
import { useColors } from "../theme";
import { Opt } from "./parts";

const norm = (xs: GoalChoice[]): GoalChoice[] => {
  const main = xs.find((x) => x.role === "primary");
  const rest = xs.filter((x) => x !== main);
  return [...(main ? [{ ...main, priority: 1 }] : []), ...rest.map((x, i) => ({ ...x, role: "secondary" as const, priority: i + 2 }))];
};

/**
 * Pick goals, mark one as main and order the rest. Used in onboarding and in
 * Fitness goals. Conflicts are explained here, never blocked: it is the
 * person's decision.
 */
export function GoalPicker({ value, onChange, lang }: { value: GoalChoice[]; onChange: (v: GoalChoice[]) => void; lang: "en" | "ta" }) {
  const c = useColors();
  const L = (en: string, ta: string) => (lang === "ta" ? ta : en);
  const chosen = norm(value);
  const toggle = (kind: FitnessGoal) => {
    const has = chosen.find((x) => x.kind === kind);
    if (has) return onChange(norm(chosen.filter((x) => x !== has).map((x, i) => (i === 0 && !chosen.some((y) => y !== has && y.role === "primary") ? { ...x, role: "primary" as const } : x))));
    onChange(norm([...chosen, { kind, role: chosen.length === 0 ? "primary" : "secondary", customName: kind === "custom" ? "" : undefined }]));
  };
  const makeMain = (kind: FitnessGoal) => onChange(norm(chosen.map((x) => ({ ...x, role: x.kind === kind ? "primary" as const : "secondary" as const }))).sort((a, b) => (a.kind === kind ? -1 : b.kind === kind ? 1 : (a.priority ?? 0) - (b.priority ?? 0))));
  const move = (kind: FitnessGoal, dir: -1 | 1) => {
    const i = chosen.findIndex((x) => x.kind === kind);
    const j = i + dir;
    if (i < 1 || j < 1 || j >= chosen.length) return; // the main goal always stays first
    const a = [...chosen];
    [a[i], a[j]] = [a[j], a[i]];
    onChange(norm(a));
  };
  const conflicts = detectConflicts(chosen);
  const load = goalLoadNote(chosen.length);
  return (
    <View style={{ gap: 10 }}>
      <Card style={{ gap: 8 }}>
        {FITNESS_GOALS.map((k) => {
          const i = FITNESS_GOAL_INFO[k];
          return <Opt key={k} label={L(i.name, i.nameTa)} on={chosen.some((x) => x.kind === k)} onPress={() => toggle(k)} />;
        })}
      </Card>
      {chosen.length > 0 && (
        <Card style={{ gap: 10 }}>
          <T v="headline">{L("Your priorities", "உங்கள் முன்னுரிமைகள்")}</T>
          <T v="caption" c="text2">{L("One main goal, then the others in order. Plans put the most weight on the top of the list.", "ஒரு முதன்மை இலக்கு, பிறகு மற்றவை வரிசையில். திட்டங்கள் பட்டியலின் மேலுள்ளதற்கு அதிக முக்கியத்துவம் தரும்.")}</T>
          {chosen.map((g, idx) => {
            const info = FITNESS_GOAL_INFO[g.kind];
            return (
              <View key={g.kind} style={{ gap: 6, paddingVertical: 4 }}>
                <Row gap={8}>
                  <T v="num" c="text2" style={{ width: 22 }}>{idx + 1}</T>
                  <Ionicons name={info.icon as never} size={20} color={c.accent} />
                  <View style={{ flex: 1 }}><T v="callout" style={{ fontWeight: "600" }}>{g.kind === "custom" ? g.customName || L("Custom goal", "தனிப்பயன் இலக்கு") : L(info.name, info.nameTa)}</T></View>
                  {g.role === "primary" ? <Badge label={L("Main", "முதன்மை")} /> : (
                    <Pressable accessibilityRole="button" accessibilityLabel={L("Make this the main goal", "இதை முதன்மை இலக்காக்கு")} onPress={() => makeMain(g.kind)} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 6 }}>
                      <T v="sub" c="accent" style={{ fontWeight: "700" }}>{L("Make main", "முதன்மை")}</T>
                    </Pressable>
                  )}
                  {g.role === "secondary" && (
                    <>
                      <Pressable accessibilityRole="button" accessibilityLabel={L("Move up", "மேலே")} disabled={idx <= 1} onPress={() => move(g.kind, -1)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: idx <= 1 ? 0.3 : 1 }}><Ionicons name="chevron-up" size={22} color={c.text2} /></Pressable>
                      <Pressable accessibilityRole="button" accessibilityLabel={L("Move down", "கீழே")} disabled={idx >= chosen.length - 1} onPress={() => move(g.kind, 1)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: idx >= chosen.length - 1 ? 0.3 : 1 }}><Ionicons name="chevron-down" size={22} color={c.text2} /></Pressable>
                    </>
                  )}
                </Row>
                {g.kind === "custom" && (
                  <Input label={L("Name your goal", "இலக்கின் பெயர்")} value={g.customName ?? ""} maxLength={80}
                    onChangeText={(t) => onChange(chosen.map((x) => (x.kind === "custom" ? { ...x, customName: t } : x)))} />
                )}
                <Input label={L("What would success look like? (optional)", "வெற்றி எப்படி இருக்கும்? (விருப்பம்)")} value={g.desiredOutcome ?? ""} maxLength={300}
                  onChangeText={(t) => onChange(chosen.map((x) => (x.kind === g.kind ? { ...x, desiredOutcome: t } : x)))} />
              </View>
            );
          })}
        </Card>
      )}
      {conflicts.map((x) => (
        <Note key={x.kinds.join("+")} tone={x.severity === "conflict" ? "warn" : "muted"} icon={x.severity === "conflict" ? "alert-circle" : "information-circle"}>
          <T v="sub" style={{ fontWeight: "700" }}>{L(x.title, x.titleTa)}{"\n"}</T>
          {L(x.explain, x.explainTa)}
        </Note>
      ))}
      {load && <Note icon="information-circle">{L(load.en, load.ta)}</Note>}
    </View>
  );
}
