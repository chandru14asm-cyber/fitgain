import { create } from "zustand";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export interface Toast { id: number; text: string; tone: "ok" | "error" | "info"; action?: { label: string; onPress: () => void } }

interface UIState {
  toasts: Toast[];
  toast: (text: string, tone?: Toast["tone"], action?: Toast["action"]) => void;
  /** from notification settings */
  hapticsOn: boolean;
  dismiss: (id: number) => void;
}

export const useUI = create<UIState>((set) => ({
  toasts: [],
  hapticsOn: true,
  toast: (text, tone = "ok", action) => {
    const id = Date.now() + Math.random();
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone, action }] }));
    // toasts with an Undo button stay longer so there's time to tap it
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === "error" ? 6000 : action ? 5000 : 2400);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = (text: string, tone?: Toast["tone"], action?: Toast["action"]) => useUI.getState().toast(text, tone, action);
const hOn = () => Platform.OS !== "web" && useUI.getState().hapticsOn;

export const haptic = {
  tap: () => { if (hOn()) Haptics.selectionAsync().catch(() => {}); },
  success: () => { if (hOn()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); },
  warn: () => { if (hOn()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); },
  impact: () => { if (hOn()) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); },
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

/**
 * Run a logging action and, only once it has succeeded, show a toast with Undo.
 * `undo` receives the action's result (e.g. the new record's id).
 */
export async function runUndo<T>(fn: () => Promise<T>, okText: string, undo: (r: T) => Promise<unknown>): Promise<T | undefined> {
  try {
    const r = await fn();
    haptic.success();
    toast(okText, "ok", { label: "Undo", onPress: () => { void run(() => undo(r), "Undone"); } });
    return r;
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), "error");
    haptic.warn();
    return undefined;
  }
}
