import type { FitGainDB } from "../db";
import { addDays, todayKey, uid } from "../time";
import { FITNESS_GOAL_INFO, FitGoal, type FitnessGoal } from "./types";

/**
 * Fitness goal management (spec section 6). A goal is a private record in the
 * active profile's own database. Goals are never deleted: they move between
 * statuses and keep their history, so earlier phases of a journey stay readable.
 */

export type GoalStatus = FitGoal["status"];

export interface GoalChoice {
  kind: FitnessGoal;
  role: "primary" | "secondary";
  /** order among the chosen goals, 1 = most important (the primary is always 1) */
  priority?: number;
  customName?: string;
  startingCondition?: string;
  desiredOutcome?: string;
  reviewDate?: string | null;
  trackingGoalId?: string | null;
}

export const REVIEW_WEEKS = 8;

export function goalName(g: Pick<FitGoal, "kind" | "customName">, lang: "en" | "ta" = "en"): string {
  if (g.kind === "custom" && g.customName.trim()) return g.customName.trim();
  const i = FITNESS_GOAL_INFO[g.kind];
  return lang === "ta" ? i.nameTa : i.name;
}

/* ------------------------------ conflicts ------------------------------ */

export interface GoalConflict {
  /** "conflict": the two aims pull in opposite directions. "tension": possible together, with a trade-off. */
  severity: "conflict" | "tension";
  kinds: [FitnessGoal, FitnessGoal];
  title: string;
  titleTa: string;
  explain: string;
  explainTa: string;
}

type Rule = Omit<GoalConflict, "kinds"> & { a: FitnessGoal; b: FitnessGoal };

const RULES: Rule[] = [
  {
    a: "healthy_weight_gain", b: "weight_management", severity: "conflict",
    title: "Gaining and managing weight at the same time",
    titleTa: "எடை கூடுதலும் எடை மேலாண்மையும் ஒரே நேரத்தில்",
    explain: "Healthy weight gain needs a gentle energy surplus, while weight management aims to bring weight down or hold it. They point in opposite directions, so FitGain can't plan food for both. Pick one as your main goal and pause the other for now. You can swap them later without losing history.",
    explainTa: "ஆரோக்கியமான எடை அதிகரிப்புக்கு சிறிதளவு கூடுதல் ஆற்றல் தேவை; எடை மேலாண்மை எடையைக் குறைக்க அல்லது நிலைநிறுத்த முயல்கிறது. இவை எதிர்த் திசைகள். ஒன்றை முதன்மையாகத் தேர்ந்து மற்றொன்றை இப்போதைக்கு இடைநிறுத்துங்கள். வரலாறு இழக்கப்படாது.",
  },
  {
    a: "healthy_weight_gain", b: "maintenance", severity: "conflict",
    title: "Gaining weight and keeping weight the same",
    titleTa: "எடை கூடுதலும் எடையை அப்படியே வைத்திருத்தலும்",
    explain: "Gaining weight means eating a little above what you burn; maintaining means eating about what you burn. Choose which one applies in this phase.",
    explainTa: "எடை கூட, எரிப்பதை விட சற்று அதிகம் உண்ண வேண்டும்; பராமரிப்புக்கு எரிப்பதற்கு சமமாக. இந்தக் கட்டத்துக்கு எது என்பதைத் தேர்ந்தெடுங்கள்.",
  },
  {
    a: "weight_management", b: "maintenance", severity: "conflict",
    title: "Managing weight and maintaining weight",
    titleTa: "எடை மேலாண்மையும் எடை பராமரிப்பும்",
    explain: "These two ask for different energy intakes. Keep the one that matches what you want right now and pause the other.",
    explainTa: "இவை இரண்டும் வெவ்வேறு ஆற்றல் உட்கொள்ளலைக் கேட்கின்றன. இப்போது தேவையானதை வைத்து மற்றதை இடைநிறுத்துங்கள்.",
  },
  {
    a: "healthy_weight_gain", b: "recomposition", severity: "conflict",
    title: "Gaining weight and body recomposition",
    titleTa: "எடை கூடுதலும் உடல் மறுசீரமைப்பும்",
    explain: "Recomposition usually means staying near the same weight while training, whereas weight gain means moving the scale up. They need different eating plans, so choose one as the main goal.",
    explainTa: "மறுசீரமைப்பு பொதுவாக ஒரே எடையில் பயிற்சி செய்வது; எடை அதிகரிப்பு எடையை உயர்த்துவது. வெவ்வேறு உணவுத் திட்டங்கள் தேவை, ஒன்றை முதன்மையாகத் தேர்ந்தெடுங்கள்.",
  },
  {
    a: "weight_management", b: "muscle", severity: "tension",
    title: "Managing weight while building muscle",
    titleTa: "எடையை நிர்வகித்துக்கொண்டே தசை வளர்த்தல்",
    explain: "This is possible, but muscle gain tends to be slower when energy intake is held lower. Expect gradual changes and keep protein and recovery in view rather than chasing the scale.",
    explainTa: "இது சாத்தியம், ஆனால் ஆற்றல் உட்கொள்ளல் குறைவாக இருக்கும்போது தசை வளர்ச்சி மெதுவாகும். எடை முள்ளை விட புரதம், ஓய்வு மீது கவனம் வையுங்கள்.",
  },
  {
    a: "healthy_weight_gain", b: "endurance", severity: "tension",
    title: "Weight gain with a lot of endurance training",
    titleTa: "எடை கூடுதலுடன் அதிக சகிப்புத்தன்மைப் பயிற்சி",
    explain: "Long endurance sessions burn a lot of energy, which can make a surplus harder to reach. Both can work if you eat enough to cover the training. Watch your weight trend and appetite.",
    explainTa: "நீண்ட சகிப்புத்தன்மைப் பயிற்சிகள் அதிக ஆற்றலை எரிக்கும்; கூடுதல் ஆற்றல் பெறுவது கடினமாகலாம். பயிற்சியை ஈடுசெய்யும் அளவு உண்டால் இரண்டும் சாத்தியம்.",
  },
  {
    a: "healthy_weight_gain", b: "cardio", severity: "tension",
    title: "Weight gain with a lot of cardio",
    titleTa: "எடை கூடுதலுடன் அதிக கார்டியோ",
    explain: "Extra cardio raises the energy you need to eat just to stay level. Keep it moderate, and eat enough to cover it.",
    explainTa: "கூடுதல் கார்டியோ, எடை சமநிலைக்கே அதிக உணவு தேவைப்படுத்தும். மிதமாக வைத்து, அதை ஈடுசெய்யும் அளவு உண்ணுங்கள்.",
  },
  {
    a: "recomposition", b: "endurance", severity: "tension",
    title: "Recomposition with heavy endurance work",
    titleTa: "மறுசீரமைப்புடன் கடின சகிப்புத்தன்மைப் பயிற்சி",
    explain: "Strength training and high endurance volume compete for recovery. Both are possible with enough sleep and food, but progress in each may be slower.",
    explainTa: "வலிமைப் பயிற்சியும் அதிக சகிப்புத்தன்மைப் பயிற்சியும் ஓய்வுக்காகப் போட்டியிடும். போதுமான தூக்கமும் உணவும் இருந்தால் இரண்டும் சாத்தியம், ஆனால் மெதுவாக.",
  },
];

/** Looks at goals that are active (or about to be) and explains any that pull against each other. Never blocks saving. */
export function detectConflicts(goals: Pick<FitGoal, "kind" | "status">[] | { kind: FitnessGoal }[]): GoalConflict[] {
  const kinds = new Set(
    (goals as { kind: FitnessGoal; status?: GoalStatus }[]).filter((g) => !g.status || g.status === "active").map((g) => g.kind),
  );
  const out: GoalConflict[] = [];
  for (const r of RULES) {
    if (kinds.has(r.a) && kinds.has(r.b)) {
      const { a, b, ...rest } = r;
      out.push({ ...rest, kinds: [a, b] });
    }
  }
  // conflicts first
  return out.sort((x, y) => (x.severity === y.severity ? 0 : x.severity === "conflict" ? -1 : 1));
}

/** Plain-language cautions about the number of goals. */
export function goalLoadNote(active: number): { en: string; ta: string } | null {
  if (active <= 4) return null;
  return {
    en: "Many goals at once make each one slower. Consider pausing a few and keeping three or four.",
    ta: "ஒரே நேரத்தில் அதிக இலக்குகள் ஒவ்வொன்றையும் மெதுவாக்கும். சிலவற்றை இடைநிறுத்தி மூன்று நான்கை வைத்திருக்கலாம்.",
  };
}

/* ------------------------------ validation ------------------------------ */

export function validateChoices(choices: GoalChoice[]): string | null {
  if (choices.length === 0) return null; // allowed: tracking without a fitness goal
  const primaries = choices.filter((c) => c.role === "primary");
  if (primaries.length !== 1) return "Choose exactly one main goal.";
  const seen = new Set<string>();
  for (const c of choices) {
    if (c.kind === "custom") {
      if (!(c.customName ?? "").trim()) return "Give your custom goal a name.";
    } else if (seen.has(c.kind)) return "Each goal can be chosen once.";
    seen.add(c.kind);
  }
  if (choices.filter((c) => c.kind === "custom").length > 1) return "Add one custom goal at a time.";
  return null;
}

/* ------------------------------ saving ------------------------------ */

export interface SelectionResult { created: string[]; updated: string[]; archived: string[]; replaced: string[] }

/**
 * Saves the chosen goals as the profile's active set, in one transaction.
 * A goal that was dropped is archived (kept, with history). If the main goal
 * changes, the old one is marked "replaced" and points to the new one.
 * Paused goals that are not mentioned stay paused.
 */
export async function applyGoalSelection(db: FitGainDB, choices: GoalChoice[], now = Date.now(), today = todayKey(), opts: { syncProfileText?: boolean } = {}): Promise<SelectionResult> {
  const err = validateChoices(choices);
  if (err) throw new Error(err);
  const res: SelectionResult = { created: [], updated: [], archived: [], replaced: [] };
  await db.transaction("rw", [db.fitGoals, db.profile], async () => {
    const all = await db.fitGoals.toArray();
    const live = all.filter((g) => g.status === "active" || g.status === "paused");
    // order: primary first, then as given, then normalised to 1..n
    const ordered = [...choices].sort((a, b) => (a.role === b.role ? (a.priority ?? 99) - (b.priority ?? 99) : a.role === "primary" ? -1 : 1));
    const match = (c: GoalChoice) => live.find((g) => g.kind === c.kind && (c.kind !== "custom" || g.customName === (c.customName ?? "").trim()));
    const keep = new Set<string>();
    const oldPrimary = live.find((g) => g.role === "primary" && g.status === "active");
    let newPrimaryId: string | null = null;

    for (let i = 0; i < ordered.length; i++) {
      const c = ordered[i];
      const prio = Math.min(15, i + 1);
      const cur = match(c);
      if (cur) {
        keep.add(cur.id);
        const changed = cur.role !== c.role || cur.priority !== prio || cur.status !== "active"
          || (c.desiredOutcome !== undefined && c.desiredOutcome !== cur.desiredOutcome);
        if (changed) {
          const next = FitGoal.parse({
            ...cur, role: c.role, priority: prio, status: "active",
            desiredOutcome: c.desiredOutcome ?? cur.desiredOutcome, startingCondition: c.startingCondition ?? cur.startingCondition,
            reviewDate: c.reviewDate === undefined ? cur.reviewDate : c.reviewDate,
            history: [...cur.history, { at: now, status: "active", note: cur.status !== "active" ? "Resumed" : `Priority ${prio}, ${c.role}` }],
          });
          await db.fitGoals.put(next);
          res.updated.push(next.id);
        }
        if (c.role === "primary") newPrimaryId = cur.id;
      } else {
        const g = FitGoal.parse({
          id: uid("fg"), kind: c.kind, role: c.role, priority: prio, customName: (c.customName ?? "").trim(),
          startingCondition: c.startingCondition ?? "", desiredOutcome: c.desiredOutcome ?? "",
          trackingGoalId: c.trackingGoalId ?? null, startDate: today, reviewDate: c.reviewDate === undefined ? addDays(today, REVIEW_WEEKS * 7) : c.reviewDate,
          status: "active", history: [{ at: now, status: "active", note: "Started" }], createdAt: now,
        });
        await db.fitGoals.put(g);
        keep.add(g.id);
        res.created.push(g.id);
        if (c.role === "primary") newPrimaryId = g.id;
      }
    }
    // active goals the person no longer wants: keep the record
    for (const g of live) {
      if (keep.has(g.id) || g.status !== "active") continue;
      const isOldMain = oldPrimary?.id === g.id && newPrimaryId && newPrimaryId !== g.id;
      const status: GoalStatus = isOldMain ? "replaced" : "archived";
      await db.fitGoals.put({ ...g, status, replacedBy: isOldMain ? newPrimaryId : g.replacedBy, history: [...g.history, { at: now, status, note: isOldMain ? "Replaced as main goal" : "Removed from active goals" }] });
      (isOldMain ? res.replaced : res.archived).push(g.id);
    }
    if (opts.syncProfileText !== false) await syncProfileGoalText(db);
  });
  return res;
}

/** Changes one goal's status and records why. Only one main goal can be active, so resuming a second main is refused. */
export async function setGoalStatus(db: FitGainDB, id: string, status: GoalStatus, note = "", now = Date.now()): Promise<FitGoal> {
  if (status === "replaced") throw new Error("A goal is marked replaced when you choose a different main goal.");
  const g = await db.fitGoals.get(id);
  if (!g) throw new Error("Goal not found.");
  if (g.status === status) return g;
  if (status === "active" && g.role === "primary") {
    const other = (await db.fitGoals.where("status").equals("active").toArray()).find((x) => x.role === "primary" && x.id !== id);
    if (other) throw new Error("You already have an active main goal. Change your main goal first, then resume this one.");
  }
  const next = { ...g, status, history: [...g.history, { at: now, status, note: note.slice(0, 200) }] };
  await db.fitGoals.put(next);
  await syncProfileGoalText(db);
  return next;
}

export async function updateGoalDetails(db: FitGainDB, id: string, patch: Partial<Pick<FitGoal, "desiredOutcome" | "startingCondition" | "reviewDate" | "customName" | "trackingGoalId">>, now = Date.now()): Promise<FitGoal> {
  const g = await db.fitGoals.get(id);
  if (!g) throw new Error("Goal not found.");
  const next = FitGoal.parse({ ...g, ...patch, history: [...g.history, { at: now, status: g.status, note: "Details edited" }] });
  await db.fitGoals.put(next);
  return next;
}

/** All goals of the profile, newest first, for history views. */
export async function allGoals(db: FitGainDB): Promise<FitGoal[]> {
  return (await db.fitGoals.toArray()).sort((a, b) => b.createdAt - a.createdAt);
}

/** Keeps the short goal text on the profile (used by older screens and reports) in step with the active goals. */
async function syncProfileGoalText(db: FitGainDB) {
  const p = await db.profile.get("me");
  if (!p) return;
  const act = (await db.fitGoals.where("status").equals("active").toArray()).sort((a, b) => a.priority - b.priority);
  const main = act.find((g) => g.role === "primary");
  const second = act.filter((g) => g.role === "secondary");
  const primaryGoal = main ? goalName(main) : "";
  const secondaryGoal = second.map((g) => goalName(g)).join(", ");
  if (p.primaryGoal !== primaryGoal || p.secondaryGoal !== secondaryGoal) await db.profile.update("me", { primaryGoal, secondaryGoal });
}

/** Goals that call for a weight target or weekly-gain framing. Used so other screens stop assuming weight gain. */
export function isWeightGoal(kind: FitnessGoal): boolean {
  return kind === "healthy_weight_gain" || kind === "weight_management" || kind === "maintenance";
}
