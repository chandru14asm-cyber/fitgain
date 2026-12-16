import type { Exercise, PlannedExercise, WorkoutPlanDay } from "../types";

type E = Omit<Exercise, "nameTa" | "cues" | "alternatives" | "progressions" | "perSide" | "usesDumbbells" | "custom"> &
  Partial<Pick<Exercise, "nameTa" | "cues" | "alternatives" | "progressions" | "perSide" | "usesDumbbells">>;
const ex = (e: E): Exercise => ({
  nameTa: "", cues: [], alternatives: [], progressions: [], perSide: false, usesDumbbells: false, custom: false, ...e,
});

export const EXERCISES: Exercise[] = [
  /* ---- Strength ---- */
  ex({
    id: "db_squat", name: "Dumbbell squat (goblet or at sides)", nameTa: "டம்பெல் ஸ்குவாட்", kind: "strength", measure: "reps",
    muscles: ["Quadriceps", "Glutes", "Adductors", "Core"], equipment: "Two 5 kg dumbbells", usesDumbbells: true,
    steps: [
      "Stand with feet shoulder-width apart, toes slightly out, a dumbbell in each hand at your sides (or one held at the chest).",
      "Brace your stomach, push hips back and bend knees to lower down.",
      "Go as low as you can with a flat back and heels on the floor (aim for thighs parallel).",
      "Drive through the whole foot to stand up. Breathe out on the way up.",
    ],
    cues: ["Knees track over toes", "Chest up", "Heels down"],
    alternatives: ["box_squat", "split_squat", "glute_bridge"],
    progressions: ["Slow 3-second lowering", "Pause 2 seconds at the bottom", "1½-rep squats", "Bulgarian split squat (rear foot on a chair)"],
  }),
  ex({
    id: "pushup", name: "Push-up", nameTa: "புஷ்-அப்", kind: "strength", measure: "reps",
    muscles: ["Chest", "Front shoulders", "Triceps", "Core"], equipment: "Bodyweight",
    steps: [
      "Hands slightly wider than shoulders, body in a straight line from head to heels.",
      "Lower your chest towards the floor with elbows about 45° from the body.",
      "Stop just above the floor, then press back up to straight arms.",
    ],
    cues: ["Squeeze glutes", "No sagging hips", "Full range"],
    alternatives: ["incline_pushup", "knee_pushup", "db_floor_press"],
    progressions: ["Slow 3-second lowering", "Pause 1 second at the bottom", "Feet-elevated (decline) push-up", "Archer push-up"],
  }),
  ex({
    id: "db_row", name: "One-arm dumbbell row", nameTa: "ஒற்றைக் கை டம்பெல் ரோ", kind: "strength", measure: "reps", perSide: true,
    muscles: ["Lats", "Upper back", "Rear shoulders", "Biceps"], equipment: "One 5 kg dumbbell + chair/bed for support", usesDumbbells: true,
    steps: [
      "Place one hand and knee on a sturdy chair or bed; back flat, dumbbell hanging in the other hand.",
      "Pull the dumbbell towards your hip, leading with the elbow.",
      "Squeeze your shoulder blade at the top, then lower slowly to a full stretch.",
      "Finish all reps, then switch sides.",
    ],
    cues: ["Elbow to hip", "Don't twist the torso"],
    alternatives: ["two_arm_row", "towel_row"],
    progressions: ["Slow 3-second lowering", "Pause 2 seconds at the top", "Add a 4th set", "Two dumbbells in one hand (10 kg) if grip allows"],
  }),
  ex({
    id: "db_rdl", name: "Dumbbell Romanian deadlift", nameTa: "டம்பெல் ரோமானியன் டெட்லிஃப்ட்", kind: "strength", measure: "reps",
    muscles: ["Hamstrings", "Glutes", "Lower back"], equipment: "Two 5 kg dumbbells", usesDumbbells: true,
    steps: [
      "Stand tall with dumbbells in front of your thighs, knees soft.",
      "Push hips back, sliding the dumbbells down your legs with a flat back.",
      "Stop when you feel a strong hamstring stretch (usually mid-shin).",
      "Squeeze glutes and drive hips forward to stand.",
    ],
    cues: ["Hips back, not down", "Neutral spine", "Dumbbells close to legs"],
    alternatives: ["glute_bridge", "single_leg_glute_bridge"],
    progressions: ["Slow 3-second lowering", "Pause at the bottom", "Single-leg Romanian deadlift (hold support if needed)"],
  }),
  ex({
    id: "db_press", name: "Dumbbell shoulder press", nameTa: "டம்பெல் தோள் அழுத்தம்", kind: "strength", measure: "reps",
    muscles: ["Shoulders", "Triceps", "Upper chest"], equipment: "Two 5 kg dumbbells", usesDumbbells: true,
    steps: [
      "Sit or stand tall with dumbbells at shoulder height, palms forward.",
      "Brace your core and press the dumbbells overhead without arching your back.",
      "Lower under control to shoulder height.",
    ],
    cues: ["Ribs down", "Don't lock out aggressively"],
    alternatives: ["seated_press_neutral", "pike_pushup"],
    progressions: ["Slow 3-second lowering", "Single-arm press (one side at a time)", "Pike push-up", "Add a 3rd set"],
  }),
  ex({
    id: "db_curl", name: "Dumbbell biceps curl", nameTa: "டம்பெல் பைசெப்ஸ் கர்ல்", kind: "strength", measure: "reps",
    muscles: ["Biceps", "Forearms"], equipment: "Two 5 kg dumbbells", usesDumbbells: true,
    steps: ["Stand with arms straight, palms forward.", "Curl the dumbbells up without swinging the body.", "Lower slowly to full extension."],
    cues: ["Elbows by your sides", "No swinging"],
    alternatives: ["hammer_curl", "towel_curl"],
    progressions: ["Slow 3-second lowering", "Pause at the top", "1½-rep curls", "Add a 3rd set"],
  }),
  ex({
    id: "plank", name: "Plank", nameTa: "பிளாங்க்", kind: "strength", measure: "seconds",
    muscles: ["Core", "Shoulders", "Glutes"], equipment: "Bodyweight, mat",
    steps: ["Forearms under shoulders, body straight from head to heels.", "Squeeze glutes, brace stomach and breathe steadily.", "Stop when your hips start to sag."],
    cues: ["Straight line", "Breathe"],
    alternatives: ["knee_plank", "dead_bug"],
    progressions: ["Longer holds (up to 60 s)", "Plank shoulder taps", "Side plank", "Plank with feet elevated"],
  }),
  /* ---- Alternatives ---- */
  ex({ id: "box_squat", name: "Box / chair squat", kind: "strength", measure: "reps", muscles: ["Quadriceps", "Glutes"], equipment: "Chair",
    steps: ["Squat back until you lightly touch a chair, then stand up."], usesDumbbells: false }),
  ex({ id: "split_squat", name: "Split squat", kind: "strength", measure: "reps", perSide: true, muscles: ["Quadriceps", "Glutes"], equipment: "Dumbbells optional",
    steps: ["Stand in a long stride, lower the back knee towards the floor and push up through the front foot."], usesDumbbells: true }),
  ex({ id: "glute_bridge", name: "Glute bridge", kind: "strength", measure: "reps", muscles: ["Glutes", "Hamstrings"], equipment: "Mat; dumbbell on hips optional",
    steps: ["Lie on your back, knees bent.", "Push through heels to lift hips until body is straight from shoulders to knees.", "Lower slowly."], usesDumbbells: true }),
  ex({ id: "single_leg_glute_bridge", name: "Single-leg glute bridge", kind: "strength", measure: "reps", perSide: true, muscles: ["Glutes", "Hamstrings"], equipment: "Mat",
    steps: ["As a glute bridge with one leg extended."] }),
  ex({ id: "incline_pushup", name: "Incline push-up (hands on bed/table)", kind: "strength", measure: "reps", muscles: ["Chest", "Triceps"], equipment: "Sturdy table or bed",
    steps: ["Hands on a sturdy raised surface; perform a push-up with a straight body."] }),
  ex({ id: "knee_pushup", name: "Knee push-up", kind: "strength", measure: "reps", muscles: ["Chest", "Triceps"], equipment: "Mat",
    steps: ["Push-up from the knees, keeping hips in line with the body."] }),
  ex({ id: "db_floor_press", name: "Dumbbell floor press", kind: "strength", measure: "reps", muscles: ["Chest", "Triceps"], equipment: "Two 5 kg dumbbells",
    steps: ["Lie on the floor, press dumbbells up from elbows-on-floor to straight arms."], usesDumbbells: true }),
  ex({ id: "two_arm_row", name: "Bent-over two-arm row", kind: "strength", measure: "reps", muscles: ["Upper back", "Lats"], equipment: "Two 5 kg dumbbells",
    steps: ["Hinge forward with a flat back and row both dumbbells to your hips."], usesDumbbells: true }),
  ex({ id: "towel_row", name: "Door towel row", kind: "strength", measure: "reps", muscles: ["Upper back", "Biceps"], equipment: "Towel and a sturdy closed door",
    steps: ["Loop a towel around a sturdy door handle (door closed), lean back and pull yourself in."] }),
  ex({ id: "seated_press_neutral", name: "Seated neutral-grip press", kind: "strength", measure: "reps", muscles: ["Shoulders", "Triceps"], equipment: "Two 5 kg dumbbells",
    steps: ["Sit with back support, palms facing each other, press up within a pain-free range."], usesDumbbells: true }),
  ex({ id: "pike_pushup", name: "Pike push-up", kind: "strength", measure: "reps", muscles: ["Shoulders", "Triceps"], equipment: "Bodyweight",
    steps: ["Hips high in an inverted V, bend elbows to lower the head towards the floor, press back up."] }),
  ex({ id: "hammer_curl", name: "Hammer curl", kind: "strength", measure: "reps", muscles: ["Biceps", "Brachialis", "Forearms"], equipment: "Two 5 kg dumbbells",
    steps: ["Curl with palms facing each other."], usesDumbbells: true }),
  ex({ id: "towel_curl", name: "Towel isometric curl", kind: "strength", measure: "seconds", muscles: ["Biceps"], equipment: "Towel",
    steps: ["Stand on a towel, hold both ends and pull up hard for the set time."] }),
  ex({ id: "knee_plank", name: "Knee plank", kind: "strength", measure: "seconds", muscles: ["Core"], equipment: "Mat", steps: ["Plank from the knees."] }),
  ex({ id: "dead_bug", name: "Dead bug", kind: "strength", measure: "reps", muscles: ["Core"], equipment: "Mat",
    steps: ["Lie on your back, arms up and knees at 90°. Lower opposite arm and leg slowly, keeping lower back flat."] }),
  /* ---- Warm-up ---- */
  ex({ id: "march", name: "Marching on the spot", kind: "warmup", measure: "minutes", muscles: ["Whole body"], equipment: "None", steps: ["March briskly, swinging arms, for 2 minutes."] }),
  ex({ id: "arm_circles", name: "Arm circles", kind: "warmup", measure: "seconds", muscles: ["Shoulders"], equipment: "None", steps: ["Small to large circles forwards then backwards."] }),
  ex({ id: "bw_squat", name: "Bodyweight squat", kind: "warmup", measure: "reps", muscles: ["Legs"], equipment: "None", steps: ["Easy squats through a comfortable range."] }),
  ex({ id: "hip_hinge", name: "Hip hinge drill", kind: "warmup", measure: "reps", muscles: ["Hamstrings", "Glutes"], equipment: "None", steps: ["Hands on hips, push hips back with a flat back and return."] }),
  ex({ id: "cat_cow", name: "Cat–cow", kind: "warmup", measure: "reps", muscles: ["Spine"], equipment: "Mat", steps: ["On hands and knees, alternate rounding and arching the back slowly."] }),
  /* ---- Cool-down ---- */
  ex({ id: "slow_walk", name: "Easy walk", kind: "cooldown", measure: "minutes", muscles: ["Whole body"], equipment: "None", steps: ["Walk slowly and let breathing settle."] }),
  ex({ id: "quad_stretch", name: "Standing quad stretch", kind: "cooldown", measure: "seconds", perSide: true, muscles: ["Quadriceps"], equipment: "Wall for balance", steps: ["Hold one ankle behind you, knees together, gentle stretch."] }),
  ex({ id: "ham_stretch", name: "Hamstring stretch", kind: "cooldown", measure: "seconds", perSide: true, muscles: ["Hamstrings"], equipment: "None", steps: ["Heel forward, hinge at the hips with a flat back."] }),
  ex({ id: "chest_stretch", name: "Doorway chest stretch", kind: "cooldown", measure: "seconds", muscles: ["Chest", "Shoulders"], equipment: "Doorway", steps: ["Forearm on the door frame, step through gently."] }),
  ex({ id: "child_pose", name: "Child's pose", kind: "cooldown", measure: "seconds", muscles: ["Back", "Hips"], equipment: "Mat", steps: ["Kneel, sit back on heels and reach arms forward. Breathe slowly."] }),
  /* ---- Walking & mobility ---- */
  ex({ id: "brisk_walk", name: "Light walk", kind: "cardio", measure: "minutes", muscles: ["Legs", "Heart"], equipment: "None", steps: ["Walk at a pace where you can still talk comfortably."] }),
  ex({ id: "easy_run", name: "Easy run / jog", nameTa: "மெதுவான ஓட்டம்", kind: "cardio", measure: "minutes", muscles: ["Legs", "Heart", "Lungs"], equipment: "Good shoes",
    steps: ["Walk briskly for 5 minutes to warm up.", "Jog at an easy pace where you can still speak in short sentences.", "If you get out of breath, walk for 1 minute, then jog again.", "Walk slowly for the last 5 minutes."],
    cues: ["Short, light steps", "Relaxed shoulders", "Easy pace, not a race"] }),
  ex({ id: "mobility_flow", name: "Mobility flow (hips, spine, shoulders)", kind: "mobility", measure: "minutes", muscles: ["Hips", "Spine", "Shoulders"], equipment: "Mat",
    steps: ["Cat–cow ×8", "World's greatest stretch ×4 per side", "Hip circles ×10 per side", "Thoracic rotations ×8 per side", "Deep squat hold 30 s (use support)"] }),
];

const p = (exerciseId: string, sets: number, min: number, max: number, restSec: number, beginnerSets = Math.max(1, sets - 1)): PlannedExercise =>
  ({ exerciseId, sets, beginnerSets, min, max, restSec });

const WARMUP = [p("march", 1, 2, 2, 0, 1), p("arm_circles", 1, 30, 30, 0, 1), p("bw_squat", 1, 10, 10, 0, 1), p("hip_hinge", 1, 10, 10, 0, 1), p("cat_cow", 1, 8, 8, 0, 1)];
const COOLDOWN = [p("slow_walk", 1, 2, 2, 0, 1), p("quad_stretch", 1, 30, 30, 0, 1), p("ham_stretch", 1, 30, 30, 0, 1), p("chest_stretch", 1, 30, 30, 0, 1), p("child_pose", 1, 45, 45, 0, 1)];
const FULL_BODY = [
  p("db_squat", 3, 12, 15, 90),
  p("pushup", 3, 8, 15, 90),
  p("db_row", 3, 12, 15, 60),
  p("db_rdl", 3, 12, 15, 90),
  p("db_press", 2, 10, 12, 60, 1),
  p("db_curl", 2, 12, 15, 60, 1),
  p("plank", 3, 20, 45, 60, 2),
];

/** Built-in easy run day (used when you choose "Run" for a day). Short and easy so it doesn't eat into weight gain. */
export function runDay(weekday: number): WorkoutPlanDay {
  return { weekday, type: "run", title: "Easy run", warmup: [], main: [p("easy_run", 1, 15, 20, 0, 1), p("mobility_flow", 1, 5, 10, 0, 1)], cooldown: [] };
}

export function restDay(weekday: number): WorkoutPlanDay {
  return { weekday, type: "rest", title: "Rest day", warmup: [], main: [], cooldown: [] };
}

export function buildWorkoutPlan(): WorkoutPlanDay[] {
  const strength = (weekday: number): WorkoutPlanDay => ({ weekday, type: "strength", title: "Full-body strength", warmup: WARMUP, main: FULL_BODY, cooldown: COOLDOWN });
  const walk = (weekday: number): WorkoutPlanDay => ({
    weekday, type: "walk_mobility", title: "Light walking & mobility", warmup: [],
    main: [p("brisk_walk", 1, 20, 30, 0, 1), p("mobility_flow", 1, 10, 10, 0, 1)], cooldown: [],
  });
  return [
    strength(1),
    walk(2),
    strength(3),
    walk(4),
    strength(5),
    { weekday: 6, type: "active_recovery", title: "Active recovery", warmup: [], main: [p("brisk_walk", 1, 15, 20, 0, 1), p("mobility_flow", 1, 10, 15, 0, 1)], cooldown: [] },
    restDay(0),
  ];
}
