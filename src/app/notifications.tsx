import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { getDB } from "@/core/db";
import { ACHIEVEMENTS } from "@/core/achievements";
import { clearNotifications, markAllRead, markRead, upcoming } from "@/core/notifyHistory";
import { formatDay } from "@/core/time";
import type { NotificationEntry } from "@/core/types";
import { useLive } from "@/state/live";
import { useOverlay } from "@/state/overlay";
import { run } from "@/state/ui";
import { Badge, Button, Card, Chip, Empty, Group, ListItem, Row, Screen, Segmented, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";

type Tab = "all" | "unread" | "upcoming" | "achievements" | "recommendations";
const ICON: Record<string, string> = {
  meal: "restaurant", water: "water", workout: "barbell", rest_timer: "timer", sleep: "moon", weight: "scale", grocery: "cart",
  report: "document-text", milestone: "trophy", recommendation: "bulb", briefing: "sunny", summary: "moon", checkin: "heart", system: "notifications",
};
const when = (ms: number) => {
  const d = new Date(ms);
  return `${formatDay(new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10), { weekday: "short", day: "numeric", month: "short" })}, ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
};

/** In-app notification centre: history is stored on this phone (SQLite) only. */
export default function NotificationCentre() {
  const c = useColors();
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? "all");
  const openPopup = useOverlay((s) => s.open);
  const d = useLive(async (db) => ({
    list: (await db.notifications.toArray()).sort((a, b) => b.createdAt - a.createdAt),
    next: await upcoming(db),
    ach: new Map((await db.achievements.toArray()).map((a) => [a.id, a])),
    recs: (await db.recommendations.toArray()).filter((r) => r.status !== "dismissed").sort((a, b) => b.createdAt - a.createdAt).slice(0, 30),
  }), []);
  if (!d) return null;
  const unread = d.list.filter((n) => !n.read);
  const open = async (n: NotificationEntry) => { await markRead(getDB(), n.id); if (n.url) router.push(n.url as never); };
  const shown = tab === "unread" ? unread : d.list;

  return (
    <Screen>
      <Row gap={8} wrap>
        <Chip icon="sunny" label="Today's briefing" onPress={() => { router.back(); openPopup("briefing"); }} />
        <Chip icon="heart" label="Health check-in" onPress={() => { router.back(); openPopup("checkin"); }} />
        <Chip icon="moon" label="Evening review" onPress={() => { router.back(); openPopup("evening"); }} />
        <Chip icon="settings" label="Settings" onPress={() => router.push("/notification-settings")} />
      </Row>
      <Segmented<Tab> scroll value={tab} onChange={setTab} options={[
        { key: "all", label: "All" }, { key: "unread", label: `Unread${unread.length ? ` (${unread.length})` : ""}` },
        { key: "upcoming", label: "Upcoming" }, { key: "achievements", label: "Achievements" }, { key: "recommendations", label: "Recommendations" },
      ]} />

      {(tab === "all" || tab === "unread") && (
        <>
          {shown.length > 0 && (
            <Row gap={8}>
              <View style={{ flex: 1 }}><Button small kind="secondary" icon="checkmark-done" title="Mark all read" disabled={!unread.length} onPress={() => run(() => markAllRead(getDB()), "All marked as read")} /></View>
              <View style={{ flex: 1 }}><Button small kind="ghost" icon="trash-outline" title="Clear" onPress={() => Alert.alert("Clear notifications?", "Removes the notification history on this phone. Achievements and recommendations stay.", [
                { text: "Cancel", style: "cancel" }, { text: "Clear read only", onPress: () => run(() => clearNotifications(getDB(), true), "Cleared") },
                { text: "Clear all", style: "destructive", onPress: () => run(() => clearNotifications(getDB()), "Cleared") },
              ])} /></View>
            </Row>
          )}
          {shown.length === 0 ? <Card><Empty icon="notifications-outline" title={tab === "unread" ? "All caught up" : "No notifications yet"} body="Reminders that were shown, achievements and important updates appear here." /></Card> :
            <Group>
              {shown.slice(0, 200).map((n) => (
                <Pressable key={n.id} accessibilityRole="button" accessibilityLabel={`${n.read ? "" : "Unread. "}${n.title}. ${n.body}`} onPress={() => open(n)}
                  style={{ flexDirection: "row", gap: 12, padding: 14, alignItems: "flex-start", borderBottomWidth: 1, borderBottomColor: c.border }}>
                  <Ionicons name={(ICON[n.category] ?? "notifications") as never} size={22} color={n.read ? c.text3 : c.accent} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Row gap={6}><T v="headline" style={{ flex: 1 }} c={n.read ? "text2" : "text"}>{n.title}</T>{!n.read && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent }} />}</Row>
                    {n.body ? <T v="sub" c="text2">{n.body}</T> : null}
                    <T v="caption" c="text3">{when(n.createdAt)}</T>
                  </View>
                </Pressable>
              ))}
            </Group>}
        </>
      )}

      {tab === "upcoming" && (d.next.length === 0
        ? <Card><Empty icon="time-outline" title="Nothing scheduled" body="Allow notifications and turn reminders on in Notification settings." /></Card>
        : <Group footer="Reminders are re-planned whenever you log something: a logged meal or a finished workout removes its reminder.">
            {d.next.slice(0, 40).map((n) => <ListItem key={n.id} icon={(ICON[n.category] ?? "notifications") as never} title={n.title} subtitle={when(n.at)} />)}
          </Group>)}

      {tab === "achievements" && (
        <Group>
          {ACHIEVEMENTS.map((a) => {
            const got = d.ach.get(a.id);
            return <ListItem key={a.id} icon={a.icon as never} iconColor={got ? c.accent : c.text3} title={a.title}
              subtitle={got ? `Unlocked ${when(got.unlockedAt)}` : a.body} right={got ? <Badge label="Unlocked" /> : <Badge label="Locked" tone="muted" />} />;
          })}
        </Group>
      )}

      {tab === "recommendations" && (d.recs.length === 0
        ? <Card><Empty icon="bulb-outline" title="No recommendations" body="They appear when your logged data shows something worth adjusting." /></Card>
        : <Group>
            {d.recs.map((r) => <ListItem key={r.id} icon="bulb" iconColor={r.severity === "health" ? c.danger : c.warn} title={r.title} subtitle={`${formatDay(r.date)} · ${r.suggestion}`} onPress={() => router.push("/insights")} />)}
          </Group>)}
    </Screen>
  );
}
