# FitGain 2.0, Phase 1: audit of the single-user app (v2.1, commit f5db2f2)

Rollback point: branch `checkpoint-pre-multiuser` on GitHub (= v2.1, f5db2f2).

## How data is stored today
- One SQLite file, `fitgain.db`, in the app sandbox (expo-sqlite). 45 tables, each row is JSON in a `data` column plus generated index columns (`src/core/db.ts`). Migrations v1-v7 via `PRAGMA user_version`, additive only.
- Singletons: `profile` row id `"me"`, `preferences` id `"prefs"`, `dietSettings` id `"diet"`, `workoutPlan` keyed by weekday, `inventory`/`prices` keyed by food id, many settings in `meta` (notification settings and ledger, favourites, catalog version, Live Activity toggle).
- Reference data lives in the same file: foods, recipes, exercises, exercise assets (seeded from code, custom foods mixed in with `custom: true`).
- A module-level `getDB()` singleton is used by every screen and service; `useLive` queries re-run on table changes.
- Backups (`src/core/backup.ts`) export/import every table of that one file.

## Hardcoded personal values (the original user)
| Where | What |
|---|---|
| `src/core/seed/index.ts` `defaultProfile` | 185 cm, 59.5 kg start, male, "Lean", goals "Healthy weight gain"/"Muscle development", target weights 65/70/75 kg, home, "Two 5 kg dumbbells", dumbbellKg 5, South Indian veg + egg diet text and rules, INR, Asia/Kolkata |
| `src/core/seed/index.ts` `defaultTargets` | 2600 kcal, 105 g protein, 365 g carbs, 80 g fat, fibre 25-35 g, water 2500 ml, sleep 8 h, weekly gain 250-500 g, 3 strength days |
| `src/core/seed/index.ts` `defaultReminders` | meal reminders named after the original plan ("Morning banana & milk", "Bedtime milk"), workout Mon/Wed/Fri 6 PM, weigh-in 6:45 AM daily |
| `src/core/seed/index.ts` `PRICE_SEED` | Tamil Nadu retail price estimates (marked estimated) |
| `src/core/seed/mealPlan.ts` | the 7-day South Indian vegetarian + egg plan (templates, slot times 07:00…22:00) |
| `src/core/seed/workouts.ts` `buildWorkoutPlan` | Mon/Wed/Fri full-body dumbbell plan, walks, rest days |
| `src/core/equipment.ts` `defaultEquipment` | bodyweight + two 5 kg dumbbells |
| `src/core/diet/engine.ts` `defaultDietSettings` | eggetarian default |
| `src/ui/Onboarding.tsx` | fields prefilled 185 / 59.5, text "Your plan is ready: 185 cm, 59.5 kg, goals 65 → 70 → 75 kg…" |
| `src/core/diet/generator.ts:330` | fallback 2600 kcal / 90 g protein when no targets |
| `src/widgets/FitGainWidgets.tsx:76` | empty-state widget shows 2600 kcal / 105 g / 2500 ml |
| `src/app/targets.tsx` | copy says targets are "for healthy weight gain" |
| `src/app/recipes.tsx` | tab named "Weight gain" |
| `src/core/workout.ts` progression | advice assumes fixed dumbbells ("With 5 kg dumbbells you have used up…") |

## Weight-gain assumptions built into logic (need goal awareness)
- Progress tab: target-weight ladder, "Weekly gain" bars against `weeklyGainMinG/MaxG`.
- Home tab and widgets: target weights, weight-gain framing.
- `recommendations.ts`: "no gain for two weeks → add food", "gaining too fast" rules.
- `achievements.ts`: weight milestones from `targetWeights`.
- `ask.ts` weight answers: "slower/faster than your target range".
- `planner.ts`, `planAnalysis.ts`: weekly plan checks use the gain range and kcal surplus wording.
- `seed/workouts.ts` run day: "doesn't eat into weight gain".

## Feature classification
**Reusable without modification** (shared reference data or user-neutral logic): food database (IFCT + USDA), recipes and dish builder, exercise library and diagrams, nutrition maths (`nutrition.ts`), diet engine and rules (`src/core/diet/*`), meal swaps and replacement engine, grocery maths, storage classes, cost metrics, cooking mode, timers, i18n, UI kit, theme, backup format, notification planner mechanics, Ask FitGain parse/confirm/undo mechanics, health PDF builder, form assistant.

**Requires personalization** (reads values that must come from the active user): onboarding, profile screen, targets, reminders defaults, meal plan seed, workout plan seed, equipment seed, dashboards (Home, Progress), widgets, recommendations, achievements, weekly planner and plan analysis wording, Ask FitGain weight answers, workout progression advice, recipes tab naming.

**Requires database changes**: user registry (users, sessions), ownership stamp on every personal database, onboarding progress, goals with priorities/phases (goals table exists, needs user goal model), nutrition target versions (targets table already versioned by `effectiveFrom`), workout/lifestyle preferences, health considerations, dashboard layout.

**Requires architectural changes**: opening the database per active user instead of one global file; switching users without stale cached state (screens, notification schedule, widgets, Live Activities); profile-scoped backup/restore; a central personalization layer that every module reads instead of seed constants.

## Chosen isolation design (Phase 2)
Each user gets their **own SQLite file**; a small separate registry file (`fitgain-accounts.db`) lists users and the active one.
- Why: every existing table has singleton or natural keys ("me", weekday, food id, unique date for sleep, meal-log keys) that would collide if two users shared tables. A per-file split isolates everything with no query changes, so no screen can read another user's rows by mistake, deleting an account is deleting its file, and backups are scoped by construction.
- Ownership validation: each user file carries `meta.ownerUserId`; opening a file for a different user id is refused.
- Existing data: your current `fitgain.db` becomes the owner profile in place (no rows copied or rewritten), so the migration cannot lose or alter records and is repeat-safe.
- Shared reference data (foods, recipes, exercises) is seeded into each user file from code; custom foods stay private to the user who made them. Cost: a few MB per extra user.
- Switching users: history of delivered reminders is saved, all scheduled OS notifications are cancelled and re-planned for the new user, Live Activities end, widgets refresh, and the whole screen tree is remounted so nothing from the previous user stays in memory.
- If a cloud backend is added later, server-side authorization is still required; the local design does not replace it.
