import type { Food } from "../types";
import type { Allergen, CustomCategory, DietClass } from "./types";

/** Ionicons names (kept as strings so core logic does not import UI code). */
export interface CategoryDef {
  id: string;
  name: string;
  nameTa: string;
  group: CategoryGroup;
  dietClass: DietClass;
  icon: string;
  /** New categories in the food preferences upgrade start switched off for existing installs. */
  optIn?: boolean;
}

export const CATEGORY_GROUPS = ["plant", "eggs", "poultry", "red_meat", "fish", "seafood", "dairy", "nuts", "seeds", "dried_fruits", "oils", "other"] as const;
export type CategoryGroup = (typeof CATEGORY_GROUPS)[number];
export const GROUP_INFO: Record<CategoryGroup, { name: string; nameTa: string; icon: string }> = {
  plant: { name: "Plant foods", nameTa: "தாவர உணவுகள்", icon: "leaf-outline" },
  eggs: { name: "Eggs", nameTa: "முட்டை", icon: "egg-outline" },
  poultry: { name: "Poultry", nameTa: "கோழி மற்றும் பறவை இறைச்சி", icon: "restaurant-outline" },
  red_meat: { name: "Red meat", nameTa: "சிவப்பு இறைச்சி", icon: "flame-outline" },
  fish: { name: "Fish", nameTa: "மீன்", icon: "fish-outline" },
  seafood: { name: "Seafood", nameTa: "கடல் உணவு", icon: "water-outline" },
  dairy: { name: "Dairy", nameTa: "பால் பொருட்கள்", icon: "cafe-outline" },
  nuts: { name: "Nuts", nameTa: "பருப்புகள் (நட்ஸ்)", icon: "ellipse-outline" },
  seeds: { name: "Seeds", nameTa: "விதைகள்", icon: "grid-outline" },
  dried_fruits: { name: "Dried fruits", nameTa: "உலர் பழங்கள்", icon: "sunny-outline" },
  oils: { name: "Cooking oils and fats", nameTa: "எண்ணெய் மற்றும் கொழுப்பு", icon: "beaker-outline" },
  other: { name: "Other", nameTa: "மற்றவை", icon: "ellipsis-horizontal" },
};

const c = (id: string, name: string, nameTa: string, group: CategoryGroup, dietClass: DietClass, icon: string, optIn = false): CategoryDef => ({ id, name, nameTa, group, dietClass, icon, optIn });

export const CATEGORIES: CategoryDef[] = [
  c("vegetables", "Vegetables", "காய்கறிகள்", "plant", "plant", "leaf-outline"),
  c("leafy_greens", "Leafy greens", "கீரை வகைகள்", "plant", "plant", "leaf"),
  c("roots", "Root vegetables", "கிழங்கு வகைகள்", "plant", "plant", "nutrition-outline"),
  c("fruits", "Fruits", "பழங்கள்", "plant", "plant", "nutrition"),
  c("rice", "Rice", "அரிசி", "plant", "plant", "apps-outline"),
  c("millets", "Millets", "சிறுதானியங்கள்", "plant", "plant", "apps-outline"),
  c("wheat", "Wheat and barley", "கோதுமை", "plant", "plant", "apps-outline"),
  c("oats", "Oats", "ஓட்ஸ்", "plant", "plant", "apps-outline"),
  c("pulses", "Dals (split pulses)", "பருப்பு வகைகள்", "plant", "plant", "ellipse"),
  c("lentils", "Lentils", "மசூர்", "plant", "plant", "ellipse"),
  c("beans", "Beans (rajma, cowpea, horse gram)", "பயறு வகைகள்", "plant", "plant", "ellipse"),
  c("chickpeas", "Chickpeas", "கொண்டைக்கடலை", "plant", "plant", "ellipse"),
  c("green_gram", "Green gram", "பச்சைப் பயறு", "plant", "plant", "ellipse"),
  c("soya", "Soya and tofu", "சோயா", "plant", "plant", "ellipse"),
  c("eggs", "Eggs", "முட்டை", "eggs", "egg", "egg-outline"),
  c("chicken", "Chicken", "கோழிக்கறி", "poultry", "poultry", "restaurant-outline", true),
  c("turkey", "Turkey", "வான்கோழி", "poultry", "poultry", "restaurant-outline", true),
  c("duck", "Duck", "வாத்து", "poultry", "poultry", "restaurant-outline", true),
  c("goat", "Mutton / goat", "ஆட்டுக்கறி", "red_meat", "red_meat", "flame-outline", true),
  c("lamb", "Lamb / sheep", "செம்மறி ஆடு", "red_meat", "red_meat", "flame-outline", true),
  c("beef", "Beef", "மாட்டிறைச்சி", "red_meat", "red_meat", "flame-outline", true),
  c("buffalo", "Buffalo meat", "எருமை இறைச்சி", "red_meat", "red_meat", "flame-outline", true),
  c("pork", "Pork", "பன்றி இறைச்சி", "red_meat", "red_meat", "flame-outline", true),
  c("fish", "Fish", "மீன்", "fish", "fish", "fish-outline", true),
  c("prawns", "Prawns and shrimp", "இறால்", "seafood", "seafood", "water-outline", true),
  c("crab", "Crab", "நண்டு", "seafood", "seafood", "water-outline", true),
  c("squid", "Squid", "கணவாய்", "seafood", "seafood", "water-outline", true),
  c("shellfish", "Mussels, clams, oysters", "சிப்பி வகைகள்", "seafood", "seafood", "water-outline", true),
  c("milk", "Milk", "பால்", "dairy", "dairy", "cafe-outline"),
  c("curd", "Curd, yogurt, buttermilk", "தயிர், மோர்", "dairy", "dairy", "cafe-outline"),
  c("paneer_cheese", "Paneer and cheese", "பனீர்", "dairy", "dairy", "cafe-outline"),
  c("ghee_butter", "Ghee and butter", "நெய், வெண்ணெய்", "dairy", "dairy", "cafe-outline"),
  c("dairy_other", "Other dairy (khoa)", "மற்ற பால் பொருட்கள்", "dairy", "dairy", "cafe-outline"),
  c("nuts", "Nuts", "நட்ஸ்", "nuts", "plant", "ellipse-outline", true),
  c("seeds", "Seeds", "விதைகள்", "seeds", "plant", "grid-outline", true),
  c("dried_fruits", "Dried fruits", "உலர் பழங்கள்", "dried_fruits", "plant", "sunny-outline", true),
  c("oils", "Cooking oils", "சமையல் எண்ணெய்", "oils", "plant", "beaker-outline"),
  c("sweeteners", "Sugar and jaggery", "சர்க்கரை, வெல்லம்", "other", "plant", "cube-outline"),
  c("condiments", "Spices and condiments", "மசாலா", "other", "plant", "flask-outline"),
  c("mixed_dishes", "Prepared dishes", "சமைத்த உணவுகள்", "other", "plant", "restaurant"),
];
const BY_ID = new Map(CATEGORIES.map((x) => [x.id, x]));

export function categoryDef(id: string | undefined, custom: CustomCategory[] = []): CategoryDef | undefined {
  if (!id) return undefined;
  const b = BY_ID.get(id);
  if (b) return b;
  const u = custom.find((x) => x.id === id);
  return u ? { id: u.id, name: u.name, nameTa: u.nameTa, group: (CATEGORY_GROUPS as readonly string[]).includes(u.group) ? (u.group as CategoryGroup) : "other", dietClass: u.dietClass, icon: "pricetag-outline" } : undefined;
}

/** Categories for foods that shipped before the upgrade (they have no category field). */
const LEGACY_CATEGORY: Record<string, string> = {
  rice_raw: "rice", rice_parboiled: "rice", atta: "wheat", rava: "wheat", ragi: "millets", oats: "oats",
  toor_dal: "pulses", urad_dal: "pulses", moong_dal: "pulses", chana_dal: "pulses", green_gram: "green_gram",
  chickpea: "chickpeas", black_chana: "chickpeas", rajma: "beans", soya_chunks: "soya", peanuts: "nuts",
  milk_toned: "milk", milk_cow: "milk", milk_buffalo: "milk", curd: "curd", paneer: "paneer_cheese",
  egg: "eggs", egg_raw: "eggs", ghee: "ghee_butter", oil: "oils", coconut_oil: "oils", coconut: "nuts",
  jaggery: "sweeteners", sugar: "sweeteners", tamarind: "condiments", curry_leaves: "condiments",
  banana: "fruits", guava: "fruits", papaya: "fruits", orange: "fruits",
  potato: "roots", sweet_potato: "roots", carrot: "roots", beetroot: "roots",
  drumstick_leaves: "leafy_greens", spinach: "leafy_greens", amaranth: "leafy_greens",
};
const LEGACY_ALLERGENS: Record<string, Allergen[]> = {
  atta: ["wheat"], rava: ["wheat"], soya_chunks: ["soy"], peanuts: ["peanut"], milk_toned: ["milk"], milk_cow: ["milk"],
  milk_buffalo: ["milk"], curd: ["milk"], paneer: ["milk"], ghee: ["milk"], egg: ["egg"], egg_raw: ["egg"],
};

export function categoryOf(food: Pick<Food, "id" | "kind" | "groceryCategory"> & { category?: string }): string {
  if (food.category) return food.category;
  const legacy = LEGACY_CATEGORY[food.id];
  if (legacy) return legacy;
  if (food.kind === "dish") return "mixed_dishes";
  switch (food.groceryCategory) {
    case "Vegetables": return "vegetables";
    case "Fruits": return "fruits";
    case "Eggs": return "eggs";
    case "Dairy": return "milk";
    case "Pulses": return "pulses";
    case "Rice and grains": return "rice";
    default: return "condiments";
  }
}

export function legacyAllergens(id: string): Allergen[] {
  return LEGACY_ALLERGENS[id] ?? [];
}

/** Foods (by id) whose name means onion/garlic, for the "no onion/garlic" restriction. */
export const ONION_GARLIC_IDS = new Set(["onion", "garlic"]);
