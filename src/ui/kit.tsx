import { Ionicons } from "@expo/vector-icons";
import { useState, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
  type ScrollViewProps, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import { haptic } from "@/state/ui";
import { radius, space, useColors, type Colors } from "./theme";

export type IconName = ComponentProps<typeof Ionicons>["name"];

const MAX_SCALE = 1.6;

/* ---------------- Text ---------------- */
type Variant = "largeTitle" | "title" | "title2" | "headline" | "body" | "callout" | "sub" | "caption" | "num" | "bigNum";
const VARIANTS: Record<Variant, TextStyle> = {
  largeTitle: { fontSize: 32, fontWeight: "700", letterSpacing: 0.2 },
  title: { fontSize: 24, fontWeight: "700" },
  title2: { fontSize: 19, fontWeight: "700" },
  headline: { fontSize: 16, fontWeight: "600" },
  body: { fontSize: 16 },
  callout: { fontSize: 15 },
  sub: { fontSize: 13 },
  caption: { fontSize: 12 },
  num: { fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"] },
  bigNum: { fontSize: 34, fontWeight: "700", fontVariant: ["tabular-nums"] },
};

export function T({ v = "body", c, style, children, numberOfLines, center, selectable }: {
  v?: Variant; c?: keyof Colors | string; style?: StyleProp<TextStyle>; children?: ReactNode; numberOfLines?: number; center?: boolean; selectable?: boolean;
}) {
  const col = useColors();
  const color = c ? ((col as Record<string, string>)[c] ?? c) : col.text;
  return (
    <Text maxFontSizeMultiplier={MAX_SCALE} numberOfLines={numberOfLines} selectable={selectable}
      style={[VARIANTS[v], { color }, center && { textAlign: "center" }, style]}>
      {children}
    </Text>
  );
}

/* ---------------- Layout ---------------- */
export function Screen({ children, title, subtitle, right, scroll = true, padBottom = true, refresh, ...rest }: {
  children: ReactNode; title?: string; subtitle?: string; right?: ReactNode; scroll?: boolean; padBottom?: boolean; refresh?: ReactNode;
} & ScrollViewProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const header = title ? (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginBottom: space.md }}>
      <View style={{ flex: 1 }}>
        <T v="largeTitle">{title}</T>
        {subtitle ? <T v="sub" c="text2" style={{ marginTop: 2 }}>{subtitle}</T> : null}
      </View>
      {right}
    </View>
  ) : null;
  if (!scroll) return <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: title ? insets.top + 8 : 0 }}>{header && <View style={{ paddingHorizontal: space.lg }}>{header}</View>}{children}</View>;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: title ? insets.top + (Platform.OS === "web" ? 72 : 8) : space.md, paddingBottom: padBottom ? insets.bottom + 96 : space.lg, gap: space.md }}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="never"
      {...rest}
    >
      {header}
      {children}
    </ScrollView>
  );
}

export function Card({ children, style, onPress, pad = true, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; pad?: boolean; accessibilityLabel?: string }) {
  const c = useColors();
  const base: ViewStyle = { backgroundColor: c.card, borderRadius: radius.lg, padding: pad ? space.lg : 0, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, overflow: "hidden" };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={() => { haptic.tap(); onPress(); }}
      style={({ pressed }) => [base, pressed && { opacity: 0.85 }, style]}>
      {children}
    </Pressable>
  );
}

export function Row({ children, gap = space.sm, style, wrap }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; wrap?: boolean }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap }, wrap && { flexWrap: "wrap" }, style]}>{children}</View>;
}
export const Spacer = () => <View style={{ flex: 1 }} />;

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ justifyContent: "space-between", paddingHorizontal: 4, marginTop: space.sm }}>
        <T v="title2">{title}</T>
        {action}
      </Row>
      {children}
    </View>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const c = useColors();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginLeft: inset }} />;
}

/* ---------------- Buttons ---------------- */
export function Button({ title, onPress, kind = "primary", icon, disabled, loading, small, style, accessibilityLabel }: {
  title: string; onPress: () => void | Promise<unknown>; kind?: "primary" | "secondary" | "ghost" | "danger"; icon?: IconName; disabled?: boolean; loading?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
}) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const bg = kind === "primary" ? c.accent : kind === "secondary" ? c.accentSoft : kind === "danger" ? c.dangerSoft : "transparent";
  const fg = kind === "primary" ? c.onAccent : kind === "danger" ? c.danger : c.accent;
  const isLoading = loading || busy;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} accessibilityState={{ disabled: disabled || isLoading }}
      disabled={disabled || isLoading}
      onPress={async () => {
        haptic.tap();
        const r = onPress();
        if (r && typeof (r as Promise<unknown>).then === "function") {
          setBusy(true);
          try { await r; } finally { setBusy(false); }
        }
      }}
      style={({ pressed }) => [{
        backgroundColor: bg, minHeight: small ? 36 : 50, borderRadius: small ? 18 : radius.md, paddingHorizontal: small ? 14 : 18,
        alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
      }, style]}
    >
      {isLoading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={small ? 16 : 19} color={fg} /> : null}
      <Text maxFontSizeMultiplier={1.4} style={{ color: fg, fontSize: small ? 14 : 16, fontWeight: "600" }}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, color, size = 22, bg }: { icon: IconName; onPress: () => void; label: string; color?: string; size?: number; bg?: string }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={() => { haptic.tap(); onPress(); }}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: bg ?? "transparent", opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={size} color={color ?? c.accent} />
    </Pressable>
  );
}

export function QuickAction({ icon, label, onPress, tint }: { icon: IconName; label: string; onPress: () => void; tint?: string }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { haptic.tap(); onPress(); }}
      style={({ pressed }) => ({ flex: 1, minWidth: 64, alignItems: "center", gap: 6, paddingVertical: 12, borderRadius: radius.md, backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={21} color={tint ?? c.accent} />
      </View>
      <T v="caption" c="text" center numberOfLines={2} style={{ fontWeight: "600" }}>{label}</T>
    </Pressable>
  );
}

/* ---------------- Segmented & chips ---------------- */
export function Segmented<K extends string>({ value, options, onChange, scroll }: { value: K; options: { key: K; label: string }[]; onChange: (k: K) => void; scroll?: boolean }) {
  const c = useColors();
  const inner = options.map((o) => {
    const on = o.key === value;
    return (
      <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={o.label}
        onPress={() => { haptic.tap(); onChange(o.key); }}
        style={{ flexGrow: scroll ? 0 : 1, paddingHorizontal: 12, minHeight: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.accent : "transparent" }}>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ fontSize: 14, fontWeight: on ? "700" : "500", color: on ? c.onAccent : c.text2 }}>{o.label}</Text>
      </Pressable>
    );
  });
  const box: ViewStyle = { flexDirection: "row", backgroundColor: c.card, borderRadius: 13, padding: 3, gap: 2, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border };
  if (scroll) return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={box}>{inner}</ScrollView>;
  return <View style={box}>{inner}</View>;
}

export function Chip({ label, on, onPress, icon }: { label: string; on?: boolean; onPress?: () => void; icon?: IconName }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress && (() => { haptic.tap(); onPress(); })}
      style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, minHeight: 34, borderRadius: 17, backgroundColor: on ? c.accent : c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: on ? c.accent : c.border }}>
      {icon && <Ionicons name={icon} size={14} color={on ? c.onAccent : c.text2} />}
      <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 14, fontWeight: "600", color: on ? c.onAccent : c.text2 }}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone = "accent" }: { label: string; tone?: "accent" | "warn" | "danger" | "muted" }) {
  const c = useColors();
  const map = { accent: [c.accentSoft, c.accent], warn: [c.warnSoft, c.warn], danger: [c.dangerSoft, c.danger], muted: [c.cardAlt, c.text2] } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, alignSelf: "flex-start" }}>
      <Text maxFontSizeMultiplier={1.3} style={{ color: fg, fontSize: 12, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

/* ---------------- List ---------------- */
export function ListItem({ icon, iconColor, title, subtitle, right, onPress, chevron = !!onPress, destructive }: {
  icon?: IconName; iconColor?: string; title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; chevron?: boolean; destructive?: boolean;
}) {
  const c = useColors();
  const body = (
    <Row gap={12} style={{ paddingVertical: 12, paddingHorizontal: space.lg, minHeight: 56 }}>
      {icon && (
        <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: iconColor ? iconColor + "22" : c.accentSoft, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name={icon} size={18} color={iconColor ?? c.accent} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <T v="callout" c={destructive ? "danger" : "text"} style={{ fontWeight: "600" }}>{title}</T>
        {subtitle ? <T v="sub" c="text2" style={{ marginTop: 1 }}>{subtitle}</T> : null}
      </View>
      {right}
      {chevron && <Ionicons name="chevron-forward" size={18} color={c.text3} />}
    </Row>
  );
  if (!onPress) return body;
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => { haptic.tap(); onPress(); }} style={({ pressed }) => pressed && { backgroundColor: c.cardAlt }}>{body}</Pressable>;
}

export function Group({ children, title, footer }: { children: ReactNode; title?: string; footer?: string }) {
  const c = useColors();
  const items = (Array.isArray(children) ? children : [children]).flat().filter(Boolean);
  return (
    <View style={{ gap: 6 }}>
      {title && <T v="sub" c="text2" style={{ marginLeft: space.lg, textTransform: "uppercase", letterSpacing: 0.5 }}>{title}</T>}
      <View style={{ backgroundColor: c.card, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, overflow: "hidden" }}>
        {items.map((ch, i) => (
          <View key={i}>
            {i > 0 && <Divider inset={space.lg} />}
            {ch}
          </View>
        ))}
      </View>
      {footer && <T v="caption" c="text2" style={{ marginHorizontal: space.lg }}>{footer}</T>}
    </View>
  );
}

export function ToggleRow({ title, subtitle, value, onChange, icon }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void; icon?: IconName }) {
  const c = useColors();
  return (
    <ListItem icon={icon} title={title} subtitle={subtitle}
      right={<Switch accessibilityLabel={title} value={value} onValueChange={(v) => { haptic.tap(); onChange(v); }} trackColor={{ true: c.accent, false: c.track }} />} />
  );
}

/* ---------------- Inputs ---------------- */
export function Input({ label, hint, error, suffix, style, ...p }: TextInputProps & { label?: string; hint?: string; error?: string | null; suffix?: string }) {
    const c = useColors();
    return (
      <View style={{ gap: 4, flex: (style as ViewStyle)?.flex }}>
        {label && <T v="sub" c="text2" style={{ fontWeight: "600" }}>{label}</T>}
        <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.cardAlt, borderRadius: radius.sm, borderWidth: 1, borderColor: error ? c.danger : c.border, paddingHorizontal: 12, minHeight: 46 }}>
          <TextInput maxFontSizeMultiplier={1.4} placeholderTextColor={c.text3} accessibilityLabel={label}
            style={[{ flex: 1, color: c.text, fontSize: 16, paddingVertical: 10 }, style]} {...p} />
          {suffix && <T v="callout" c="text2">{suffix}</T>}
        </View>
        {error ? <T v="caption" c="danger">{error}</T> : hint ? <T v="caption" c="text2">{hint}</T> : null}
      </View>
    );
}

export function Stepper({ value, onChange, step = 1, min = 0, max = 9999, label, unit, decimals = 0 }: { value: number; onChange: (n: number) => void; step?: number; min?: number; max?: number; label?: string; unit?: string; decimals?: number }) {
  const c = useColors();
  const set = (n: number) => { const v = Math.min(max, Math.max(min, Math.round(n * 10 ** decimals) / 10 ** decimals)); haptic.tap(); onChange(v); };
  const btn = (icon: IconName, d: number, l: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={l} hitSlop={6} onPress={() => set(value + d)}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={22} color={c.accent} />
    </Pressable>
  );
  return (
    <View style={{ gap: 4 }}>
      {label && <T v="sub" c="text2" style={{ fontWeight: "600" }}>{label}</T>}
      <Row gap={12}>
        {btn("remove", -step, `Decrease ${label ?? ""}`)}
        <T v="num" style={{ minWidth: 70, textAlign: "center", fontSize: 22 }}>{value.toFixed(decimals)}{unit ? ` ${unit}` : ""}</T>
        {btn("add", step, `Increase ${label ?? ""}`)}
      </Row>
    </View>
  );
}

/* ---------------- Progress ---------------- */
export function Ring({ value, max, size = 92, stroke = 9, color, label, sub, children }: { value: number; max: number; size?: number; stroke?: number; color?: string; label?: string; sub?: string; children?: ReactNode }) {
  const c = useColors();
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`${label ?? ""} ${Math.round(value)} of ${Math.round(max)}`} accessibilityValue={{ min: 0, max: Math.round(max), now: Math.round(value) }}
      style={{ alignItems: "center", gap: 6 }}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.track} strokeWidth={stroke} fill="none" />
          {pct > 0 && (
            <Circle cx={size / 2} cy={size / 2} r={r} stroke={color ?? c.accent} strokeWidth={stroke} fill="none" strokeLinecap="round"
              strokeDasharray={`${circ * pct} ${circ}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
          )}
        </Svg>
        <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>{children}</View>
      </View>
      {label && <T v="sub" style={{ fontWeight: "600" }}>{label}</T>}
      {sub && <T v="caption" c="text2">{sub}</T>}
    </View>
  );
}

export function Bar({ value, max, color, height = 8 }: { value: number; max: number; color?: string; height?: number }) {
  const c = useColors();
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: c.track, overflow: "hidden" }}>
      <View style={{ width: `${pct * 100}%`, height, borderRadius: height / 2, backgroundColor: color ?? c.accent }} />
    </View>
  );
}

export function MacroBar({ label, value, max, color, unit = "g" }: { label: string; value: number; max: number; color?: string; unit?: string }) {
  return (
    <View style={{ gap: 5, flex: 1 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <T v="sub" c="text2">{label}</T>
        <T v="sub" style={{ fontWeight: "600", fontVariant: ["tabular-nums"] }}>{Math.round(value)} / {Math.round(max)} {unit}</T>
      </Row>
      <Bar value={value} max={max} color={color} />
    </View>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: keyof Colors }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, minWidth: 96, backgroundColor: c.cardAlt, borderRadius: radius.md, padding: 12, gap: 2 }}>
      <T v="caption" c="text2">{label}</T>
      <T v="num" c={tone ?? "text"}>{value}</T>
      {sub ? <T v="caption" c="text2">{sub}</T> : null}
    </View>
  );
}

export function Empty({ icon = "leaf-outline", title, body, action }: { icon?: IconName; title: string; body?: string; action?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ alignItems: "center", padding: space.xl, gap: 8 }}>
      <Ionicons name={icon} size={36} color={c.text3} />
      <T v="headline" center>{title}</T>
      {body && <T v="sub" c="text2" center>{body}</T>}
      {action}
    </View>
  );
}

export function Note({ children, tone = "muted", icon }: { children: ReactNode; tone?: "muted" | "warn" | "danger" | "accent"; icon?: IconName }) {
  const c = useColors();
  const bg = tone === "warn" ? c.warnSoft : tone === "danger" ? c.dangerSoft : tone === "accent" ? c.accentSoft : c.cardAlt;
  const fg = tone === "warn" ? c.warn : tone === "danger" ? c.danger : tone === "accent" ? c.accent : c.text2;
  return (
    <Row gap={8} style={{ backgroundColor: bg, borderRadius: radius.md, padding: 12, alignItems: "flex-start" }}>
      {icon && <Ionicons name={icon} size={18} color={fg} style={{ marginTop: 1 }} />}
      <T v="sub" c={fg} style={{ flex: 1 }}>{children}</T>
    </Row>
  );
}

/** Header bar for formSheet / modal screens. */
export function SheetHeader({ title, onClose, right }: { title: string; onClose?: () => void; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: "space-between", paddingTop: space.md, paddingBottom: space.sm }}>
      <T v="title2" style={{ flex: 1 }} numberOfLines={1}>{title}</T>
      {right}
      {onClose && <IconButton icon="close-circle" label="Close" onPress={onClose} size={28} />}
    </Row>
  );
}
