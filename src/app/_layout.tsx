import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { AppState, Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Ionicons } from "@expo/vector-icons";
import { bootstrapSession, useSession } from "@/services/bootstrap";
import { Welcome } from "@/ui/Welcome";
import { handleResponse, Notifications, permissionStatus, registerBackgroundActions, requestPermission, setupNotificationInfra, syncReminders } from "@/services/notifications";
import { checkAchievements } from "@/core/achievements";
import { addNotification } from "@/core/notifyHistory";
import { getNotifSettings } from "@/core/notifySettings";
import { dayNutrients } from "@/core/mealLog";
import { targetsFor } from "@/core/dayData";
import { todayKey } from "@/core/time";
import { toast, useUI } from "@/state/ui";
import { OverlayHost } from "@/ui/popups/OverlayHost";
import { authenticate } from "@/services/lock";
import { refreshWidgets } from "@/services/widgets";
import { ensureToday } from "@/core/mealLog";
import { getDB } from "@/core/db";
import { usePrefs, useProfile } from "@/state/hooks";
import { palette, useScheme } from "@/ui/theme";
import { Button, T } from "@/ui/kit";
import { Toasts } from "@/ui/Toasts";
import { Onboarding } from "@/ui/Onboarding";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);

  useEffect(() => {
    bootstrapSession()
      .then(async (s) => {
        if (Platform.OS === "web") (globalThis as unknown as { __fitgain: unknown }).__fitgain = { db: s.db, ...(await import("@/core/mealLog")), ...(await import("@/core/workout")) };
        setReady(true);
      })
      .catch((e) => setFatal(e instanceof Error ? e.message : String(e)))
      .finally(() => SplashScreen.hideAsync().catch(() => {}));
  }, []);

  if (fatal) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, backgroundColor: palette.light.bg }}>
        <Ionicons name="warning-outline" size={40} color={palette.light.danger} />
        <T v="title2" center style={{ marginTop: 12 }}>FitGain couldn't open its database</T>
        <T c="text2" center style={{ marginTop: 8 }} selectable>{fatal}</T>
        <T v="sub" c="text2" center style={{ marginTop: 16 }}>Your data has not been deleted. Close and reopen the app; if this keeps happening, restore a backup from More → Backup.</T>
      </View>
    );
  }
  if (!ready) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ActiveProfile />
    </GestureHandlerRootView>
  );
}

/**
 * Every screen is keyed to the active profile, so switching profiles throws
 * away all on-screen state of the previous person instead of reusing it.
 */
function ActiveProfile() {
  const user = useSession((s) => s.user);
  const epoch = useSession((s) => s.epoch);
  const switching = useSession((s) => s.switching);
  const scheme = useScheme();
  if (switching) return <View style={{ flex: 1, backgroundColor: palette[scheme].bg }} />;
  if (!user) return <Welcome />;
  return <App key={`${user.id}:${epoch}`} />;
}

function App() {
  const scheme = useScheme();
  const c = palette[scheme];
  const prefs = usePrefs();
  const profile = useProfile();
  const [unlocked, setUnlocked] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const lockAsked = useRef(false);

  const tryUnlock = async () => {
    const r = await authenticate();
    if (r.ok) { setUnlocked(true); setLockError(null); }
    else setLockError(r.error === "user_cancel" ? "Unlock to view your data." : `Couldn't unlock (${r.error ?? "unknown"}).`);
  };

  // lock again when the app goes to the background
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background" && prefs?.appLock) { setUnlocked(false); lockAsked.current = false; }
      if (s === "active") ensureToday(getDB()).catch(() => {});
    });
    return () => sub.remove();
  }, [prefs?.appLock]);

  // turning the lock on inside the app (already authenticated in Privacy) must not lock this session
  const prevLock = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (prefs && prevLock.current === false && prefs.appLock) { setUnlocked(true); lockAsked.current = true; }
    if (prefs) prevLock.current = prefs.appLock;
  }, [prefs?.appLock]);

  useEffect(() => {
    if (prefs?.appLock && !unlocked && !lockAsked.current) { lockAsked.current = true; tryUnlock(); }
  }, [prefs?.appLock, unlocked]);

  // notifications: categories, keep OS schedule in sync, handle taps and action buttons
  useEffect(() => {
    if (Platform.OS === "web") return;
    registerBackgroundActions();
    setupNotificationInfra().then(() => syncReminders(getDB())).catch((e) => console.warn("reminders", e));
    const open = (resp: Notifications.NotificationResponse) => {
      handleResponse(resp).then((url) => { if (url) router.push(url as never); }).catch((e) => toast(e instanceof Error ? e.message : String(e), "error"));
    };
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    // shown while the app is open → straight into the notification centre history
    const recv = Notifications.addNotificationReceivedListener((n) => {
      const data = (n.request.content.data ?? {}) as { nid?: string; category?: string; url?: string };
      if (n.request.identifier === "rest-timer") return;
      addNotification(getDB(), { id: `h:${data.nid ?? n.request.identifier}`, category: (data.category ?? "system") as never, kind: "reminder", title: n.request.content.title ?? "FitGain", body: n.request.content.body ?? "", url: data.url ?? null }).catch(() => {});
    });
    const last = Notifications.getLastNotificationResponse();
    if (last) setTimeout(() => open(last), 300);
    return () => { sub.remove(); recv.remove(); };
  }, []);

  // Ask for notification permission once, right after setup (never again if you say no)
  useEffect(() => {
    if (Platform.OS === "web" || !profile?.onboarded) return;
    (async () => {
      const db = getDB();
      if (await db.meta.get("notifAsked")) return;
      const status = await permissionStatus();
      if (status === "denied") return;
      await db.meta.put({ key: "notifAsked", value: Date.now() });
      if (status === "granted") {
        // already allowed (e.g. older Android): switch reminders on once and say so
        const prefsNow = await db.preferences.get("prefs");
        if (!prefsNow?.remindersEnabled) { await db.preferences.update("prefs", { remindersEnabled: true }); toast("Reminders are on. Change them in Notification settings.", "info"); }
        await syncReminders(db);
        return;
      }
      const p = await requestPermission();
      // allowing notifications at this prompt turns reminders on (you can turn them off any time)
      if (p === "granted") { await db.preferences.update("prefs", { remindersEnabled: true }); await syncReminders(db); }
    })().catch(() => {});
  }, [profile?.onboarded]);

  // React to what you log: re-plan reminders, unlock achievements, celebrate targets (once a day each)
  useEffect(() => {
    const db = getDB();
    getNotifSettings(db).then((s) => useUI.setState({ hapticsOn: s.haptics })).catch(() => {});
    let t: ReturnType<typeof setTimeout> | null = null;
    let pending = new Set<string>();
    const work = async () => {
      const tables = pending; pending = new Set();
      const today = todayKey();
      const touches = (...xs: string[]) => xs.some((x) => tables.has(x));
      if (touches("meta")) getNotifSettings(db).then((s) => useUI.setState({ hapticsOn: s.haptics })).catch(() => {});
      if (Platform.OS !== "web" && touches("mealLogs", "water", "weights", "workoutSessions", "reminders", "mealTemplates", "targets", "preferences", "meta", "workoutPlan", "fitGoals", "fitPhases", "personalization", "profile")) {
        await syncReminders(db).catch((e) => console.warn("reminders", e));
      }
      if (touches("mealLogs", "workoutSessions", "setLogs", "weights", "meta", "water", "sleep")) await checkAchievements(db, today).catch((e) => console.warn("achievements", e));
      if (touches("mealLogs", "water")) {
        const s = await getNotifSettings(db);
        if (!s.categories.milestone) return;
        const tg = targetsFor(await db.targets.toArray(), today);
        const n = dayNutrients(await db.mealLogs.where("date").equals(today).toArray());
        const water = (await db.water.where("date").equals(today).toArray()).reduce((a, w) => a + w.ml, 0);
        const hits: [string, boolean, string][] = [
          ["protein", n.protein >= tg.protein, "Protein target reached for today"],
          ["kcal", n.kcal >= tg.kcal, "Calorie target reached for today. No need to eat beyond your plan."],
          ["water", water >= tg.waterMl, "Water target reached. Water reminders are done for today."],
        ];
        for (const [k, hit, msg] of hits) {
          const key = `targetHit:${today}:${k}`;
          if (!hit || (await db.meta.get(key))) continue;
          await db.meta.put({ key, value: Date.now() });
          toast(msg, "ok");
          await addNotification(db, { id: key, category: "milestone", kind: "info", title: msg, url: k === "water" ? "/water" : "/nutrition" });
        }
      }
    };
    const off = db.subscribe((tables) => {
      if ([...tables].every((x) => x === "notifications" || x === "achievements")) return;
      for (const x of tables) pending.add(x);
      if (t) clearTimeout(t);
      t = setTimeout(() => { work().catch(() => {}); }, 1200);
    });
    return () => { off(); if (t) clearTimeout(t); };
  }, []);

  // keep home-screen widgets current
  useEffect(() => {
    if (Platform.OS === "web") return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const update = () => { if (t) clearTimeout(t); t = setTimeout(() => refreshWidgets(getDB()).catch(() => {}), 800); };
    update();
    const off = getDB().subscribe((tables) => {
      if (["mealLogs", "water", "weights", "targets", "workoutSessions", "sleep"].some((x) => tables.has(x))) update();
    });
    return () => { off(); if (t) clearTimeout(t); };
  }, []);

  const navTheme = {
    ...(scheme === "dark" ? DarkTheme : DefaultTheme),
    colors: { ...(scheme === "dark" ? DarkTheme : DefaultTheme).colors, primary: c.accent, background: c.bg, card: c.card, text: c.text, border: c.border },
  };

  if (!profile || !prefs) return null;

  if (prefs.appLock && !unlocked) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 32, backgroundColor: c.bg }}>
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        <Ionicons name="lock-closed" size={44} color={c.accent} />
        <T v="title2">FitGain is locked</T>
        {lockError && <T c="text2" center>{lockError}</T>}
        <Button title="Unlock" icon="finger-print" onPress={tryUnlock} style={{ alignSelf: "stretch" }} />
      </View>
    );
  }

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      {!profile.onboarded ? (
        <Onboarding />
      ) : (
        <Stack screenOptions={{ headerTintColor: c.accent, headerTitleStyle: { color: c.text }, headerStyle: { backgroundColor: c.bg }, headerShadowVisible: false, contentStyle: { backgroundColor: c.bg }, headerBackButtonDisplayMode: "minimal" }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "Home" }} />
          <Stack.Screen name="meal/[id]" options={{ title: "Meal" }} />
          <Stack.Screen name="nuts-seeds" options={{ title: "Nuts and seeds" }} />
          <Stack.Screen name="profiles" options={{ title: "Profiles" }} />
          <Stack.Screen name="wake-alarm" options={{ title: "Wake-up alarm" }} />
          <Stack.Screen name="add-food" options={{ presentation: "modal", title: "Add food" }} />
          <Stack.Screen name="replace" options={{ presentation: "modal", title: "Replace food" }} />
          <Stack.Screen name="meal-swap" options={{ presentation: "modal", title: "Swap meal" }} />
          <Stack.Screen name="meal-swaps" options={{ title: "Meal swaps" }} />
          <Stack.Screen name="presets" options={{ title: "Meal presets" }} />
          <Stack.Screen name="food-preferences" options={{ title: "Food preferences" }} />
          <Stack.Screen name="preference-summary" options={{ title: "Preference summary" }} />
          <Stack.Screen name="preset-edit" options={{ presentation: "modal", title: "Meal preset" }} />
          <Stack.Screen name="equipment" options={{ title: "Home equipment" }} />
          <Stack.Screen name="ask" options={{ title: "Ask FitGain" }} />
          <Stack.Screen name="meal-prep" options={{ title: "Meal prep calendar" }} />
          <Stack.Screen name="weekly-planner" options={{ title: "Plan next week" }} />
          <Stack.Screen name="meal-generator" options={{ title: "Generate meals" }} />
          <Stack.Screen name="modes" options={{ title: "Travel, busy & recovery" }} />
          <Stack.Screen name="cook/[id]" options={{ presentation: "fullScreenModal", headerShown: false }} />
          <Stack.Screen name="form-assistant" options={{ presentation: "fullScreenModal", headerShown: false }} />
          <Stack.Screen name="journal" options={{ title: "Fitness journal" }} />
          <Stack.Screen name="journal-edit" options={{ presentation: "modal", title: "Journal entry" }} />
          <Stack.Screen name="goals" options={{ title: "My goals" }} />
          <Stack.Screen name="goal-edit" options={{ presentation: "modal", title: "Goal" }} />
          <Stack.Screen name="body-map" options={{ title: "Body progress map" }} />
          <Stack.Screen name="plan-history" options={{ title: "Plan history" }} />
          <Stack.Screen name="plan-compare" options={{ title: "Compare plans" }} />
          <Stack.Screen name="data-quality" options={{ title: "Data correction" }} />
          <Stack.Screen name="eat-now" options={{ title: "What should I eat now?" }} />
          <Stack.Screen name="weekly-plan" options={{ title: "Weekly meal plan" }} />
          <Stack.Screen name="template/[id]" options={{ title: "Edit planned meal" }} />
          <Stack.Screen name="foods" options={{ title: "Food database" }} />
          <Stack.Screen name="food/[id]" options={{ title: "Food" }} />
          <Stack.Screen name="custom-food" options={{ presentation: "modal", title: "Custom food" }} />
          <Stack.Screen name="recipes" options={{ title: "Recipes" }} />
          <Stack.Screen name="recipe/[id]" options={{ title: "Recipe" }} />
          <Stack.Screen name="recipe-builder" options={{ presentation: "modal", title: "Recipe builder" }} />
          <Stack.Screen name="grocery" options={{ title: "Grocery planner" }} />
          <Stack.Screen name="inventory" options={{ title: "Kitchen inventory" }} />
          <Stack.Screen name="water" options={{ title: "Water" }} />
          <Stack.Screen name="sleep" options={{ title: "Sleep" }} />
          <Stack.Screen name="log-weight" options={{ presentation: "formSheet", sheetAllowedDetents: [0.55, 0.9], sheetGrabberVisible: true, headerShown: false }} />
          <Stack.Screen name="measurements" options={{ title: "Body measurements" }} />
          <Stack.Screen name="photos" options={{ title: "Progress photos" }} />
          <Stack.Screen name="camera" options={{ presentation: "fullScreenModal", headerShown: false }} />
          <Stack.Screen name="compare" options={{ title: "Compare photos" }} />
          <Stack.Screen name="reports" options={{ title: "Weekly reports" }} />
          <Stack.Screen name="insights" options={{ title: "Smart recommendations" }} />
          <Stack.Screen name="reminders" options={{ title: "Reminder times" }} />
          <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
          <Stack.Screen name="notification-settings" options={{ title: "Notification settings" }} />
          <Stack.Screen name="settings" options={{ title: "Settings" }} />
          <Stack.Screen name="profile" options={{ title: "Profile" }} />
          <Stack.Screen name="personalization" options={{ title: "Personalization" }} />
          <Stack.Screen name="personalization-edit" options={{ title: "Personalization" }} />
          <Stack.Screen name="fitness-goals" options={{ title: "Fitness goals" }} />
          <Stack.Screen name="my-plan" options={{ title: "Your personal plan" }} />
          <Stack.Screen name="targets" options={{ title: "Nutrition targets" }} />
          <Stack.Screen name="backup" options={{ title: "Backup & restore" }} />
          <Stack.Screen name="privacy" options={{ title: "Privacy & security" }} />
          <Stack.Screen name="health" options={{ title: Platform.OS === "ios" ? "Apple Health" : "Health Connect" }} />
          <Stack.Screen name="workout-session" options={{ presentation: "fullScreenModal", headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="exercise/[id]" options={{ title: "Exercise" }} />
          <Stack.Screen name="exercise-library" options={{ title: "Exercise library" }} />
          <Stack.Screen name="media-downloads" options={{ title: "Video downloads" }} />
          <Stack.Screen name="media-import" options={{ title: "Import licensed clips" }} />
          <Stack.Screen name="media-settings" options={{ title: "Video and voice settings" }} />
          <Stack.Screen name="lib-exercise/[id]" options={{ title: "Exercise" }} />
          <Stack.Screen name="exercise-demo/[id]" options={{ title: "Demonstration" }} />
          <Stack.Screen name="muscles/[id]" options={{ title: "Muscles worked" }} />
          <Stack.Screen name="health-report" options={{ title: "Health report" }} />
          <Stack.Screen name="dashboard-edit" options={{ title: "Customize dashboard" }} />
          <Stack.Screen name="journey" options={{ title: "Fitness journey" }} />
          <Stack.Screen name="workout-plan" options={{ presentation: "formSheet", sheetAllowedDetents: [0.7, 0.95], sheetGrabberVisible: true, headerShown: false }} />
        </Stack>
      )}
      {profile.onboarded && <OverlayHost />}
      <Toasts />
    </ThemeProvider>
  );
}
