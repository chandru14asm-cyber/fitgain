import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { getDB } from "@/core/db";
import { avgSeries, bmi, bmiCategory, dailyWeights, estimateMaintenance, forecastTarget, latestWeight, mean, weeklyChange } from "@/core/analytics";
import { loadRange, targetsFor } from "@/core/dayData";
import { COMPONENT_LABEL, scoreRange, STREAK_THRESHOLD, streaks, weeklyImprovementTips, WEIGHTS } from "@/core/consistency";
import { dayNutrients } from "@/core/mealLog";
import { addDays, formatDay, rangeKeys, weekday, weekStart } from "@/core/time";
import { MEASUREMENT_FIELDS } from "@/core/types";
import { useLive } from "@/state/live";
import { useClock, useProfile, useTargets } from "@/state/hooks";
import { useT } from "@/state/i18n";
import { run } from "@/state/ui";
import { Bars, LineChart, type Pt } from "@/ui/charts";
import { Badge, Bar, Button, Card, Chip, Empty, Group, IconButton, ListItem, Note, Row, Screen, Segmented, Stat, T } from "@/ui/kit";
import { useRange } from "@/ui/progress/RangeFilter";
import { useColors } from "@/ui/theme";
import { activeGoals } from "@/core/personal/store";
import { computeMetrics, showWeeklyGain, showWeightLadder } from "@/core/personal/metrics";
import { tx } from "@/ui/dashboard/widgets";

type Tab = "weight" | "charts" | "streaks" | "body";

export default function ProgressTab() {
  const { t } = useT();
  const [tab, setTab] = useState<Tab>("weight");
  return (
    <Screen title={t("progress")} right={<IconButton icon="add-circle" label="Log weight" size={28} onPress={() => router.push("/log-weight")} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip icon="camera" label="Photos" on onPress={() => router.push("/photos")} />
        <Chip icon="body" label="Measurements" onPress={() => router.push("/measurements")} />
        <Chip icon="bulb" label="Insights" onPress={() => router.push("/insights")} />
        <Chip icon="document-text" label="Reports" onPress={() => router.push("/reports")} />
        <Chip icon="body-outline" label="Body map" onPress={() => router.push("/body-map")} />
        <Chip icon="flag-outline" label="Goals" onPress={() => router.push("/goals")} />
        <Chip icon="journal-outline" label="Journal" onPress={() => router.push("/journal")} />
      </ScrollView>
      <GoalProgress />
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ key: "weight", label: "Weight" }, { key: "charts", label: "Charts" }, { key: "streaks", label: "Streaks" }, { key: "body", label: "Body" }]} />
      {tab === "weight" && <WeightView />}
      {tab === "charts" && <ChartsView />}
      {tab === "streaks" && <StreaksView />}
      {tab === "body" && <BodyView />}
    </Screen>
  );
}

function GoalProgress() {
  const { today } = useClock();
  const { lang } = useT();
  const m = useLive(async (db) => {
    const goals = await activeGoals(db);
    const hasStored = (await db.fitGoals.count()) > 0;
    const prefs = await db.dashboard.get("dashboard");
    return { list: await computeMetrics(db, goals, hasStored, today), hide: prefs?.hideSensitive ?? false };
  }, [today]);
  if (!m) return null;
  const list = m.list.filter((x) => !(m.hide && x.sensitive));
  if (!list.length) return null;
  return (
    <Card style={{ gap: 10 }}>
      <T v="headline">{tx(lang, "Progress for your goals", "உங்கள் இலக்குகளின் முன்னேற்றம்")}</T>
      {list.map((x) => (
        <Pressable key={x.key} disabled={!x.href} accessibilityRole={x.href ? "button" : undefined} accessibilityLabel={`${x.label}: ${x.value}. ${x.sub}`} onPress={() => x.href && router.push(x.href as never)} style={{ minHeight: 44, justifyContent: "center" }}>
          <Row style={{ justifyContent: "space-between" }}>
            <T v="callout" style={{ flex: 1 }}>{x.label}</T>
            <T v="num">{x.value}</T>
          </Row>
          <T v="caption" c="text2">{x.sub} · {x.kind === "measured" ? tx(lang, "measured from your logs", "உங்கள் பதிவுகளிலிருந்து") : tx(lang, "estimated", "மதிப்பீடு")}</T>
        </Pressable>
      ))}
      <T v="caption" c="text3">{tx(lang, "Weight is only one signal. Days you didn't log are never counted as missed.", "எடை ஒரு குறிகாட்டி மட்டுமே. பதிவு செய்யாத நாட்கள் தவறியதாக எண்ணப்படாது.")}</T>
    </Card>
  );
}

function WeightView() {
  const c = useColors();
  const { today } = useClock();
  const profile = useProfile();
  const targets = useTargets(today);
  const { range, ui } = useRange(today, "30");
  const weights = useLive((db) => db.weights.toArray(), []);
  const gf = useLive(async (db) => ({ goals: await activeGoals(db), has: (await db.fitGoals.count()) > 0 }), []);
  if (!weights || !profile || !targets || !gf) return null;
  const ladder = showWeightLadder(gf.goals, gf.has);
  const gainBars = showWeeklyGain(gf.goals, gf.has);
  const daily = dailyWeights(weights);
  const latest = latestWeight(weights);
  const cur = latest?.kg ?? profile.startWeightKg;
  const tw = profile.targetWeights;
  const milestones = [{ kg: tw.initial, label: "Initial" }, { kg: tw.intermediate, label: "Intermediate" }, { kg: tw.longTerm, label: "Long-term" }];
  const target = milestones.find((m) => m.kg > cur)?.kg ?? tw.longTerm;
  const fc = ladder ? forecastTarget(daily, today, target) : { status: "none" as const, message: "Your weight trend is shown without a target because your goals don't include a weight target.", etaDate: null, points: null };
  const series = avgSeries(daily, range.from, range.to);
  const points: Pt[] = series.filter((s) => s.weight !== null).map((s) => ({ date: s.date, y: s.weight! }));
  const trend: Pt[] = series.filter((s) => s.avg7 !== null).map((s) => ({ date: s.date, y: s.avg7! }));
  const projection: Pt[] = fc.status === "ok" && range.to === today && fc.points ? fc.points.map((p) => ({ date: p.date, y: p.forecast })) : [];
  const bmiPts: Pt[] = points.map((p) => ({ date: p.date, y: Math.round(bmi(p.y, profile.heightCm) * 10) / 10 }));

  const weeks: { date: string; value: number | null }[] = [];
  for (let w = weekStart(range.from); w <= range.to; w = addDays(w, 7)) {
    const ch = weeklyChange(daily, addDays(w, 6) > today ? today : addDays(w, 6));
    weeks.push({ date: w, value: ch === null ? null : Math.round(ch * 1000) });
  }
  const months: { date: string; value: number | null }[] = [];
  for (const m of [...new Set([...daily.keys()].map((d) => d.slice(0, 7)))].sort()) {
    const vals = [...daily].filter(([d]) => d.startsWith(m)).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
    if (vals.length >= 2) months.push({ date: `${m}-01`, value: Math.round((vals.at(-1)! - vals[0]) * 1000) });
  }
  const est = estimateMaintenance(profile, cur);
  const b = bmi(cur, profile.heightCm);
  const list = [...weights].sort((a, b2) => (b2.date + b2.time).localeCompare(a.date + a.time));
  const gained = cur - profile.startWeightKg;
  const wk = weeklyChange(daily, today);

  return (
    <>
      <Row gap={10}>
        <Stat label="Current" value={`${cur.toFixed(1)} kg`} sub={latest ? formatDay(latest.date) : "starting weight"} />
        {ladder && <Stat label="Since start" value={`${gained >= 0 ? "+" : ""}${gained.toFixed(1)} kg`} sub={`from ${profile.startWeightKg} kg`} />}
        {!ladder && <Stat label="First logged" value={`${profile.startWeightKg} kg`} sub="starting weight" />}
      </Row>
      <Row gap={10}>
        <Stat label="This week" value={wk === null ? "–" : `${wk >= 0 ? "+" : ""}${Math.round(wk * 1000)} g`} sub="7-day average change" />
        <Stat label="BMI" value={b.toFixed(1)} sub={bmiCategory(b).label} />
      </Row>
      {ui}
      <Card style={{ gap: 8 }}>
        <T v="headline">Weight</T>
        <LineChart points={points} trend={trend} projection={projection} goal={projection.length ? target : null}
          labels={{ points: "Weigh-ins (actual)", trend: "7-day average (actual)", projection: "Forecast (estimate)" }} />
        <T v="caption" c="text2">{fc.message}</T>
      </Card>

      {ladder && <Card style={{ gap: 10 }}>
        <T v="headline">Milestones</T>
        {milestones.map((m) => {
          const done = cur >= m.kg;
          const span = m.kg - profile.startWeightKg;
          return (
            <View key={m.label} style={{ gap: 4 }}>
              <Row><T v="callout" style={{ flex: 1 }}>{m.label} · {m.kg} kg</T>{done ? <Badge label="Reached" /> : <T v="sub" c="text2">{(m.kg - cur).toFixed(1)} kg to go</T>}</Row>
              <Bar value={Math.max(0, cur - profile.startWeightKg)} max={span > 0 ? span : 1} />
            </View>
          );
        })}
        {fc.etaDate ? <T v="caption" c="text2">At the current trend, {target} kg around {formatDay(fc.etaDate, { day: "numeric", month: "short", year: "numeric" })} (estimate).</T> : null}
      </Card>}

      {gainBars ? <Card style={{ gap: 6 }}>
        <T v="headline">Weekly gain (g)</T>
        <Bars data={weeks} target={targets.weeklyGainMinG} unit=" g" dateFmt={{ day: "numeric", month: "short" }} />
        <T v="caption" c="text2">Change in the 7-day average. Target {targets.weeklyGainMinG}–{targets.weeklyGainMaxG} g/week. Empty weeks had fewer than 3 weigh-ins.</T>
        {weeks.some((w) => w.value !== null && w.value > targets.weeklyGainMaxG) && <Note tone="warn">Some weeks were above your gain range. Faster gain is usually more fat.</Note>}
      </Card> : <Card style={{ gap: 6 }}><T v="headline">Weekly change (g)</T><Bars data={weeks} unit=" g" dateFmt={{ day: "numeric", month: "short" }} /><T v="caption" c="text2">Change in the 7-day average, measured. Empty weeks had fewer than 3 weigh-ins. No target is applied.</T></Card>}
      {months.length > 0 && (
        <Card style={{ gap: 6 }}>
          <T v="headline">Monthly change (g)</T>
          <Bars data={months} unit=" g" dateFmt={{ month: "long", year: "numeric" }} />
        </Card>
      )}
      {bmiPts.length > 1 && (
        <Card style={{ gap: 6 }}>
          <T v="headline">BMI trend</T>
          <LineChart points={bmiPts} unit="" height={160} />
          <T v="caption" c="text2">BMI is a rough screening number and does not separate muscle from fat.</T>
        </Card>
      )}

      <Card style={{ gap: 4 }}>
        <T v="headline">Energy reference</T>
        {est ? (
          <>
            <T v="sub">Estimated maintenance ≈ {est.tdee} kcal/day (Mifflin–St Jeor BMR {est.bmr} × activity). Your target of {targets.kcal} kcal is {targets.kcal - est.tdee >= 0 ? `${targets.kcal - est.tdee} kcal above` : `${est.tdee - targets.kcal} kcal below`} this.</T>
            <T v="caption" c="text2">Equations are population estimates (often ±10%). Your real weight trend is the better guide. Targets never change automatically.</T>
          </>
        ) : <T v="sub" c="text2">Add age and activity level in More → Profile to see an estimate.</T>}
      </Card>

      <Group title="All weigh-ins" footer="Tap a weigh-in to delete it.">
        {list.length === 0 ? <Empty icon="scale-outline" title="No weigh-ins yet" action={<Button small title="Log weight" onPress={() => router.push("/log-weight")} />} /> :
          list.slice(0, 60).map((w) => (
            <ListItem key={w.id} title={`${w.kg} kg`} subtitle={`${formatDay(w.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · ${w.time}${w.note ? ` · ${w.note}` : ""}`}
              chevron={false}
              onPress={() => Alert.alert("Delete this weigh-in?", `${w.kg} kg on ${formatDay(w.date)}`, [
                { text: "Cancel", style: "cancel" },
                { text: "Delete", style: "destructive", onPress: () => run(() => getDB().weights.delete(w.id), "Deleted") },
              ])} />
          ))}
      </Group>
    </>
  );
}

function ChartsView() {
  const c = useColors();
  const { today } = useClock();
  const t = useTargets(today);
  const { range, ui } = useRange(today, "30");
  const data = useLive((db) => loadRange(db, range.from, range.to), [range.from, range.to]);
  if (!data || !t) return <>{ui}</>;
  const days = rangeKeys(range.from, range.to);
  const rows = days.map((d) => {
    const n = dayNutrients(data.meals.get(d) ?? []);
    const s = data.sleep.get(d);
    const w = (data.water.get(d) ?? []).reduce((a, x) => a + x.ml, 0);
    return { date: d, kcal: n.kcal ? Math.round(n.kcal) : null, protein: n.protein ? Math.round(n.protein) : null, water: w || null, sleep: s ? Math.round((s.minutes / 60) * 10) / 10 : null };
  });
  const weeks: { date: string; value: number | null }[] = [];
  for (let w = weekStart(range.from); w <= range.to; w = addDays(w, 7)) {
    const ds = rangeKeys(w, addDays(w, 6)).filter((d) => d <= today);
    weeks.push({ date: w, value: ds.filter((d) => (data.sessions.get(d) ?? []).some((s) => s.type === "strength" && s.status === "completed")).length });
  }
  const avg = (k: "kcal" | "protein" | "water" | "sleep") => mean(rows.map((r) => r[k]).filter((x): x is number => x !== null));
  const tEnd = targetsFor(data.targets, range.to);
  const col = (k: "kcal" | "protein" | "water" | "sleep") => rows.map((r) => ({ date: r.date, value: r[k] }));
  const logged = rows.filter((r) => r.kcal !== null).length;
  const sleepPts: Pt[] = rows.filter((r) => r.sleep !== null).map((r) => ({ date: r.date, y: r.sleep! }));
  return (
    <>
      {ui}
      <Row gap={10}>
        <Stat label="Avg calories" value={avg("kcal") ? `${Math.round(avg("kcal")!)}` : "–"} sub={`${logged} days logged`} />
        <Stat label="Avg protein" value={avg("protein") ? `${Math.round(avg("protein")!)} g` : "–"} sub={`target ${tEnd.protein} g`} />
      </Row>
      <Row gap={10}>
        <Stat label="Avg water" value={avg("water") ? `${(avg("water")! / 1000).toFixed(1)} L` : "–"} sub={`target ${(tEnd.waterMl / 1000).toFixed(1)} L`} />
        <Stat label="Avg sleep" value={avg("sleep") ? `${avg("sleep")!.toFixed(1)} h` : "–"} sub={`target ${tEnd.sleepHours} h`} />
      </Row>
      <Card style={{ gap: 6 }}><T v="headline">Calories</T><Bars data={col("kcal")} target={t.kcal} unit=" kcal" /></Card>
      <Card style={{ gap: 6 }}><T v="headline">Protein</T><Bars data={col("protein")} target={t.protein} unit=" g" color={c.protein} /></Card>
      <Card style={{ gap: 6 }}>
        <T v="headline">Strength sessions per week</T>
        <Bars data={weeks} target={t.strengthDaysPerWeek} dateFmt={{ day: "numeric", month: "short" }} />
        <T v="caption" c="text2">Weeks start Monday. Target {t.strengthDaysPerWeek} per week.</T>
      </Card>
      <Card style={{ gap: 6 }}><T v="headline">Water</T><Bars data={col("water")} target={t.waterMl} unit=" ml" color={c.water} /></Card>
      <Card style={{ gap: 6 }}><T v="headline">Sleep</T><LineChart points={sleepPts} unit=" h" height={160} goal={null} /></Card>
      <Note>Days without logs are left blank rather than shown as zero.</Note>
    </>
  );
}

function StreaksView() {
  const c = useColors();
  const { today } = useClock();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [sel, setSel] = useState<string | null>(null);
  const d = useLive(async (db) => {
    const from = [addDays(today, -400), `${month}-01` < addDays(today, -60) ? `${month}-01` : addDays(today, -60)].sort()[1];
    return scoreRange(await loadRange(db, from, today), today);
  }, [today, month]);
  if (!d) return null;
  const by = new Map(d.map((s) => [s.date, s]));
  const st = streaks(d, today);
  const ws = weekStart(today);
  const avg = (xs: typeof d) => (xs.length ? Math.round(xs.reduce((a, s) => a + s.score, 0) / xs.length) : null);
  const thisWeek = avg(d.filter((s) => s.date >= ws));
  const lastWeek = avg(d.filter((s) => s.date >= addDays(ws, -7) && s.date < ws));
  const last7 = d.filter((s) => s.date > addDays(today, -7) && s.date < today);
  const tips = weeklyImprovementTips(last7);
  const first = `${month}-01`;
  const lead = (weekday(first) + 6) % 7;
  const daysIn = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  const shift = (n: number) => { const dt = new Date(`${month}-01T00:00:00Z`); dt.setUTCMonth(dt.getUTCMonth() + n); setMonth(dt.toISOString().slice(0, 7)); };
  const shade = (score?: number, logged?: boolean) => score === undefined || !logged ? c.track : score >= 85 ? c.accent : score >= STREAK_THRESHOLD ? c.accent + "99" : score >= 30 ? c.accent + "44" : c.track;
  const selS = sel ? by.get(sel) : undefined;
  return (
    <>
      <Row gap={10}><Stat label="Current streak" value={`${st.current} days`} /><Stat label="Best streak" value={`${st.best} days`} /></Row>
      <Row gap={10}><Stat label="This week" value={thisWeek !== null ? `${thisWeek}%` : "–"} sub="average daily score" /><Stat label="Last week" value={lastWeek !== null ? `${lastWeek}%` : "–"} /></Row>
      <Card style={{ gap: 8 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <IconButton icon="chevron-back" label="Previous month" onPress={() => shift(-1)} />
          <T v="headline">{new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${first}T00:00:00Z`))}</T>
          <IconButton icon="chevron-forward" label="Next month" onPress={() => month < today.slice(0, 7) && shift(1)} color={month >= today.slice(0, 7) ? c.text3 : undefined} />
        </Row>
        <View style={{ flexDirection: "row" }}>{["M", "T", "W", "T", "F", "S", "S"].map((x, i) => <T key={i} v="caption" c="text2" center style={{ flex: 1 }}>{x}</T>)}</View>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {cells.map((k, i) => {
            const s = k ? by.get(k) : undefined;
            const strong = s && s.logged && s.score >= STREAK_THRESHOLD;
            return (
              <View key={i} style={{ width: `${100 / 7}%`, padding: 2 }}>
                {k ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`${formatDay(k, { day: "numeric", month: "long" })}: ${s?.logged ? `score ${s.score}` : "nothing logged"}`}
                    onPress={() => setSel(k)}
                    style={{ aspectRatio: 1, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: shade(s?.score, s?.logged), borderWidth: k === today || k === sel ? 2 : 0, borderColor: c.text }}>
                    <T v="caption" c={strong ? c.onAccent : "text"}>{Number(k.slice(8))}</T>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
        {selS ? <T v="sub">{formatDay(selS.date, { weekday: "long", day: "numeric", month: "short" })}: {selS.logged ? `${selS.score} points${selS.missed.length ? ` · missed ${selS.missed.map((m) => COMPONENT_LABEL[m]).join(", ")}` : ""}` : "nothing logged"}</T>
          : <T v="caption" c="text2">Tap a day to see its score. Darker = higher score.</T>}
      </Card>
      <Group title="Last 7 days">
        {last7.slice().reverse().map((s) => (
          <ListItem key={s.date} title={formatDay(s.date, { weekday: "short", day: "numeric", month: "short" })}
            subtitle={!s.logged ? "Nothing logged" : s.missed.length ? `Missed: ${s.missed.map((m) => COMPONENT_LABEL[m]).join(", ")}` : "All on track"}
            right={<T v="num">{s.score}</T>} />
        ))}
      </Group>
      {tips.length > 0 && <Card style={{ gap: 6 }}><T v="headline">Suggestions for this week</T>{tips.map((tip) => <T key={tip} v="sub">• {tip}</T>)}</Card>}
      <Group title="How the score works" footer={`Calories: full points at 95–110% of target and fewer above 110%, so overeating is not rewarded. Protein and water are capped at 100%. Rest days are left out and the other parts rescaled. A streak day needs ${STREAK_THRESHOLD}+ points.`}>
        {(Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).map((k) => <ListItem key={k} title={COMPONENT_LABEL[k]} right={<T v="num">{WEIGHTS[k]} pts</T>} />)}
      </Group>
    </>
  );
}

const RATINGS = [["appetite", "Appetite"], ["energy", "Energy"], ["digestion", "Digestion"], ["sleepQuality", "Sleep quality"]] as const;

function BodyView() {
  const { today } = useClock();
  const { range, ui } = useRange(today, "90");
  const [field, setField] = useState<string>("chest");
  const list = useLive((db) => db.measurements.orderBy("date").toArray(), []);
  if (!list) return null;
  const inRange = list.filter((m) => m.date >= range.from && m.date <= range.to);
  const isRating = RATINGS.some(([k]) => k === field);
  const pts: Pt[] = inRange.map((m) => ({ date: m.date, y: (m as unknown as Record<string, number | null>)[field] }))
    .filter((x): x is Pt => x.y !== null && x.y !== undefined);
  const first = pts[0], last = pts.at(-1);
  return (
    <>
      <Button title="Add measurements & check-in" icon="add" onPress={() => router.push("/measurements?add=1")} />
      {ui}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {MEASUREMENT_FIELDS.map(([k, l]) => <Chip key={k} label={l} on={field === k} onPress={() => setField(k)} />)}
        {RATINGS.map(([k, l]) => <Chip key={k} label={l} on={field === k} onPress={() => setField(k)} />)}
      </ScrollView>
      <Card style={{ gap: 6 }}>
        <Row><T v="headline" style={{ flex: 1 }}>{[...MEASUREMENT_FIELDS, ...RATINGS].find(([k]) => k === field)?.[1]} {isRating ? "(1–5)" : "(cm)"}</T>
          {first && last && first !== last && !isRating ? <T v="sub" c="text2">{last.y - first.y >= 0 ? "+" : ""}{(last.y - first.y).toFixed(1)} cm</T> : null}</Row>
        <LineChart points={pts} unit={isRating ? "/5" : " cm"} height={180} />
      </Card>
      <Note>Measure in the morning, tape snug but not tight, same spot each time. FitGain does not estimate body-fat percentage or muscle mass.</Note>
      <Button kind="secondary" title="All measurements" icon="list" onPress={() => router.push("/measurements")} />
    </>
  );
}
