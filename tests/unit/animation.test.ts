import { describe, expect, it } from "vitest";
import { LIBRARY } from "@/core/library/catalog";
import { POSES } from "@/core/library/poses";
import { advance, buildTimeline, cycleSeconds, frameAt, lerpPose, parseTempo, timelineFor, DEFAULT_TEMPO } from "@/core/media/animation";

describe("animation engine", () => {
  it("reads tempo seconds and falls back to defaults", () => {
    expect(parseTempo("2 s down, 1 s pause, 1 s up")).toMatchObject({ down: 2, pause: 1, up: 1 });
    expect(parseTempo("3 s lowering, 1-2 s lifting")).toMatchObject({ down: 3, up: 1.5 });
    expect(parseTempo("Hold steady; breathe slowly")).toEqual(DEFAULT_TEMPO);
    expect(parseTempo(undefined)).toEqual(DEFAULT_TEMPO);
  });
  const tl = buildTimeline(POSES.stand, POSES.squat, { down: 2, pause: 1, up: 2, startHold: 1 });
  it("orders phases start, move, end, return", () => {
    expect(tl.segments.map((s) => s.key)).toEqual(["start", "move", "end", "return"]);
    expect(tl.duration).toBe(6);
    expect(frameAt(tl, 0.01).label).toBe("Starting position");
    expect(frameAt(tl, 2 / 6).phase).toBe("move");
    expect(frameAt(tl, 3.5 / 6).label).toBe("Ending position");
    expect(frameAt(tl, 0.9).phase).toBe("return");
  });
  it("interpolates between the two poses", () => {
    expect(frameAt(tl, 0).pose.hip).toEqual(POSES.stand.hip);
    expect(frameAt(tl, 3.5 / 6).pose.hip).toEqual(POSES.squat.hip);
    const mid = lerpPose(POSES.stand, POSES.squat, 0.5);
    expect(mid.hip[0]).toBeCloseTo((POSES.stand.hip[0] + POSES.squat.hip[0]) / 2);
  });
  it("handles optional joints present in only one pose", () => {
    expect(lerpPose(POSES.stand, POSES.lunge, 0.2).knee2).toBeUndefined();
    expect(lerpPose(POSES.stand, POSES.lunge, 0.8).knee2).toEqual(POSES.lunge.knee2);
  });
  it("seek clamps and speed scales the cycle", () => {
    expect(frameAt(tl, -1).progress).toBe(0);
    expect(frameAt(tl, 5).progress).toBe(1);
    expect(cycleSeconds(tl, 0.5)).toBe(12);
    expect(cycleSeconds(tl, 1.5)).toBe(4);
  });
  it("advance loops and honours speed", () => {
    expect(advance(tl, 0, 3000, 1)).toBeCloseTo(0.5);
    expect(advance(tl, 0.9, 1200, 1)).toBeCloseTo(0.1);
    expect(advance(tl, 0, 3000, 0.5)).toBeCloseTo(0.25);
  });
  it("every library exercise has a timeline, mistake only when defined", () => {
    for (const e of LIBRARY) {
      expect(timelineFor(e)).not.toBeNull();
      expect(!!timelineFor(e, "mistake")).toBe(!!e.mistakePoses);
    }
  });
});

import { LIB_BY_ID } from "@/core/library/catalog";
import { angleOptions, pickDemo, videoUri } from "@/core/media/demoPick";
import type { ExerciseMedia } from "@/core/media/types";

const clip = (o: Partial<ExerciseMedia>): ExerciseMedia => ({
  id: "x", exerciseId: "lib_goblet_squat", source: "video", kind: "demo", angle: "front", quality: "standard", url: "https://example.com/a.mp4", localPath: null,
  thumbnailUrl: "", durationSec: 5, bytes: 0, downloadedAt: null, license: { license: "test", author: "", sourceUrl: "", confirmedByUser: true }, contentVersion: 1, manifestId: "m", addedAt: 0, ...o,
});
describe("demo picking", () => {
  const ex = LIB_BY_ID.get("lib_goblet_squat")!;
  it("shows the animation in side view and an honest notice for front/rear without a clip", () => {
    expect(pickDemo(ex, [], "demo", "side").type).toBe("animation");
    const front = pickDemo(ex, [], "demo", "front");
    expect(front.type).toBe("none");
    expect(angleOptions(ex, [], "demo").map((a) => a.available)).toEqual([false, true, false]);
  });
  it("prefers a downloaded clip, then the preferred quality", () => {
    const remote = clip({ id: "r", quality: "high" });
    const local = clip({ id: "l", quality: "low", localPath: "/data/a.mp4" });
    const pick = pickDemo(ex, [remote, local], "demo", "front", "high");
    expect(pick.type === "video" && pick.media.id).toBe("l");
    expect(pick.type === "video" && pick.offline).toBe(true);
    const pick2 = pickDemo(ex, [remote, clip({ id: "s", quality: "standard" })], "demo", "front", "high");
    expect(pick2.type === "video" && pick2.media.id).toBe("r");
  });
  it("a filmed clip wins over the animation for the side view", () => {
    expect(pickDemo(ex, [clip({ angle: "side" })], "demo", "side").type).toBe("video");
  });
  it("mistake kind uses mistakePoses only when defined", () => {
    const withM = { ...ex, mistakePoses: ["stand", "squat"] as [any, any] };
    expect(pickDemo(withM, [], "mistake", "side")).toEqual({ type: "animation", variant: "mistake" });
    expect(pickDemo({ ...ex, mistakePoses: undefined }, [], "mistake", "side").type).toBe("none");
  });
  it("local paths get a file:// prefix, clips without a source are ignored", () => {
    expect(videoUri(clip({ localPath: "/a/b.mp4" }))).toEqual({ uri: "file:///a/b.mp4", offline: true });
    expect(videoUri(clip({ url: "", localPath: null }))).toBeNull();
  });
});
