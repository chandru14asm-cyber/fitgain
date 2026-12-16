import { categoryOf } from "./diet/categories";
import type { Food, InventoryItem } from "./types";

/**
 * Where to keep a food and how long it stays good, as general home-kitchen
 * guidance (refrigerator at 5 °C or colder, sealed containers). These are
 * rules of thumb, not a guarantee: smell, look and the pack's own date win.
 */
export type StorageClass = "fridge" | "freezer" | "pantry" | "counter";

export interface StorageInfo {
  place: StorageClass;
  /** days it keeps in that place after you buy it */
  days: number;
  /** days it keeps if frozen, when freezing makes sense */
  frozenDays?: number;
  /** true when it spoils within about a week and deserves a reminder */
  perishable: boolean;
  tip: string;
  tipTa: string;
}

export const STORAGE_LABEL: Record<StorageClass, { en: string; ta: string; icon: string }> = {
  fridge: { en: "Fridge", ta: "குளிர்சாதனம்", icon: "snow-outline" },
  freezer: { en: "Freezer", ta: "உறை குளிர்", icon: "cube-outline" },
  pantry: { en: "Pantry", ta: "சமையலறை அலமாரி", icon: "file-tray-stacked-outline" },
  counter: { en: "Counter", ta: "மேசை", icon: "sunny-outline" },
};

const S = (place: StorageClass, days: number, tip: string, tipTa: string, frozenDays?: number): StorageInfo => ({ place, days, frozenDays, perishable: days <= 7, tip, tipTa });

const BY_CATEGORY: Record<string, StorageInfo> = {
  chicken: S("fridge", 2, "Raw poultry: fridge for 1–2 days, or freeze at once. Cook through.", "பச்சைக் கோழி: 1–2 நாள் குளிர்சாதனத்தில், இல்லையெனில் உறைய வைக்கவும்.", 270),
  turkey: S("fridge", 2, "Raw poultry: fridge for 1–2 days, or freeze at once.", "பச்சை இறைச்சி: 1–2 நாள் மட்டும்.", 270),
  duck: S("fridge", 2, "Raw poultry: fridge for 1–2 days, or freeze at once.", "பச்சை இறைச்சி: 1–2 நாள் மட்டும்.", 270),
  goat: S("fridge", 3, "Fresh red meat: fridge for 3 days, or freeze in meal-size packs.", "புதிய இறைச்சி: 3 நாள், அல்லது பங்குகளாக உறைய வைக்கவும்.", 180),
  lamb: S("fridge", 3, "Fresh red meat: fridge for 3 days, or freeze in meal-size packs.", "புதிய இறைச்சி: 3 நாள்.", 180),
  beef: S("fridge", 3, "Fresh red meat: fridge for 3 days, or freeze in meal-size packs.", "புதிய இறைச்சி: 3 நாள்.", 180),
  buffalo: S("fridge", 3, "Fresh red meat: fridge for 3 days, or freeze in meal-size packs.", "புதிய இறைச்சி: 3 நாள்.", 180),
  pork: S("fridge", 3, "Fresh pork: fridge for 3 days, or freeze in meal-size packs.", "புதிய பன்றி இறைச்சி: 3 நாள்.", 180),
  fish: S("fridge", 1, "Fresh fish spoils fastest: buy on the day you cook, or freeze at once.", "புதிய மீன் சீக்கிரம் கெடும்: சமைக்கும் நாளிலேயே வாங்கவும்.", 90),
  prawns: S("fridge", 1, "Fresh prawns: cook within a day, or freeze cleaned.", "இறால்: ஒரு நாளுக்குள் சமைக்கவும்.", 90),
  crab: S("fridge", 1, "Keep live or fresh crab cold and cook the same day.", "நண்டு: அதே நாளில் சமைக்கவும்.", 90),
  squid: S("fridge", 1, "Fresh squid: cook within a day, or freeze cleaned.", "கணவாய்: ஒரு நாளுக்குள்.", 90),
  shellfish: S("fridge", 1, "Keep shellfish cold and cook the same day; discard any that stay open.", "சிப்பி வகைகள்: அதே நாளில் சமைக்கவும்.", 90),
  eggs: S("fridge", 21, "Eggs keep about 3 weeks in the fridge. Do not wash before storing.", "முட்டை குளிர்சாதனத்தில் சுமார் 3 வாரம்."),
  milk: S("fridge", 3, "Boil packet or loose milk and keep covered in the fridge; use within 2–3 days.", "பாலை காய்ச்சி மூடி வைக்கவும்; 2–3 நாளுக்குள் பயன்படுத்தவும்."),
  curd: S("fridge", 5, "Curd and buttermilk: fridge, use within 5 days.", "தயிர், மோர்: 5 நாளுக்குள்."),
  paneer_cheese: S("fridge", 5, "Fresh paneer: fridge, submerged in water, use within 5 days. Can be frozen.", "பனீர்: 5 நாளுக்குள்.", 90),
  ghee_butter: S("pantry", 180, "Ghee keeps for months in a clean dry jar; keep butter in the fridge.", "நெய்: சுத்தமான உலர் ஜாடியில் மாதக்கணக்கில்."),
  dairy_other: S("fridge", 4, "Keep cold and use within 4 days.", "குளிரில் வைத்து 4 நாளுக்குள்."),
  leafy_greens: S("fridge", 3, "Leafy greens wilt fast: wrap in a cloth in the fridge and use within 3 days.", "கீரை சீக்கிரம் வாடும்: 3 நாளுக்குள்."),
  vegetables: S("fridge", 6, "Most vegetables keep about 5–7 days in the fridge or a cool place.", "காய்கறிகள் 5–7 நாள்."),
  roots: S("counter", 21, "Potato, onion and roots keep for weeks in a cool, dark, dry place.", "கிழங்கு, வெங்காயம்: குளிர்ந்த இருண்ட இடத்தில் வாரக்கணக்கில்."),
  fruits: S("counter", 5, "Ripen on the counter, then fridge; most fruit is best within 3–5 days.", "பழங்கள்: 3–5 நாளுக்குள்."),
  rice: S("pantry", 365, "Dry grains: airtight container, cool and dry; check for insects.", "உலர் தானியம்: காற்று புகாத டப்பா."),
  millets: S("pantry", 180, "Whole millets keep months; flours turn rancid sooner, so buy small.", "சிறுதானியம்: மாதக்கணக்கில்."),
  wheat: S("pantry", 120, "Atta and rava: airtight container, use within 3–4 months.", "கோதுமை மாவு: 3–4 மாதம்."),
  oats: S("pantry", 180, "Keep sealed and dry.", "மூடி உலர்வாக வைக்கவும்."),
  pulses: S("pantry", 365, "Dry dals: airtight container, cool and dry.", "பருப்பு: காற்று புகாத டப்பா."),
  lentils: S("pantry", 365, "Dry lentils: airtight container, cool and dry.", "பருப்பு: காற்று புகாத டப்பா."),
  beans: S("pantry", 365, "Dry beans: airtight container, cool and dry.", "பயறு: காற்று புகாத டப்பா."),
  chickpeas: S("pantry", 365, "Dry chickpeas: airtight container, cool and dry.", "கொண்டைக்கடலை: காற்று புகாத டப்பா."),
  green_gram: S("pantry", 365, "Dry green gram: airtight container, cool and dry.", "பச்சைப் பயறு: காற்று புகாத டப்பா."),
  soya: S("pantry", 180, "Dry soya chunks: airtight, dry. Keep tofu in the fridge and use within 4 days.", "சோயா: உலர்வாக."),
  nuts: S("pantry", 90, "Nuts: airtight jar, cool place. In humid weather keep in the fridge so the oils do not turn rancid.", "நட்ஸ்: காற்று புகாத ஜாடி; ஈரப்பதம் அதிகமெனில் குளிர்சாதனம்."),
  seeds: S("pantry", 90, "Seeds: airtight jar. Ground flax and chia go rancid sooner: fridge.", "விதைகள்: காற்று புகாத ஜாடி."),
  dried_fruits: S("pantry", 120, "Dried fruit: airtight jar, away from damp.", "உலர் பழங்கள்: ஈரமில்லாமல்."),
  oils: S("pantry", 180, "Oils: closed bottle away from sun and heat.", "எண்ணெய்: வெயில் படாமல்."),
  sweeteners: S("pantry", 365, "Keep dry and closed.", "உலர்வாக மூடி வைக்கவும்."),
  condiments: S("pantry", 180, "Whole spices keep longer than powders; keep both dry and closed.", "மசாலா: உலர்வாக."),
  mixed_dishes: S("fridge", 2, "Cooked food: fridge within 2 hours of cooking, eat within 2 days.", "சமைத்த உணவு: 2 நாளுக்குள்.", 90),
};

const PANTRY_DEFAULT = S("pantry", 90, "Keep dry and closed.", "உலர்வாக மூடி வைக்கவும்.");

/** Food-specific exceptions to the category defaults. */
const BY_FOOD: Record<string, Partial<StorageInfo>> = {
  coconut: { place: "counter", days: 7, perishable: true },
};

export function storageFor(food: Pick<Food, "id" | "kind" | "groceryCategory"> & { category?: string; state?: Food["state"] }): StorageInfo {
  const cat = categoryOf(food);
  let base = BY_CATEGORY[cat] ?? PANTRY_DEFAULT;
  // Dried fish or dried meat keep like pantry food; everything else follows its category
  if (/dried|dry|karuvadu|karuvaadu/i.test(food.id) && ["fish", "prawns", "squid", "goat", "chicken", "beef", "pork"].includes(cat)) base = S("pantry", 90, "Dried fish or meat: airtight, away from damp.", "காய்ந்த மீன்/இறைச்சி: ஈரமில்லாமல்.");
  const o = BY_FOOD[food.id];
  return o ? { ...base, ...o } : base;
}

export interface PerishableAlert {
  foodId: string;
  name: string;
  nameTa: string;
  place: StorageClass;
  /** whole days since you stocked it */
  ageDays: number;
  daysLeft: number;
  level: "use-today" | "use-soon" | "past";
}

const DAY = 86400000;

/**
 * Items in the kitchen that should be used soon. Age counts from the date in
 * `stockedAt` (set when you tick a grocery purchase or edit stock), else from
 * the last inventory edit, so it is an estimate and is worded that way.
 */
export function perishableAlerts(
  foods: Map<string, Food>,
  inventory: Map<string, InventoryItem>,
  stockedAt: Record<string, number>,
  now: number,
): PerishableAlert[] {
  const out: PerishableAlert[] = [];
  for (const [foodId, inv] of inventory) {
    if (inv.qty <= 0) continue;
    const f = foods.get(foodId);
    if (!f) continue;
    const info = storageFor(f);
    if (!info.perishable) continue;
    const since = stockedAt[foodId] ?? inv.updatedAt;
    const ageDays = Math.floor((now - since) / DAY);
    const daysLeft = info.days - ageDays;
    if (daysLeft > 1) continue;
    out.push({ foodId, name: f.name, nameTa: f.nameTa, place: info.place, ageDays, daysLeft, level: daysLeft < 0 ? "past" : daysLeft === 0 ? "use-today" : "use-soon" });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name));
}

/** Fresh meat, fish and seafood bought for a week are best bought close to the day they are cooked. */
export function buyFreshAdvice(food: Pick<Food, "id" | "kind" | "groceryCategory"> & { category?: string }): boolean {
  const i = storageFor(food);
  return i.perishable && i.days <= 3 && i.place === "fridge";
}
