import { describe, expect, it } from "vitest";
import { applyPreset, judge, loadDietContext, saveDietSettings, setRule } from "@/core/diet/engine";
import { freshDB } from "./helpers";

const state = async (db: Awaited<ReturnType<typeof freshDB>>, id: string) => judge((await db.foods.get(id))!, await loadDietContext(db)).state;

describe("diet engine base", () => {
  it("new catalog is added and existing users start eggetarian with meat/fish/new nuts off", async () => {
    const db = await freshDB();
    expect(await db.foods.get("chicken_breast")).toBeTruthy();
    expect(await db.foods.get("chicken_curry")).toBeTruthy();
    expect((await db.foods.get("egg"))?.micros?.calcium).toBeGreaterThan(0);
    expect((await db.foods.get("chicken_breast"))?.micros?.vitB12).toBeUndefined(); // missing, not zero
    expect((await db.dietSettings.get("diet"))?.preset).toBe("eggetarian");
    for (const id of ["chicken_breast", "sardine", "goat_shoulder", "almonds", "flax_seeds", "chicken_curry"]) expect(await state(db, id), id).toBe("excluded");
    for (const id of ["egg", "peanuts", "idli", "omelette", "paneer", "coconut"]) expect(await state(db, id), id).toBe("allowed");
  });
  it("vegan excludes every animal food and dish", async () => {
    const db = await freshDB();
    await applyPreset(db, "vegan");
    for (const id of ["egg", "omelette", "milk_toned", "curd", "paneer", "ghee", "chicken_breast", "banana_milkshake"]) expect(await state(db, id), id).toBe("excluded");
    for (const id of ["idli", "peanuts", "almonds", "horse_gram_sundal"]) expect(await state(db, id), id).toBe("allowed");
  });
  it("non-veg keeps red meats off until each is turned on", async () => {
    const db = await freshDB();
    await applyPreset(db, "non_vegetarian");
    expect(await state(db, "chicken_curry")).toBe("allowed");
    expect(await state(db, "mutton_curry")).toBe("excluded");
    await setRule(db, "cat:goat", { state: "allowed" });
    expect(await state(db, "mutton_curry")).toBe("allowed");
    expect(await state(db, "beef_fry")).toBe("excluded");
  });
  it("allergies are mandatory even over a preferred setting", async () => {
    const db = await freshDB();
    await applyPreset(db, "vegetarian");
    await setRule(db, "food:almonds", { state: "preferred" });
    await saveDietSettings(db, { allergies: ["tree_nut"] });
    const v = judge((await db.foods.get("mixed_nuts"))!, await loadDietContext(db));
    expect(v.state).toBe("excluded");
    expect(v.mandatory).toBe(true);
  });
});

describe("dish micronutrients", () => {
  it("are computed from ingredients only when every ingredient has the value", async () => {
    const db = await freshDB();
    const curry = (await db.foods.get("chicken_curry"))!;
    expect(curry.micros?.iron).toBeGreaterThan(0);
    expect(curry.micros?.vitB12).toBeUndefined();
    const soya = (await db.foods.get("soya_curry"))!; // soya chunks come from a label with no micronutrients
    expect(soya.micros?.iron).toBeUndefined();
  });
});
