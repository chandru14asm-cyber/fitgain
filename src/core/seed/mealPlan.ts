import type { MealSlot, MealTemplate, PlanItem, Unit } from "../types";

export const SLOT_INFO: Record<MealSlot, { title: string; titleTa: string; time: string }> = {
  morning: { title: "Early morning", titleTa: "அதிகாலை", time: "07:00" },
  breakfast: { title: "Breakfast", titleTa: "காலை உணவு", time: "08:30" },
  midmorning: { title: "Mid-morning snack", titleTa: "முற்பகல் சிற்றுண்டி", time: "11:00" },
  lunch: { title: "Lunch", titleTa: "மதிய உணவு", time: "13:30" },
  evening: { title: "Evening snack", titleTa: "மாலை சிற்றுண்டி", time: "17:00" },
  dinner: { title: "Dinner", titleTa: "இரவு உணவு", time: "20:30" },
  bedtime: { title: "Bedtime milk", titleTa: "இரவு பால்", time: "22:00" },
  extra: { title: "Extra meal", titleTa: "கூடுதல் உணவு", time: "12:00" },
};

const SLOT_ORDER: MealSlot[] = ["morning", "breakfast", "midmorning", "lunch", "evening", "dinner", "bedtime"];

type I = [string, number, Unit];
const banana: I = ["banana", 1, "piece"];
const milk: I = ["milk_toned", 250, "ml"];
const rice: I = ["rice_cooked", 2, "cup"];
const ghee: I = ["ghee", 1, "tsp"];
const curd: I = ["curd", 200, "g"];
const eggs2: I = ["egg", 2, "piece"];
const sambar: I = ["sambar", 1, "cup"];
const chapati3: I = ["chapati", 3, "piece"];
const cup = (id: string, q = 1): I => [id, q, "cup"];
const serving = (id: string, q = 1): I => [id, q, "serving"];

/** weekday: 1 = Monday … 0 = Sunday. Each array is in SLOT_ORDER. */
const WEEK: Record<number, I[][]> = {
  1: [
    [banana, milk],
    [["idli", 4, "piece"], sambar, eggs2],
    [["guava", 1, "piece"]],
    [rice, cup("dal"), cup("beetroot_poriyal"), ghee, curd],
    [cup("chickpea_sundal"), banana],
    [chapati3, cup("soya_curry"), cup("carrot_poriyal")],
    [milk],
  ],
  2: [
    [banana, milk],
    [["dosa", 3, "piece"], sambar, serving("omelette")],
    [["papaya", 200, "g"]],
    [rice, cup("keerai_kootu"), cup("potato_roast", 0.75), ghee, curd],
    [cup("green_gram_sundal"), ["sweet_potato", 1, "piece"]],
    [chapati3, cup("rajma_gravy"), cup("dal")],
    [milk],
  ],
  3: [
    [serving("banana_milkshake")],
    [cup("ven_pongal", 1.5), sambar, eggs2],
    [["orange", 1, "piece"]],
    [rice, cup("dal"), cup("beans_poriyal"), ghee, curd],
    [cup("black_chana_sundal"), banana],
    [["adai", 3, "piece"], cup("avial")],
    [milk],
  ],
  4: [
    [banana, milk],
    [cup("upma", 1.25), eggs2, sambar],
    [["guava", 1, "piece"]],
    [rice, cup("soya_curry"), cup("cabbage_poriyal"), curd],
    [cup("boiled_green_gram"), ["sweet_potato", 1, "piece"]],
    [chapati3, cup("channa_masala"), cup("mixed_veg_curry")],
    [milk],
  ],
  5: [
    [banana, milk],
    [["adai", 3, "piece"], eggs2, serving("coconut_chutney")],
    [["papaya", 200, "g"]],
    [rice, cup("dal"), cup("keerai_poriyal"), ghee, curd],
    [cup("chickpea_sundal"), banana],
    [chapati3, cup("soya_curry"), cup("mixed_veg_curry")],
    [milk],
  ],
  6: [
    [serving("banana_milkshake")],
    [chapati3, serving("egg_bhurji"), cup("veg_kurma")],
    [["orange", 1, "piece"]],
    [serving("veg_biryani"), cup("channa_masala"), curd],
    [cup("green_gram_sundal"), ["potato", 1, "piece"]],
    [["dosa", 3, "piece"], cup("sambar_dal_rich"), serving("coconut_chutney")],
    [milk],
  ],
  0: [
    [banana, milk],
    [["idli", 4, "piece"], sambar, serving("omelette")],
    [serving("seasonal_fruit")],
    [rice, cup("rajma_gravy"), cup("veg_poriyal"), ghee, curd],
    [cup("black_chana_sundal"), banana],
    [chapati3, cup("dal"), cup("soya_curry")],
    [milk],
  ],
};

export function buildMealTemplates(): MealTemplate[] {
  const out: MealTemplate[] = [];
  for (const [wd, meals] of Object.entries(WEEK)) {
    meals.forEach((items, i) => {
      const slot = SLOT_ORDER[i];
      const info = SLOT_INFO[slot];
      out.push({
        id: `${wd}-${slot}`,
        weekday: Number(wd),
        slot,
        time: info.time,
        title: info.title,
        order: i,
        items: items.map(([foodId, qty, unit]): PlanItem => ({ foodId, qty, unit })),
      });
    });
  }
  return out;
}

/**
 * Extra whole-meal swap options per meal time, on top of the meals already in
 * the weekly plan for that slot. Vegetarian + eggs, Tamil-style, budget foods.
 */
export const SLOT_EXTRAS: Partial<Record<MealSlot, I[][]>> = {
  morning: [
    [serving("banana_oats_shake")],
    [serving("ragi_porridge"), banana],
    [banana, banana, ["peanuts", 20, "g"]],
  ],
  breakfast: [
    [serving("egg_chapati_roll", 2), banana],
    [serving("veg_khichdi", 1.5), eggs2],
    [chapati3, serving("paneer_bhurji")],
    [["idli", 5, "piece"], serving("coconut_chutney"), serving("egg_bhurji")],
  ],
  midmorning: [
    [banana, ["peanuts", 20, "g"]],
    [serving("sweet_potato_chaat")],
    [curd, banana],
  ],
  lunch: [
    [serving("veg_khichdi", 2), curd, serving("omelette")],
    [serving("coconut_veg_rice", 2), cup("dal"), curd],
    [["chapati", 4, "piece"], serving("paneer_bhurji"), cup("dal"), curd],
  ],
  evening: [
    [serving("banana_milkshake")],
    [serving("egg_bhurji"), ["chapati", 1, "piece"]],
    [serving("sweet_potato_chaat"), milk],
  ],
  dinner: [
    [serving("egg_chapati_roll", 2), cup("dal")],
    [serving("veg_khichdi", 2), curd],
    [["idli", 5, "piece"], sambar, serving("omelette")],
  ],
  bedtime: [
    [milk, banana],
    [serving("ragi_porridge")],
    [serving("banana_milkshake")],
  ],
};
