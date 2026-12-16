import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { FitGainDB } from "@/core/db";
import * as TaskManager from "expo-task-manager";
import { getDB } from "@/core/db";
import { categoryActive, getNotifSettings } from "@/core/notifySettings";
import { planNotifications, PLAN_BUDGET, type ActionSet } from "@/core/notifyPlan";
import { loadPrep, prepNotifications } from "@/core/prep";
import { addNotification, buildDayFacts, markRead, reconcileLedger } from "@/core/notifyHistory";
import { todayKey, zonedEpoch } from "@/core/time";
import { bootstrap } from "./bootstrap";

/**
 * Device-level local notifications. Everything is scheduled on the phone by
 * the OS, so reminders arrive with FitGain closed, after a restart, offline,
 * and need no server.
 */
const TIMER_CHANNEL = "rest-timer";
const WAKE_CHANNEL = "fg-wake";
export const REST_TIMER_ID = "rest-timer";
/** Android channels can't change sound/vibration after creation, so there is one per combination. */
const channelFor = (sound: boolean, vibration: boolean) => `fg-${sound ? "s" : "q"}${vibration ? "v" : "n"}`;
const HORIZON_DAYS = 7;

Notifications.setNotificationHandler({
  handleNotification: async (n) => ({
    // don't pop the rest-timer banner while you're looking at the timer
    shouldShowBanner: n.request.identifier !== REST_TIMER_ID,
    shouldShowList: true,
    shouldPlaySound: n.request.content.sound != null,
    shouldSetBadge: false,
  }),
});

export type Permission = "granted" | "denied" | "undetermined";

export async function permissionStatus(): Promise<Permission> {
  const s = await Notifications.getPermissionsAsync();
  return s.granted ? "granted" : s.canAskAgain ? "undetermined" : "denied";
}

export async function requestPermission(): Promise<Permission> {
  const s = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return s.granted ? "granted" : s.canAskAgain ? "undetermined" : "denied";
}

/** Action buttons per notification type. Android shows up to 3; iOS shows them on long-press. */
const CATEGORIES: Record<ActionSet, { identifier: string; buttonTitle: string; options?: { opensAppToForeground?: boolean; isDestructive?: boolean } }[]> = {
  meal: [
    { identifier: "log_meal", buttonTitle: "Log meal", options: { opensAppToForeground: true } },
    { identifier: "snooze", buttonTitle: "Snooze", options: { opensAppToForeground: false } },
    { identifier: "later", buttonTitle: "Reschedule +1 h", options: { opensAppToForeground: false } },
  ],
  water: [
    { identifier: "add_water", buttonTitle: "Add water", options: { opensAppToForeground: true } },
    { identifier: "snooze", buttonTitle: "Snooze", options: { opensAppToForeground: false } },
    { identifier: "dismiss", buttonTitle: "Dismiss", options: { opensAppToForeground: false, isDestructive: true } },
  ],
  workout: [
    { identifier: "start_workout", buttonTitle: "Start workout", options: { opensAppToForeground: true } },
    { identifier: "snooze", buttonTitle: "Snooze", options: { opensAppToForeground: false } },
    { identifier: "later", buttonTitle: "Reschedule +1 h", options: { opensAppToForeground: false } },
  ],
  report: [
    { identifier: "view_report", buttonTitle: "View report", options: { opensAppToForeground: true } },
    { identifier: "dismiss", buttonTitle: "Dismiss", options: { opensAppToForeground: false, isDestructive: true } },
  ],
  wake: [
    { identifier: "snooze", buttonTitle: "Snooze", options: { opensAppToForeground: false } },
    { identifier: "dismiss", buttonTitle: "I'm up", options: { opensAppToForeground: false } },
  ],
  generic: [
    { identifier: "open", buttonTitle: "Open", options: { opensAppToForeground: true } },
    { identifier: "snooze", buttonTitle: "Snooze", options: { opensAppToForeground: false } },
    { identifier: "dismiss", buttonTitle: "Dismiss", options: { opensAppToForeground: false, isDestructive: true } },
  ],
};

export async function setupNotificationInfra() {
  if (Platform.OS === "android") {
    for (const sound of [true, false]) for (const vib of [true, false]) {
      await Notifications.setNotificationChannelAsync(channelFor(sound, vib), {
        name: `Reminders${sound ? "" : " (silent)"}${vib ? "" : " (no vibration)"}`,
        importance: Notifications.AndroidImportance.HIGH,
        sound: sound ? "default" : null, enableVibrate: vib, vibrationPattern: vib ? [0, 250, 150, 250] : [0],
      });
    }
    // wake-up alarm: alarm sound stream, highest importance, may pass Do Not Disturb if the person allows it in Android settings
    await Notifications.setNotificationChannelAsync(WAKE_CHANNEL, {
      name: "Wake-up alarm", importance: Notifications.AndroidImportance.MAX, sound: "default", bypassDnd: true,
      enableVibrate: true, vibrationPattern: [0, 600, 300, 600, 300, 600],
      audioAttributes: { usage: Notifications.AndroidAudioUsage.ALARM, contentType: Notifications.AndroidAudioContentType.SONIFICATION },
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
    await Notifications.setNotificationChannelAsync(TIMER_CHANNEL, { name: "Rest timer", importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 300, 150, 300] });
    await Notifications.deleteNotificationChannelAsync("reminders").catch(() => {});
  }
  for (const [k, actions] of Object.entries(CATEGORIES)) await Notifications.setNotificationCategoryAsync(`fg-${k}`, actions);
}

/**
 * Smart sync: plan the next days from what you've actually logged, then make
 * the phone's schedule match (cancel what's no longer needed, add what's new).
 * Stable identifiers mean re-running it never creates duplicates.
 */
export async function syncReminders(db: FitGainDB): Promise<{ scheduled: number; dropped: number; permission: Permission }> {
  const permission = await permissionStatus();
  const prefs = await db.preferences.get("prefs");
  const settings = await getNotifSettings(db);
  const scheduledNow = await Notifications.getAllScheduledNotificationsAsync();
  // legacy repeating reminders from the first version
  for (const n of scheduledNow) if (n.identifier.startsWith("rem:")) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  const today = todayKey();
  const off = permission !== "granted" || !prefs?.remindersEnabled;
  const toEpoch = (d: string, hm: string) => zonedEpoch(d, hm);
  const prep = off ? [] : await loadPrep(db, today, 3).then((p) => prepNotifications(p.tasks, p.states, settings, Date.now(), toEpoch)).catch(() => []);
  const routine = off ? [] : planNotifications({
    now: Date.now(), days: await buildDayFacts(db, today, HORIZON_DAYS), reminders: await db.reminders.toArray(), settings, toEpoch,
  });
  // stay inside the iPhone's 64 pending-notification limit
  const planned = [...prep, ...routine.slice(0, Math.max(0, PLAN_BUDGET - prep.length))];
  const { toCancel, toSchedule } = await reconcileLedger(db, planned);
  const onPhone = new Set(scheduledNow.map((n) => n.identifier));
  for (const id of toCancel) await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  // anything of ours on the phone that isn't planned anymore (e.g. after a reinstall) goes too
  const plannedIds = new Set(planned.map((p) => p.id));
  for (const id of onPhone) if (id.startsWith("n:") && !plannedIds.has(id)) await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  const channelId = channelFor(settings.sound, settings.vibration);
  const need = new Map(toSchedule.map((p) => [p.id, p]));
  for (const p of planned) if (!onPhone.has(p.id)) need.set(p.id, p);
  for (const p of need.values()) {
    await Notifications.scheduleNotificationAsync({
      identifier: p.id,
      // the wake-up alarm always makes a sound (the general sound switch is for routine reminders)
      content: { title: p.title, body: p.body, sound: settings.sound || p.category === "wake" ? "default" : undefined, categoryIdentifier: `fg-${p.actions}`, data: { url: p.url, nid: p.id, category: p.category } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.at), channelId: p.category === "wake" ? WAKE_CHANNEL : channelId },
    });
  }
  return { scheduled: planned.length, dropped: 0, permission };
}

export async function snooze(nid: string, title: string, body: string, url: string, minutes = 10, category = "generic") {
  const db = getDB();
  const s = await getNotifSettings(db);
  await Notifications.scheduleNotificationAsync({
    identifier: `snooze:${nid}`,
    content: { title, body, sound: s.sound ? "default" : undefined, categoryIdentifier: `fg-${category}`, data: { url, nid: `snooze:${nid}` } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.max(60, minutes * 60), channelId: channelFor(s.sound, s.vibration) },
  });
}

const ACTION_SET: Record<string, ActionSet> = { meal: "meal", water: "water", workout: "workout", report: "report", wake: "wake" };

/**
 * Handle a tap on a notification or one of its buttons. Returns the screen to
 * open (or null). Nothing is ever recorded without you confirming in the app:
 * "Log meal" and "Add water" open a confirmation, they don't log silently.
 */
export async function handleResponse(resp: Notifications.NotificationResponse): Promise<string | null> {
  const req = resp.notification.request;
  const data = (req.content.data ?? {}) as { url?: string; nid?: string; category?: string };
  const db = getDB();
  const s = await getNotifSettings(db);
  const nid = data.nid ?? req.identifier;
  const title = req.content.title ?? "FitGain";
  const body = req.content.body ?? "";
  const url = data.url ?? "/";
  const set = ACTION_SET[data.category ?? ""] ?? "generic";
  await markRead(db, `h:${nid}`).catch(() => {});
  await addNotification(db, { id: `h:${nid}`, category: (data.category ?? "system") as never, kind: "reminder", title, body, url, read: true }).catch(() => {});
  switch (resp.actionIdentifier) {
    case "snooze": await snooze(nid.replace(/^snooze:/, ""), title, body, url, s.snoozeMin, set); return null;
    case "later": await snooze(nid.replace(/^snooze:/, ""), title, body, url, 60, set); return null;
    case "dismiss": await Notifications.dismissNotificationAsync(req.identifier).catch(() => {}); return null;
    case "log_meal": return url.startsWith("/meal/") ? `${url}?confirm=1` : "/nutrition";
    case "add_water": return "/water?confirm=250";
    case "start_workout": return "/workout-session";
    case "view_report": return "/reports";
    default: return url;
  }
}

/** Android: lets Snooze / Reschedule / Dismiss work even when FitGain is fully closed. */
export const BG_TASK = "fitgain-notification-actions";
if (Platform.OS !== "web") {
  try {
    TaskManager.defineTask<Notifications.NotificationTaskPayload>(BG_TASK, async ({ data }) => {
      if (data && "actionIdentifier" in data) {
        try { await bootstrap(); await handleResponse(data as unknown as Notifications.NotificationResponse); } catch { /* shown next time the app opens */ }
      }
    });
  } catch (e) { console.warn("background notification task", e); }
}
export function registerBackgroundActions() {
  if (Platform.OS !== "web") Notifications.registerTaskAsync(BG_TASK).catch(() => {});
}

/** Rest timer alert that fires even if the app is in the background or the phone is locked. */
export async function scheduleRestTimer(endsAt: number, exercise: string) {
  const seconds = Math.max(1, Math.round((endsAt - Date.now()) / 1000));
  if ((await permissionStatus()) !== "granted") return false;
  if (!categoryActive(await getNotifSettings(getDB()), "rest_timer")) return false;
  await Notifications.cancelScheduledNotificationAsync(REST_TIMER_ID).catch(() => {});
  await Notifications.scheduleNotificationAsync({
    identifier: REST_TIMER_ID,
    content: { title: "Rest over", body: `Next set: ${exercise}`, sound: "default", data: { url: "/workout-session" } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: TIMER_CHANNEL },
  });
  return true;
}
export async function cancelRestTimer() {
  await Notifications.cancelScheduledNotificationAsync(REST_TIMER_ID).catch(() => {});
}

export async function scheduledCount() {
  return (await Notifications.getAllScheduledNotificationsAsync()).length;
}

export { Notifications };

/** Cooking / prep timers: one local notification when the timer ends. */
export async function scheduleTimerNotif(id: string, endsAt: number, title: string, body: string, url: string) {
  try {
    const seconds = Math.max(1, Math.round((endsAt - Date.now()) / 1000));
    if ((await permissionStatus()) !== "granted") return false;
    await Notifications.cancelScheduledNotificationAsync(`timer:${id}`).catch(() => {});
    await Notifications.scheduleNotificationAsync({
      identifier: `timer:${id}`,
      content: { title, body, sound: "default", data: { url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: TIMER_CHANNEL },
    });
    return true;
  } catch { return false; }
}
export async function cancelTimerNotif(id: string) {
  await Notifications.cancelScheduledNotificationAsync(`timer:${id}`).catch(() => {});
}
