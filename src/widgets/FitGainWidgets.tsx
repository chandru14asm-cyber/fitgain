import { Gauge, HStack, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import { containerBackground, font, foregroundStyle, gaugeStyle, padding, tint, widgetURL } from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

/**
 * Native iOS WidgetKit widgets (rendered by SwiftUI through expo-widgets).
 * Widget code runs in an isolated runtime: no hooks, no app imports, only
 * props. The app pushes fresh props with updateSnapshot() whenever you log.
 */
export type TodayProps = {
  kcal: number; kcalTarget: number;
  protein: number; proteinTarget: number;
  waterMl: number; waterTarget: number;
  nextMeal: string; nextMealTime: string;
  weight: string; milestone: string;
  completion: number;
};

const TodayWidget = (p: TodayProps, env: WidgetEnvironment) => {
  "widget";
  const green = "#059669";
  const pct = (a: number, b: number) => (b > 0 ? Math.min(1, a / b) : 0);
  if (env.widgetFamily === "systemMedium") {
    return (
      <HStack spacing={14} modifiers={[padding({ all: 14 }), containerBackground("#FFFFFF", "widget"), widgetURL("fitgain:///")]}>
        <VStack alignment="leading" spacing={6}>
          <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(green)]}>FitGain today</Text>
          <Text modifiers={[font({ size: 22, weight: "bold" })]}>{`${Math.round(p.kcal)} / ${Math.round(p.kcalTarget)} kcal`}</Text>
          <Gauge value={pct(p.kcal, p.kcalTarget)} modifiers={[gaugeStyle("linearCapacity"), tint(green)]} />
          <Text modifiers={[font({ size: 13 })]}>{`Protein ${Math.round(p.protein)} / ${Math.round(p.proteinTarget)} g`}</Text>
          <Gauge value={pct(p.protein, p.proteinTarget)} modifiers={[gaugeStyle("linearCapacity"), tint("#6366F1")]} />
        </VStack>
        <VStack alignment="leading" spacing={6}>
          <Text modifiers={[font({ size: 12 }), foregroundStyle("#5F6B66")]}>Next meal</Text>
          <Text modifiers={[font({ size: 14, weight: "semibold" })]}>{p.nextMeal}</Text>
          <Text modifiers={[font({ size: 12 }), foregroundStyle("#5F6B66")]}>{p.nextMealTime}</Text>
          <Spacer />
          <Text modifiers={[font({ size: 12 }), foregroundStyle("#5F6B66")]}>{`Weight ${p.weight}`}</Text>
          <Text modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle(green)]}>{p.milestone}</Text>
        </VStack>
      </HStack>
    );
  }
  return (
    <VStack alignment="leading" spacing={5} modifiers={[padding({ all: 12 }), containerBackground("#FFFFFF", "widget"), widgetURL("fitgain:///")]}>
      <Text modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle(green)]}>FitGain</Text>
      <Text modifiers={[font({ size: 20, weight: "bold" })]}>{`${Math.round(p.kcal)}`}</Text>
      <Text modifiers={[font({ size: 11 }), foregroundStyle("#5F6B66")]}>{`of ${Math.round(p.kcalTarget)} kcal`}</Text>
      <Gauge value={pct(p.kcal, p.kcalTarget)} modifiers={[gaugeStyle("linearCapacity"), tint(green)]} />
      <Text modifiers={[font({ size: 12 })]}>{`Protein ${Math.round(p.protein)} g`}</Text>
      <Text modifiers={[font({ size: 12 })]}>{`Water ${(p.waterMl / 1000).toFixed(1)} / ${(p.waterTarget / 1000).toFixed(1)} L`}</Text>
    </VStack>
  );
};

const LockWidget = (p: TodayProps, env: WidgetEnvironment) => {
  "widget";
  if (env.widgetFamily === "accessoryCircular") {
    return (
      <Gauge value={p.completion / 100} modifiers={[gaugeStyle("circularCapacity"), widgetURL("fitgain:///")]}
        currentValueLabel={<Text>{`${Math.round(p.completion)}`}</Text>} />
    );
  }
  if (env.widgetFamily === "accessoryInline") {
    return <Text modifiers={[widgetURL("fitgain:///nutrition")]}>{`${p.nextMealTime} ${p.nextMeal}`}</Text>;
  }
  return (
    <VStack alignment="leading" spacing={2} modifiers={[widgetURL("fitgain:///nutrition")]}>
      <Text modifiers={[font({ size: 13, weight: "semibold" })]}>{`Next: ${p.nextMeal}`}</Text>
      <Text modifiers={[font({ size: 12 })]}>{p.nextMealTime}</Text>
      <Text modifiers={[font({ size: 12 })]}>{`Water ${(p.waterMl / 1000).toFixed(1)} L · Day ${Math.round(p.completion)}%`}</Text>
    </VStack>
  );
};

const EMPTY: TodayProps = { kcal: 0, kcalTarget: 2600, protein: 0, proteinTarget: 105, waterMl: 0, waterTarget: 2500, nextMeal: "Open FitGain", nextMealTime: "", weight: "–", milestone: "", completion: 0 };

export const todayWidget = createWidget<TodayProps>("FitGainToday", TodayWidget, EMPTY);
export const lockWidget = createWidget<TodayProps>("FitGainLock", LockWidget, EMPTY);
