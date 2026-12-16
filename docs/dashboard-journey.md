# Adaptive dashboard, journey and habit achievements (FitGain 2.0, thread C)

- `src/core/personal/dashboard.ts`: widget registry, default layouts per goal group (weight gain, muscle/strength, weight management, endurance, wellness), add/remove/reorder/hide-sensitive/reset. Stored in the `dashboard` table; a layout the person never edited follows their primary goal (or the active journey phase's main goal), an edited one stays put. No fitness goals and no legacy goal text: the pre-2.0 Home layout.
- `src/core/personal/metrics.ts`: goal-specific progress metrics, each labelled measured or estimated; no records gives "no data yet". Weight ladder and weekly-gain bars only when the goal focus is weight gain (`goalFocus.weight === "gain"`, including the original owner).
- `src/core/personal/journey.ts`: phases. `proposeTransition` writes nothing; `activateTransition` (after the person confirms) saves the current meal plan (`planVersions`) and workout plan (`workoutPlanVersions`), ends the old phase, starts the new one, in one transaction. Records stay linked to a phase by date (`phaseForDate`).
- `src/core/achievements.ts`: new habit achievements (logging, hydration, sleep, well-fuelled week, steady movement, rest). Weight milestones only for a weight-gain goal and only at a pace of 0.5 kg/week or less.
- Screens: `dashboard-edit`, `journey`; links in More. No new tables, no migration.

Not covered here (main thread): re-planning reminders after a phase change (notifyPlan reacts to database changes), generating new plans for a phase (engines from thread B).
