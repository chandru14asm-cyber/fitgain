import type { Food, Recipe, RecipeIngredient, Unit } from "../types";
import { recipeNutrition, round } from "../nutrition";

/**
 * Standard home recipes. Every cooked dish in the app gets its nutrition by
 * running its recipe through the recipe calculator (raw ingredients from
 * IFCT 2017, oil, and total cooked yield). These values are ESTIMATES: real
 * dishes vary with oil, water and portion size. Edit the recipe to match yours.
 */
export interface DishSpec {
  id: string; // food id of the dish
  name: string;
  nameTa: string;
  aliases?: string[];
  ing: [string, number, Unit?][];
  yieldG: number | null;
  servings: number;
  servingLabel: string;
  units: { cup?: number; piece?: number; tbsp?: number };
  defaultUnit: Unit;
  defaultQty: number;
  prep: number;
  cook: number;
  steps: string[];
  collection?: boolean;
  containsEgg?: boolean;
  tags?: string[];
}

const D: DishSpec[] = [
  {
    id: "rice_cooked", name: "Rice, cooked (white)", nameTa: "சாதம்", aliases: ["sadam", "annam", "steamed rice"],
    ing: [["rice_raw", 100]], yieldG: 280, servings: 1.75, servingLabel: "1 cup cooked (≈160 g)",
    units: { cup: 160 }, defaultUnit: "cup", defaultQty: 2, prep: 5, cook: 20,
    steps: ["Wash rice 2–3 times.", "Cook with about 2.5× water until soft (pressure cooker 3 whistles)."],
    tags: ["carb"],
  },
  {
    id: "idli", name: "Idli", nameTa: "இட்லி", ing: [["rice_parboiled", 300], ["urad_dal", 75]], yieldG: 990, servings: 22,
    servingLabel: "1 idli (≈45 g)", units: { piece: 45 }, defaultUnit: "piece", defaultQty: 4, prep: 720, cook: 15,
    steps: ["Soak idli rice and urad dal separately for 5 hours.", "Grind, mix with salt and ferment overnight.", "Steam in greased idli plates for 10–12 minutes."],
  },
  {
    id: "dosa", name: "Dosa (plain, with oil)", nameTa: "தோசை", aliases: ["dosai"],
    ing: [["rice_parboiled", 300], ["urad_dal", 75], ["oil", 60, "g"]], yieldG: 960, servings: 12,
    servingLabel: "1 dosa (≈80 g, 1 tsp oil)", units: { piece: 80 }, defaultUnit: "piece", defaultQty: 3, prep: 720, cook: 20,
    steps: ["Use fermented idli/dosa batter.", "Spread a ladle thinly on a hot tawa.", "Drizzle about 1 tsp oil and cook until crisp."],
  },
  {
    id: "adai", name: "Adai dosa", nameTa: "அடை", collection: true,
    ing: [["rice_raw", 100], ["toor_dal", 50], ["chana_dal", 50], ["urad_dal", 25], ["onion", 60], ["curry_leaves", 5], ["oil", 40, "g"]],
    yieldG: 720, servings: 8, servingLabel: "1 adai (≈90 g)", units: { piece: 90 }, defaultUnit: "piece", defaultQty: 3, prep: 240, cook: 25,
    steps: [
      "Soak rice, toor dal, chana dal and urad dal together for 3–4 hours.",
      "Grind coarsely with dry chilli, ginger and salt. No fermentation needed.",
      "Mix in chopped onion and curry leaves.",
      "Spread thicker than dosa on a hot tawa, add oil around the edges and cook both sides until golden.",
    ],
    tags: ["protein"],
  },
  {
    id: "chapati", name: "Chapati", nameTa: "சப்பாத்தி", aliases: ["roti", "phulka"],
    ing: [["atta", 300], ["oil", 20, "g"]], yieldG: 400, servings: 10, servingLabel: "1 chapati (≈40 g, 30 g atta)",
    units: { piece: 40 }, defaultUnit: "piece", defaultQty: 3, prep: 20, cook: 20,
    steps: ["Knead atta with water, a little oil and salt; rest 15 minutes.", "Roll into thin discs.", "Cook on a hot tawa, flipping until puffed with brown spots."],
  },
  {
    id: "ven_pongal", name: "Ven pongal", nameTa: "வெண் பொங்கல்",
    ing: [["rice_raw", 100], ["moong_dal", 50], ["ghee", 20, "g"]], yieldG: 600, servings: 3,
    servingLabel: "1 cup (≈200 g)", units: { cup: 200 }, defaultUnit: "cup", defaultQty: 1.5, prep: 5, cook: 25,
    steps: ["Dry roast moong dal lightly.", "Pressure-cook rice and dal with 4× water until mushy.", "Temper pepper, cumin, ginger and curry leaves in ghee and mix in."],
  },
  {
    id: "upma", name: "Vegetable upma", nameTa: "காய்கறி உப்புமா",
    ing: [["rava", 120], ["oil", 20, "g"], ["onion", 60], ["carrot", 40], ["green_peas", 40]], yieldG: 500, servings: 2,
    servingLabel: "1 serving (≈250 g)", units: { cup: 200 }, defaultUnit: "cup", defaultQty: 1.25, prep: 10, cook: 15,
    steps: ["Dry roast rava.", "Temper mustard, urad dal, curry leaves in oil; sauté onion and vegetables.", "Add 2.5× boiling water and salt, stir in rava and cook covered."],
  },
  {
    id: "sambar", name: "Sambar", nameTa: "சாம்பார்",
    ing: [["toor_dal", 60], ["drumstick", 40], ["onion", 60], ["tomato", 60], ["ash_gourd", 80], ["tamarind", 10], ["oil", 10, "g"]],
    yieldG: 960, servings: 4, servingLabel: "1 cup (≈240 g, 15 g dal)", units: { cup: 240 }, defaultUnit: "cup", defaultQty: 1, prep: 10, cook: 30,
    steps: ["Pressure-cook toor dal.", "Boil vegetables in tamarind water with sambar powder.", "Add mashed dal, simmer, and temper with mustard and curry leaves."],
  },
  {
    id: "sambar_dal_rich", name: "Sambar, dal-rich", nameTa: "பருப்பு அதிகமான சாம்பார்",
    ing: [["toor_dal", 120], ["drumstick", 40], ["onion", 60], ["tomato", 60], ["ash_gourd", 60], ["tamarind", 10], ["oil", 10, "g"]],
    yieldG: 960, servings: 4, servingLabel: "1 cup (≈240 g, 30 g dal)", units: { cup: 240 }, defaultUnit: "cup", defaultQty: 1, prep: 10, cook: 30,
    steps: ["As sambar, but with double the toor dal."],
    tags: ["protein"],
  },
  {
    id: "rasam", name: "Rasam", nameTa: "ரசம்",
    ing: [["tamarind", 10], ["tomato", 100], ["toor_dal", 15], ["oil", 5, "g"]], yieldG: 720, servings: 3,
    servingLabel: "1 cup (≈240 g)", units: { cup: 240 }, defaultUnit: "cup", defaultQty: 1, prep: 5, cook: 15,
    steps: ["Boil tamarind water with tomato, rasam powder and salt.", "Add dal water, bring to froth, temper."],
  },
  {
    id: "dal", name: "Dal / paruppu (toor)", nameTa: "பருப்பு", aliases: ["paruppu", "dal tadka", "dhal"],
    ing: [["toor_dal", 60], ["onion", 40], ["tomato", 40], ["oil", 5, "g"]], yieldG: 480, servings: 2,
    servingLabel: "1 cup (≈240 g, 30 g raw dal)", units: { cup: 240 }, defaultUnit: "cup", defaultQty: 1, prep: 5, cook: 20,
    steps: ["Pressure-cook toor dal with turmeric.", "Sauté onion and tomato, add mashed dal and temper."],
    tags: ["protein"],
  },
  {
    id: "keerai_kootu", name: "Keerai kootu", nameTa: "கீரை கூட்டு",
    ing: [["spinach", 150], ["moong_dal", 40], ["coconut", 15], ["onion", 30], ["oil", 5, "g"]], yieldG: 480, servings: 2,
    servingLabel: "1 cup (≈240 g)", units: { cup: 240 }, defaultUnit: "cup", defaultQty: 1, prep: 10, cook: 20,
    steps: ["Cook moong dal till soft.", "Cook chopped greens, add dal and ground coconut-cumin paste.", "Temper with mustard and urad dal."],
  },
  ...(
    [
      ["beetroot_poriyal", "Beetroot poriyal", "பீட்ரூட் பொரியல்", [["beetroot", 250]]],
      ["carrot_poriyal", "Carrot poriyal", "கேரட் பொரியல்", [["carrot", 250]]],
      ["beans_poriyal", "Beans poriyal", "பீன்ஸ் பொரியல்", [["beans", 250]]],
      ["cabbage_poriyal", "Cabbage poriyal", "முட்டைக்கோஸ் பொரியல்", [["cabbage", 250]]],
      ["keerai_poriyal", "Keerai poriyal", "கீரை பொரியல்", [["amaranth", 250]]],
      ["veg_poriyal", "Vegetable poriyal (mixed)", "காய்கறி பொரியல்", [["carrot", 100], ["beans", 100], ["cabbage", 50]]],
    ] as [string, string, string, [string, number][]][]
  ).map(
    ([id, name, nameTa, veg]): DishSpec => ({
      id, name, nameTa, aliases: ["poriyal"],
      ing: [...veg, ["onion", 30], ["coconut", 15], ["oil", 10, "g"]] as [string, number, Unit?][],
      yieldG: id === "keerai_poriyal" ? 160 : 240, servings: 2, servingLabel: "1 serving (≈1 cup)",
      units: { cup: id === "keerai_poriyal" ? 80 : 120 }, defaultUnit: "cup", defaultQty: 1, prep: 10, cook: 15,
      steps: ["Temper mustard, urad dal and curry leaves in oil.", "Add onion and chopped vegetable, a sprinkle of water and salt; cook covered.", "Finish with grated coconut."],
      tags: ["vegetable"],
    }),
  ),
  {
    id: "potato_roast", name: "Potato roast", nameTa: "உருளைக்கிழங்கு வறுவல்",
    ing: [["potato", 250], ["oil", 15, "g"]], yieldG: 200, servings: 2, servingLabel: "1 serving (≈100 g)",
    units: { cup: 130 }, defaultUnit: "cup", defaultQty: 0.75, prep: 10, cook: 20,
    steps: ["Parboil potato cubes.", "Roast in oil with chilli powder, turmeric and salt until crisp."],
  },
  {
    id: "avial", name: "Vegetable avial", nameTa: "அவியல்",
    ing: [["carrot", 80], ["beans", 80], ["ash_gourd", 100], ["drumstick", 40], ["potato", 50], ["coconut", 50], ["curd", 60], ["coconut_oil", 10, "g"]],
    yieldG: 470, servings: 3, servingLabel: "1 cup (≈155 g)", units: { cup: 155 }, defaultUnit: "cup", defaultQty: 1, prep: 15, cook: 20,
    steps: ["Cook vegetable batons with salt and little water.", "Add ground coconut-cumin-chilli paste.", "Stir in beaten curd off the heat and finish with coconut oil and curry leaves."],
  },
  {
    id: "veg_kurma", name: "Vegetable kurma", nameTa: "காய்கறி குருமா",
    ing: [["potato", 100], ["carrot", 60], ["beans", 60], ["green_peas", 50], ["onion", 60], ["tomato", 60], ["coconut", 30], ["oil", 12, "g"]],
    yieldG: 480, servings: 3, servingLabel: "1 cup (≈160 g)", units: { cup: 160 }, defaultUnit: "cup", defaultQty: 1, prep: 15, cook: 25,
    steps: ["Sauté onion and tomato.", "Add vegetables and ground coconut-fennel paste with water.", "Simmer until vegetables are soft."],
  },
  {
    id: "mixed_veg_curry", name: "Mixed vegetable curry", nameTa: "கலவை காய்கறி கறி", aliases: ["vegetable curry", "mixed vegetables"],
    ing: [["carrot", 80], ["beans", 80], ["potato", 80], ["green_peas", 40], ["onion", 40], ["tomato", 40], ["oil", 10, "g"]],
    yieldG: 340, servings: 2, servingLabel: "1 cup (≈170 g)", units: { cup: 170 }, defaultUnit: "cup", defaultQty: 1, prep: 10, cook: 20,
    steps: ["Sauté onion and tomato with spices.", "Add vegetables, salt and a little water; cook covered until soft."],
  },
  {
    id: "soya_curry", name: "Soya chunks curry / gravy / masala", nameTa: "சோயா கறி", aliases: ["meal maker curry", "soya chunks masala", "soya gravy"],
    collection: true,
    ing: [["soya_chunks", 80], ["onion", 120], ["tomato", 140], ["oil", 15, "g"]], yieldG: 520, servings: 2,
    servingLabel: "1 serving (≈260 g, 40 g dry soya)", units: { cup: 260 }, defaultUnit: "cup", defaultQty: 1, prep: 15, cook: 25,
    steps: [
      "Boil soya chunks in salted water for 5 minutes; squeeze out water twice.",
      "Sauté onion, ginger-garlic, then tomato until mushy.",
      "Add chilli, coriander and garam masala powders, the soya chunks and ½ cup water.",
      "Simmer 8–10 minutes until thick.",
    ],
    tags: ["protein"],
  },
  {
    id: "rajma_gravy", name: "Rajma gravy", nameTa: "ராஜ்மா கிரேவி",
    ing: [["rajma", 160], ["onion", 100], ["tomato", 150], ["oil", 15, "g"]], yieldG: 960, servings: 4,
    servingLabel: "1 cup (≈240 g, 40 g dry rajma)", units: { cup: 240 }, defaultUnit: "cup", defaultQty: 1, prep: 480, cook: 40,
    steps: ["Soak rajma overnight; pressure-cook until very soft (at least 6 whistles).", "Cook onion-tomato masala, add rajma and simmer 10 minutes."],
    tags: ["protein"],
  },
  {
    id: "channa_masala", name: "Channa masala / gravy", nameTa: "சன்னா மசாலா", aliases: ["chole", "channa gravy"],
    ing: [["chickpea", 160], ["onion", 100], ["tomato", 150], ["oil", 15, "g"]], yieldG: 960, servings: 4,
    servingLabel: "1 cup (≈240 g, 40 g dry chickpeas)", units: { cup: 240 }, defaultUnit: "cup", defaultQty: 1, prep: 480, cook: 35,
    steps: ["Soak chickpeas overnight and pressure-cook.", "Cook onion-tomato masala, add chickpeas and simmer."],
    tags: ["protein"],
  },
  {
    id: "chickpea_sundal", name: "Chickpea sundal", nameTa: "கொண்டைக்கடலை சுண்டல்", collection: true,
    ing: [["chickpea", 65], ["coconut", 10], ["oil", 3, "g"], ["curry_leaves", 2]], yieldG: 175, servings: 1,
    servingLabel: "1 cup cooked (≈175 g, 65 g dry)", units: { cup: 175 }, defaultUnit: "cup", defaultQty: 1, prep: 480, cook: 20,
    steps: ["Soak chickpeas overnight; pressure-cook with salt until soft.", "Temper mustard, urad dal, red chilli and curry leaves in oil.", "Add chickpeas and grated coconut; toss."],
    tags: ["protein", "snack"],
  },
  {
    id: "green_gram_sundal", name: "Green gram sundal", nameTa: "பச்சைப் பயறு சுண்டல்", collection: true,
    ing: [["green_gram", 60], ["coconut", 10], ["oil", 3, "g"]], yieldG: 165, servings: 1,
    servingLabel: "1 cup cooked (≈165 g, 60 g dry)", units: { cup: 165 }, defaultUnit: "cup", defaultQty: 1, prep: 240, cook: 15,
    steps: ["Soak whole green gram 4 hours (or overnight).", "Pressure-cook 2 whistles so it stays whole.", "Temper and toss with coconut."],
    tags: ["protein", "snack"],
  },
  {
    id: "black_chana_sundal", name: "Black chana sundal", nameTa: "கருப்பு கொண்டைக்கடலை சுண்டல்",
    ing: [["black_chana", 65], ["coconut", 10], ["oil", 3, "g"]], yieldG: 175, servings: 1,
    servingLabel: "1 cup cooked (≈175 g, 65 g dry)", units: { cup: 175 }, defaultUnit: "cup", defaultQty: 1, prep: 480, cook: 25,
    steps: ["Soak black chana overnight and pressure-cook.", "Temper and toss with coconut."],
    tags: ["protein", "snack"],
  },
  {
    id: "boiled_green_gram", name: "Boiled green gram", nameTa: "வேகவைத்த பச்சைப் பயறு",
    ing: [["green_gram", 60]], yieldG: 150, servings: 1, servingLabel: "1 cup cooked (≈150 g, 60 g dry)",
    units: { cup: 150 }, defaultUnit: "cup", defaultQty: 1, prep: 240, cook: 15,
    steps: ["Soak and pressure-cook whole green gram with salt."], tags: ["protein", "snack"],
  },
  {
    id: "omelette", name: "Omelette (2 eggs)", nameTa: "ஆம்லெட்", containsEgg: true,
    ing: [["egg_raw", 2, "piece"], ["onion", 20], ["oil", 5, "g"]], yieldG: 115, servings: 1,
    servingLabel: "2-egg omelette", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 5, cook: 5,
    steps: ["Beat eggs with onion, chilli and salt.", "Cook in 1 tsp oil on both sides."], tags: ["protein"],
  },
  {
    id: "egg_bhurji", name: "Egg bhurji (2 eggs)", nameTa: "முட்டை புர்ஜி", containsEgg: true, collection: true,
    ing: [["egg_raw", 2, "piece"], ["onion", 30], ["tomato", 30], ["oil", 7, "g"]], yieldG: 150, servings: 1,
    servingLabel: "2-egg bhurji", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 5, cook: 8,
    steps: ["Sauté onion, green chilli and tomato in oil.", "Add turmeric, pepper and salt.", "Pour in beaten eggs and scramble until just set."],
    tags: ["protein"],
  },
  {
    id: "banana_milkshake", name: "Banana milkshake", nameTa: "வாழைப்பழ மில்க் ஷேக்",
    ing: [["banana", 1, "piece"], ["milk_toned", 250, "ml"]], yieldG: 350, servings: 1, servingLabel: "1 glass (≈350 ml)",
    units: {}, defaultUnit: "serving", defaultQty: 1, prep: 5, cook: 0,
    steps: ["Blend banana with chilled milk. Add a pinch of cardamom; no sugar needed."], tags: ["drink"],
  },
  {
    id: "veg_biryani", name: "Vegetable biryani", nameTa: "காய்கறி பிரியாணி",
    ing: [["rice_raw", 80], ["carrot", 40], ["beans", 30], ["green_peas", 30], ["potato", 40], ["onion", 40], ["curd", 20], ["oil", 15, "g"]],
    yieldG: 400, servings: 1, servingLabel: "1 plate (≈400 g, 80 g raw rice ≈ 2 cups cooked)", units: { cup: 200 },
    defaultUnit: "serving", defaultQty: 1, prep: 20, cook: 30,
    steps: ["Sauté whole spices, onion and vegetables in oil.", "Add washed rice, curd, mint and 2× water.", "Cook covered (pressure cooker 2 whistles)."],
  },
  {
    id: "coconut_chutney", name: "Coconut chutney", nameTa: "தேங்காய் சட்னி",
    ing: [["coconut", 40], ["chana_dal", 10], ["oil", 3, "g"]], yieldG: 100, servings: 2, servingLabel: "1 serving (≈50 g, 3 tbsp)",
    units: { tbsp: 17 }, defaultUnit: "serving", defaultQty: 1, prep: 5, cook: 5,
    steps: ["Grind coconut, roasted gram, green chilli and salt with water.", "Temper with mustard and curry leaves."],
  },
  {
    id: "seasonal_fruit", name: "Seasonal fruit bowl (mixed)", nameTa: "பருவகால பழங்கள்",
    ing: [["papaya", 100], ["banana", 50], ["orange", 50], ["guava", 50]], yieldG: 250, servings: 1,
    servingLabel: "1 bowl (≈250 g)", units: { cup: 150 }, defaultUnit: "serving", defaultQty: 1, prep: 5, cook: 0,
    steps: ["Cut any fruits in season. Values assume papaya, banana, orange and guava; edit if different."],
    tags: ["fruit"],
  },
  /* -------- Weight gain recipe collection -------- */
  {
    id: "banana_oats_shake", name: "Banana oats milkshake", nameTa: "வாழைப்பழ ஓட்ஸ் மில்க் ஷேக்", collection: true,
    ing: [["banana", 1, "piece"], ["oats", 30], ["milk_toned", 250, "ml"], ["peanuts", 15]], yieldG: 400, servings: 1,
    servingLabel: "1 large glass (≈400 ml)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 5, cook: 0,
    steps: ["Dry roast peanuts (optional, adds calories and protein).", "Blend oats, peanuts and banana with milk until smooth.", "Drink immediately or soak oats in milk 10 minutes first for a smoother shake."],
    tags: ["drink", "calorie-dense"],
  },
  {
    id: "ragi_porridge", name: "Ragi banana porridge", nameTa: "கேழ்வரகு கூழ்", collection: true,
    ing: [["ragi", 30], ["milk_toned", 200, "ml"], ["banana", 1, "piece"], ["jaggery", 10]], yieldG: 450, servings: 1,
    servingLabel: "1 bowl (≈450 g)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 5, cook: 10,
    steps: ["Whisk ragi flour into ½ cup water without lumps.", "Cook on low heat, stirring, until glossy (5–6 minutes).", "Add milk and jaggery, simmer 2 minutes.", "Top with sliced banana."],
    tags: ["calorie-dense"],
  },
  {
    id: "egg_chapati_roll", name: "Egg and chapati roll", nameTa: "முட்டை சப்பாத்தி ரோல்", collection: true, containsEgg: true,
    ing: [["atta", 60], ["egg_raw", 2, "piece"], ["onion", 30], ["oil", 8, "g"]], yieldG: 200, servings: 1,
    servingLabel: "1 roll (2 chapatis, 2 eggs)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 15,
    steps: ["Make two chapatis.", "Pour beaten egg with onion and pepper on the tawa and place a chapati on top; cook and flip.", "Roll up with onion and a squeeze of lemon."],
    tags: ["protein"],
  },
  {
    id: "sweet_potato_chaat", name: "Sweet potato chaat", nameTa: "சர்க்கரைவள்ளி சாட்", collection: true,
    ing: [["sweet_potato", 200], ["onion", 30], ["tomato", 30], ["peanuts", 15]], yieldG: 260, servings: 1,
    servingLabel: "1 bowl (≈260 g)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 10, cook: 20,
    steps: ["Boil or pressure-cook sweet potato; peel and cube.", "Toss with onion, tomato, roasted peanuts, chaat masala, lemon and salt."],
    tags: ["snack"],
  },
  {
    id: "veg_khichdi", name: "Vegetable khichdi", nameTa: "காய்கறி கிச்சடி", collection: true,
    ing: [["rice_raw", 60], ["moong_dal", 30], ["carrot", 40], ["beans", 30], ["green_peas", 30], ["ghee", 10, "g"]], yieldG: 380, servings: 1,
    servingLabel: "1 large bowl (≈380 g)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 10, cook: 20,
    steps: ["Wash rice and moong dal.", "Temper cumin in ghee, add vegetables, rice, dal, turmeric and 4× water.", "Pressure-cook 3 whistles; finish with ghee."],
  },
  {
    id: "coconut_veg_rice", name: "Coconut vegetable rice", nameTa: "தேங்காய் காய்கறி சாதம்", collection: true,
    ing: [["rice_raw", 80], ["coconut", 30], ["carrot", 40], ["beans", 30], ["green_peas", 30], ["chana_dal", 5], ["oil", 10, "g"]],
    yieldG: 340, servings: 1, servingLabel: "1 plate (≈340 g)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 10, cook: 25,
    steps: ["Cook rice and cool slightly.", "Temper mustard, chana dal, urad dal, chilli and curry leaves in oil.", "Add vegetables and cook; add grated coconut.", "Mix in the rice gently."],
  },
  {
    id: "paneer_bhurji", name: "Paneer bhurji", nameTa: "பனீர் புர்ஜி", collection: true,
    ing: [["paneer", 100], ["onion", 40], ["tomato", 50], ["green_peas", 20], ["oil", 8, "g"]], yieldG: 200, servings: 1,
    servingLabel: "1 serving (≈200 g, 100 g paneer)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 10, cook: 10,
    steps: ["Sauté onion and green chilli, then tomato and peas.", "Add turmeric, chilli powder and salt.", "Crumble in paneer and cook 2–3 minutes."],
    tags: ["protein"],
  },
];

export function buildRecipesAndDishes(baseFoods: Food[], specs: DishSpec[] = D): { recipes: Recipe[]; dishes: Food[] } {
  const map = new Map(baseFoods.map((f) => [f.id, f]));
  const recipes: Recipe[] = [];
  const dishes: Food[] = [];
  for (const d of specs) {
    const ingredients: RecipeIngredient[] = d.ing.map(([foodId, qty, unit]) => {
      const f = map.get(foodId);
      if (!f) throw new Error(`Recipe ${d.id} uses unknown food ${foodId}`);
      return { foodId, qty, unit: unit ?? (f.baseUnit === "ml" ? "ml" : "g") };
    });
    const recipe: Recipe = {
      id: `r_${d.id}`,
      name: d.name,
      nameTa: d.nameTa,
      ingredients,
      cookedYieldG: d.yieldG,
      servings: d.servings,
      servingLabel: d.servingLabel,
      prepMinutes: d.prep,
      cookMinutes: d.cook,
      steps: d.steps,
      inCollection: !!d.collection,
      foodId: d.id,
      custom: false,
      tags: d.tags ?? [],
    };
    const n = recipeNutrition(recipe, map);
    if (n.missing.length) throw new Error(`Missing foods in ${d.id}`);
    const per100 = {
      kcal: Math.round(n.per100.kcal),
      protein: round(n.per100.protein, 2),
      carbs: round(n.per100.carbs, 2),
      fat: round(n.per100.fat, 2),
      fibre: round(n.per100.fibre, 2),
    };
    dishes.push({
      id: d.id,
      name: d.name,
      nameTa: d.nameTa,
      aliases: d.aliases ?? [],
      kind: "dish",
      state: "prepared",
      per100,
      baseUnit: "g",
      unitGrams: { ...d.units, serving: round(n.servingGrams, 1) },
      defaultUnit: d.defaultUnit,
      defaultQty: d.defaultQty,
      recipeId: recipe.id,
      tags: d.tags ?? [],
      costLevel: Math.max(...ingredients.map((i) => map.get(i.foodId)!.costLevel)),
      containsEgg: !!d.containsEgg || ingredients.some((i) => map.get(i.foodId)!.containsEgg),
      source: "Estimated from FitGain standard recipe (raw ingredients from IFCT 2017 + oil + cooked yield). Actual values vary.",
      sourceType: "recipe-estimate",
      custom: false,
      notes: "",
    });
    recipes.push(recipe);
  }
  return { recipes, dishes };
}
