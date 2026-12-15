import { create } from "zustand";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export interface Toast { id: number; text: string; tone: "ok" | "error" }

interface UIState {
  toasts: Toast[];
  toast: (text: string, tone?: Toast["tone"]) => void;
  dismiss: (id: number) => void;
}

export const useUI = create<UIState>((set) => ({
  toasts: [],
  toast: (text, tone = "ok") => {
    const id = Date.now() + Math.random();
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === "error" ? 6000 : 2400);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = (text: string, tone?: Toast["tone"]) => useUI.getState().toast(text, tone);

export const haptic = {
  tap: () => { if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {}); },
  success: () => { if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); },
  warn: () => { if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); },
  impact: () => { if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); },
};

/** Run an action; errors are shown, never hidden. Returns true/value on success, undefined on failure. */
export async function run<T>(fn: () => Promise<T>, okText?: string): Promise<T | true | undefined> {
  try {
    const r = await fn();
    if (okText) { toast(okText); haptic.success(); }
    return r === undefined ? true : r;
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), "error");
    haptic.warn();
    return undefined;
  }
}
