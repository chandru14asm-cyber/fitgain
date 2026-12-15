import { useColorScheme } from "react-native";
import { usePrefs } from "@/state/hooks";

export const palette = {
  light: {
    bg: "#F2F4F3",
    card: "#FFFFFF",
    cardAlt: "#F6F8F7",
    text: "#0B1210",
    text2: "#5F6B66",
    text3: "#8A958F",
    border: "#E3E7E5",
    accent: "#059669",
    accentSoft: "#E3F4EC",
    onAccent: "#FFFFFF",
    protein: "#6366F1",
    carbs: "#D97706",
    fat: "#9333EA",
    water: "#0284C7",
    warn: "#B45309",
    warnSoft: "#FEF3C7",
    danger: "#DC2626",
    dangerSoft: "#FEE2E2",
    track: "#E8ECEA",
    grid: "#E3E7E5",
  },
  dark: {
    bg: "#000000",
    card: "#111816",
    cardAlt: "#18201D",
    text: "#F2F5F3",
    text2: "#A3AFA9",
    text3: "#76827C",
    border: "#24302B",
    accent: "#10B981",
    accentSoft: "#0F2A21",
    onAccent: "#04130D",
    protein: "#818CF8",
    carbs: "#F59E0B",
    fat: "#C084FC",
    water: "#38BDF8",
    warn: "#FBBF24",
    warnSoft: "#2A2108",
    danger: "#F87171",
    dangerSoft: "#2C1212",
    track: "#1F2925",
    grid: "#24302B",
  },
} as const;

export type Colors = { [K in keyof (typeof palette)["light"]]: string };

export function useScheme(): "light" | "dark" {
  const sys = useColorScheme();
  const prefs = usePrefs();
  const pref = prefs?.theme ?? "system";
  if (pref === "light" || pref === "dark") return pref;
  return sys === "dark" ? "dark" : "light";
}

export function useColors(): Colors {
  return palette[useScheme()];
}

export const radius = { sm: 10, md: 14, lg: 20, xl: 28 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
