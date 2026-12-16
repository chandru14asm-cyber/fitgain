import { useState } from "react";
import { Platform } from "react-native";
import { getDB } from "@/core/db";
import { buildPlanTable, planTableHtml } from "@/core/mealPlanPdf";
import { addDays, todayKey } from "@/core/time";
import { usePrefs } from "@/state/hooks";
import { run } from "@/state/ui";
import { Button, Card, Segmented, T } from "./kit";

/** "Download meal plan" – a PDF table with days as rows and meal times as columns. */
export function PlanPdfCard() {
  const prefs = usePrefs();
  const [span, setSpan] = useState<"7" | "14" | "28">("7");
  const [from, setFrom] = useState<"today" | "tomorrow">("today");
  const lang = prefs?.language === "ta" ? "ta" : "en";
  const make = () => run(async () => {
    const start = from === "today" ? todayKey() : addDays(todayKey(), 1);
    const html = planTableHtml(await buildPlanTable(getDB(), start, Number(span), lang));
    if (Platform.OS === "web") {
      const w = window.open("", "_blank");
      if (!w) throw new Error("Allow pop-ups to open the printable plan.");
      w.document.write(html); w.document.close(); w.print();
      return;
    }
    const { sharePdf } = await import("@/services/files");
    await sharePdf(html, `FitGain-meal-plan-${start}.pdf`);
  });
  return (
    <Card style={{ gap: 10 }}>
      <T v="headline">{lang === "ta" ? "உணவுத் திட்டத்தைப் பதிவிறக்கு (PDF)" : "Download meal plan (PDF)"}</T>
      <T v="sub" c="text2">A table with the days down the side and the meal times across the top, showing what to eat and the amounts. Made on your phone; save it to Files or share it.</T>
      <Segmented<"today" | "tomorrow"> value={from} onChange={setFrom} options={[{ key: "today", label: "From today" }, { key: "tomorrow", label: "From tomorrow" }]} />
      <Segmented<"7" | "14" | "28"> value={span} onChange={setSpan} options={[{ key: "7", label: "1 week" }, { key: "14", label: "2 weeks" }, { key: "28", label: "4 weeks" }]} />
      <Button title="Download PDF" icon="download-outline" onPress={make} />
    </Card>
  );
}
