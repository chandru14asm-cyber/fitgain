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
  /* ---- FitGain 2.0 additions (appended; used by the workout personalization engine) ---- */
  // Bodyweight
  ex({ id: "reverse_lunge", name: "Reverse lunge", kind: "strength", measure: "reps", perSide: true, muscles: ["Quadriceps", "Glutes"], equipment: "Bodyweight",
    steps: ["Stand tall, step one foot back and lower until both knees bend to about 90°.", "Keep your front heel down and torso upright.", "Push through the front foot to stand, then switch sides."],
    cues: ["Front knee over the ankle", "Light touch with a wall or chair if balance is shaky"], alternatives: ["split_squat", "box_squat"] }),
  ex({ id: "step_up", name: "Step-up", kind: "strength", measure: "reps", perSide: true, muscles: ["Quadriceps", "Glutes"], equipment: "A sturdy step or low chair",
    steps: ["Place one foot fully on a sturdy step about knee height or lower.", "Press through that foot to stand tall, then lower slowly.", "Finish the reps, then switch legs."], cues: ["Use the leading leg, not a push-off", "Control the way down"] }),
  ex({ id: "bird_dog", name: "Bird dog", kind: "strength", measure: "reps", perSide: true, muscles: ["Core", "Lower back", "Glutes"], equipment: "Mat",
    steps: ["On hands and knees, keep your back flat.", "Reach one arm forward and the opposite leg back until level with your body.", "Pause briefly, return, and switch sides."], cues: ["Hips stay level", "Move slowly"] }),
  ex({ id: "side_plank", name: "Side plank", kind: "strength", measure: "seconds", perSide: true, muscles: ["Obliques", "Core", "Shoulders"], equipment: "Mat",
    steps: ["Lie on your side, elbow under the shoulder, knees bent or legs straight.", "Lift your hips so your body forms a line.", "Hold, breathing steadily, then switch sides."], alternatives: ["knee_plank"] }),
  ex({ id: "calf_raise", name: "Calf raise", kind: "strength", measure: "reps", muscles: ["Calves"], equipment: "Bodyweight, a wall for balance",
    steps: ["Stand with feet hip-width, one hand on a wall.", "Rise onto the balls of your feet, pause, then lower slowly."] }),
  // Dumbbell (+ bench)
  ex({ id: "db_lunge", name: "Dumbbell reverse lunge", kind: "strength", measure: "reps", perSide: true, muscles: ["Quadriceps", "Glutes"], equipment: "Two dumbbells", usesDumbbells: true,
    steps: ["Hold a dumbbell in each hand at your sides.", "Step one foot back and lower until both knees bend to about 90°.", "Push through the front foot to stand, then switch sides."], alternatives: ["reverse_lunge"] }),
  ex({ id: "db_lateral_raise", name: "Dumbbell lateral raise", kind: "strength", measure: "reps", muscles: ["Side shoulders"], equipment: "Two dumbbells", usesDumbbells: true,
    steps: ["Stand holding light dumbbells at your sides, a soft bend in the elbows.", "Raise your arms out to shoulder height, then lower slowly.", "Use a light weight and avoid swinging."] }),
  ex({ id: "db_bench_press", name: "Dumbbell bench press", kind: "strength", measure: "reps", muscles: ["Chest", "Triceps", "Front shoulders"], equipment: "Two dumbbells and a bench", usesDumbbells: true,
    steps: ["Lie on a bench with a dumbbell in each hand at chest level.", "Press up until arms are straight, then lower under control to a comfortable stretch."], alternatives: ["db_floor_press", "pushup"] }),
  // Kettlebell
  ex({ id: "kb_goblet_squat", name: "Kettlebell goblet squat", kind: "strength", measure: "reps", muscles: ["Quadriceps", "Glutes", "Core"], equipment: "Kettlebell",
    steps: ["Hold a kettlebell at your chest with both hands.", "Sit down between your knees keeping your chest up.", "Drive through your feet to stand."], alternatives: ["db_squat", "box_squat"] }),
  ex({ id: "kb_swing", name: "Kettlebell swing", kind: "strength", measure: "reps", muscles: ["Glutes", "Hamstrings", "Core"], equipment: "Kettlebell",
    steps: ["Hinge at the hips with a flat back, kettlebell between your legs.", "Snap your hips forward so the kettlebell floats to chest height; arms just guide it.", "Let it fall back and hinge again. Learn the hip hinge first."], cues: ["Power from the hips, not the arms"], alternatives: ["db_rdl", "glute_bridge"] }),
  // Resistance band
  ex({ id: "band_row", name: "Resistance band row", kind: "strength", measure: "reps", muscles: ["Upper back", "Lats", "Biceps"], equipment: "Resistance band",
    steps: ["Anchor the band at chest height or sit with it around your feet.", "Pull the handles to your ribs, squeezing your shoulder blades.", "Return slowly."], alternatives: ["towel_row", "two_arm_row"] }),
  ex({ id: "band_chest_press", name: "Resistance band chest press", kind: "strength", measure: "reps", muscles: ["Chest", "Triceps"], equipment: "Resistance band",
    steps: ["Anchor the band behind you at chest height, handles at chest level.", "Press forward until arms are straight, then return slowly."], alternatives: ["pushup", "incline_pushup"] }),
  ex({ id: "band_squat", name: "Resistance band squat", kind: "strength", measure: "reps", muscles: ["Quadriceps", "Glutes"], equipment: "Resistance band",
    steps: ["Stand on the band holding the ends at your shoulders.", "Squat down with your chest up, then stand against the band's pull."], alternatives: ["box_squat"] }),
  ex({ id: "band_pull_apart", name: "Band pull-apart", kind: "strength", measure: "reps", muscles: ["Rear shoulders", "Upper back"], equipment: "Resistance band",
    steps: ["Hold the band at chest height with straight arms.", "Pull it apart by moving your hands out to the sides, squeezing your shoulder blades.", "Return slowly."] }),
  ex({ id: "band_shoulder_press", name: "Resistance band shoulder press", kind: "strength", measure: "reps", muscles: ["Shoulders", "Triceps"], equipment: "Resistance band",
    steps: ["Stand on the band, hands at shoulder height.", "Press overhead without arching your back, then lower slowly."], alternatives: ["seated_press_neutral"] }),
  // Pull-up bar
  ex({ id: "pullup", name: "Pull-up or chin-up", kind: "strength", measure: "reps", muscles: ["Lats", "Biceps", "Upper back"], equipment: "Pull-up bar",
    steps: ["Hang from the bar, shoulders pulled down.", "Pull until your chin passes the bar, then lower under control to straight arms."], alternatives: ["negative_pullup", "db_row"] }),
  ex({ id: "negative_pullup", name: "Slow lowering pull-up", kind: "strength", measure: "reps", muscles: ["Lats", "Biceps"], equipment: "Pull-up bar and a chair to start from the top",
    steps: ["Step up so your chin is above the bar.", "Lower yourself over about 4 seconds to straight arms.", "Step back up and repeat."] }),
  // Barbell and bench
  ex({ id: "bb_back_squat", name: "Barbell back squat", kind: "strength", measure: "reps", muscles: ["Quadriceps", "Glutes", "Core"], equipment: "Barbell and squat rack",
    steps: ["Set the bar on the rack at upper-chest height and unrack it across your upper back.", "Brace, sit down and back until thighs are about parallel.", "Drive up through the whole foot. Use safety arms or a spotter."], cues: ["Start light and learn the pattern", "Spotter or safety arms"], alternatives: ["db_squat", "leg_press"] }),
  ex({ id: "bb_bench_press", name: "Barbell bench press", kind: "strength", measure: "reps", muscles: ["Chest", "Triceps", "Front shoulders"], equipment: "Barbell and bench",
    steps: ["Lie on the bench, eyes under the bar, feet flat.", "Lower the bar to your mid chest under control.", "Press back up. Use a spotter or safety arms."], alternatives: ["db_bench_press", "pushup"] }),
  ex({ id: "bb_rdl", name: "Barbell Romanian deadlift", kind: "strength", measure: "reps", muscles: ["Hamstrings", "Glutes", "Lower back"], equipment: "Barbell",
    steps: ["Hold the bar at hip height, soft knees.", "Push hips back, sliding the bar down your legs with a flat back.", "Stop at a strong hamstring stretch, then drive hips forward."], alternatives: ["db_rdl"] }),
  ex({ id: "bb_row", name: "Barbell bent-over row", kind: "strength", measure: "reps", muscles: ["Lats", "Upper back", "Biceps"], equipment: "Barbell",
    steps: ["Hinge forward with a flat back, bar hanging at arm's length.", "Row the bar to your lower ribs, then lower under control."], alternatives: ["two_arm_row"] }),
  ex({ id: "bb_overhead_press", name: "Barbell overhead press", kind: "strength", measure: "reps", muscles: ["Shoulders", "Triceps", "Core"], equipment: "Barbell",
    steps: ["Hold the bar at your collarbone, feet hip-width, glutes tight.", "Press straight up, moving your head through at the top.", "Lower to the collarbone."], alternatives: ["seated_press_neutral", "db_press"] }),
  // Gym machines
  ex({ id: "leg_press", name: "Leg press (machine)", kind: "strength", measure: "reps", muscles: ["Quadriceps", "Glutes"], equipment: "Gym leg press machine",
    steps: ["Sit with your back flat on the pad and feet shoulder-width on the platform.", "Lower until knees are about 90°, without your hips lifting.", "Press up without locking your knees."], alternatives: ["db_squat", "box_squat"] }),
  ex({ id: "lat_pulldown", name: "Lat pulldown (machine)", kind: "strength", measure: "reps", muscles: ["Lats", "Biceps"], equipment: "Gym lat pulldown machine",
    steps: ["Grip the bar slightly wider than shoulders and sit with thighs secured.", "Pull the bar to your upper chest, elbows down and back.", "Return slowly to straight arms."], alternatives: ["pullup", "band_row"] }),
  ex({ id: "seated_cable_row", name: "Seated cable row (machine)", kind: "strength", measure: "reps", muscles: ["Upper back", "Lats", "Biceps"], equipment: "Gym cable row machine",
    steps: ["Sit tall with a slight knee bend and grip the handle.", "Pull to your lower ribs, squeezing your shoulder blades.", "Return slowly without rounding your back."], alternatives: ["db_row", "band_row"] }),
  ex({ id: "machine_chest_press", name: "Chest press (machine)", kind: "strength", measure: "reps", muscles: ["Chest", "Triceps"], equipment: "Gym chest press machine",
    steps: ["Adjust the seat so the handles are at mid-chest.", "Press forward to straight arms, then return slowly."], alternatives: ["pushup", "db_bench_press"] }),
  ex({ id: "machine_shoulder_press", name: "Shoulder press (machine)", kind: "strength", measure: "reps", muscles: ["Shoulders", "Triceps"], equipment: "Gym shoulder press machine",
    steps: ["Adjust the seat so the handles are at shoulder height.", "Press up without arching your back, then lower slowly."], alternatives: ["seated_press_neutral"] }),
  // Cardio
  ex({ id: "interval_walk_jog", name: "Walk-jog intervals", kind: "cardio", measure: "minutes", muscles: ["Legs", "Heart", "Lungs"], equipment: "Good shoes",
    steps: ["Walk briskly for 5 minutes to warm up.", "Alternate 1 minute of easy jogging with 2 minutes of walking.", "Finish with 5 minutes of easy walking."], cues: ["You should be able to speak in short sentences", "Stop if you feel unwell"] }),
  ex({ id: "low_impact_cardio", name: "Low-impact indoor cardio", kind: "cardio", measure: "minutes", muscles: ["Legs", "Heart"], equipment: "None",
    steps: ["Alternate step-touches, marching with knee lifts and gentle side steps.", "Keep the pace where you can still talk comfortably."] }),
  ex({ id: "stationary_bike", name: "Stationary bike", kind: "cardio", measure: "minutes", muscles: ["Legs", "Heart"], equipment: "Gym stationary bike",
    steps: ["Set the seat so your knee has a slight bend at the bottom.", "Pedal at an easy to moderate effort where you can still talk."] }),
  // Flexibility
  ex({ id: "flex_flow", name: "Full-body stretch routine", kind: "mobility", measure: "minutes", muscles: ["Whole body"], equipment: "Mat",
    steps: ["Hamstring stretch 30 s per side", "Hip flexor stretch (half-kneeling) 30 s per side", "Figure-four glute stretch lying down 30 s per side", "Chest and shoulder stretch 30 s", "Child's pose 45 s", "Move gently; stretch to mild tension, never pain."] }),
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
