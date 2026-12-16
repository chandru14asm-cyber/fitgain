import type { FitGainDB } from "./db";
import { JournalEntry, JOURNAL_SCALES, type JournalScale } from "./types3";
import { addDays, formatDay, uid } from "./time";
import { mealNutrients } from "./mealLog";
import { mean } from "./analytics";

export const SCALE_LABEL: Record<JournalScale, string> = {
  appetite: "Appetite", energy: "Energy", mood: "Mood", sleepQuality: "Sleep quality",
  workoutDifficulty: "Workout difficulty", soreness: "Muscle soreness", digestion: "Digestive comfort",
};
/** 1-5 wording; for soreness and difficulty a higher number means "more", not "better". */
export const SCALE_HINT: Record<JournalScale, [string, string]> = {
  appetite: ["very low", "very high"], energy: ["very low", "very high"], mood: ["low", "great"],
  sleepQuality: ["poor", "excellent"], workoutDifficulty: ["very easy", "very hard"],
  soreness: ["none", "severe"], digestion: ["uncomfortable", "comfortable"],
};

export type JournalInput = Partial<Omit<JournalEntry, "id" | "createdAt" | "updatedAt" | "tags">> & { id?: string; date: string; tags?: string | string[] };

export function normaliseTags(raw: string | string[]): string[] {
  const list = Array.isArray(raw) ? raw : raw.split(/[,\n]/);
  const out: string[] = [];
  for (const t of list) {
    const v = t.trim().replace(/^#/, "").toLowerCase().slice(0, 30);
    if (v && !out.includes(v)) out.push(v);
  }
  return out.slice(0, 20);
}

export async function saveJournalEntry(db: FitGainDB, input: JournalInput): Promise<JournalEntry> {
  const prev = input.id ? await db.journal.get(input.id) : undefined;
  const now = Date.now();
  const rec = JournalEntry.parse({
    ...prev, ...input,
    tags: input.tags ? normaliseTags(input.tags) : prev?.tags ?? [],
    id: input.id ?? uid("jr"),
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  });
  const empty = !rec.text.trim() && !rec.mealExperience.trim() && !rec.challenges.trim() && !rec.achievements.trim() && JOURNAL_SCALES.every((k) => rec[k] === null);
  if (empty) throw new Error("Write something or rate at least one thing first");
  await db.journal.put(rec);
  return rec;
}

export async function deleteJournalEntry(db: FitGainDB, id: string) { await db.journal.delete(id); }
export async function restoreJournalEntry(db: FitGainDB, entry: JournalEntry) { await db.journal.put(entry); }

function haystack(e: JournalEntry) {
  return [e.text, e.mealExperience, e.challenges, e.achievements, e.tags.join(" ")].join(" ").toLowerCase();
}

export function searchJournal(entries: JournalEntry[], query: string, tag?: string | null): JournalEntry[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return entries
    .filter((e) => (!tag || e.tags.includes(tag)) && terms.every((t) => haystack(e).includes(t)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

export function allTags(entries: JournalEntry[]): { tag: string; count: number }[] {
  const m = new Map<string, number>();
  for (const e of entries) for (const t of e.tags) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export interface WeeklyJournalSummary {
  from: string; to: string; entries: number; days: number;
  averages: Partial<Record<JournalScale, number>>;
  tags: string[]; achievements: string[]; challenges: string[];
}

/** Only what you wrote. Averages need at least one rating; nothing is guessed. */
export function weeklySummary(entries: JournalEntry[], from: string): WeeklyJournalSummary {
  const to = addDays(from, 6);
  const wk = entries.filter((e) => e.date >= from && e.date <= to);
  const averages: Partial<Record<JournalScale, number>> = {};
  for (const k of JOURNAL_SCALES) {
    const m = mean(wk.map((e) => e[k]).filter((v): v is number => v !== null));
    if (m !== null) averages[k] = Math.round(m * 10) / 10;
  }
  return {
    from, to, entries: wk.length, days: new Set(wk.map((e) => e.date)).size, averages,
    tags: allTags(wk).slice(0, 6).map((t) => t.tag),
    achievements: wk.map((e) => e.achievements.trim()).filter(Boolean),
    challenges: wk.map((e) => e.challenges.trim()).filter(Boolean),
  };
}

export interface DayLinks { meals: number; mealsDone: number; kcal: number; workout: string | null; workoutStatus: string | null; weightKg: number | null }

/** The diet and workout records for the same day, read-only. */
export async function dayLinks(db: FitGainDB, date: string): Promise<DayLinks> {
  const [meals, sessions, weights] = await Promise.all([
    db.mealLogs.where("date").equals(date).toArray(),
    db.workoutSessions.where("date").equals(date).toArray(),
    db.weights.where("date").equals(date).toArray(),
  ]);
  const done = meals.filter((m) => m.status === "completed" || m.status === "partial" || m.status === "replaced");
  const kcal = Math.round(done.reduce((a, m) => a + mealNutrients(m).kcal, 0));
  const s = sessions[0];
  return { meals: meals.length, mealsDone: done.length, kcal, workout: s?.title ?? null, workoutStatus: s?.status ?? null, weightKg: weights.length ? weights[weights.length - 1].kg : null };
}

/** Plain-text export of the entries you pick. Private entries only appear if included explicitly. */
export function exportJournalText(entries: JournalEntry[]): string {
  const lines: string[] = ["FitGain journal export", `Exported ${new Date().toISOString().slice(0, 10)}`, "Written by you; nothing here is medical advice.", ""];
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    lines.push(`== ${formatDay(e.date, { day: "numeric", month: "short", year: "numeric" })}${e.private ? " (private)" : ""} ==`);
    const ratings = JOURNAL_SCALES.filter((k) => e[k] !== null).map((k) => `${SCALE_LABEL[k]} ${e[k]}/5`);
    if (ratings.length) lines.push(ratings.join(", "));
    if (e.text.trim()) lines.push(e.text.trim());
    if (e.mealExperience.trim()) lines.push(`Meals: ${e.mealExperience.trim()}`);
    if (e.challenges.trim()) lines.push(`Challenges: ${e.challenges.trim()}`);
    if (e.achievements.trim()) lines.push(`Achievements: ${e.achievements.trim()}`);
    if (e.tags.length) lines.push(`Tags: ${e.tags.map((t) => `#${t}`).join(" ")}`);
    lines.push("");
  }
  return lines.join("\n");
}
