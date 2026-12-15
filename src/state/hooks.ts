import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useLive } from "./live";
import { minutesNow, todayKey } from "@/core/time";
import { targetsFor } from "@/core/dayData";

/** Re-renders every 30 s and on return to foreground so "today" rolls over at midnight. */
export function useClock() {
  const [now, setNow] = useState(() => ({ today: todayKey(), minutes: minutesNow() }));
  useEffect(() => {
    const tick = () => setNow((p) => {
      const n = { today: todayKey(), minutes: minutesNow() };
      return n.today === p.today && n.minutes === p.minutes ? p : n;
    });
    const id = setInterval(tick, 30000);
    const sub = AppState.addEventListener("change", (s) => s === "active" && tick());
    return () => { clearInterval(id); sub.remove(); };
  }, []);
  return now;
}

export const useProfile = () => useLive((db) => db.profile.get("me"), []);
export const usePrefs = () => useLive((db) => db.preferences.get("prefs"), []);
export function useTargets(date: string) {
  return useLive(async (db) => {
    const all = await db.targets.toArray();
    return all.length ? targetsFor(all, date) : undefined;
  }, [date]);
}
export const useFoods = () => useLive((db) => db.foods.toArray(), []);
export function useFoodMap() {
  const foods = useFoods();
  return foods ? new Map(foods.map((f) => [f.id, f])) : undefined;
}
