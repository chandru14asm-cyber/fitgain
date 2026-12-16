import { create } from "zustand";
import type { PopupKind } from "@/core/notifySettings";

/** Lets any screen reopen a pop-up on purpose (e.g. "Today's briefing"). */
interface OverlayState { forced: PopupKind | null; open: (k: PopupKind) => void; clear: () => void; checkTick: number; recheck: () => void }
export const useOverlay = create<OverlayState>((set) => ({
  forced: null,
  open: (k) => set({ forced: k }),
  clear: () => set({ forced: null }),
  checkTick: 0,
  recheck: () => set((s) => ({ checkTick: s.checkTick + 1 })),
}));
