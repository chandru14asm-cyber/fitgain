import { translate, type StrKey } from "@/core/i18n";
import { usePrefs } from "./hooks";

export function useT() {
  const p = usePrefs();
  const lang = p?.language ?? "en";
  return { lang, t: (k: StrKey) => translate(lang, k) };
}
