import type { LibExercise } from "@/core/library/catalog";
import { Note } from "../kit";
import { DemoPlayer } from "../media/DemoPlayer";

/** Demonstration in the active workout screen: filmed clip if one was added, else FitGain's animated diagram. Autoplay follows Video settings. */
export function WorkoutDemo({ lib, name }: { lib?: LibExercise; autoplay: boolean; name: string }) {
  if (!lib) return <Note icon="information-circle-outline">No demonstration for {name} yet.</Note>;
  return <DemoPlayer key={lib.id} exercise={lib} kind="demo" compact />;
}
