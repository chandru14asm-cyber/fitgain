import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { AppState, Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Ionicons } from "@expo/vector-icons";
import { bootstrap } from "@/services/bootstrap";
import { Notifications, setupNotificationInfra, snooze, syncReminders } from "@/services/notifications";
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
    bootstrap()
      .then(async (db) => {
        if (Platform.OS === "web") (globalThis as unknown as { __fitgain: unknown }).__fitgain = { db, ...(await import("@/core/mealLog")), ...(await import("@/core/workout")) };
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
      <App />
    </GestureHandlerRootView>
  );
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

  // notifications: categories, keep OS schedule in sync, handle taps and snooze
  useEffect(() => {
    if (Platform.OS === "web") return;
    setupNotificationInfra().then(() => syncReminders(getDB())).catch((e) => console.warn("reminders", e));
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const data = resp.notification.request.content.data as { url?: string; reminderId?: string };
      if (resp.actionIdentifier === "snooze" && data.reminderId) {
        const { title, body } = resp.notification.request.content;
        snooze(data.reminderId, title ?? "FitGain", body ?? "", data.url ?? "/").catch(() => {});
        return;
      }
      if (data.url) router.push(data.url as never);
    });
    const last = Notifications.getLastNotificationResponse();
    const url = (last?.notification.request.content.data as { url?: string } | undefined)?.url;
    if (url) setTimeout(() => router.push(url as never), 300);
    return () => sub.remove();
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
          <Stack.Screen name="add-food" options={{ presentation: "modal", title: "Add food" }} />
          <Stack.Screen name="replace" options={{ presentation: "modal", title: "Replace food" }} />
          <Stack.Screen name="meal-swap" options={{ presentation: "modal", title: "Swap meal" }} />
          <Stack.Screen name="meal-swaps" options={{ title: "Meal swaps" }} />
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
          <Stack.Screen name="reminders" options={{ title: "Notifications" }} />
          <Stack.Screen name="settings" options={{ title: "Settings" }} />
          <Stack.Screen name="profile" options={{ title: "Profile" }} />
          <Stack.Screen name="targets" options={{ title: "Nutrition targets" }} />
          <Stack.Screen name="backup" options={{ title: "Backup & restore" }} />
          <Stack.Screen name="privacy" options={{ title: "Privacy & security" }} />
          <Stack.Screen name="health" options={{ title: Platform.OS === "ios" ? "Apple Health" : "Health Connect" }} />
          <Stack.Screen name="workout-session" options={{ presentation: "fullScreenModal", headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="exercise/[id]" options={{ title: "Exercise" }} />
          <Stack.Screen name="workout-plan" options={{ presentation: "formSheet", sheetAllowedDetents: [0.7, 0.95], sheetGrabberVisible: true, headerShown: false }} />
        </Stack>
      )}
      <Toasts />
    </ThemeProvider>
  );
}
