import type { EquipmentType } from "../types";
import type { PoseName, Prop } from "./poses";
import { EXTRA, NEW_ENTRIES } from "./content";

export const LIB_CATEGORIES = ["bodyweight", "dumbbell", "barbell", "machine", "band", "kettlebell", "cardio", "mobility", "warmup", "cooldown", "stretching"] as const;
export type LibCategory = (typeof LIB_CATEGORIES)[number];
export const CATEGORY_LABEL: Record<LibCategory, string> = {
  dumbbell: "Dumbbell", bodyweight: "Bodyweight", band: "Resistance band", mobility: "Mobility",
  warmup: "Warm-up", cooldown: "Cool-down", stretching: "Stretching",
  barbell: "Barbell", machine: "Gym machine", kettlebell: "Kettlebell", cardio: "Cardio",
};
export const LOCATIONS_LIB = ["home", "gym", "outdoors"] as const;
export type LibLocation = (typeof LOCATIONS_LIB)[number];
export const OBJECTIVES = ["strength", "muscle", "endurance", "mobility", "fat_loss_support", "general_fitness"] as const;
export type LibObjective = (typeof OBJECTIVES)[number];
export type Difficulty = "beginner" | "intermediate" | "advanced";

export interface LibExercise {
  id: string;
  name: string;
  category: LibCategory;
  primary: string[];
  secondary: string[];
  /** Needed equipment. Empty = bodyweight only. */
  equipment: EquipmentType[];
  difficulty: Difficulty;
  steps: string[];
  mistakes: string[];
  beginnerAlt: string;
  advancedVar: string;
  safety: string;
  /** Start and end position of the diagram */
  poses: [PoseName, PoseName];
  prop: Prop;
  /** Same exercise in the workout plan (so history and progression link up) */
  planId?: string;
  /** Hold / time-based rather than reps */
  timed?: boolean;
  /* ---- visual trainer fields (optional; defaults in src/core/library/meta.ts) ---- */
  nameTa?: string;
  /** e.g. "2 s down, 1 s pause, 1 s up" */
  tempo?: string;
  breathing?: string;
  /** what correct form looks like (posture, range, control) */
  correctForm?: string[];
  /** a pose pair showing the most common mistake, for the mistake animation */
  mistakePoses?: [PoseName, PoseName];
  mistakeLabel?: string;
  locations?: LibLocation[];
  objectives?: LibObjective[];
  /** one short spoken cue in Tamil (English cues come from steps) */
  cueTa?: string;
  /** workout-plan exercise ids this library entry demonstrates besides planId */
  alsoFor?: string[];
}

type In = Omit<LibExercise, "secondary" | "equipment" | "prop" | "difficulty"> & Partial<Pick<LibExercise, "secondary" | "equipment" | "prop" | "difficulty">>;
const x = (e: In): LibExercise => ({ secondary: [], equipment: [], prop: "none", difficulty: "beginner", ...e });

const GENERAL = "Stop if you feel sharp, pinching or joint pain, dizziness or chest discomfort. Muscle effort is normal; pain is not. If you have an injury or a medical condition, check with a doctor or physiotherapist first.";
const STRETCH = "Ease in until you feel a gentle pull, never pain. Breathe normally and don't bounce. Stop if you feel tingling or sharp pain.";

const BASE: LibExercise[] = [
  /* ---------------- Dumbbell ---------------- */
  x({ id: "lib_goblet_squat", planId: "db_squat", name: "Dumbbell goblet squat", category: "dumbbell", primary: ["Quadriceps", "Glutes"], secondary: ["Core", "Adductors"], equipment: ["dumbbell"], prop: "dumbbell", poses: ["stand", "squat"],
    steps: ["Hold one 5 kg dumbbell against your chest with both hands.", "Stand with feet shoulder-width apart, toes slightly out.", "Push hips back and bend knees, lowering until thighs are about parallel.", "Drive through the whole foot to stand up."],
    mistakes: ["Knees collapsing inward", "Heels lifting off the floor", "Rounding the lower back at the bottom"], beginnerAlt: "Chair squat: sit down to a chair and stand up, without weight.", advancedVar: "Slow 3-second lowering with a 2-second pause at the bottom.", safety: GENERAL + " Keep the back flat; reduce depth if your knees hurt." }),
  x({ id: "lib_db_row", planId: "db_row", name: "One-arm dumbbell row", category: "dumbbell", primary: ["Lats", "Upper back"], secondary: ["Biceps", "Rear shoulders"], equipment: ["dumbbell"], prop: "dumbbell", poses: ["hinge", "hinge_row"],
    steps: ["Support one hand and knee on a sturdy chair or bed, back flat.", "Let the dumbbell hang under your shoulder.", "Pull it towards your hip, leading with the elbow.", "Lower slowly to a full stretch. Finish all reps, then switch sides."],
    mistakes: ["Twisting the torso to swing the weight", "Shrugging the shoulder to the ear", "Cutting the lowering phase short"], beginnerAlt: "Door towel row, using body weight only.", advancedVar: "Pause 2 seconds at the top, or add a fourth set.", safety: GENERAL + " Keep your neck in line with your spine." }),
  x({ id: "lib_db_rdl", planId: "db_rdl", name: "Dumbbell Romanian deadlift", category: "dumbbell", primary: ["Hamstrings", "Glutes"], secondary: ["Lower back", "Core"], equipment: ["dumbbell"], prop: "dumbbell", difficulty: "intermediate", poses: ["stand", "hinge"],
    steps: ["Stand tall, dumbbells in front of your thighs, knees soft.", "Push hips back, sliding the dumbbells down your legs.", "Stop at a strong hamstring stretch, usually mid-shin, with a flat back.", "Squeeze glutes and drive hips forward to stand."],
    mistakes: ["Rounding the back", "Squatting instead of hinging", "Letting the weights drift away from the legs"], beginnerAlt: "Hip hinge drill with no weight, hands on hips.", advancedVar: "Single-leg Romanian deadlift holding support if needed.", safety: GENERAL + " Stop at the point your back would start to round." }),
  x({ id: "lib_db_press", planId: "db_press", name: "Dumbbell shoulder press", category: "dumbbell", primary: ["Shoulders"], secondary: ["Triceps", "Upper chest", "Core"], equipment: ["dumbbell"], prop: "dumbbell", poses: ["press_bottom", "press_top"],
    steps: ["Stand or sit tall with a dumbbell at each shoulder.", "Brace your stomach and press the weights overhead until arms are straight.", "Lower under control back to shoulder height."],
    mistakes: ["Arching the lower back", "Flaring the elbows far behind the body", "Shrugging at the top"], beginnerAlt: "Seated neutral-grip press, palms facing each other.", advancedVar: "Slow 3-second lowering.", safety: GENERAL + " Do not press if you feel pinching at the top of the shoulder." }),
  x({ id: "lib_db_curl", planId: "db_curl", name: "Dumbbell biceps curl", category: "dumbbell", primary: ["Biceps"], secondary: ["Forearms"], equipment: ["dumbbell"], prop: "dumbbell", poses: ["curl_down", "curl_up"],
    steps: ["Stand with a dumbbell in each hand, elbows by your sides.", "Curl the weights up without moving the elbows forward.", "Squeeze at the top, then lower slowly to straight arms."],
    mistakes: ["Swinging the body", "Elbows drifting forward", "Dropping the weight quickly"], beginnerAlt: "Towel isometric curl.", advancedVar: "3-second lowering, or one arm at a time.", safety: GENERAL }),
  x({ id: "lib_hammer_curl", planId: "hammer_curl", name: "Hammer curl", category: "dumbbell", primary: ["Biceps", "Forearms"], equipment: ["dumbbell"], prop: "dumbbell", poses: ["curl_down", "curl_up"],
    steps: ["Hold dumbbells with palms facing each other.", "Curl up keeping the thumbs pointing to the ceiling.", "Lower slowly."],
    mistakes: ["Swinging", "Wrist bending"], beginnerAlt: "Single-arm hammer curl with a lighter load.", advancedVar: "Pause 2 seconds halfway up.", safety: GENERAL }),
  x({ id: "lib_db_floor_press", planId: "db_floor_press", name: "Dumbbell floor press", category: "dumbbell", primary: ["Chest", "Triceps"], secondary: ["Front shoulders"], equipment: ["dumbbell"], prop: "dumbbell", poses: ["floor_press_down", "floor_press_up"],
    steps: ["Lie on your back, knees bent, a dumbbell in each hand.", "Lower until the upper arms touch the floor.", "Press up until arms are straight."],
    mistakes: ["Bouncing the elbows off the floor", "Flaring elbows to 90 degrees"], beginnerAlt: "Push-up from the knees.", advancedVar: "Pause 1 second with elbows on the floor.", safety: GENERAL }),
  x({ id: "lib_db_lunge", name: "Dumbbell reverse lunge", category: "dumbbell", primary: ["Quadriceps", "Glutes"], secondary: ["Hamstrings", "Core"], equipment: ["dumbbell"], prop: "dumbbell", difficulty: "intermediate", poses: ["stand", "lunge"],
    steps: ["Stand holding a dumbbell in each hand.", "Step one foot back and lower until both knees are about 90 degrees.", "Push through the front foot to return. Alternate legs."],
    mistakes: ["Front knee pushed far past the toes", "Leaning forward", "Short wobbly steps"], beginnerAlt: "Bodyweight split squat holding a wall.", advancedVar: "Slow 3-second lowering, or a rear-foot-elevated split squat.", safety: GENERAL + " Hold a wall if you feel unsteady." }),
  x({ id: "lib_lateral_raise", name: "Dumbbell lateral raise", category: "dumbbell", primary: ["Side shoulders"], secondary: ["Upper traps"], equipment: ["dumbbell"], prop: "dumbbell", poses: ["raise_down", "raise_up"],
    steps: ["Stand with a dumbbell in each hand, slight bend in the elbows.", "Raise your arms out to the sides to shoulder height.", "Lower slowly. Use light weights; the shoulders are small."],
    mistakes: ["Swinging with the back", "Lifting above shoulder height", "Shrugging"], beginnerAlt: "Raise with no weight, 15 slow reps.", advancedVar: "3-second lowering.", safety: GENERAL + " The diagram is a side view; raise the arms out to the sides in real life." }),

  /* ---------------- Bodyweight ---------------- */
  x({ id: "lib_pushup", planId: "pushup", name: "Push-up", category: "bodyweight", primary: ["Chest", "Triceps"], secondary: ["Front shoulders", "Core"], difficulty: "intermediate", poses: ["pushup_up", "pushup_down"],
    steps: ["Hands slightly wider than shoulders, body in one straight line.", "Lower the chest to just above the floor, elbows about 45 degrees from the body.", "Press back up to straight arms."],
    mistakes: ["Sagging hips", "Flaring elbows to 90 degrees", "Half range of motion"], beginnerAlt: "Incline push-up (hands on a table or bed) or knee push-up.", advancedVar: "Feet-elevated push-up, or a 3-second lowering.", safety: GENERAL + " Keep wrists comfortable; use fists or handles if they hurt." }),
  x({ id: "lib_incline_pushup", planId: "incline_pushup", name: "Incline push-up", category: "bodyweight", primary: ["Chest", "Triceps"], secondary: ["Core"], poses: ["incline_up", "incline_down"],
    steps: ["Place hands on a sturdy table or bed edge, body straight.", "Lower your chest to the edge.", "Press back up."],
    mistakes: ["Hips sagging or piking", "Unstable surface"], beginnerAlt: "Wall push-up.", advancedVar: "Lower the surface height gradually until you reach the floor.", safety: GENERAL + " Make sure the surface cannot slide." }),
  x({ id: "lib_bw_squat", planId: "bw_squat", name: "Bodyweight squat", category: "bodyweight", primary: ["Quadriceps", "Glutes"], secondary: ["Core"], poses: ["stand", "squat"],
    steps: ["Feet shoulder-width apart, arms forward for balance.", "Sit hips back and down to parallel.", "Stand by pushing through the whole foot."],
    mistakes: ["Knees caving in", "Heels lifting"], beginnerAlt: "Sit to a chair and stand.", advancedVar: "Pause squat, or hold a dumbbell at the chest.", safety: GENERAL }),
  x({ id: "lib_split_squat", planId: "split_squat", name: "Split squat", category: "bodyweight", primary: ["Quadriceps", "Glutes"], secondary: ["Adductors", "Core"], difficulty: "intermediate", poses: ["stand", "lunge"],
    steps: ["Take a long step forward and stay there.", "Lower the back knee towards the floor.", "Push up through the front foot. Finish reps, then switch."],
    mistakes: ["Step too short", "Torso leaning forward"], beginnerAlt: "Hold a wall or chair for balance.", advancedVar: "Rear foot elevated on a chair; add dumbbells.", safety: GENERAL }),
  x({ id: "lib_glute_bridge", planId: "glute_bridge", name: "Glute bridge", category: "bodyweight", primary: ["Glutes"], secondary: ["Hamstrings", "Core"], poses: ["lie", "bridge"],
    steps: ["Lie on your back, knees bent, feet flat.", "Push through your heels and lift hips until shoulders, hips and knees are in a line.", "Squeeze glutes for a second, then lower."],
    mistakes: ["Arching the lower back at the top", "Pushing through the toes"], beginnerAlt: "Smaller range, with a pause.", advancedVar: "Single-leg glute bridge.", safety: GENERAL }),
  x({ id: "lib_plank", planId: "plank", name: "Plank", category: "bodyweight", primary: ["Core"], secondary: ["Shoulders", "Glutes"], timed: true, poses: ["plank", "plank"],
    steps: ["Forearms on the floor, elbows under shoulders.", "Body in a straight line from head to heels.", "Hold, breathing normally."],
    mistakes: ["Sagging hips", "Hips piked high", "Holding the breath"], beginnerAlt: "Knee plank.", advancedVar: "Longer holds or lifting one foot at a time.", safety: GENERAL }),
  x({ id: "lib_dead_bug", planId: "dead_bug", name: "Dead bug", category: "bodyweight", primary: ["Core"], secondary: ["Hip flexors"], poses: ["deadbug_a", "deadbug_b"],
    steps: ["Lie on your back, arms up, knees bent to 90 degrees over hips.", "Lower the opposite arm and leg towards the floor while the lower back stays flat.", "Return and switch sides."],
    mistakes: ["Back arching off the floor", "Moving too fast"], beginnerAlt: "Move the legs only.", advancedVar: "Hold a light dumbbell in the hands.", safety: GENERAL }),
  x({ id: "lib_bird_dog", name: "Bird dog", category: "bodyweight", primary: ["Core", "Glutes"], secondary: ["Lower back", "Shoulders"], poses: ["quadruped", "birddog"],
    steps: ["Start on hands and knees, spine neutral.", "Reach one arm forward and the opposite leg back, level with your back.", "Pause, then return and switch."],
    mistakes: ["Rotating the hips", "Arching the lower back"], beginnerAlt: "Lift just an arm or just a leg.", advancedVar: "Pause 3 seconds, or bring elbow and knee together under the body.", safety: GENERAL }),

  /* ---------------- Resistance band ---------------- */
  x({ id: "lib_band_row", name: "Band seated row", category: "band", primary: ["Upper back", "Lats"], secondary: ["Biceps"], equipment: ["band"], prop: "band", poses: ["reach_fwd", "pull_back"],
    steps: ["Anchor the band to a sturdy door handle or post at chest height.", "Hold the ends, arms straight, and step back for tension.", "Pull elbows back, squeezing shoulder blades together.", "Return slowly."],
    mistakes: ["Anchor that can slip", "Shrugging", "Leaning back to pull"], beginnerAlt: "Lighter band or a step closer to the anchor.", advancedVar: "Hold 2 seconds at the squeeze.", safety: GENERAL + " Check the band for nicks or tears before every use and secure the anchor." }),
  x({ id: "lib_band_pullapart", name: "Band pull-apart", category: "band", primary: ["Rear shoulders", "Upper back"], equipment: ["band"], prop: "band", poses: ["reach_fwd", "pull_back"],
    steps: ["Hold a band in front of you at shoulder height, arms straight.", "Pull the band apart until it touches the chest.", "Return slowly."],
    mistakes: ["Arching the back", "Shrugging"], beginnerAlt: "Lighter band.", advancedVar: "Slow 3-second return.", safety: GENERAL + " Check the band for damage before use." }),
  x({ id: "lib_band_curl", name: "Band biceps curl", category: "band", primary: ["Biceps"], equipment: ["band"], prop: "band", poses: ["curl_down", "curl_up"],
    steps: ["Stand on the middle of the band holding the ends.", "Curl up, keeping elbows still.", "Lower slowly."],
    mistakes: ["Swinging", "Band slipping under the foot"], beginnerAlt: "Lighter band.", advancedVar: "Slow lowering.", safety: GENERAL + " Check the band for damage before use." }),
  x({ id: "lib_band_press", name: "Band overhead press", category: "band", primary: ["Shoulders", "Triceps"], equipment: ["band"], prop: "band", poses: ["press_bottom", "press_top"],
    steps: ["Stand on the band with the ends at shoulder height.", "Press overhead until arms are straight.", "Lower under control."],
    mistakes: ["Arching back", "Band slipping from the foot"], beginnerAlt: "Lighter band, seated.", advancedVar: "Thicker band or a slower lowering.", safety: GENERAL + " Check the band for damage before use." }),
  x({ id: "lib_band_goodmorning", name: "Band good morning", category: "band", primary: ["Hamstrings", "Glutes"], secondary: ["Lower back"], equipment: ["band"], difficulty: "intermediate", prop: "band", poses: ["stand", "hinge"],
    steps: ["Stand on the band, loop it over the back of your shoulders.", "Hinge at the hips with a flat back.", "Stand tall by driving hips forward."],
    mistakes: ["Rounding the back", "Knees too bent"], beginnerAlt: "Hip hinge drill without a band.", advancedVar: "Thicker band.", safety: GENERAL + " Check the band for damage before use." }),

  /* ---------------- Mobility ---------------- */
  x({ id: "lib_cat_cow", planId: "cat_cow", name: "Cat–cow", category: "mobility", primary: ["Spine"], secondary: ["Core", "Shoulders"], poses: ["cat", "cow"],
    steps: ["On hands and knees, hands under shoulders.", "Round the back and tuck the chin (cat).", "Then lift chest and tailbone, dipping the belly (cow).", "Move slowly with your breath."],
    mistakes: ["Forcing the end ranges", "Moving too fast"], beginnerAlt: "Smaller range.", advancedVar: "Add a slow 3-second hold at each end.", safety: GENERAL }),
  x({ id: "lib_open_book", name: "Thoracic open book", category: "mobility", primary: ["Upper back"], secondary: ["Chest", "Shoulders"], poses: ["open_book_a", "open_book_b"],
    steps: ["Lie on your side, knees bent, arms stretched in front.", "Open the top arm up and back, following it with your eyes.", "Return and repeat, then switch sides."],
    mistakes: ["Letting the knees fall apart", "Forcing the stretch"], beginnerAlt: "Smaller range.", advancedVar: "Pause 3 seconds at the end.", safety: GENERAL }),
  x({ id: "lib_hip_circles", name: "Standing hip circles", category: "mobility", primary: ["Hips"], secondary: ["Core"], poses: ["swing_fwd", "swing_back"],
    steps: ["Stand holding a wall for balance.", "Lift one knee and draw slow circles with it.", "Reverse direction, then switch legs."],
    mistakes: ["Leaning the torso", "Moving too fast"], beginnerAlt: "Smaller circles.", advancedVar: "Without holding the wall.", safety: GENERAL }),
  x({ id: "lib_ankle_rock", name: "Ankle rocks", category: "mobility", primary: ["Ankles", "Calves"], poses: ["rotate_ankle", "lunge"],
    steps: ["Half-kneel or stand in a split stance.", "Keep the front heel down and glide the knee forward over the toes.", "Return and repeat."],
    mistakes: ["Heel lifting", "Knee caving inward"], beginnerAlt: "Hold a wall.", advancedVar: "Longer holds at the end.", safety: GENERAL }),

  /* ---------------- Warm-up ---------------- */
  x({ id: "lib_arm_circles", planId: "arm_circles", name: "Arm circles", category: "warmup", primary: ["Shoulders"], poses: ["raise_up", "arms_circle"],
    steps: ["Stand tall, arms out to the sides.", "Draw small circles, gradually bigger.", "Reverse direction."], mistakes: ["Shrugging", "Jerky movement"], beginnerAlt: "Smaller circles.", advancedVar: "Light dumbbells.", safety: GENERAL }),
  x({ id: "lib_march", planId: "march", name: "Marching on the spot", category: "warmup", primary: ["Hip flexors", "Calves"], secondary: ["Core"], poses: ["stand", "march_a"],
    steps: ["Stand tall, lift knees to a comfortable height.", "Swing arms naturally.", "Build the pace slowly for 1–2 minutes."], mistakes: ["Slouching", "Slamming feet"], beginnerAlt: "Lower knee height.", advancedVar: "Higher knees and faster pace.", safety: GENERAL }),
  x({ id: "lib_leg_swings", name: "Leg swings", category: "warmup", primary: ["Hips", "Hamstrings"], poses: ["swing_back", "swing_fwd"],
    steps: ["Hold a wall for balance.", "Swing one leg forward and back in a controlled arc.", "Keep your torso tall; switch legs."], mistakes: ["Swinging too high too soon", "Leaning"], beginnerAlt: "Small swings.", advancedVar: "Side-to-side swings.", safety: GENERAL }),

  /* ---------------- Cool-down ---------------- */
  x({ id: "lib_breathing", name: "Lying belly breathing", category: "cooldown", primary: ["Diaphragm"], timed: true, poses: ["lie", "breathe_in"],
    steps: ["Lie on your back, knees bent, one hand on the belly.", "Breathe in through the nose for 4 seconds so the belly rises.", "Breathe out slowly for 6 seconds.", "Continue for 1–2 minutes."], mistakes: ["Lifting the chest only", "Straining the breath"], beginnerAlt: "Breathe in for 3, out for 4.", advancedVar: "Longer exhale of 8 seconds.", safety: "Breathe comfortably. Stop and rest if you feel dizzy." }),
  x({ id: "lib_slow_walk", planId: "slow_walk", name: "Easy cool-down walk", category: "cooldown", primary: ["Legs"], timed: true, poses: ["walk", "stand"],
    steps: ["Walk slowly for 3–5 minutes.", "Let your breathing and heart rate settle.", "Finish with a few deep breaths."], mistakes: ["Stopping suddenly", "Rushing"], beginnerAlt: "Walk in place.", advancedVar: "Add gentle arm swings.", safety: GENERAL }),

  /* ---------------- Stretching ---------------- */
  x({ id: "lib_quad_stretch", planId: "quad_stretch", name: "Standing quad stretch", category: "stretching", primary: ["Quadriceps"], secondary: ["Hip flexors"], timed: true, poses: ["stand", "quad"],
    steps: ["Hold a wall, bend one knee and hold the ankle behind you.", "Keep knees together, hips forward.", "Hold 20–30 seconds, then switch."], mistakes: ["Arching the back", "Pulling the knee out to the side"], beginnerAlt: "Use a towel around the ankle.", advancedVar: "Squeeze the glute to deepen the stretch.", safety: STRETCH }),
  x({ id: "lib_ham_stretch", planId: "ham_stretch", name: "Hamstring stretch", category: "stretching", primary: ["Hamstrings"], timed: true, poses: ["lie", "swing_fwd"],
    steps: ["Lie on your back, loop a towel around one foot.", "Straighten the leg up until you feel a stretch behind the thigh.", "Hold 20–30 seconds, then switch."], mistakes: ["Locking the knee hard", "Lifting the hips"], beginnerAlt: "Bend the knee slightly.", advancedVar: "Hold longer with slow breathing.", safety: STRETCH }),
  x({ id: "lib_chest_stretch", planId: "chest_stretch", name: "Doorway chest stretch", category: "stretching", primary: ["Chest", "Front shoulders"], timed: true, poses: ["stand", "raise_up"],
    steps: ["Place the forearm on a door frame, elbow at shoulder height.", "Step through gently until you feel a stretch across the chest.", "Hold 20–30 seconds, then switch."], mistakes: ["Arching the back", "Pushing too far"], beginnerAlt: "Lower the elbow.", advancedVar: "Raise the arm higher in small steps.", safety: STRETCH + " Back off if you feel pinching in the front of the shoulder." }),
  x({ id: "lib_child_pose", planId: "child_pose", name: "Child's pose", category: "stretching", primary: ["Lower back", "Lats"], secondary: ["Hips"], timed: true, poses: ["quadruped", "child"],
    steps: ["Kneel, sit back on your heels.", "Walk the hands forward, resting your forehead down.", "Breathe slowly for 30–60 seconds."], mistakes: ["Forcing the hips down", "Holding the breath"], beginnerAlt: "Place a cushion between the heels and hips.", advancedVar: "Walk the hands to one side to stretch the side body.", safety: STRETCH + " Skip if kneeling hurts the knees." }),
  x({ id: "lib_hip_flexor", name: "Half-kneeling hip flexor stretch", category: "stretching", primary: ["Hip flexors"], secondary: ["Quadriceps"], timed: true, poses: ["lunge", "hip_flexor"],
    steps: ["Kneel on one knee (use a cushion), other foot forward.", "Tuck the tailbone and shift forward.", "Hold 20–30 seconds, then switch."], mistakes: ["Arching the lower back", "Leaning forward"], beginnerAlt: "Smaller forward shift.", advancedVar: "Raise the arm on the stretched side.", safety: STRETCH }),
  x({ id: "lib_triceps_stretch", name: "Overhead triceps stretch", category: "stretching", primary: ["Triceps"], secondary: ["Shoulders"], timed: true, poses: ["stand", "triceps_a"],
    steps: ["Raise one arm, bend the elbow so the hand is behind your head.", "Gently press the elbow with the other hand.", "Hold 20–30 seconds, then switch."], mistakes: ["Pulling the neck", "Arching the back"], beginnerAlt: "Hold the elbow lower.", advancedVar: "Lean slightly to the side.", safety: STRETCH }),
];

/** The original entries plus the visual-trainer text (content.ts) and the new entries. */
export const LIBRARY: LibExercise[] = [...BASE.map((e) => ({ ...e, ...EXTRA[e.id] })), ...NEW_ENTRIES];

export const LIB_BY_ID = new Map(LIBRARY.map((e) => [e.id, e]));
