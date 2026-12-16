import { router } from "expo-router";
import { useState } from "react";
import { getDB } from "@/core/db";
import { affectedBy, recordPlanChoice, syncReminderRoutine, type ChangeArea } from "@/core/personal/impact";
import { run } from "@/state/ui";
import { Button, Card, Note, T } from "../kit";

/**
 * Shown after a setting or goal changes. Lists what it affects and offers the
 * three choices from the spec. It never rewrites a plan by itself.
 */
export function ImpactCard({ areas, lang, onDone }: { areas: ChangeArea[]; lang: "en" | "ta"; onDone: () => void }) {
  const L = (en: string, ta: string) => (lang === "ta" ? ta : en);
  const [msg, setMsg] = useState<string | null>(null);
  const items = [...new Map(areas.flatMap(affectedBy).map((a) => [a.id, a])).values()];
  if (items.length === 0) return null;
  const gen = items.filter((i) => i.generator);
  const choose = (choice: "keep" | "update" | "generate", f?: () => Promise<void> | void) => run(async () => {
    for (const a of areas) await recordPlanChoice(getDB(), a, choice);
    await f?.();
  });
  return (
    <Card style={{ gap: 10 }}>
      <T v="headline">{L("This change affects", "இந்த மாற்றம் பாதிப்பது")}</T>
      {items.map((i) => <T key={i.id} v="callout">• {L(i.en, i.ta)}</T>)}
      <T v="caption" c="text2">{L("Nothing has been changed in your plans. Choose what to do:", "உங்கள் திட்டங்களில் எதுவும் மாற்றப்படவில்லை. என்ன செய்யலாம் என்று தேர்ந்தெடுங்கள்:")}</T>
      <Button kind="secondary" icon="checkmark-circle-outline" title={L("Keep my current plans", "தற்போதைய திட்டங்களை வைத்திரு")} onPress={() => choose("keep", onDone)} />
      <Button kind="secondary" icon="refresh-outline" title={L("Update future reminders to match", "எதிர்கால நினைவூட்டல்களைப் புதுப்பி")}
        onPress={() => choose("update", async () => { const r = await syncReminderRoutine(getDB()); setMsg(r.length ? r.join(". ") + "." : L("Reminders already match.", "நினைவூட்டல்கள் ஏற்கனவே பொருந்துகின்றன.")); })} />
      {gen.length > 0 && <Button icon="sparkles-outline" title={L("Generate a new plan (you approve it first)", "புதிய திட்டம் உருவாக்கு (முதலில் நீங்கள் ஏற்கலாம்)")} onPress={() => choose("generate", () => { onDone(); router.push(gen[0].route as never); })} />}
      {items.filter((i, k) => i.route && items.findIndex((x) => x.route === i.route) === k).slice(0, 4).map((i) => <Button key={i.id} small kind="secondary" title={L(`Review: ${i.en.split(" (")[0]}`, `பார்: ${i.ta.split(" (")[0]}`)} onPress={() => router.push(i.route as never)} />)}
      {msg && <Note tone="accent" icon="information-circle">{msg}</Note>}
      <Button small kind="secondary" title={L("Close", "மூடு")} onPress={onDone} />
    </Card>
  );
}
