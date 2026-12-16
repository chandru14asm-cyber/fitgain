import { describe, expect, it } from "vitest";
import { judge, loadDietContext } from "@/core/diet/engine";
import { ensureFoodCatalog, CATALOG_VERSION } from "@/core/seed/catalogV7";
import { USDA_FOODS } from "@/core/seed/foodsUsda";
import { freshDB } from "./helpers";

describe("USDA foods (catalog v8)", () => {
  it("are installed with their source and keep unknown values unknown", async () => {
    const db = await freshDB();
    const chia = await db.foods.get("chia_seeds");
    expect(chia?.source).toMatch(/USDA FoodData Central/);
    expect(chia?.per100.kcal).toBe(486);
    // USDA lists no fibre for watermelon seeds, so the food is left out instead of guessed
    expect(USDA_FOODS.find((f) => f.id === "watermelon_seeds")).toBeUndefined();
    const cheese = await db.foods.get("cheddar_cheese");
    expect(cheese?.micros?.vitB12).toBeGreaterThan(0);
    // USDA gives no vitamin D for chia: shown as not known, not as 0
    expect(chia?.micros?.vitD).toBeUndefined();
    expect(chia?.micros?.calcium).toBe(631);
  });
  it("reach phones that already ran the v7 catalog, without overwriting anything", async () => {
    const db = await freshDB();
    const ids = USDA_FOODS.map((f) => f.id);
    for (const id of ids) await db.foods.delete(id);
    const mine = await db.foods.get("pecans");
    expect(mine).toBeUndefined();
    await db.meta.put({ key: "catalogVersion", value: 7 });
    const almonds = (await db.foods.get("almonds"))!;
    await db.foods.put({ ...almonds, name: "My almonds" });
    expect(await ensureFoodCatalog(db, { legacyInstall: true })).toBe(true);
    for (const id of ids) expect(await db.foods.get(id)).toBeTruthy();
    expect((await db.foods.get("almonds"))!.name).toBe("My almonds");
    expect((await db.meta.get("catalogVersion"))!.value).toBe(CATALOG_VERSION);
  });
  it("new nuts, seeds and buffalo stay off for the existing eggetarian default", async () => {
    const db = await freshDB();
    const ctx = await loadDietContext(db);
    for (const id of ["chia_seeds", "pecans", "buffalo_meat"]) expect(judge(ctx.foods.get(id)!, ctx).state).toBe("excluded");
    expect(judge(ctx.foods.get("tofu_firm")!, ctx).state).not.toBe("excluded");
  });
});
