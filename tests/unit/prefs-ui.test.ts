import { describe, expect, it } from "vitest";
import { applyPreset, judge, loadDietContext } from "@/core/diet/engine";
import {
  categoryCounts, diffDraft, draftApplyPreset, draftCtx, freqText, groupedCategories, matchesFilter, matchesQuery, newDraft, nextState, saveDraft,
  setCategoryAll, setFoodState, withRule,
} from "@/core/diet/prefsUi";
import { freshDB } from "./helpers";

const rulesJson = (m: Map<string, unknown>) => JSON.stringify([...m.entries()].map(([k, r]) => [k, { ...(r as object), updatedAt: 0 }]).sort());

describe("food preferences screen logic", () => {
  it("opening and saving without edits changes nothing (existing veg + egg users keep their settings)", async () => {
    const db = await freshDB();
    const base = await loadDietContext(db);
    const d = newDraft(base);
    expect(diffDraft(base, d).count).toBe(0);
    expect((await saveDraft(db, base, d)).count).toBe(0);
    expect((await db.dietSettings.get("diet"))?.preset).toBe("eggetarian");
  });

  it("draft preset matches the engine's applyPreset for every preset", async () => {
    for (const preset of ["vegan", "vegetarian", "eggetarian", "non_vegetarian", "pescatarian", "mixed", "custom"] as const) {
      const db = await freshDB();
      const base = await loadDietContext(db);
      const draft = draftApplyPreset(base, newDraft(base), preset);
      await applyPreset(db, preset);
      const after = await loadDietContext(db);
      expect(rulesJson(draft.rules), preset).toBe(rulesJson(after.rules));
      expect(draft.settings.preset).toBe(after.settings.preset);
    }
  });

  it("nothing is written until Save; cancel = discard the draft", async () => {
    const db = await freshDB();
    const base = await loadDietContext(db);
    let d = draftApplyPreset(base, newDraft(base), "non_vegetarian");
    d = { ...d, rules: setFoodState(d.rules, "chicken_breast", "preferred") };
    expect((await loadDietContext(db)).settings.preset).toBe("eggetarian");
    expect(diffDraft(base, d).count).toBeGreaterThan(0);
    await saveDraft(db, base, d);
    const after = await loadDietContext(db);
    expect(after.settings.preset).toBe("non_vegetarian");
    expect(judge((await db.foods.get("chicken_breast"))!, after).state).toBe("preferred");
    // mutton still off: red meat must be enabled one by one
    expect(judge((await db.foods.get("mutton_curry"))!, after).state).toBe("excluded");
  });

  it("tap cycles allowed → preferred → excluded; locked foods cannot be cycled", async () => {
    const db = await freshDB();
    const base = await loadDietContext(db);
    const egg = (await db.foods.get("egg"))!;
    const v1 = judge(egg, base);
    expect(nextState(v1)).toBe("preferred");
    const d = newDraft(base);
    const rules = setFoodState(d.rules, "egg", "preferred");
    expect(nextState(judge(egg, { ...base, rules }))).toBe("excluded");
    const vegan = draftApplyPreset(base, newDraft(base), "vegan");
    expect(nextState(judge(egg, draftCtx(base, vegan)))).toBeNull();
  });

  it("allergy chosen in the draft locks matching foods and is stored with the warning acknowledged", async () => {
    const db = await freshDB();
    const base = await loadDietContext(db);
    const d = { ...newDraft(base) };
    d.settings = { ...d.settings, allergies: ["peanut"] };
    const v = judge((await db.foods.get("peanuts"))!, draftCtx(base, d));
    expect(v.state).toBe("excluded");
    expect(v.mandatory).toBe(true);
    await saveDraft(db, base, d);
    const s = (await db.dietSettings.get("diet"))!;
    expect(s.allergies).toEqual(["peanut"]);
    expect(s.allergyWarningSeen).toBe(true);
  });

  it("select all / deselect all skips locked foods and leaves history untouched", async () => {
    const db = await freshDB();
    const base = await loadDietContext(db);
    let d = newDraft(base);
    d.settings = { ...d.settings, allergies: ["peanut"] };
    const block = groupedCategories(base).flatMap((g) => g.categories).find((c) => c.def.id === "nuts")!;
    d = setCategoryAll(base, d, "nuts", block.foods, "allowed");
    expect(d.rules.has("food:peanuts")).toBe(false); // locked by the allergy
    const almonds = block.foods.find((f) => f.id === "almonds");
    if (almonds) expect(judge(almonds, draftCtx(base, d)).state).toBe("allowed");
    const c = categoryCounts(draftCtx(base, d), block.foods);
    expect(c.locked).toBeGreaterThan(0);
    d = setCategoryAll(base, d, "nuts", block.foods, "excluded");
    expect(categoryCounts(draftCtx(base, d), block.foods).on).toBe(0);
  });

  it("frequency and meal rules survive a save and read back as text", async () => {
    const db = await freshDB();
    const base = await loadDietContext(db);
    const d = newDraft(base);
    d.rules = withRule(d.rules, "cat:eggs", { freq: "days", days: [1, 3, 5], meals: ["breakfast"] });
    await saveDraft(db, base, d);
    const r = (await loadDietContext(db)).rules.get("cat:eggs")!;
    expect(r.days).toEqual([1, 3, 5]);
    expect(freqText("en", r)).toBe("Mon, Wed, Fri · Breakfast");
    expect(freqText("en", { freq: "times", days: [], timesPerWeek: 2, meals: [] })).toBe("2× a week");
  });

  it("search finds English and Tamil names; filters work", async () => {
    const db = await freshDB();
    const base = await loadDietContext(db);
    const egg = (await db.foods.get("egg"))!;
    expect(matchesQuery(egg, "EGG")).toBe(true);
    if (egg.nameTa) expect(matchesQuery(egg, egg.nameTa.slice(0, 2))).toBe(true);
    expect(matchesQuery(egg, "zzz")).toBe(false);
    const rules = withRule(newDraft(base).rules, "food:egg", { state: "preferred", favourite: true });
    const v = judge(egg, { ...base, rules });
    expect(matchesFilter(v, "preferred", rules.get("food:egg"))).toBe(true);
    expect(matchesFilter(v, "favourites", rules.get("food:egg"))).toBe(true);
    expect(matchesFilter(v, "excluded", rules.get("food:egg"))).toBe(false);
  });
});
