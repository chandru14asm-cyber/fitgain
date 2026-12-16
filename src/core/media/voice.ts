import type { LibExercise } from "../library/catalog";
import { tempoOf } from "../library/meta";
import type { MediaSettings } from "./types";

/**
 * Spoken workout guidance (visual trainer, section 6). Pure: builds the lines;
 * src/services/voice.ts speaks them with the phone's own text-to-speech
 * (expo-speech), so nothing leaves the phone. English and Tamil.
 * Tamil movement instructions come from the exercise's `cueTa`; where an
 * exercise has none yet, only the name and generic cues are spoken in Tamil.
 */

export type Lang = "en" | "ta";
export interface Line { text: string; lang: Lang }

const TA = {
  start: "தொடங்குவோம்",
  set: (n: number, of: number) => `செட் ${n}, மொத்தம் ${of}`,
  reps: (r: string) => `${r} முறை`,
  seconds: (s: string) => `${s} விநாடிகள்`,
  go: "தொடங்குங்கள்",
  rest: (s: number) => `ஓய்வு ${s} விநாடிகள்`,
  restOver: "ஓய்வு முடிந்தது",
  next: (n: string) => `அடுத்தது: ${n}`,
  done: "பயிற்சி முடிந்தது. நன்றாகச் செய்தீர்கள்!",
  slow: "மெதுவாகக் கீழே இறக்குங்கள், கட்டுப்பாட்டுடன் மேலே உயர்த்துங்கள்",
  pain: "வலி இருந்தால் உடனே நிறுத்துங்கள்",
};

export const nameIn = (e: Pick<LibExercise, "name" | "nameTa">, lang: Lang) => (lang === "ta" && e.nameTa ? e.nameTa : e.name);

export function introLines(e: LibExercise, lang: Lang, s: Pick<MediaSettings["voice"], "tempo">, dose: { sets: number; setNo: number; target: string; unit: "reps" | "seconds" | "minutes" }): Line[] {
  const out: Line[] = [];
  if (lang === "ta") {
    out.push({ lang, text: `${nameIn(e, lang)}. ${TA.set(dose.setNo, dose.sets)}. ${dose.unit === "reps" ? TA.reps(dose.target) : TA.seconds(dose.target)}.` });
    if (e.cueTa) out.push({ lang, text: e.cueTa });
    if (s.tempo && !e.timed) out.push({ lang, text: TA.slow });
    return out;
  }
  out.push({ lang, text: `${e.name}. Set ${dose.setNo} of ${dose.sets}. ${dose.target} ${dose.unit === "reps" ? "reps" : dose.unit}.` });
  if (e.steps[0]) out.push({ lang, text: e.steps.slice(0, 2).join(" ") });
  if (s.tempo) out.push({ lang, text: `Tempo: ${tempoOf(e)}.` });
  return out;
}

export function countdownLines(lang: Lang, from = 3): Line[] {
  const nums = Array.from({ length: from }, (_, i) => String(from - i));
  return [...nums.map((n) => ({ lang, text: n })), { lang, text: lang === "ta" ? TA.go : "Go" }];
}

export function restLines(lang: Lang, seconds: number, next: string | null): Line[] {
  const out: Line[] = [{ lang, text: lang === "ta" ? TA.rest(seconds) : `Rest ${seconds} seconds.` }];
  if (next) out.push({ lang, text: lang === "ta" ? TA.next(next) : `Next: ${next}.` });
  return out;
}

export function restOverLines(lang: Lang, next: string | null): Line[] {
  return [{ lang, text: lang === "ta" ? `${TA.restOver}. ${next ? TA.next(next) : ""}` : `Rest over.${next ? ` Next: ${next}.` : ""}` }];
}

export function completeLines(lang: Lang): Line[] {
  return [{ lang, text: lang === "ta" ? TA.done : "Workout complete. Well done!" }];
}

export const painLine = (lang: Lang): Line => ({ lang, text: lang === "ta" ? TA.pain : "If anything hurts, stop." });

/** Whether to speak at all: voice on, not muted. Independent of video mute. */
export const shouldSpeak = (s: MediaSettings) => s.voice.enabled && !s.voice.muted;

/** BCP-47 tag for the phone's speech engine. */
export const speechTag = (lang: Lang) => (lang === "ta" ? "ta-IN" : "en-IN");
