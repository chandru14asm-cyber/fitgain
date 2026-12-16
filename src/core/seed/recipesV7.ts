import type { DishSpec } from "./recipes";

/**
 * Recipes added with the food preferences upgrade. As with the original
 * recipes, nutrition is ESTIMATED by the recipe calculator from raw
 * ingredients (IFCT 2017) plus oil; spices, salt and water are not counted.
 * Cooked weights (yieldG) are assumptions for typical home cooking and are
 * labelled as such; edit a recipe to match your own.
 */
const S = (s: string[]) => s;

export const V7_DISHES: DishSpec[] = [
  /* ---------------- Chicken ---------------- */
  {
    id: "chicken_curry", name: "Chicken curry", nameTa: "கோழிக் குழம்பு", aliases: ["kozhi kuzhambu", "chicken kulambu"],
    ing: [["chicken_thigh", 300], ["onion", 100], ["tomato", 80], ["coconut", 20], ["oil", 20, "g"]], yieldG: 600, servings: 3,
    servingLabel: "1 bowl (≈200 g, 100 g raw chicken)", units: { cup: 200 }, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 35,
    steps: S(["Marinate chicken with turmeric, chilli powder and salt for 15 minutes.", "Sauté onion, ginger-garlic paste and tomato in oil until soft.", "Add chicken and cook covered for 20 minutes.", "Add ground coconut and simmer 5 minutes."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "chicken_pepper_fry", name: "Chicken pepper fry", nameTa: "மிளகு கோழி வறுவல்", aliases: ["pepper chicken"],
    ing: [["chicken_breast", 250], ["onion", 80], ["curry_leaves", 5], ["oil", 20, "g"]], yieldG: 290, servings: 2,
    servingLabel: "1 serving (≈145 g, 125 g raw chicken)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 25,
    steps: S(["Cook chicken with turmeric and salt until tender.", "Fry onion and curry leaves in oil.", "Add chicken and plenty of crushed pepper; fry until dry."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "chicken_sukka", name: "Chicken sukka", nameTa: "கோழி சுக்கா",
    ing: [["chicken_thigh", 250], ["coconut", 40], ["onion", 60], ["oil", 15, "g"]], yieldG: 300, servings: 2,
    servingLabel: "1 serving (≈150 g, 125 g raw chicken)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 30,
    steps: S(["Roast coconut with dry spices and grind coarsely.", "Cook chicken with onion in oil.", "Add the coconut masala and dry-roast until coated."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "chicken_biryani", name: "Chicken biryani", nameTa: "கோழி பிரியாணி",
    ing: [["rice_raw", 180], ["chicken_leg", 300], ["onion", 100], ["tomato", 60], ["curd", 50], ["oil", 20, "g"], ["ghee", 10, "g"]], yieldG: 1000, servings: 3,
    servingLabel: "1 plate (≈330 g, 100 g raw chicken)", units: { cup: 200 }, defaultUnit: "serving", defaultQty: 1, prep: 30, cook: 40,
    steps: S(["Marinate chicken in curd and biryani masala for 30 minutes.", "Fry onion, add tomato and chicken, cook 10 minutes.", "Add soaked rice and 1.5× water, cook until done.", "Finish with ghee, mint and coriander."]),
    tags: ["protein", "non-veg", "carb"],
  },
  {
    id: "grilled_chicken", name: "Grilled chicken breast", nameTa: "கிரில் கோழி",
    ing: [["chicken_breast", 200], ["curd", 20], ["oil", 5, "g"]], yieldG: 170, servings: 1,
    servingLabel: "1 piece (≈170 g cooked from 200 g raw; cooked weight is an estimate)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 30, cook: 15,
    steps: S(["Marinate with curd, lemon, pepper and salt.", "Grill or pan-sear 6–7 minutes a side until cooked through."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "chicken_soup", name: "Chicken soup", nameTa: "கோழி சூப்",
    ing: [["chicken_leg", 150], ["onion", 30], ["tomato", 30], ["carrot", 30]], yieldG: 600, servings: 2,
    servingLabel: "1 bowl (≈300 ml)", units: { cup: 240 }, defaultUnit: "serving", defaultQty: 1, prep: 10, cook: 30,
    steps: S(["Pressure-cook chicken with vegetables, pepper and salt in 3 cups water.", "Shred the meat back into the soup."]),
    tags: ["protein", "non-veg"],
  },
  /* ---------------- Mutton and lamb ---------------- */
  {
    id: "mutton_curry", name: "Mutton curry", nameTa: "ஆட்டுக்கறி குழம்பு", aliases: ["mutton kuzhambu"],
    ing: [["goat_shoulder", 300], ["onion", 100], ["tomato", 80], ["coconut", 20], ["oil", 20, "g"]], yieldG: 560, servings: 3,
    servingLabel: "1 bowl (≈185 g, 100 g raw mutton)", units: { cup: 200 }, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 50,
    steps: S(["Sauté onion, ginger-garlic and tomato in oil.", "Add mutton and spices, pressure-cook 5–6 whistles.", "Add ground coconut and simmer."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "mutton_sukka", name: "Mutton sukka", nameTa: "ஆட்டுக்கறி சுக்கா",
    ing: [["goat_shoulder", 250], ["coconut", 40], ["onion", 60], ["oil", 15, "g"]], yieldG: 280, servings: 2,
    servingLabel: "1 serving (≈140 g, 125 g raw mutton)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 50,
    steps: S(["Pressure-cook mutton with turmeric and salt.", "Fry onion with roasted coconut masala.", "Add mutton and roast until dry."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "mutton_biryani", name: "Mutton biryani", nameTa: "ஆட்டுக்கறி பிரியாணி",
    ing: [["rice_raw", 180], ["goat_shoulder", 300], ["onion", 100], ["tomato", 60], ["curd", 50], ["oil", 20, "g"], ["ghee", 10, "g"]], yieldG: 1000, servings: 3,
    servingLabel: "1 plate (≈330 g, 100 g raw mutton)", units: { cup: 200 }, defaultUnit: "serving", defaultQty: 1, prep: 30, cook: 60,
    steps: S(["Marinate mutton in curd and masala; pressure-cook until 80% done.", "Layer with soaked rice, cook on low heat until rice is done.", "Finish with ghee, mint and coriander."]),
    tags: ["protein", "non-veg", "carb"],
  },
  {
    id: "mutton_soup", name: "Mutton soup (aattukal paya style)", nameTa: "ஆட்டுக்கறி சூப்",
    ing: [["goat_leg", 150], ["onion", 30], ["tomato", 30]], yieldG: 600, servings: 2,
    servingLabel: "1 bowl (≈300 ml)", units: { cup: 240 }, defaultUnit: "serving", defaultQty: 1, prep: 10, cook: 45,
    steps: S(["Pressure-cook mutton with onion, tomato, pepper, cumin and salt in 3 cups water for 6–7 whistles."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "lamb_curry", name: "Lamb curry", nameTa: "செம்மறி ஆட்டுக்கறி குழம்பு",
    ing: [["lamb_shoulder", 300], ["onion", 100], ["tomato", 80], ["oil", 20, "g"]], yieldG: 540, servings: 3,
    servingLabel: "1 bowl (≈180 g, 100 g raw lamb)", units: { cup: 200 }, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 50,
    steps: S(["Cook like mutton curry; lamb usually needs a little less time."]),
    tags: ["protein", "non-veg"],
  },
  /* ---------------- Beef and pork ---------------- */
  {
    id: "beef_fry", name: "Beef fry (Kerala style)", nameTa: "மாட்டிறைச்சி வறுவல்", aliases: ["beef ularthiyathu"],
    ing: [["beef_round", 250], ["onion", 80], ["coconut", 30], ["coconut_oil", 20, "g"], ["curry_leaves", 5]], yieldG: 300, servings: 2,
    servingLabel: "1 serving (≈150 g, 125 g raw beef)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 50,
    steps: S(["Pressure-cook beef with spices.", "Fry coconut slices, onion and curry leaves in coconut oil.", "Add beef and roast until dark and dry."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "pork_curry", name: "Pork curry", nameTa: "பன்றி இறைச்சி குழம்பு",
    ing: [["pork_shoulder", 250], ["onion", 100], ["tomato", 60], ["oil", 15, "g"]], yieldG: 450, servings: 2,
    servingLabel: "1 bowl (≈225 g, 125 g raw pork)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 45,
    steps: S(["Brown pork in oil, add onion, tomato and spices.", "Cook covered until tender."]),
    tags: ["protein", "non-veg"],
  },
  /* ---------------- Fish and seafood ---------------- */
  {
    id: "meen_kuzhambu", name: "Meen kuzhambu (tamarind fish curry)", nameTa: "மீன் குழம்பு",
    ing: [["mackerel", 250], ["tamarind", 20], ["onion", 60], ["tomato", 60], ["sesame_oil", 15, "g"]], yieldG: 600, servings: 3,
    servingLabel: "1 bowl (≈200 g, 85 g raw fish)", units: { cup: 200 }, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 25,
    steps: S(["Temper mustard and fenugreek in sesame oil, add onion and tomato.", "Add tamarind water and kuzhambu powder; boil 10 minutes.", "Add fish pieces and simmer 8–10 minutes without stirring."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "fish_fry", name: "Fish fry (tawa)", nameTa: "மீன் வறுவல்",
    ing: [["seer_fish", 200], ["oil", 15, "g"]], yieldG: 175, servings: 2,
    servingLabel: "1 piece (≈90 g, 100 g raw fish)", units: { piece: 90 }, defaultUnit: "piece", defaultQty: 1, prep: 20, cook: 10,
    steps: S(["Coat fish slices with chilli powder, turmeric, lemon and salt; rest 20 minutes.", "Shallow-fry on a tawa 3–4 minutes a side."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "grilled_fish", name: "Grilled fish", nameTa: "கிரில் மீன்",
    ing: [["pomfret_white", 200], ["oil", 5, "g"]], yieldG: 165, servings: 1,
    servingLabel: "1 fish (≈165 g cooked from 200 g raw; cooked weight is an estimate)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 12,
    steps: S(["Marinate with pepper, lemon and salt.", "Grill or bake until the flesh flakes."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "fish_curry", name: "Fish curry with coconut", nameTa: "தேங்காய் மீன் கறி",
    ing: [["seer_fish", 250], ["coconut", 60], ["tomato", 60], ["onion", 50], ["coconut_oil", 15, "g"]], yieldG: 620, servings: 3,
    servingLabel: "1 bowl (≈205 g, 85 g raw fish)", units: { cup: 200 }, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 25,
    steps: S(["Grind coconut with spices.", "Cook onion and tomato in coconut oil, add the paste and water.", "Add fish and simmer until cooked."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "prawn_masala", name: "Prawn masala", nameTa: "இறால் மசாலா", aliases: ["eral thokku"],
    ing: [["prawns", 250], ["onion", 100], ["tomato", 80], ["oil", 15, "g"]], yieldG: 420, servings: 2,
    servingLabel: "1 serving (≈210 g, 125 g raw prawns)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 20,
    steps: S(["Sauté onion and tomato with spices until thick.", "Add cleaned prawns and cook 5–6 minutes (don't overcook)."]),
    tags: ["protein", "non-veg"],
  },
  {
    id: "crab_curry", name: "Crab curry", nameTa: "நண்டு குழம்பு",
    ing: [["crab", 250], ["coconut", 50], ["onion", 80], ["tomato", 60], ["oil", 15, "g"]], yieldG: 520, servings: 2,
    servingLabel: "1 bowl (≈260 g; crab weight is meat, not shell)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 20, cook: 30,
    steps: S(["Clean crab.", "Cook onion, tomato and ground coconut masala.", "Add crab and simmer 15 minutes."]),
    tags: ["protein", "non-veg"],
  },
  /* ---------------- Eggs ---------------- */
  {
    id: "egg_curry", name: "Egg curry", nameTa: "முட்டைக் குழம்பு", containsEgg: true,
    ing: [["egg", 4, "piece"], ["onion", 80], ["tomato", 80], ["coconut", 20], ["oil", 15, "g"]], yieldG: 420, servings: 2,
    servingLabel: "2 eggs with gravy (≈210 g)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 20,
    steps: S(["Boil and peel eggs.", "Make an onion-tomato-coconut gravy.", "Add slit eggs and simmer 5 minutes."]),
    tags: ["protein"],
  },
  {
    id: "egg_dosa", name: "Egg dosa", nameTa: "முட்டை தோசை", containsEgg: true,
    ing: [["rice_parboiled", 25], ["urad_dal", 6], ["egg_raw", 1, "piece"], ["oil", 5, "g"]], yieldG: 130, servings: 1,
    servingLabel: "1 egg dosa", units: { piece: 130 }, defaultUnit: "piece", defaultQty: 2, prep: 5, cook: 5,
    steps: S(["Spread a dosa, crack an egg over it and spread with pepper and salt.", "Drizzle oil, flip briefly to set the egg."]),
    tags: ["protein"],
  },
  {
    id: "fried_egg", name: "Fried egg", nameTa: "முட்டை பொரியல்", containsEgg: true,
    ing: [["egg_raw", 1, "piece"], ["oil", 3, "g"]], yieldG: 50, servings: 1,
    servingLabel: "1 egg", units: { piece: 50 }, defaultUnit: "piece", defaultQty: 2, prep: 1, cook: 3,
    steps: S(["Fry in a little oil until the white sets."]),
    tags: ["protein"],
  },
  /* ---------------- Nuts and seeds ---------------- */
  {
    id: "peanut_sundal", name: "Peanut sundal", nameTa: "வேர்க்கடலை சுண்டல்",
    ing: [["peanuts", 100], ["coconut", 15], ["oil", 5, "g"], ["curry_leaves", 2]], yieldG: 230, servings: 2,
    servingLabel: "1 cup (≈115 g, 50 g raw peanuts)", units: { cup: 115 }, defaultUnit: "cup", defaultQty: 1, prep: 240, cook: 15,
    steps: S(["Soak peanuts 4 hours and boil with salt until soft.", "Temper mustard, curry leaves and chilli; add peanuts and grated coconut."]),
    tags: ["protein", "snack"],
  },
  {
    id: "mixed_nuts", name: "Mixed nuts and raisins", nameTa: "கலப்பு நட்ஸ்",
    ing: [["almonds", 10], ["cashews", 10], ["walnuts", 10], ["raisins", 10]], yieldG: 40, servings: 1,
    servingLabel: "1 handful (40 g)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 1, cook: 0,
    steps: S(["Mix and keep in an airtight jar."]),
    tags: ["snack", "calorie-dense"],
  },
  {
    id: "seed_topping", name: "Mixed seed topping", nameTa: "கலப்பு விதை தூவல்",
    ing: [["flax_seeds", 20], ["sesame_white", 20], ["sunflower_seeds", 20]], yieldG: 60, servings: 6,
    servingLabel: "1 tbsp (≈10 g)", units: { tbsp: 10 }, defaultUnit: "tbsp", defaultQty: 1, prep: 5, cook: 5,
    steps: S(["Dry-roast the seeds separately on low heat.", "Cool and store; sprinkle on curd, porridge, salads or rice."]),
    tags: ["topping"],
  },
  {
    id: "sesame_chutney", name: "Sesame chutney (ellu chutney)", nameTa: "எள்ளு சட்னி",
    ing: [["sesame_white", 30], ["coconut", 30], ["tamarind", 5], ["oil", 3, "g"]], yieldG: 120, servings: 3,
    servingLabel: "2 tbsp (≈40 g)", units: { tbsp: 20 }, defaultUnit: "serving", defaultQty: 1, prep: 5, cook: 5,
    steps: S(["Roast sesame until it pops.", "Grind with coconut, tamarind, chilli, salt and a little water."]),
    tags: ["side"],
  },
  {
    id: "flaxseed_podi", name: "Flaxseed podi", nameTa: "ஆளி விதை பொடி",
    ing: [["flax_seeds", 50], ["urad_dal", 20], ["sesame_black", 10], ["curry_leaves", 5], ["oil", 2, "g"]], yieldG: 85, servings: 8,
    servingLabel: "1 tbsp (≈10 g)", units: { tbsp: 10 }, defaultUnit: "tbsp", defaultQty: 1, prep: 5, cook: 10,
    steps: S(["Roast each ingredient separately with dry chilli.", "Cool and grind to a coarse powder with salt.", "Mix with ghee or oil on rice, idli or dosa."]),
    tags: ["side"],
  },
  {
    id: "banana_peanut_smoothie", name: "Banana and peanut smoothie", nameTa: "வாழைப்பழ வேர்க்கடலை ஸ்மூத்தி",
    ing: [["banana", 1, "piece"], ["peanuts", 20], ["milk_toned", 250, "ml"]], yieldG: 380, servings: 1,
    servingLabel: "1 glass (≈380 ml)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 5, cook: 0,
    steps: S(["Roast peanuts lightly.", "Blend with banana and milk until smooth."]),
    tags: ["drink", "calorie-dense"],
  },
  {
    id: "dates_milkshake", name: "Dates and milk shake", nameTa: "பேரீச்சம்பழ மில்க் ஷேக்",
    ing: [["dates", 4, "piece"], ["milk_toned", 250, "ml"]], yieldG: 290, servings: 1,
    servingLabel: "1 glass (≈290 ml)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 10, cook: 0,
    steps: S(["Soak seedless dates in warm milk for 10 minutes.", "Blend until smooth."]),
    tags: ["drink", "calorie-dense"],
  },
  {
    id: "chia_pudding", name: "Chia seed pudding", nameTa: "சியா விதை புட்டிங்", aliases: ["chia pudding"],
    ing: [["chia_seeds", 2, "tbsp"], ["milk_toned", 200, "ml"], ["banana", 1, "piece"]], yieldG: null, servings: 1,
    servingLabel: "1 bowl", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 5, cook: 0,
    steps: S(["Stir chia seeds into the milk and leave for 5 minutes, then stir again.", "Cover and chill for at least 2 hours or overnight.", "Top with sliced banana."]),
    tags: ["snack", "protein"],
  },
  /* ---------------- Vegetarian and vegan additions ---------------- */
  {
    id: "buttermilk", name: "Buttermilk (neer mor)", nameTa: "நீர் மோர்", aliases: ["mor", "chaas"],
    ing: [["curd", 100]], yieldG: 250, servings: 1,
    servingLabel: "1 glass (≈250 ml; 100 g curd + water)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 3, cook: 0,
    steps: S(["Whisk curd with water, salt, ginger and curry leaves."]),
    tags: ["drink"],
  },
  {
    id: "horse_gram_sundal", name: "Horse gram sundal (kollu)", nameTa: "கொள்ளு சுண்டல்",
    ing: [["horse_gram", 60], ["coconut", 10], ["oil", 4, "g"], ["curry_leaves", 2]], yieldG: 160, servings: 1,
    servingLabel: "1 cup (≈160 g, 60 g dry horse gram)", units: { cup: 160 }, defaultUnit: "cup", defaultQty: 1, prep: 480, cook: 25,
    steps: S(["Soak overnight and pressure-cook until soft.", "Temper and toss with coconut."]),
    tags: ["protein", "snack", "vegan"],
  },
  {
    id: "masoor_dal_curry", name: "Masoor dal", nameTa: "மசூர் பருப்பு",
    ing: [["masoor_dal", 80], ["onion", 40], ["tomato", 50], ["oil", 8, "g"]], yieldG: 480, servings: 2,
    servingLabel: "1 cup (≈240 g)", units: { cup: 240 }, defaultUnit: "cup", defaultQty: 1, prep: 10, cook: 20,
    steps: S(["Pressure-cook masoor dal.", "Temper with onion, tomato, cumin and garlic; simmer together."]),
    tags: ["protein", "vegan"],
  },
  {
    id: "millet_veg_pongal", name: "Millet vegetable pongal (samai)", nameTa: "சாமை பொங்கல்",
    ing: [["samai", 70], ["moong_dal", 25], ["carrot", 30], ["beans", 30], ["oil", 6, "g"]], yieldG: 330, servings: 1,
    servingLabel: "1 plate (≈330 g)", units: { cup: 200 }, defaultUnit: "serving", defaultQty: 1, prep: 10, cook: 20,
    steps: S(["Pressure-cook samai and moong dal with vegetables and 3× water.", "Temper pepper, cumin and curry leaves in oil (no ghee keeps it vegan)."]),
    tags: ["carb", "vegan"],
  },
  {
    id: "soya_pepper_fry", name: "Soya chunks pepper fry", nameTa: "சோயா மிளகு வறுவல்",
    ing: [["soya_chunks", 50], ["onion", 60], ["capsicum", 40], ["oil", 10, "g"]], yieldG: 240, servings: 1,
    servingLabel: "1 serving (≈240 g, 50 g dry soya)", units: {}, defaultUnit: "serving", defaultQty: 1, prep: 15, cook: 15,
    steps: S(["Boil soya chunks 5 minutes, squeeze dry.", "Fry onion and capsicum, add soya, pepper and salt."]),
    tags: ["protein", "vegan"],
  },
];
