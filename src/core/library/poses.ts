/**
 * Original, simplified stick-figure diagrams (side view, facing right) drawn from the
 * coordinates below. They are our own artwork, so there is no licensing issue and no
 * network is needed. They show the start and end position; they are not photographs
 * or video, and they are a guide to the idea of the movement, not a form-check.
 */
export type Pt = [number, number];
export interface Pose {
  head: Pt; neck: Pt; hip: Pt; elbow: Pt; hand: Pt; knee: Pt; ankle: Pt;
  /** far leg / far arm, drawn lighter */
  knee2?: Pt; ankle2?: Pt; elbow2?: Pt; hand2?: Pt;
  /** optional control point to bend the spine (cat-cow, rounded back) */
  mid?: Pt;
}
export const VIEW = { w: 120, h: 80, ground: 72 } as const;

export const POSES = {
  stand: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [60, 32], hand: [60, 43] },
  squat: { head: [54, 22], neck: [52, 30], hip: [38, 56], knee: [62, 54], ankle: [58, 72], elbow: [62, 40], hand: [70, 36] },
  squat_arms: { head: [54, 22], neck: [52, 30], hip: [38, 56], knee: [62, 54], ankle: [58, 72], elbow: [56, 46], hand: [58, 58] },
  hinge: { head: [78, 32], neck: [70, 34], hip: [46, 42], knee: [50, 58], ankle: [46, 72], elbow: [68, 46], hand: [66, 58] },
  hinge_row: { head: [78, 32], neck: [70, 34], hip: [46, 42], knee: [50, 58], ankle: [46, 72], elbow: [58, 38], hand: [60, 46] },
  pushup_up: { head: [92, 36], neck: [84, 42], hip: [48, 54], knee: [30, 60], ankle: [12, 66], elbow: [84, 55], hand: [84, 68] },
  pushup_down: { head: [92, 58], neck: [84, 62], hip: [48, 64], knee: [30, 66], ankle: [12, 68], elbow: [68, 62], hand: [84, 70] },
  incline_up: { head: [86, 26], neck: [78, 32], hip: [48, 48], knee: [32, 58], ankle: [14, 68], elbow: [84, 40], hand: [90, 48] },
  incline_down: { head: [86, 40], neck: [78, 44], hip: [48, 54], knee: [32, 61], ankle: [14, 68], elbow: [68, 46], hand: [90, 48] },
  plank: { head: [92, 40], neck: [84, 46], hip: [48, 54], knee: [30, 60], ankle: [12, 66], elbow: [84, 64], hand: [96, 66] },
  lie: { head: [10, 64], neck: [20, 64], hip: [50, 64], knee: [64, 46], ankle: [76, 64], elbow: [34, 64], hand: [46, 64] },
  bridge: { head: [10, 64], neck: [20, 64], hip: [50, 48], knee: [66, 44], ankle: [74, 64], elbow: [34, 64], hand: [46, 64] },
  deadbug_a: { head: [10, 64], neck: [20, 64], hip: [50, 64], knee: [66, 48], ankle: [80, 48], elbow: [24, 46], hand: [24, 32], elbow2: [24, 46], hand2: [24, 32] },
  deadbug_b: { head: [10, 64], neck: [20, 64], hip: [50, 64], knee: [66, 48], ankle: [80, 48], elbow: [20, 46], hand: [8, 52], knee2: [76, 62], ankle2: [100, 66] },
  lunge: { head: [58, 18], neck: [56, 26], hip: [56, 48], knee: [78, 52], ankle: [78, 70], elbow: [56, 38], hand: [56, 50], knee2: [38, 64], ankle2: [24, 70] },
  press_bottom: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [66, 34], hand: [66, 22] },
  press_top: { head: [60, 15], neck: [60, 23], hip: [60, 45], knee: [60, 59], ankle: [60, 72], elbow: [62, 12], hand: [62, 2] },
  curl_down: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [60, 33], hand: [60, 46] },
  curl_up: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [60, 33], hand: [70, 24] },
  raise_down: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [62, 32], hand: [62, 44] },
  raise_up: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [74, 22], hand: [86, 22] },
  floor_press_down: { head: [10, 64], neck: [20, 64], hip: [50, 64], knee: [64, 46], ankle: [76, 64], elbow: [24, 68], hand: [24, 56] },
  floor_press_up: { head: [10, 64], neck: [20, 64], hip: [50, 64], knee: [64, 46], ankle: [76, 64], elbow: [24, 52], hand: [24, 40] },
  reach_fwd: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [72, 24], hand: [84, 24] },
  pull_back: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [48, 26], hand: [62, 24] },
  quad: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [60, 32], hand: [60, 43], knee2: [58, 58], ankle2: [40, 50] },
  quadruped: { head: [84, 40], neck: [74, 44], hip: [38, 46], knee: [38, 66], ankle: [22, 68], elbow: [74, 56], hand: [74, 68] },
  cat: { head: [82, 52], neck: [74, 50], hip: [38, 46], knee: [38, 66], ankle: [22, 68], elbow: [74, 60], hand: [74, 68], mid: [56, 34] },
  cow: { head: [84, 34], neck: [74, 42], hip: [38, 44], knee: [38, 66], ankle: [22, 68], elbow: [74, 56], hand: [74, 68], mid: [56, 56] },
  birddog: { head: [86, 36], neck: [76, 42], hip: [38, 46], knee: [38, 66], ankle: [22, 68], elbow: [88, 38], hand: [102, 36], knee2: [24, 48], ankle2: [8, 48] },
  child: { head: [76, 62], neck: [68, 58], hip: [30, 62], knee: [44, 68], ankle: [20, 68], elbow: [86, 62], hand: [100, 68] },
  open_book_a: { head: [70, 52], neck: [62, 54], hip: [34, 60], knee: [52, 54], ankle: [34, 68], elbow: [76, 56], hand: [90, 56] },
  open_book_b: { head: [70, 52], neck: [62, 54], hip: [34, 60], knee: [52, 54], ankle: [34, 68], elbow: [66, 40], hand: [62, 24] },
  arms_circle: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [72, 20], hand: [84, 20] },
  march_a: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [74, 46], ankle: [74, 62], elbow: [56, 34], hand: [64, 28], knee2: [58, 58], ankle2: [58, 72] },
  swing_fwd: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [60, 32], hand: [60, 43], knee2: [76, 48], ankle2: [96, 52] },
  swing_back: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [60, 32], hand: [60, 43], knee2: [50, 58], ankle2: [30, 62] },
  hip_flexor: { head: [58, 18], neck: [56, 26], hip: [50, 52], knee: [72, 54], ankle: [72, 70], elbow: [56, 38], hand: [56, 50], knee2: [34, 66], ankle2: [16, 70] },
  rotate_ankle: { head: [60, 18], neck: [60, 26], hip: [44, 52], knee: [70, 54], ankle: [70, 72], elbow: [66, 38], hand: [72, 44] },
  breathe_in: { head: [10, 64], neck: [20, 64], hip: [50, 64], knee: [64, 46], ankle: [76, 64], elbow: [34, 64], hand: [44, 56] },
  triceps_a: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [62, 8], hand: [52, 18] },
  walk: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [68, 58], ankle: [64, 72], elbow: [54, 34], hand: [64, 38], knee2: [54, 58], ankle2: [46, 70] },
  /* ---- visual trainer additions (original coordinates) ---- */
  squat_bar: { head: [54, 22], neck: [52, 30], hip: [38, 56], knee: [62, 54], ankle: [58, 72], elbow: [46, 34], hand: [50, 28] },
  stand_bar: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [64, 32], hand: [58, 26] },
  squat_lean: { head: [76, 28], neck: [68, 34], hip: [30, 50], knee: [64, 56], ankle: [58, 72], elbow: [72, 44], hand: [76, 52] },
  squat_bar_lean: { head: [78, 26], neck: [70, 32], hip: [30, 50], knee: [64, 56], ankle: [58, 72], elbow: [62, 36], hand: [64, 30] },
  hinge_round: { head: [76, 40], neck: [70, 42], hip: [46, 42], knee: [50, 58], ankle: [46, 72], elbow: [68, 50], hand: [66, 60], mid: [56, 30] },
  press_arch: { head: [58, 15], neck: [56, 23], hip: [62, 45], knee: [60, 59], ankle: [60, 72], elbow: [60, 12], hand: [60, 2], mid: [52, 34] },
  curl_swing: { head: [54, 14], neck: [55, 22], hip: [62, 43], knee: [60, 58], ankle: [60, 72], elbow: [64, 33], hand: [74, 26] },
  bridge_arch: { head: [10, 64], neck: [20, 64], hip: [50, 40], knee: [66, 42], ankle: [74, 64], elbow: [34, 64], hand: [46, 64] },
  lunge_lean: { head: [74, 22], neck: [66, 28], hip: [54, 48], knee: [80, 52], ankle: [80, 70], elbow: [62, 40], hand: [64, 50], knee2: [38, 64], ankle2: [24, 70] },
  plank_sag: { head: [92, 40], neck: [84, 46], hip: [48, 64], knee: [30, 66], ankle: [12, 68], elbow: [84, 64], hand: [96, 66] },
  plank_pike: { head: [92, 40], neck: [84, 46], hip: [48, 42], knee: [30, 54], ankle: [12, 66], elbow: [84, 64], hand: [96, 66] },
  pushup_sag: { head: [92, 36], neck: [84, 42], hip: [48, 64], knee: [30, 66], ankle: [12, 68], elbow: [84, 55], hand: [84, 68] },
  knee_pu_up: { head: [92, 40], neck: [84, 46], hip: [48, 56], knee: [30, 66], ankle: [14, 60], elbow: [84, 58], hand: [84, 68] },
  knee_pu_down: { head: [92, 58], neck: [84, 62], hip: [48, 62], knee: [30, 68], ankle: [14, 62], elbow: [68, 62], hand: [84, 70] },
  knee_plank: { head: [92, 40], neck: [84, 46], hip: [48, 56], knee: [30, 66], ankle: [14, 62], elbow: [84, 64], hand: [96, 66] },
  side_plank_up: { head: [92, 38], neck: [84, 44], hip: [48, 50], knee: [30, 58], ankle: [12, 66], elbow: [84, 64], hand: [96, 66] },
  pike_up: { head: [78, 50], neck: [72, 44], hip: [46, 24], knee: [34, 46], ankle: [20, 70], elbow: [80, 58], hand: [84, 70] },
  pike_down: { head: [84, 64], neck: [76, 58], hip: [46, 26], knee: [34, 46], ankle: [20, 70], elbow: [66, 50], hand: [84, 70] },
  sl_bridge: { head: [10, 64], neck: [20, 64], hip: [50, 48], knee: [66, 44], ankle: [74, 64], elbow: [34, 64], hand: [46, 64], knee2: [70, 40], ankle2: [92, 30] },
  calf_up: { head: [60, 7], neck: [60, 15], hip: [60, 37], knee: [60, 52], ankle: [64, 65], elbow: [60, 26], hand: [60, 37] },
  pullup_bottom: { head: [60, 27], neck: [60, 35], hip: [60, 57], knee: [58, 66], ankle: [50, 72], elbow: [68, 22], hand: [74, 10] },
  pullup_top: { head: [64, 9], neck: [62, 17], hip: [60, 39], knee: [58, 49], ankle: [50, 57], elbow: [72, 26], hand: [74, 10] },
  hang_kip: { head: [56, 9], neck: [58, 17], hip: [70, 39], knee: [76, 49], ankle: [88, 55], elbow: [72, 26], hand: [74, 10] },
  seat_row_in: { head: [48, 20], neck: [48, 28], hip: [40, 56], knee: [70, 54], ankle: [72, 72], elbow: [66, 42], hand: [84, 46] },
  seat_row_out: { head: [48, 20], neck: [48, 28], hip: [40, 56], knee: [70, 54], ankle: [72, 72], elbow: [38, 44], hand: [54, 48] },
  seat_row_lean: { head: [34, 22], neck: [38, 30], hip: [40, 56], knee: [70, 54], ankle: [72, 72], elbow: [38, 44], hand: [54, 48] },
  seat_press_a: { head: [48, 20], neck: [48, 28], hip: [40, 56], knee: [70, 54], ankle: [72, 72], elbow: [58, 36], hand: [62, 24] },
  seat_press_b: { head: [48, 22], neck: [48, 30], hip: [40, 56], knee: [70, 54], ankle: [72, 72], elbow: [54, 14], hand: [58, 2] },
  seat_chest_a: { head: [48, 20], neck: [48, 28], hip: [40, 56], knee: [70, 54], ankle: [72, 72], elbow: [56, 42], hand: [66, 36] },
  seat_chest_b: { head: [48, 20], neck: [48, 28], hip: [40, 56], knee: [70, 54], ankle: [72, 72], elbow: [70, 36], hand: [86, 34] },
  pulldown_a: { head: [50, 20], neck: [50, 28], hip: [42, 56], knee: [72, 54], ankle: [72, 72], elbow: [62, 14], hand: [66, 2] },
  pulldown_b: { head: [50, 20], neck: [48, 28], hip: [42, 56], knee: [72, 54], ankle: [72, 72], elbow: [44, 42], hand: [58, 32] },
  legpress_a: { head: [12, 38], neck: [20, 44], hip: [38, 62], knee: [58, 46], ankle: [76, 40], elbow: [26, 62], hand: [36, 62] },
  legpress_b: { head: [12, 38], neck: [20, 44], hip: [38, 62], knee: [66, 52], ankle: [92, 44], elbow: [26, 62], hand: [36, 62] },
  bike_a: { head: [64, 16], neck: [60, 24], hip: [44, 46], knee: [64, 50], ankle: [58, 66], elbow: [66, 32], hand: [78, 36], knee2: [62, 56], ankle2: [66, 70] },
  bike_b: { head: [64, 16], neck: [60, 24], hip: [44, 46], knee: [62, 56], ankle: [66, 70], elbow: [66, 32], hand: [78, 36], knee2: [64, 50], ankle2: [58, 66] },
  run_a: { head: [62, 13], neck: [60, 21], hip: [60, 43], knee: [74, 46], ankle: [66, 60], elbow: [52, 34], hand: [56, 26], knee2: [50, 56], ankle2: [38, 64] },
  run_b: { head: [62, 13], neck: [60, 21], hip: [60, 43], knee: [50, 56], ankle: [38, 64], elbow: [68, 34], hand: [74, 26], knee2: [74, 46], ankle2: [66, 60] },
  kb_hinge: { head: [78, 32], neck: [70, 34], hip: [46, 42], knee: [50, 58], ankle: [46, 72], elbow: [60, 50], hand: [54, 58] },
  kb_up: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [72, 32], hand: [84, 30] },
  kb_rack: { head: [60, 13], neck: [60, 21], hip: [60, 43], knee: [60, 58], ankle: [60, 72], elbow: [62, 36], hand: [68, 28] },
  kb_squat_a: { head: [54, 22], neck: [52, 30], hip: [38, 56], knee: [62, 54], ankle: [58, 72], elbow: [54, 42], hand: [56, 34] },
  bench_down: { head: [10, 64], neck: [20, 64], hip: [50, 64], knee: [64, 46], ankle: [76, 64], elbow: [26, 68], hand: [24, 54] },
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;
export type Prop = "none" | "dumbbell" | "band" | "barbell" | "kettlebell" | "machine";

export type Shape =
  | { t: "line"; x1: number; y1: number; x2: number; y2: number; w: number; o: number; dash?: boolean }
  | { t: "circle"; cx: number; cy: number; r: number; o: number };

/** Plain shapes, so the same drawing renders in the app (react-native-svg) and in a downloaded .svg file. */
export function poseShapes(p: Pose, prop: Prop = "none"): Shape[] {
  const L = (a: Pt, b: Pt, w = 3, o = 1, dash = false): Shape => ({ t: "line", x1: a[0], y1: a[1], x2: b[0], y2: b[1], w, o, dash });
  const out: Shape[] = [];
  out.push({ t: "line", x1: 4, y1: VIEW.ground, x2: 116, y2: VIEW.ground, w: 1, o: 0.4 });
  if (p.knee2 && p.ankle2) out.push(L(p.hip, p.knee2, 3, 0.4), L(p.knee2, p.ankle2, 3, 0.4));
  if (p.elbow2 && p.hand2) out.push(L(p.neck, p.elbow2, 3, 0.4), L(p.elbow2, p.hand2, 3, 0.4));
  if (p.mid) {
    // approximate a bent spine with two segments through the control point
    out.push(L(p.hip, p.mid), L(p.mid, p.neck));
  } else out.push(L(p.hip, p.neck));
  out.push(L(p.hip, p.knee), L(p.knee, p.ankle), L(p.ankle, [p.ankle[0] + 6, p.ankle[1]], 3));
  out.push(L(p.neck, p.elbow), L(p.elbow, p.hand));
  out.push({ t: "circle", cx: p.head[0], cy: p.head[1], r: 5.5, o: 1 });
  if (prop === "dumbbell") out.push(L([p.hand[0] - 4, p.hand[1]], [p.hand[0] + 4, p.hand[1]], 4.5));
  if (prop === "barbell") out.push(L([p.hand[0] - 14, p.hand[1]], [p.hand[0] + 14, p.hand[1]], 2.5), L([p.hand[0] - 14, p.hand[1] - 5], [p.hand[0] - 14, p.hand[1] + 5], 4), L([p.hand[0] + 14, p.hand[1] - 5], [p.hand[0] + 14, p.hand[1] + 5], 4));
  if (prop === "kettlebell") out.push({ t: "circle", cx: p.hand[0], cy: p.hand[1] + 5, r: 4, o: 1 });
  if (prop === "machine") out.push(L([96, VIEW.ground], [96, 10], 2, 0.5), L([96, 10], [p.hand[0], p.hand[1]], 1.5, 0.6, true));
  if (prop === "band") out.push(L(p.hand, [Math.max(4, p.hand[0] - 34), p.hand[1]], 1.5, 0.8, true));
  return out;
}

const f = (n: number) => String(Math.round(n * 10) / 10);
/** A self-contained SVG file with the start and end positions side by side. */
export function exerciseSvg(start: Pose, end: Pose, prop: Prop, title: string): string {
  const draw = (p: Pose, dx: number) => poseShapes(p, prop).map((s) => s.t === "line"
    ? `<line x1="${f(s.x1 + dx)}" y1="${f(s.y1)}" x2="${f(s.x2 + dx)}" y2="${f(s.y2)}" stroke-width="${s.w}" stroke-opacity="${s.o}"${s.dash ? ' stroke-dasharray="3 2"' : ""}/>`
    : `<circle cx="${f(s.cx + dx)}" cy="${f(s.cy)}" r="${s.r}" fill="none" stroke-width="3" stroke-opacity="${s.o}"/>`).join("");
  const esc = title.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW.w * 2} ${VIEW.h + 10}" width="480" height="360"><title>${esc}</title>`
    + `<rect width="100%" height="100%" fill="#fff"/><g stroke="#047857" stroke-linecap="round" fill="none">${draw(start, 0)}${draw(end, VIEW.w)}</g>`
    + `<text x="4" y="${VIEW.h + 6}" font-size="6" fill="#555" font-family="Helvetica">Start</text><text x="${VIEW.w + 4}" y="${VIEW.h + 6}" font-size="6" fill="#555" font-family="Helvetica">End</text></svg>`;
}
