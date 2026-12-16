import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { haptic } from "@/state/ui";
import { Card, Input, Row, T } from "../kit";
import { useColors } from "../theme";
import { WEEKDAYS } from "@/core/diet/prefsUi";
import type { OnboardingDraft } from "@/core/personal/onboarding";

/** The wizard's current answers and language, shared by every step. */
export interface WizardCtx { d: OnboardingDraft; set: (patch: Partial<OnboardingDraft>) => void; L: (en: string, ta: string) => string; goTo: (step: number) => void }
export const Wiz = createContext<WizardCtx | null>(null);
export function useWiz(): WizardCtx {
  const c = useContext(Wiz);
  if (!c) throw new Error("outside wizard");
  return c;
}

/** A choice with a 44 pt touch target. Used instead of the small Chip for onboarding. */
export function Opt({ label, on, onPress, detail, radio, icon }: { label: string; on: boolean; onPress: () => void; detail?: string; radio?: boolean; icon?: keyof typeof Ionicons.glyphMap }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole={radio ? "radio" : "checkbox"} accessibilityState={radio ? { checked: on } : { checked: on }} accessibilityLabel={detail ? `${label}. ${detail}` : label}
      onPress={() => { haptic.tap(); onPress(); }}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : "transparent" }}>
      <Ionicons name={icon ?? (radio ? (on ? "radio-button-on" : "radio-button-off") : on ? "checkbox" : "square-outline")} size={22} color={on ? c.accent : c.text3} />
      <View style={{ flex: 1 }}>
        <T v="callout" style={{ fontWeight: "600" }}>{label}</T>
        {detail ? <T v="caption" c="text2">{detail}</T> : null}
      </View>
    </Pressable>
  );
}

/** Compact multi-select pill row (days, allergens, ...). */
export function Pills<K extends string | number>({ options, value, onToggle, single }: { options: { key: K; label: string }[]; value: K[] | K | null; onToggle: (k: K) => void; single?: boolean }) {
  const c = useColors();
  const has = (k: K) => (single ? value === k : (value as K[]).includes(k));
  return (
    <Row gap={8} wrap>
      {options.map((o) => {
        const on = has(o.key);
        return (
          <Pressable key={String(o.key)} accessibilityRole={single ? "radio" : "checkbox"} accessibilityState={{ checked: on }} accessibilityLabel={o.label}
            onPress={() => { haptic.tap(); onToggle(o.key); }}
            style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 14, borderRadius: 22, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : "transparent" }}>
            <T v="callout" c={on ? "accent" : "text"} style={{ fontWeight: "600" }}>{o.label}</T>
          </Pressable>
        );
      })}
    </Row>
  );
}

export function DayPicker({ value, onChange, L }: { value: number[]; onChange: (v: number[]) => void; L: (en: string, ta: string) => string }) {
  return (
    <Pills<number> options={WEEKDAYS.map((w, i) => ({ key: i, label: L(w[0], w[1]) }))} value={value}
      onToggle={(k) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k].sort())} />
  );
}

/** A number box that keeps the text while typing and reports a number (or null when empty/invalid). */
export function NumField({ label, value, onChange, suffix, hint, decimals = true, placeholder }: { label: string; value: number | null; onChange: (n: number | null) => void; suffix?: string; hint?: string; decimals?: boolean; placeholder?: string }) {
  const [txt, setTxt] = useState(value === null ? "" : String(value));
  // follow outside changes (unit switch, resume) but not our own typing
  useEffect(() => { setTxt((t) => (parse(t) === value ? t : value === null ? "" : String(value))); }, [value]);
  return (
    <Input label={label} suffix={suffix} hint={hint} placeholder={placeholder} keyboardType={decimals ? "decimal-pad" : "number-pad"} value={txt}
      onChangeText={(t) => { setTxt(t); onChange(parse(t)); }} />
  );
}
function parse(t: string): number | null {
  const s = t.trim().replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function ProgressBar({ step, total, label }: { step: number; total: number; label: string }) {
  const c = useColors();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 1, max: total, now: step }} style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", gap: 4 }}>
        {Array.from({ length: total }, (_, i) => <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i < step ? c.accent : c.track }} />)}
      </View>
      <T v="caption" c="text2">{label}</T>
    </View>
  );
}

/** A heading with the reason a question is asked (spec: explain why sensitive information is requested). */
export function Ask({ title, why, children }: { title: string; why?: string; children: ReactNode }) {
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <T v="headline">{title}</T>
        {why ? <T v="caption" c="text2">{why}</T> : null}
      </View>
      {children}
    </Card>
  );
}
