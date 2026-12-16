import { create } from "zustand";
import { getDB } from "@/core/db";
import { cancelTimerNotif, scheduleTimerNotif } from "@/services/notifications";

/** Several named countdown timers (cooking, soaking…). Saved, so they survive closing the app; each also gets a notification. */
export interface Timer { id: string; label: string; endsAt: number | null; leftMs: number; totalMs: number; url: string }

interface S { timers: Timer[]; loaded: boolean }
export const useTimers = create<S>(() => ({ timers: [], loaded: false }));

const KEY = "timers";
const save = async (timers: Timer[]) => { useTimers.setState({ timers }); await getDB().meta.put({ key: KEY, value: timers }).catch(() => {}); };

export async function loadTimers() {
  if (useTimers.getState().loaded) return;
  const v = (await getDB().meta.get(KEY))?.value as Timer[] | undefined;
  useTimers.setState({ timers: v ?? [], loaded: true });
}

export const remaining = (t: Timer, now = Date.now()) => (t.endsAt ? Math.max(0, t.endsAt - now) : t.leftMs);

export async function addTimer(label: string, minutes: number, url: string) {
  const ms = Math.round(minutes * 60000);
  const t: Timer = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, label, endsAt: Date.now() + ms, leftMs: ms, totalMs: ms, url };
  await save([...useTimers.getState().timers, t]);
  await scheduleTimerNotif(t.id, t.endsAt!, `${label} timer done`, "Your FitGain timer has finished.", url);
  return t;
}
export async function pauseTimer(id: string) {
  const timers = useTimers.getState().timers.map((t) => (t.id === id && t.endsAt ? { ...t, leftMs: remaining(t), endsAt: null } : t));
  await cancelTimerNotif(id);
  await save(timers);
}
export async function resumeTimer(id: string) {
  const timers = useTimers.getState().timers.map((t) => (t.id === id && !t.endsAt ? { ...t, endsAt: Date.now() + t.leftMs } : t));
  const t = timers.find((x) => x.id === id);
  if (t?.endsAt) await scheduleTimerNotif(id, t.endsAt, `${t.label} timer done`, "Your FitGain timer has finished.", t.url);
  await save(timers);
}
export async function removeTimer(id: string) {
  await cancelTimerNotif(id);
  await save(useTimers.getState().timers.filter((t) => t.id !== id));
}
export const fmtTimer = (ms: number) => {
  const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${m}:${String(ss).padStart(2, "0")}`;
};
