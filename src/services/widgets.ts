import { Platform } from "react-native";
import type { FitGainDB } from "@/core/db";
import { widgetSnapshot } from "@/core/widgetData";

/** Push today's numbers to the iOS widgets. No-op where widgets aren't available. */
export async function refreshWidgets(db: FitGainDB) {
  if (Platform.OS !== "ios") return;
  const snap = await widgetSnapshot(db);
  try {
    const { todayWidget, lockWidget } = await import("@/widgets/FitGainWidgets");
    todayWidget.updateSnapshot(snap);
    lockWidget.updateSnapshot(snap);
  } catch (e) {
    // widget extension not present in this build (e.g. Expo Go) – the app works without it
    console.warn("widgets unavailable", e);
  }
}
