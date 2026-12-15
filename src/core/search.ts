import type { Food } from "./types";

export function searchFoods(foods: Food[], q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return [...foods].sort((a, b) => a.name.localeCompare(b.name));
  return foods
    .map((f) => {
      const hay = [f.name, f.nameTa, ...f.aliases].join(" ").toLowerCase();
      const score = f.name.toLowerCase().startsWith(s) ? 3 : hay.includes(s) ? 2 : s.split(/\s+/).every((w) => hay.includes(w)) ? 1 : 0;
      return { f, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.f.name.localeCompare(b.f.name))
    .map((x) => x.f);
}
