import { router } from "expo-router";
import { Platform } from "react-native";
import { useT } from "@/state/i18n";
import { useProfile } from "@/state/hooks";
import { Group, ListItem, Screen, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";
import Constants from "expo-constants";

export default function More() {
  const c = useColors();
  const { t } = useT();
  const profile = useProfile();
  return (
    <Screen title={t("more")}>
      <Group>
        <ListItem icon="person-circle" title={profile?.name || "Profile"} subtitle={profile ? `${profile.heightCm} cm · start ${profile.startWeightKg} kg · goal ${profile.targetWeights.longTerm} kg` : undefined} onPress={() => router.push("/profile")} />
        <ListItem icon="color-wand-outline" iconColor={c.accent} title="Personalization" subtitle="Goals, food, workouts, schedule and units" onPress={() => router.push("/personalization")} />
        <ListItem icon="sparkles-outline" iconColor={c.accent} title="Your personal plan" subtitle="Targets and workouts from your goals; you approve changes" onPress={() => router.push("/my-plan")} />
        <ListItem icon="trophy-outline" iconColor={c.accent} title="Fitness goals" subtitle="Main goal, priorities, history" onPress={() => router.push("/fitness-goals")} />
        <ListItem icon="alarm-outline" title="Wake-up alarm" subtitle="Morning alarm time and days" onPress={() => router.push("/wake-alarm")} />
        <ListItem icon="people-outline" title="Profiles" subtitle="Switch, add or delete profiles on this phone" onPress={() => router.push("/profiles")} />
      </Group>
      <Group title="Assistant">
        <ListItem icon="sparkles" iconColor={c.accent} title="Ask FitGain" subtitle="Questions, quick changes, and history of changes" onPress={() => router.push("/ask")} />
      </Group>
      <Group title="Planning">
        <ListItem icon="sparkles-outline" iconColor={c.accent} title="Plan next week" subtitle="Draft meals, workouts, prep, grocery cost; approve changes" onPress={() => router.push("/weekly-planner")} />
        <ListItem icon="restaurant-outline" iconColor={c.accent} title="Generate meals" subtitle="From your food preferences: 1 meal, a day, 3 days, a week or more" onPress={() => router.push("/meal-generator")} />
        <ListItem icon="airplane-outline" iconColor={c.accent} title="Travel, busy & recovery modes" onPress={() => router.push("/modes")} />
        <ListItem icon="time-outline" iconColor={c.accent} title="Meal prep calendar" onPress={() => router.push("/meal-prep")} />
      </Group>
      <Group title="Food">
        <ListItem icon="options-outline" iconColor={c.carbs} title="Food preferences" subtitle="Diet type, allergies, foods you like or avoid" onPress={() => router.push("/food-preferences")} />
        <ListItem icon="list-outline" iconColor={c.carbs} title="Preference summary" onPress={() => router.push("/preference-summary")} />
        <ListItem icon="star" iconColor={c.carbs} title="Meal presets & favourites" onPress={() => router.push("/presets")} />
        <ListItem icon="cart" iconColor={c.carbs} title="Grocery planner" onPress={() => router.push("/grocery")} />
        <ListItem icon="file-tray-stacked" iconColor={c.carbs} title="Kitchen inventory" onPress={() => router.push("/inventory")} />
        <ListItem icon="book" iconColor={c.carbs} title="Recipes" onPress={() => router.push("/recipes")} />
        <ListItem icon="search" iconColor={c.carbs} title="Food database" onPress={() => router.push("/foods")} />
        <ListItem icon="calendar" iconColor={c.carbs} title="Weekly meal plan" onPress={() => router.push("/weekly-plan")} />
      </Group>
      <Group title="Tracking">
        <ListItem icon="water" iconColor={c.water} title="Water" onPress={() => router.push("/water")} />
        <ListItem icon="moon" iconColor={c.protein} title="Sleep" onPress={() => router.push("/sleep")} />
        <ListItem icon="body" title="Body measurements" onPress={() => router.push("/measurements")} />
        <ListItem icon="camera" title="Progress photos" onPress={() => router.push("/photos")} />
        <ListItem icon="barbell-outline" title="Home equipment" onPress={() => router.push("/equipment")} />
      </Group>
      <Group title="Journal, goals and plans">
        <ListItem icon="journal-outline" iconColor={c.accent} title="Fitness journal" subtitle="Private notes, ratings, tags" onPress={() => router.push("/journal")} />
        <ListItem icon="flag-outline" iconColor={c.accent} title="My goals" subtitle="Weight, strength, sleep, habits and more" onPress={() => router.push("/goals")} />
        <ListItem icon="body-outline" iconColor={c.accent} title="Body progress map" subtitle="Measurements by body region" onPress={() => router.push("/body-map")} />
        <ListItem icon="trail-sign-outline" iconColor={c.accent} title="Fitness journey" subtitle="Phases, review dates and your timeline" onPress={() => router.push("/journey")} />
        <ListItem icon="options-outline" iconColor={c.accent} title="Customize dashboard" subtitle="Add, remove and reorder Home widgets" onPress={() => router.push("/dashboard-edit")} />
        <ListItem icon="git-branch-outline" iconColor={c.accent} title="Plan history" subtitle="Saved versions, compare and restore" onPress={() => router.push("/plan-history")} />
        <ListItem icon="shield-checkmark-outline" iconColor={c.accent} title="Data correction" subtitle="Find and fix duplicates and odd values" onPress={() => router.push("/data-quality")} />
      </Group>
      <Group title="Insights">
        <ListItem icon="bulb" iconColor={c.warn} title="Smart recommendations" onPress={() => router.push("/insights")} />
        <ListItem icon="document-text" iconColor={c.warn} title="Weekly reports" onPress={() => router.push("/reports")} />
        <ListItem icon="medkit-outline" iconColor={c.warn} title="Health report (PDF)" subtitle="For a doctor or dietitian" onPress={() => router.push("/health-report")} />
      </Group>
      <Group title="Settings">
        <ListItem icon="notifications" iconColor={c.danger} title="Notification centre" subtitle="History, upcoming reminders, achievements" onPress={() => router.push("/notifications")} />
        <ListItem icon="options-outline" iconColor={c.danger} title="Notification settings" subtitle="Mode, quiet hours, pop-ups, sound" onPress={() => router.push("/notification-settings")} />
        <ListItem icon="alarm" iconColor={c.danger} title="Reminder times" onPress={() => router.push("/reminders")} />
        <ListItem icon="options" iconColor={c.text2} title="App settings" subtitle="Language, theme, workout defaults" onPress={() => router.push("/settings")} />
        <ListItem icon="nutrition" iconColor={c.text2} title="Nutrition targets" onPress={() => router.push("/targets")} />
        <ListItem icon="lock-closed" iconColor={c.text2} title="Privacy & security" onPress={() => router.push("/privacy")} />
        <ListItem icon="cloud-download" iconColor={c.text2} title="Backup & restore" onPress={() => router.push("/backup")} />
        <ListItem icon="heart" iconColor="#FF2D55" title={Platform.OS === "ios" ? "Apple Health" : "Health Connect"} subtitle="Optional, off by default" onPress={() => router.push("/health")} />
      </Group>
      <T v="caption" c="text3" center>FitGain {Constants.expoConfig?.version ?? ""} · All data stays on this phone · No ads, no tracking</T>
    </Screen>
  );
}
