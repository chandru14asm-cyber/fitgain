import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { FitGainDB } from "@/core/db";
import { planSchedule, reminderRoute } from "@/core/reminders";

/**
 * Device-level local notifications. Everything is scheduled on the phone by
 * the OS, so reminders arrive with FitGain closed, after a restart, offline,
 * and need no server.
 */
const CHANNEL = "reminders";
const TIMER_CHANNEL = "rest-timer";
export const REST_TIMER_ID = "rest-timer";
const CATEGORY = "fitgain-reminder";

Notifications.setNotificationHandler({
  handleNotification: async (n) => ({
    // don't pop the rest-timer banner while you're looking at the timer
    shouldShowBanner: n.request.identifier !== REST_TIMER_ID,
    shouldShowList: true,
    shouldPlaySound: true,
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

export async function setupNotificationInfra() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: "Reminders", importance: Notifications.AndroidImportance.HIGH });
    await Notifications.setNotificationChannelAsync(TIMER_CHANNEL, { name: "Rest timer", importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 300, 150, 300] });
  }
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: "snooze", buttonTitle: "Snooze 10 min", options: { opensAppToForeground: false } },
    { identifier: "open", buttonTitle: "Open", options: { opensAppToForeground: true } },
  ]);
}

/**
 * Make the OS schedule match the reminder settings exactly: cancel every
 * FitGain reminder we scheduled before, then schedule the current plan with
 * stable identifiers. Idempotent, so it never produces duplicates.
 */
export async function syncReminders(db: FitGainDB): Promise<{ scheduled: number; dropped: number; permission: Permission }> {
  const permission = await permissionStatus();
  const prefs = await db.preferences.get("prefs");
  const existing = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of existing) if (n.identifier.startsWith("rem:")) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  if (permission !== "granted" || !prefs?.remindersEnabled) return { scheduled: 0, dropped: 0, permission };
  const reminders = await db.reminders.toArray();
  const { specs, dropped } = planSchedule(reminders);
  for (const s of specs) {
    const content: Notifications.NotificationContentInput = {
      title: s.title, body: s.body, sound: "default", categoryIdentifier: CATEGORY,
      data: { url: reminderRoute(s.kind), reminderId: s.reminderId },
    };
    const trigger: Notifications.NotificationTriggerInput = s.type === "daily"
      ? { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: s.hour, minute: s.minute, channelId: CHANNEL }
      : { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: s.weekday + 1, hour: s.hour, minute: s.minute, channelId: CHANNEL };
    await Notifications.scheduleNotificationAsync({ identifier: s.id, content, trigger });
  }
  return { scheduled: specs.length, dropped, permission };
}

export async function snooze(reminderId: string, title: string, body: string, url: string, minutes = 10) {
  await Notifications.scheduleNotificationAsync({
    identifier: `snooze:${reminderId}`,
    content: { title, body, sound: "default", categoryIdentifier: CATEGORY, data: { url, reminderId } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: minutes * 60, channelId: CHANNEL },
  });
}

/** Rest timer alert that fires even if the app is in the background or the phone is locked. */
export async function scheduleRestTimer(endsAt: number, exercise: string) {
  const seconds = Math.max(1, Math.round((endsAt - Date.now()) / 1000));
  if ((await permissionStatus()) !== "granted") return false;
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
