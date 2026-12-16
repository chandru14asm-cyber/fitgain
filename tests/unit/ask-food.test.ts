import { describe, expect, it } from "vitest";
import { ask, confirmEntry, parseCommand, undoEntry } from "@/core/ask";
import { applyPreset, saveDietSettings, setRule } from "@/core/diet/engine";
import { getDayMeals, materializeDay } from "@/core/mealLog";
import { todayKey, addDays } from "@/core/time";
import { freshDB } from "./helpers";

const T = todayKey();

describe("Ask FitGain: food preferences", () => {
  it("parses the spec's example commands", () => {
    const p = (s: string) => parseCommand(s, T).intent;
    expect(p("Suggest a chicken-based dinner")).toBe("food_suggest");
    expect(p("Create a vegetarian meal for tomorrow")).toBe("food_suggest");
    expect(p("Which enabled fish varieties are within my budget?")).toBe("food_budget");
    expect(p("Add almonds and pumpkin seeds to my breakfast")).toBe("food_add");
    expect(p("Replace today's chicken meal with an egg-based meal")).toBe("food_replace");
    expect(p("Prepare a weekly plan with fish twice a week")).toBe("food_plan");
    expect(p("Generate a high-protein Indian meal without dairy")).toBe("food_suggest");
    expect(p("Compare the nutritional values of chicken, eggs and soya chunks")).toBe("food_compare");
    // existing commands still work
    expect(p("What should I eat next?")).toBe("next_meal");
    expect(p("Add 500 ml water")).toBe("add_water");
    expect(p("Which plan days are low in protein?")).toBe("protein_plan");
  });
  it("refuses chicken when chicken is not allowed, suggests it when it is", async () => {
    const db = await freshDB();
    const no = await ask(db, "Suggest a chicken-based dinner");
    expect(no.answer).toMatch(/can't/);
    expect(no.proposal).toBeNull();
    await applyPreset(db, "non_vegetarian");
    const yes = await ask(db, "Suggest a chicken-based dinner");
    expect(yes.answer.toLowerCase()).toMatch(/chicken/);
    expect(yes.proposal?.action).toBe("food_apply_draft");
  });
  it("vegetarian request narrows a non-veg diet for one answer; 'without dairy' removes dairy", async () => {
    const db = await freshDB();
    await applyPreset(db, "non_vegetarian");
    const r = await ask(db, "Create a vegetarian lunch for tomorrow without dairy");
    expect(r.answer).not.toMatch(/chicken|fish|egg|mutton|prawn|curd|milk|paneer/i);
  });
  it("vegan users are never offered animal foods by Ask", async () => {
    const db = await freshDB();
    await applyPreset(db, "vegan");
    for (const q of ["Suggest a high-protein dinner", "Create a breakfast for tomorrow"]) {
      const r = await ask(db, q);
      expect(r.answer, q).not.toMatch(/egg|milk|curd|paneer|ghee|chicken|fish|omelette|bhurji \(2 eggs\)/i);
    }
    const r = await ask(db, "Suggest a chicken dinner");
    expect(r.answer).toMatch(/can't/);
  });
  it("adds foods to a meal only after confirmation, and undo restores it", async () => {
    const db = await freshDB();
    await applyPreset(db, "vegetarian");
    await setRule(db, "cat:nuts", { state: "allowed" });
    await setRule(db, "cat:seeds", { state: "allowed" });
    const r = await ask(db, "Add almonds and flax seeds to my breakfast tomorrow");
    expect(r.proposal?.action).toBe("food_add_items");
    const day = addDays(T, 1);
    await materializeDay(db, day);
    const before = JSON.stringify(await getDayMeals(db, day));
    const applied = await confirmEntry(db, r.id);
    const bf = (await getDayMeals(db, day)).find((m) => m.slot === "breakfast")!;
    expect(bf.items.map((i) => i.foodId)).toEqual(expect.arrayContaining(["almonds", "flax_seeds"]));
    await undoEntry(db, applied.id);
    expect(JSON.stringify(await getDayMeals(db, day))).toBe(before);
  });
  it("won't add a food the person is allergic to", async () => {
    const db = await freshDB();
    await applyPreset(db, "vegetarian");
    await saveDietSettings(db, { allergies: ["tree_nut"] });
    const r = await ask(db, "Add almonds to my breakfast");
    expect(r.proposal).toBeNull();
    expect(r.answer).toMatch(/not allowed/);
  });
  it("weekly plan with fish twice a week has fish on two days and applies to dates only", async () => {
    const db = await freshDB();
    await applyPreset(db, "pescatarian");
    const tpl = JSON.stringify(await db.mealTemplates.toArray());
    const r = await ask(db, "Prepare a weekly plan with fish twice a week");
    expect(r.answer).toMatch(/Fish on 2 days/);
    await confirmEntry(db, r.id);
    expect(JSON.stringify(await db.mealTemplates.toArray())).toBe(tpl);
  });
  it("compares foods and says when a nutrient is not known", async () => {
    const db = await freshDB();
    const r = await ask(db, "Compare chicken breast, egg and soya chunks");
    expect(r.answer).toMatch(/Chicken breast/);
    expect(r.answer).toMatch(/B12 not known/);
  });
});
