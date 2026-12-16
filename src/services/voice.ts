import * as Speech from "expo-speech";
import { getDB, hasDB } from "@/core/db";
import { getMediaSettings } from "@/core/media/store";
import { shouldSpeak, speechTag, type Lang, type Line } from "@/core/media/voice";
import type { MediaSettings } from "@/core/media/types";

/**
 * Speaks guidance lines with the phone's built-in text-to-speech. Respects the
 * voice on/off and voice mute settings (separate from video sound). If the
 * phone has no Tamil voice installed, the system reads the text with its
 * default voice; we report that once so the person can install one.
 */
let tamilChecked: boolean | null = null;

export async function hasTamilVoice(): Promise<boolean> {
  if (tamilChecked !== null) return tamilChecked;
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    tamilChecked = voices.some((v) => v.language?.toLowerCase().startsWith("ta"));
  } catch {
    tamilChecked = false;
  }
  return tamilChecked;
}

/** Builds the lines in the person's chosen voice language and speaks them, if voice is on and not muted. */
export async function say(build: (lang: Lang, s: MediaSettings) => Line[], opts: { interrupt?: boolean } = {}): Promise<void> {
  if (!hasDB()) return;
  const s = await getMediaSettings(getDB());
  if (!shouldSpeak(s)) return;
  const lines = build(s.voice.lang, s);
  if (!lines.length) return;
  if (opts.interrupt) Speech.stop();
  for (const l of lines) Speech.speak(l.text, { language: speechTag(l.lang), rate: 0.95 });
}

export function stopSpeaking() { Speech.stop(); }
