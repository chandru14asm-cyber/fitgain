import { NativeTabs } from "expo-router/native-tabs";
import { useEffect } from "react";
import { Platform } from "react-native";
import * as QuickActions from "expo-quick-actions";
import { useQuickActionRouting } from "expo-quick-actions/router";
import { useT } from "@/state/i18n";
import { useColors } from "@/ui/theme";

export default function TabsLayout() {
  const c = useColors();
  const { t } = useT();
  useQuickActionRouting();
  useEffect(() => {
    if (Platform.OS === "web") return;
    QuickActions.setItems([
      { id: "water", title: "Log water", icon: Platform.OS === "ios" ? "symbol:drop.fill" : undefined, params: { href: "/water?add=250" } },
      { id: "meal", title: "Log meal", icon: Platform.OS === "ios" ? "symbol:fork.knife" : undefined, params: { href: "/nutrition" } },
      { id: "weight", title: "Log weight", icon: Platform.OS === "ios" ? "symbol:scalemass.fill" : undefined, params: { href: "/log-weight" } },
      { id: "workout", title: "Start workout", icon: Platform.OS === "ios" ? "symbol:dumbbell.fill" : undefined, params: { href: "/workout-session" } },
    ]).catch(() => {});
  }, []);
  return (
    <NativeTabs tintColor={c.accent} backgroundColor={c.card} labelStyle={{ selected: { color: c.accent } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t("home")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="nutrition">
        <NativeTabs.Trigger.Label>{t("nutrition")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="fork.knife" md="restaurant" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="workout">
        <NativeTabs.Trigger.Label>{t("workout")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="dumbbell" md="fitness_center" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="progress">
        <NativeTabs.Trigger.Label>{t("progress")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.line.uptrend.xyaxis" md="show_chart" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Label>{t("more")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="ellipsis.circle" md="more_horiz" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
