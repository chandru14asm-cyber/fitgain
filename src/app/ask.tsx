import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import { ask, clearHistory, confirmEntry, declineEntry, EXAMPLES, history, undoEntry } from "@/core/ask";
import type { AssistantEntry } from "@/core/types";
import { useLive } from "@/state/live";
import { haptic, run, toast } from "@/state/ui";
import { Badge, Button, Card, Chip, Row, Screen, Segmented, T } from "@/ui/kit";
import { radius, useColors } from "@/ui/theme";

/** Ask FitGain: offline questions and commands about your own data. Changes need your confirmation and can be undone. */
export default function Ask() {
  const c = useColors();
  const db = getDB();
  const params = useLocalSearchParams<{ q?: string }>();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"chat" | "changes">("chat");
  const list = useLive((d) => history(d, 40), []);

  const send = async (q: string) => {
    const s = q.trim();
    if (!s || busy) return;
    setBusy(true);
    try {
      await ask(db, s);
      setText("");
      haptic.tap();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { if (params.q) void send(params.q); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.q]);

  const shown = (list ?? []).filter((e) => view === "chat" || e.status === "applied" || e.status === "undone");
  return (
    <Screen padBottom={false}>
      <Card style={{ gap: 8 }}>
        <Row gap={8} style={{ alignItems: "flex-end" }}>
          <TextInput value={text} onChangeText={setText} multiline maxLength={300} placeholder="Ask or tell FitGain…" placeholderTextColor={c.text3}
            accessibilityLabel="Ask FitGain" onSubmitEditing={() => send(text)} blurOnSubmit returnKeyType="send"
            style={{ flex: 1, minHeight: 44, maxHeight: 120, color: c.text, fontSize: 16, backgroundColor: c.cardAlt, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: c.border }} />
          <Pressable onPress={() => send(text)} disabled={!text.trim() || busy} accessibilityRole="button" accessibilityLabel="Send"
            style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: text.trim() ? c.accent : c.cardAlt }}>
            <Ionicons name="arrow-up" size={22} color={text.trim() ? "#fff" : c.text3} />
          </Pressable>
        </Row>
        <T v="caption" c="text3">Voice: tap the microphone on your keyboard and speak. Works offline; nothing you type leaves this phone.</T>
      </Card>

      {(list?.length ?? 0) === 0 && (
        <View style={{ gap: 10 }}>
          {EXAMPLES.map((g) => (
            <View key={g.group} style={{ gap: 6 }}>
              <T v="caption" c="text2" style={{ fontWeight: "700" }}>{g.group}</T>
              <Row wrap gap={6}>{g.items.map((q) => <Chip key={q} label={q} onPress={() => send(q)} />)}</Row>
            </View>
          ))}
        </View>
      )}

      {(list?.length ?? 0) > 0 && (
        <>
          <Segmented value={view} onChange={setView} options={[{ key: "chat", label: "Conversation" }, { key: "changes", label: "Changes made" }]} />
          {view === "chat" && (
            <Row wrap gap={6}>{EXAMPLES.flatMap((g) => g.items.slice(0, 1)).map((q) => <Chip key={q} label={q} onPress={() => send(q)} />)}</Row>
          )}
          {shown.length === 0 && <T c="text2" center>No changes made through Ask FitGain yet.</T>}
          {shown.map((e) => <EntryCard key={e.id} e={e} />)}
          {view === "chat" && <Button kind="ghost" icon="trash-outline" title="Clear questions" onPress={() => Alert.alert("Clear questions?", "Questions and closed suggestions are removed. Changes that were applied stay listed so they can still be undone.", [{ text: "Cancel", style: "cancel" }, { text: "Clear", style: "destructive", onPress: () => run(() => clearHistory(db), "Cleared") }])} />}
        </>
      )}
    </Screen>
  );
}

const STATUS: Record<AssistantEntry["status"], { label: string; tone: "accent" | "warn" | "danger" | "muted" } | null> = {
  answered: null, proposed: { label: "Waiting for you", tone: "warn" }, applied: { label: "Applied", tone: "accent" },
  declined: { label: "Not applied", tone: "muted" }, undone: { label: "Undone", tone: "muted" }, failed: { label: "Failed", tone: "danger" },
};

function EntryCard({ e }: { e: AssistantEntry }) {
  const c = useColors();
  const db = getDB();
  const [why, setWhy] = useState(false);
  const st = STATUS[e.status];
  const time = new Date(e.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <View style={{ gap: 6 }}>
      <View style={{ alignSelf: "flex-end", maxWidth: "85%", backgroundColor: c.accentSoft, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 }}>
        <T v="callout">{e.input}</T>
        <T v="caption" c="text3">{time}</T>
      </View>
      <Card style={{ gap: 8 }}>
        <T selectable>{e.answer}</T>
        {e.reasoning.length > 0 && (
          <Pressable onPress={() => setWhy(!why)} accessibilityRole="button" accessibilityState={{ expanded: why }}>
            <T v="caption" c="accent" style={{ fontWeight: "600" }}>{why ? "Hide" : "How I worked this out"}</T>
          </Pressable>
        )}
        {why && e.reasoning.map((r, i) => <T key={i} v="caption" c="text2">• {r}</T>)}
        {e.proposal && (
          <View style={{ backgroundColor: c.cardAlt, borderRadius: radius.md, padding: 10, gap: 8 }}>
            <Row gap={6}><Ionicons name="create-outline" size={16} color={c.text2} /><T v="sub" style={{ fontWeight: "600", flex: 1 }}>{e.proposal.summary}</T>{st && <Badge tone={st.tone} label={st.label} />}</Row>
            {e.status === "proposed" && (
              <Row gap={8}>
                <Button small title="Confirm" icon="checkmark" style={{ flex: 1 }} onPress={() => run(() => confirmEntry(db, e.id), "Done")} />
                <Button small kind="secondary" title="Not now" style={{ flex: 1 }} onPress={() => run(() => declineEntry(db, e.id))} />
              </Row>
            )}
            {e.status === "applied" && <Button small kind="ghost" icon="arrow-undo" title="Undo this change" onPress={() => run(() => undoEntry(db, e.id), "Undone")} />}
          </View>
        )}
      </Card>
    </View>
  );
}
