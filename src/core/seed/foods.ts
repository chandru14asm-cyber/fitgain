import type { Food, Nutrients } from "../types";

/**
 * Base ingredient database.
 *
 * Primary source: ICMR-NIN Indian Food Composition Tables 2017 (IFCT 2017),
 * values per 100 g edible portion, taken from the open machine-readable copy
 * of the tables (npm @ifct2017/compositions, MIT). IFCT "carbohydrate" is
 * *available* carbohydrate (fibre is reported separately), and energy is the
 * IFCT figure in kJ converted at 4.184 kJ/kcal.
 *
 * Where IFCT has no entry (oats, toned milk, curd, soya chunks, sugar) the
 * source is named on the item and marked as "label" or "reference" (USDA).
 * Pure fats have no energy in the IFCT file, so 9 kcal/g (Atwater) is used.
 */

const KJ = 4.184;
const r1 = (n: number) => Math.round(n * 10) / 10;

function ifctN(kJ: number, protein: number, fat: number, carbs: number, fibre: number): Nutrients {
  const kcal = kJ > 0 ? kJ / KJ : protein * 4 + fat * 9 + carbs * 4 + fibre * 2;
  return { kcal: Math.round(kcal), protein: r1(protein), fat: r1(fat), carbs: r1(carbs), fibre: r1(fibre) };
}
const ifctSrc = (code: string, name: string) => `ICMR-NIN IFCT 2017, ${code} "${name}" (per 100 g edible portion)`;

type Base = Omit<Food, "aliases" | "tags" | "costLevel" | "containsEgg" | "custom" | "notes"> &
  Partial<Pick<Food, "aliases" | "tags" | "costLevel" | "containsEgg" | "notes">>;

function food(f: Base): Food {
  return {
    aliases: [],
    tags: [],
    costLevel: 1,
    containsEgg: false,
    custom: false,
    notes: "",
    ...f,
  };
}

export const BASE_FOODS: Food[] = [
  /* ---------------- Rice & grains ---------------- */
  food({
    id: "rice_raw", name: "Rice, raw (milled, white)", nameTa: "அரிசி (பச்சை)", aliases: ["ponni", "arisi", "sona masoori"],
    kind: "ingredient", state: "raw", per100: ifctN(1491, 7.94, 0.52, 78.24, 2.81), baseUnit: "g",
    unitGrams: { cup: 185, tbsp: 12 }, defaultUnit: "g", defaultQty: 60, cookedYield: 2.8,
    groceryCategory: "Rice and grains", tags: ["carb"], source: ifctSrc("A015", "Rice, raw, milled"), sourceType: "reference",
    notes: "Cooked yield of 2.8× is an estimate; it depends on water and rice variety.",
  }),
  food({
    id: "rice_parboiled", name: "Idli rice (parboiled, raw)", nameTa: "இட்லி அரிசி", aliases: ["puzhungal arisi"],
    kind: "ingredient", state: "raw", per100: ifctN(1471, 7.81, 0.55, 77.16, 3.74), baseUnit: "g",
    unitGrams: { cup: 190 }, defaultUnit: "g", defaultQty: 100, groceryCategory: "Rice and grains", tags: ["carb"],
    source: ifctSrc("A014", "Rice, parboiled, milled"), sourceType: "reference",
  }),
  food({
    id: "atta", name: "Wheat flour (atta)", nameTa: "கோதுமை மாவு", aliases: ["godhumai maavu"],
    kind: "ingredient", state: "raw", per100: ifctN(1340, 10.57, 1.53, 64.17, 11.36), baseUnit: "g",
    unitGrams: { cup: 120, tbsp: 8 }, defaultUnit: "g", defaultQty: 30, groceryCategory: "Rice and grains", tags: ["carb"],
    source: ifctSrc("A019", "Wheat flour, atta"), sourceType: "reference",
  }),
  food({
    id: "rava", name: "Semolina (rava / sooji)", nameTa: "ரவை", aliases: ["sooji", "ravai"],
    kind: "ingredient", state: "raw", per100: ifctN(1396, 11.38, 0.74, 68.43, 9.72), baseUnit: "g",
    unitGrams: { cup: 170, tbsp: 11 }, defaultUnit: "g", defaultQty: 60, groceryCategory: "Rice and grains", tags: ["carb"],
    source: ifctSrc("A022", "Wheat, semolina"), sourceType: "reference",
  }),
  food({
    id: "ragi", name: "Ragi flour (finger millet)", nameTa: "கேழ்வரகு மாவு", aliases: ["kezhvaragu", "nachni"],
    kind: "ingredient", state: "raw", per100: ifctN(1342, 7.16, 1.92, 66.82, 11.18), baseUnit: "g",
    unitGrams: { cup: 120, tbsp: 8 }, defaultUnit: "g", defaultQty: 30, groceryCategory: "Rice and grains", tags: ["carb"],
    source: ifctSrc("A010", "Ragi"), sourceType: "reference",
  }),
  food({
    id: "oats", name: "Oats, rolled (dry)", nameTa: "ஓட்ஸ்", kind: "ingredient", state: "raw",
    // USDA SR Legacy "Cereals, oats, regular and quick, not fortified, dry": 379 kcal, P 13.15, F 6.52,
    // total carbohydrate 67.7 incl. fibre 10.1 -> available 57.6
    per100: { kcal: 379, protein: 13.2, fat: 6.5, carbs: 57.6, fibre: 10.1 }, baseUnit: "g",
    unitGrams: { cup: 80, tbsp: 5 }, defaultUnit: "g", defaultQty: 40, groceryCategory: "Rice and grains", tags: ["carb"],
    costLevel: 2, source: "USDA FoodData Central SR Legacy, \"Cereals, oats, regular and quick, not fortified, dry\" (not in IFCT 2017). Carbohydrate shown as available (total minus fibre).",
    sourceType: "reference",
  }),

  /* ---------------- Pulses ---------------- */
  food({
    id: "toor_dal", name: "Toor dal (red gram dal)", nameTa: "துவரம் பருப்பு", aliases: ["thuvaram paruppu", "arhar"],
    kind: "ingredient", state: "raw", per100: ifctN(1384, 21.7, 1.56, 55.23, 9.06), baseUnit: "g",
    unitGrams: { cup: 200, tbsp: 13 }, defaultUnit: "g", defaultQty: 30, cookedYield: 3.0, groceryCategory: "Pulses",
    tags: ["protein", "pulse"], source: ifctSrc("B021", "Red gram, dal"), sourceType: "reference",
  }),
  food({
    id: "urad_dal", name: "Urad dal (black gram dal)", nameTa: "உளுத்தம் பருப்பு", aliases: ["ulundhu"],
    kind: "ingredient", state: "raw", per100: ifctN(1356, 23.06, 1.69, 51.0, 11.93), baseUnit: "g",
    unitGrams: { cup: 200, tbsp: 13 }, defaultUnit: "g", defaultQty: 25, groceryCategory: "Pulses",
    tags: ["protein", "pulse"], source: ifctSrc("B003", "Black gram, dal"), sourceType: "reference",
  }),
  food({
    id: "moong_dal", name: "Moong dal (green gram dal, split)", nameTa: "பாசிப் பருப்பு", aliases: ["pasi paruppu"],
    kind: "ingredient", state: "raw", per100: ifctN(1363, 23.88, 1.35, 52.59, 9.37), baseUnit: "g",
    unitGrams: { cup: 200, tbsp: 13 }, defaultUnit: "g", defaultQty: 30, cookedYield: 3.0, groceryCategory: "Pulses",
    tags: ["protein", "pulse"], source: ifctSrc("B010", "Green gram, dal"), sourceType: "reference",
  }),
  food({
    id: "green_gram", name: "Green gram, whole (moong)", nameTa: "பச்சைப் பயறு", aliases: ["pachai payaru", "whole moong"],
    kind: "ingredient", state: "raw", per100: ifctN(1229, 22.53, 1.14, 46.13, 17.04), baseUnit: "g",
    unitGrams: { cup: 190, tbsp: 12 }, defaultUnit: "g", defaultQty: 60, cookedYield: 2.5, groceryCategory: "Pulses",
    tags: ["protein", "pulse"], source: ifctSrc("B011", "Green gram, whole"), sourceType: "reference",
  }),
  food({
    id: "chana_dal", name: "Chana dal (Bengal gram dal)", nameTa: "கடலைப் பருப்பு", aliases: ["kadalai paruppu"],
    kind: "ingredient", state: "raw", per100: ifctN(1377, 21.55, 5.31, 46.72, 15.15), baseUnit: "g",
    unitGrams: { cup: 190, tbsp: 12 }, defaultUnit: "g", defaultQty: 30, groceryCategory: "Pulses",
    tags: ["protein", "pulse"], source: ifctSrc("B001", "Bengal gram, dal"), sourceType: "reference",
  }),
  food({
    id: "chickpea", name: "Chickpeas, white (kabuli chana, dry)", nameTa: "வெள்ளை கொண்டைக்கடலை", aliases: ["chole", "kondakadalai"],
    kind: "ingredient", state: "raw", per100: ifctN(1201, 18.77, 5.11, 39.56, 25.22), baseUnit: "g",
    unitGrams: { cup: 190, tbsp: 12 }, defaultUnit: "g", defaultQty: 65, cookedYield: 2.4, groceryCategory: "Pulses",
    tags: ["protein", "pulse"], source: ifctSrc("B002", "Bengal gram, whole") + " – used for white chickpeas too; IFCT 2017 has one whole Bengal gram entry.",
    sourceType: "reference",
  }),
  food({
    id: "black_chana", name: "Black chana (kala chana, dry)", nameTa: "கருப்பு கொண்டைக்கடலை", aliases: ["karuppu kadalai"],
    kind: "ingredient", state: "raw", per100: ifctN(1201, 18.77, 5.11, 39.56, 25.22), baseUnit: "g",
    unitGrams: { cup: 190, tbsp: 12 }, defaultUnit: "g", defaultQty: 65, cookedYield: 2.4, groceryCategory: "Pulses",
    tags: ["protein", "pulse"], source: ifctSrc("B002", "Bengal gram, whole"), sourceType: "reference",
  }),
  food({
    id: "rajma", name: "Rajma (red kidney beans, dry)", nameTa: "ராஜ்மா", kind: "ingredient", state: "raw",
    per100: ifctN(1252, 19.91, 1.77, 48.61, 16.57), baseUnit: "g", unitGrams: { cup: 185, tbsp: 12 },
    defaultUnit: "g", defaultQty: 40, cookedYield: 2.5, groceryCategory: "Pulses", tags: ["protein", "pulse"],
    source: ifctSrc("B020", "Rajmah, red"), sourceType: "reference",
  }),
  food({
    id: "soya_chunks", name: "Soya chunks (dry)", nameTa: "சோயா உருண்டை", aliases: ["meal maker", "nutrela"],
    kind: "ingredient", state: "raw", per100: { kcal: 345, protein: 52, fat: 0.5, carbs: 33, fibre: 13 }, baseUnit: "g",
    unitGrams: { cup: 45, piece: 1 }, defaultUnit: "g", defaultQty: 40, cookedYield: 3.0, groceryCategory: "Pulses",
    tags: ["protein"], costLevel: 1,
    source: "Typical Indian packet label for defatted soya chunks (not in IFCT 2017). Check your brand's label and edit.",
    sourceType: "label",
  }),
  food({
    id: "peanuts", name: "Groundnuts / peanuts (raw)", nameTa: "வேர்க்கடலை", aliases: ["verkadalai", "kadalai"],
    kind: "ingredient", state: "raw", per100: ifctN(2176, 23.65, 39.63, 17.27, 10.38), baseUnit: "g",
    unitGrams: { cup: 145, tbsp: 9 }, defaultUnit: "g", defaultQty: 30, groceryCategory: "Pulses",
    tags: ["protein", "calorie-dense"], source: ifctSrc("H012", "Ground nut"), sourceType: "reference",
    notes: "An affordable calorie-dense addition (a legume, not an expensive tree nut).",
  }),

  /* ---------------- Dairy & eggs ---------------- */
  food({
    id: "milk_toned", name: "Milk, toned (3% fat)", nameTa: "பால் (டோன்டு)", aliases: ["paal", "aavin"],
    kind: "ingredient", state: "ready", per100: { kcal: 58, protein: 3.0, fat: 3.0, carbs: 4.7, fibre: 0 }, baseUnit: "ml",
    unitGrams: { cup: 240, ml: 1, tbsp: 15, tsp: 5 }, defaultUnit: "ml", defaultQty: 250, groceryCategory: "Dairy",
    tags: ["protein", "dairy"], source: "Typical Indian toned-milk packet label (3.0% fat, 8.5% SNF). Not in IFCT 2017; edit to match your brand.",
    sourceType: "label",
  }),
  food({
    id: "milk_cow", name: "Milk, cow, whole", nameTa: "பசும் பால்", kind: "ingredient", state: "ready",
    per100: ifctN(305, 3.26, 4.48, 4.94, 0), baseUnit: "ml", unitGrams: { cup: 240, ml: 1, tbsp: 15, tsp: 5 },
    defaultUnit: "ml", defaultQty: 250, groceryCategory: "Dairy", tags: ["protein", "dairy"],
    source: ifctSrc("L002", "Milk, whole, Cow") + " – IFCT reports per 100 g; treated as per 100 ml (density ≈1.03).", sourceType: "reference",
  }),
  food({
    id: "milk_buffalo", name: "Milk, buffalo, whole", nameTa: "எருமைப் பால்", kind: "ingredient", state: "ready",
    per100: ifctN(449, 3.68, 6.58, 8.39, 0), baseUnit: "ml", unitGrams: { cup: 240, ml: 1, tbsp: 15, tsp: 5 },
    defaultUnit: "ml", defaultQty: 250, groceryCategory: "Dairy", tags: ["protein", "dairy"], costLevel: 2,
    source: ifctSrc("L001", "Milk, whole, Buffalo") + " – treated as per 100 ml.", sourceType: "reference",
  }),
  food({
    id: "curd", name: "Curd (from toned milk)", nameTa: "தயிர்", aliases: ["thayir", "dahi", "yogurt"],
    kind: "ingredient", state: "ready", per100: { kcal: 58, protein: 3.0, fat: 3.0, carbs: 4.7, fibre: 0 }, baseUnit: "g",
    unitGrams: { cup: 245, tbsp: 15 }, defaultUnit: "g", defaultQty: 200, groceryCategory: "Dairy", tags: ["protein", "dairy"],
    source: "Estimate: assumed equal to the toned milk it is set from (IFCT 2017 has no curd entry). Packet curd labels vary.",
    sourceType: "label",
  }),
  food({
    id: "paneer", name: "Paneer", nameTa: "பனீர்", kind: "ingredient", state: "ready",
    per100: ifctN(1079, 18.86, 14.78, 12.41, 0), baseUnit: "g", unitGrams: { cup: 150, piece: 20 },
    defaultUnit: "g", defaultQty: 75, groceryCategory: "Dairy", tags: ["protein", "dairy"], costLevel: 3,
    source: ifctSrc("L003", "Paneer"), sourceType: "reference",
  }),
  food({
    id: "egg", name: "Egg, whole (boiled)", nameTa: "முட்டை (வேகவைத்தது)", aliases: ["muttai", "boiled egg"],
    kind: "ingredient", state: "cooked", per100: ifctN(618, 13.43, 10.54, 0, 0), baseUnit: "g", unitGrams: { piece: 50 },
    defaultUnit: "piece", defaultQty: 2, groceryCategory: "Eggs", tags: ["protein", "egg"], containsEgg: true,
    source: ifctSrc("M004", "Egg, poultry, whole, boiled") + "; 1 egg ≈ 50 g edible (estimate, varies by egg size).",
    sourceType: "reference",
  }),
  food({
    id: "egg_raw", name: "Egg, whole (raw, for cooking)", nameTa: "முட்டை", kind: "ingredient", state: "raw",
    per100: ifctN(564, 13.28, 9.15, 0, 0), baseUnit: "g", unitGrams: { piece: 50 }, defaultUnit: "piece", defaultQty: 2,
    groceryCategory: "Eggs", tags: ["protein", "egg"], containsEgg: true,
    source: ifctSrc("M001", "Egg, poultry, whole, raw"), sourceType: "reference",
  }),

  /* ---------------- Fats ---------------- */
  food({
    id: "ghee", name: "Ghee", nameTa: "நெய்", aliases: ["nei"], kind: "ingredient", state: "ready",
    per100: ifctN(0, 0, 100, 0, 0), baseUnit: "g", unitGrams: { tsp: 5, tbsp: 14 }, defaultUnit: "tsp", defaultQty: 1,
    groceryCategory: "Cooking essentials", tags: ["fat", "calorie-dense"], costLevel: 2,
    source: ifctSrc("T013", "Ghee") + "; energy computed as 9 kcal/g (IFCT lists none).", sourceType: "reference",
  }),
  food({
    id: "oil", name: "Cooking oil (groundnut / sunflower)", nameTa: "சமையல் எண்ணெய்", aliases: ["ennai"],
    kind: "ingredient", state: "ready", per100: ifctN(0, 0, 100, 0, 0), baseUnit: "g", unitGrams: { tsp: 4.5, tbsp: 13.5, ml: 0.92 },
    defaultUnit: "tsp", defaultQty: 1, groceryCategory: "Cooking essentials", tags: ["fat"],
    source: ifctSrc("T005", "Groundnut oil") + "; energy computed as 9 kcal/g.", sourceType: "reference",
  }),
  food({
    id: "coconut_oil", name: "Coconut oil", nameTa: "தேங்காய் எண்ணெய்", kind: "ingredient", state: "ready",
    per100: ifctN(0, 0, 100, 0, 0), baseUnit: "g", unitGrams: { tsp: 4.5, tbsp: 13.5, ml: 0.92 }, defaultUnit: "tsp", defaultQty: 1,
    groceryCategory: "Cooking essentials", tags: ["fat"], source: ifctSrc("T001", "Coconut oil") + "; energy 9 kcal/g.", sourceType: "reference",
  }),
  food({
    id: "coconut", name: "Coconut, fresh (grated)", nameTa: "தேங்காய் துருவல்", aliases: ["thengai"],
    kind: "ingredient", state: "raw", per100: ifctN(1711, 3.84, 41.38, 6.3, 10.42), baseUnit: "g",
    unitGrams: { cup: 80, tbsp: 6, piece: 350 }, defaultUnit: "tbsp", defaultQty: 2, groceryCategory: "Cooking essentials",
    tags: ["fat", "calorie-dense"], source: ifctSrc("H007", "Coconut, kernel, fresh") + "; 1 coconut ≈ 350 g flesh (estimate).",
    sourceType: "reference",
  }),
  food({
    id: "jaggery", name: "Jaggery", nameTa: "வெல்லம்", aliases: ["vellam", "gur"], kind: "ingredient", state: "ready",
    per100: ifctN(1480, 1.85, 0.16, 84.87, 0), baseUnit: "g", unitGrams: { tsp: 5, tbsp: 15 }, defaultUnit: "tsp", defaultQty: 2,
    groceryCategory: "Cooking essentials", tags: ["carb"], source: ifctSrc("I001", "Jaggery, cane"), sourceType: "reference",
  }),
  food({
    id: "sugar", name: "Sugar", nameTa: "சர்க்கரை", kind: "ingredient", state: "ready",
    per100: { kcal: 387, protein: 0, fat: 0, carbs: 99.9, fibre: 0 }, baseUnit: "g", unitGrams: { tsp: 4.2, tbsp: 12.5 },
    defaultUnit: "tsp", defaultQty: 1, groceryCategory: "Cooking essentials", tags: ["carb"],
    source: "USDA FoodData Central SR Legacy, \"Sugars, granulated\" (not in IFCT 2017).", sourceType: "reference",
  }),
  food({
    id: "tamarind", name: "Tamarind pulp", nameTa: "புளி", kind: "ingredient", state: "raw",
    per100: ifctN(1207, 2.92, 0.15, 67.35, 5.31), baseUnit: "g", unitGrams: { tbsp: 15 }, defaultUnit: "g", defaultQty: 10,
    groceryCategory: "Cooking essentials", source: ifctSrc("E064", "Tamarind, pulp"), sourceType: "reference",
  }),

  /* ---------------- Vegetables ---------------- */
  ...(
    [
      ["potato", "Potato", "உருளைக்கிழங்கு", ["urulai"], [292, 1.54, 0.23, 14.89, 1.71], "F006", "Potato, brown skin, big", { piece: 150, cup: 150 }],
      ["sweet_potato", "Sweet potato", "சர்க்கரைவள்ளிக் கிழங்கு", ["sakkaravalli"], [456, 1.33, 0.26, 24.25, 3.99], "F013", "Sweet potato, brown skin", { piece: 150, cup: 135 }],
      ["carrot", "Carrot", "கேரட்", [], [139, 0.95, 0.47, 5.55, 4.18], "F002", "Carrot, orange", { piece: 70, cup: 110 }],
      ["beetroot", "Beetroot", "பீட்ரூட்", [], [149, 1.95, 0.14, 6.18, 3.31], "F001", "Beet root", { piece: 120, cup: 135 }],
      ["beans", "Beans (French beans)", "பீன்ஸ்", [], [102, 2.49, 0.26, 2.68, 4.38], "D049", "French beans, country", { cup: 100 }],
      ["cabbage", "Cabbage", "முட்டைக்கோஸ்", ["muttaikose"], [90, 1.36, 0.12, 3.25, 2.76], "C015", "Cabbage, green", { cup: 90 }],
      ["drumstick_leaves", "Drumstick leaves (murungai keerai)", "முருங்கைக் கீரை", ["moringa", "murungai"], [282, 6.41, 1.64, 5.62, 8.21], "C019", "Drumstick leaves", { cup: 25 }],
      ["spinach", "Spinach / keerai (palak)", "பசலைக் கீரை", ["keerai", "palak"], [102, 2.14, 0.64, 2.05, 2.38], "C033", "Spinach", { cup: 30 }],
      ["amaranth", "Amaranth leaves (mulai keerai)", "முளைக் கீரை", ["mulai keerai", "thandu keerai"], [128, 3.29, 0.65, 2.28, 4.41], "C002", "Amaranth leaves, green", { cup: 30 }],
      ["green_peas", "Green peas, fresh", "பச்சைப் பட்டாணி", ["pattani"], [340, 7.25, 0.13, 11.88, 6.32], "D061", "Peas, fresh", { cup: 145 }],
      ["onion", "Onion", "வெங்காயம்", ["vengayam"], [201, 1.5, 0.24, 9.56, 2.45], "G017", "Onion, big", { piece: 100, cup: 160 }],
      ["tomato", "Tomato", "தக்காளி", ["thakkali"], [82, 0.9, 0.47, 2.71, 1.77], "D076", "Tomato, ripe, local", { piece: 90, cup: 180 }],
      ["drumstick", "Drumstick (murungakkai)", "முருங்கைக்காய்", [], [123, 2.62, 0.12, 3.76, 6.83], "D046", "Drumstick", { piece: 40 }],
      ["brinjal", "Brinjal (kathirikai)", "கத்தரிக்காய்", ["eggplant"], [106, 1.48, 0.32, 3.52, 3.98], "D031", "Brinjal - all varieties", { piece: 60, cup: 80 }],
      ["ash_gourd", "Ash gourd / mixed gourds", "பூசணிக்காய்", [], [73, 0.79, 0.14, 2.84, 3.37], "D001", "Ash gourd", { cup: 120 }],
      ["curry_leaves", "Curry leaves", "கறிவேப்பிலை", [], [266, 7.41, 1.06, 4.51, 16.83], "G010", "Curry leaves", { tbsp: 2 }],
    ] as const
  ).map(([id, name, nameTa, aliases, n, code, label, unitGrams]) =>
    food({
      id, name, nameTa, aliases: [...aliases], kind: "ingredient", state: "raw",
      per100: ifctN(n[0], n[1], n[2], n[3], n[4]), baseUnit: "g", unitGrams: { ...unitGrams },
      defaultUnit: "g", defaultQty: 100, groceryCategory: "Vegetables", tags: ["vegetable"],
      source: ifctSrc(code, label), sourceType: "reference",
    }),
  ),

  /* ---------------- Fruits ---------------- */
  food({
    id: "banana", name: "Banana, ripe (robusta)", nameTa: "வாழைப்பழம்", aliases: ["vazhaipazham"],
    kind: "ingredient", state: "ready", per100: ifctN(440, 1.23, 0.33, 23.63, 1.94), baseUnit: "g",
    unitGrams: { piece: 100, cup: 150 }, defaultUnit: "piece", defaultQty: 1, groceryCategory: "Fruits", tags: ["fruit", "carb"],
    source: ifctSrc("E012", "Banana, ripe, robusta") + "; 1 medium banana ≈ 100 g edible (estimate).", sourceType: "reference",
  }),
  food({
    id: "guava", name: "Guava (white flesh)", nameTa: "கொய்யா", aliases: ["koyya"], kind: "ingredient", state: "ready",
    per100: ifctN(135, 1.44, 0.32, 5.13, 8.59), baseUnit: "g", unitGrams: { piece: 150, cup: 165 }, defaultUnit: "piece", defaultQty: 1,
    groceryCategory: "Fruits", tags: ["fruit"], source: ifctSrc("E028", "Guava, white flesh") + "; 1 medium ≈ 150 g (estimate).",
    sourceType: "reference",
  }),
  food({
    id: "papaya", name: "Papaya, ripe", nameTa: "பப்பாளி", kind: "ingredient", state: "ready",
    per100: ifctN(100, 0.42, 0.16, 4.61, 2.83), baseUnit: "g", unitGrams: { cup: 145 }, defaultUnit: "g", defaultQty: 200,
    groceryCategory: "Fruits", tags: ["fruit"], source: ifctSrc("E049", "Papaya, ripe"), sourceType: "reference",
  }),
  food({
    id: "orange", name: "Orange (pulp)", nameTa: "ஆரஞ்சு", kind: "ingredient", state: "ready",
    per100: ifctN(156, 0.7, 0.13, 7.92, 1.29), baseUnit: "g", unitGrams: { piece: 130, cup: 180 }, defaultUnit: "piece", defaultQty: 1,
    groceryCategory: "Fruits", tags: ["fruit"], source: ifctSrc("E047", "Orange, pulp") + "; 1 medium ≈ 130 g edible (estimate).",
    sourceType: "reference",
  }),
];
