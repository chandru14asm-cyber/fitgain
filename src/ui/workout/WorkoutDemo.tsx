import type { LibExercise } from "@/core/library/catalog";
import { Note } from "../kit";
import { PoseFigure } from "../library/PoseFigure";

/**
 * Demonstration slot in the active workout screen. Until the player from the
 * "video player" part is merged, it shows the start and end diagrams; at merge
 * it renders <DemoPlayer kind="demo" autoplay> for the same exercise.
 */
export function WorkoutDemo({ lib, name }: { lib?: LibExercise; autoplay: boolean; name: string }) {
  if (!lib) return <Note icon="information-circle-outline">No demonstration for {name} yet.</Note>;
  return <PoseFigure poses={lib.poses} prop={lib.prop} name={lib.name} />;
}
