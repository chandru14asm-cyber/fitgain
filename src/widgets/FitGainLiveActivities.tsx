import { HStack, ProgressView, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import { font, foregroundStyle, lineLimit, padding, tint } from "@expo/ui/swift-ui/modifiers";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";
import type { CookingActivityProps, WorkoutActivityProps } from "@/core/liveActivityData";

/**
 * Native iOS Live Activities (ActivityKit, rendered by SwiftUI through
 * expo-widgets) for the Lock Screen and Dynamic Island. Runs in the widget
 * extension: no hooks, no app imports at runtime, only props.
 * Countdowns use SwiftUI timer text, so they keep counting with the app closed.
 */
const WorkoutActivity = (p: WorkoutActivityProps, env: LiveActivityEnvironment) => {
  "widget";
  const green = "#059669";
  const resting = p.restEndsAt > 0;
  const sub = env.colorScheme === "dark" ? "#A7B0AC" : "#5F6B66";
  const rest = resting
    ? <Text timerInterval={{ lower: new Date(p.restStartedAt), upper: new Date(p.restEndsAt) }} countsDown modifiers={[font({ size: 28, weight: "bold" }), foregroundStyle(green)]} />
    : <Text date={new Date(p.startedAt)} dateStyle="timer" modifiers={[font({ size: 22, weight: "semibold" })]} />;
  return {
    banner: (
      <VStack alignment="leading" spacing={6} modifiers={[padding({ all: 14 })]}>
        <HStack>
          <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(green)]}>{`FitGain · ${p.title}`}</Text>
          <Spacer />
          <Text modifiers={[font({ size: 13 }), foregroundStyle(sub)]}>{`${p.doneCount}/${p.total}`}</Text>
        </HStack>
        <HStack>
          <VStack alignment="leading" spacing={2}>
            <Text modifiers={[font({ size: 17, weight: "bold" }), lineLimit(1)]}>{p.exercise}</Text>
            <Text modifiers={[font({ size: 14 })]}>{`${p.setLabel} · ${p.target}`}</Text>
          </VStack>
          <Spacer />
          {rest}
        </HStack>
        {resting ? <ProgressView timerInterval={{ lower: new Date(p.restStartedAt), upper: new Date(p.restEndsAt) }} countsDown modifiers={[tint(green)]} /> : null}
        {p.next ? <Text modifiers={[font({ size: 12 }), foregroundStyle(sub), lineLimit(1)]}>{`Next: ${p.next}`}</Text> : null}
      </VStack>
    ),
    compactLeading: <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(green)]}>{resting ? "Rest" : p.setLabel.replace("Set ", "S").replace(" of ", "/")}</Text>,
    compactTrailing: resting
      ? <Text timerInterval={{ lower: new Date(p.restStartedAt), upper: new Date(p.restEndsAt) }} countsDown modifiers={[font({ size: 13 })]} />
      : <Text date={new Date(p.startedAt)} dateStyle="timer" modifiers={[font({ size: 13 })]} />,
    minimal: <Text modifiers={[font({ size: 12, weight: "bold" }), foregroundStyle(green)]}>{resting ? "R" : `${p.doneCount}`}</Text>,
    expandedLeading: <Text modifiers={[font({ size: 14, weight: "semibold" }), lineLimit(1)]}>{p.exercise}</Text>,
    expandedTrailing: rest,
    expandedBottom: (
      <VStack alignment="leading" spacing={4}>
        <Text modifiers={[font({ size: 14 })]}>{`${p.setLabel} · ${p.target}`}</Text>
        {p.next ? <Text modifiers={[font({ size: 12 }), foregroundStyle(sub), lineLimit(1)]}>{`Next: ${p.next}`}</Text> : null}
      </VStack>
    ),
  };
};

const CookingActivity = (p: CookingActivityProps, env: LiveActivityEnvironment) => {
  "widget";
  const orange = "#D97706";
  const sub = env.colorScheme === "dark" ? "#A7B0AC" : "#5F6B66";
  const timing = p.timerEndsAt > 0;
  const timer = timing
    ? <Text timerInterval={{ lower: new Date(p.timerStartedAt), upper: new Date(p.timerEndsAt) }} countsDown modifiers={[font({ size: 24, weight: "bold" }), foregroundStyle(orange)]} />
    : <Text modifiers={[font({ size: 14 }), foregroundStyle(sub)]}>{`Step ${p.stepNo}/${p.steps}`}</Text>;
  return {
    banner: (
      <VStack alignment="leading" spacing={6} modifiers={[padding({ all: 14 })]}>
        <HStack>
          <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(orange)]}>{`Cooking · ${p.recipe}`}</Text>
          <Spacer />
          <Text modifiers={[font({ size: 13 }), foregroundStyle(sub)]}>{`Step ${p.stepNo}/${p.steps}`}</Text>
        </HStack>
        <HStack>
          <Text modifiers={[font({ size: 15, weight: "semibold" }), lineLimit(2)]}>{p.step}</Text>
          <Spacer />
          {timing ? timer : null}
        </HStack>
        {timing ? <Text modifiers={[font({ size: 12 }), foregroundStyle(sub)]}>{p.timerLabel}</Text> : null}
        {p.next ? <Text modifiers={[font({ size: 12 }), foregroundStyle(sub), lineLimit(1)]}>{`Next: ${p.next}`}</Text> : null}
      </VStack>
    ),
    compactLeading: <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(orange)]}>{`${p.stepNo}/${p.steps}`}</Text>,
    compactTrailing: timing ? <Text timerInterval={{ lower: new Date(p.timerStartedAt), upper: new Date(p.timerEndsAt) }} countsDown modifiers={[font({ size: 13 })]} /> : <Text modifiers={[font({ size: 13 })]}>Cook</Text>,
    minimal: <Text modifiers={[font({ size: 12, weight: "bold" }), foregroundStyle(orange)]}>{`${p.stepNo}`}</Text>,
    expandedLeading: <Text modifiers={[font({ size: 14, weight: "semibold" }), lineLimit(1)]}>{p.recipe}</Text>,
    expandedTrailing: timer,
    expandedBottom: (
      <VStack alignment="leading" spacing={4}>
        <Text modifiers={[font({ size: 14 }), lineLimit(2)]}>{p.step}</Text>
        {p.next ? <Text modifiers={[font({ size: 12 }), foregroundStyle(sub), lineLimit(1)]}>{`Next: ${p.next}`}</Text> : null}
      </VStack>
    ),
  };
};

export const workoutActivity = createLiveActivity<WorkoutActivityProps>("FitGainWorkout", WorkoutActivity);
export const cookingActivity = createLiveActivity<CookingActivityProps>("FitGainCooking", CookingActivity);
