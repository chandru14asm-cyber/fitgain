#!/usr/bin/env python3
"""
Builds src/core/seed/foodsV7.ts from the ICMR-NIN IFCT 2017 tables.

Data: npm package @ifct2017/compositions (MIT), file index.csv. Get it with
    mkdir -p /tmp/ifct && cd /tmp/ifct && npm pack @ifct2017/compositions && tar xzf *.tgz
then run:  python3 scripts/build-ifct-foods.py /tmp/ifct/package/index.csv

Every value comes from the table. An empty cell in IFCT stays "missing" (it is
never written as 0). IFCT reports nutrients in grams per 100 g edible portion;
minerals are converted to mg and vitamins A and D to micrograms. IFCT has no
vitamin B12 column, so B12 is always missing for these foods.
"""
import csv, json, sys

src = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ifct/package/index.csv"
rd = csv.reader(open(src, encoding="utf-8"))
head = next(rd)
col = {h.split("; ")[1]: i for i, h in enumerate(head) if "; " in h}
rows = {r[0]: r for r in rd}

def num(r, c):
    v = r[col[c]].strip()
    return None if v == "" else float(v)

CHECK = []
def macros(r):
    kj, p, f, c, fi = (num(r, k) for k in ("enerc", "protcnt", "fatce", "choavldf", "fibtg"))
    p, f, c, fi = (x or 0.0 for x in (p, f, c, fi))  # IFCT reports all four for every food
    atw = p * 4 + f * 9 + c * 4 + fi * 2
    kcal = kj / 4.184 if kj else atw
    if kj and atw > 0 and abs(kcal - atw) / atw > 0.3:
        CHECK.append((r[0], round(kcal), round(atw)))
        kcal = atw
    return {"kcal": round(kcal), "protein": round(p, 1), "carbs": round(c, 1), "fat": round(f, 1), "fibre": round(fi, 1)}

def micros(r):
    out = {}
    def put(k, v, mult, nd):
        if v is not None: out[k] = round(v * mult, nd)
    put("sugar", num(r, "fsugar"), 1, 2)
    put("satFat", num(r, "fasat"), 1, 2)
    for k, c in (("calcium", "ca"), ("iron", "fe"), ("zinc", "zn"), ("magnesium", "mg"), ("potassium", "k"), ("sodium", "na")):
        put(k, num(r, c), 1000, 2)
    put("vitA", num(r, "vita"), 1e6, 1)
    put("vitC", num(r, "vitc"), 1000, 1)
    put("vitD", num(r, "vitd"), 1e6, 2)
    o = [num(r, c) for c in ("f18d3n3", "f20d5n3", "f22d6n3")]
    if all(x is not None for x in o): out["omega3"] = round(sum(o), 3)
    return out

# id, IFCT code, name, Tamil, aliases, category, subcategory, state, unitGrams, defaultUnit, defaultQty, grocery, allergens, cookedYield, note
F = [
  # ---- Eggs
  ("egg_white", "M005", "Egg white (boiled)", "முட்டை வெள்ளைக்கரு", ["egg white"], "eggs", "egg white", "cooked", {"piece": 33}, "piece", 2, "Eggs", ["egg"], None, "1 white ≈ 33 g (estimate)."),
  ("egg_yolk", "M006", "Egg yolk (boiled)", "முட்டை மஞ்சள் கரு", [], "eggs", "egg yolk", "cooked", {"piece": 17}, "piece", 1, "Eggs", ["egg"], None, "1 yolk ≈ 17 g (estimate)."),
  ("egg_country", "M009", "Country chicken egg (boiled)", "நாட்டுக்கோழி முட்டை", ["nattu kozhi muttai", "desi egg"], "eggs", "country egg", "cooked", {"piece": 40}, "piece", 2, "Eggs", ["egg"], None, "1 country egg ≈ 40 g edible (estimate)."),
  ("egg_quail", "M015", "Quail egg (boiled)", "காடை முட்டை", ["kaadai muttai"], "eggs", "quail egg", "cooked", {"piece": 10}, "piece", 4, "Eggs", ["egg"], None, "1 quail egg ≈ 10 g edible (estimate)."),
  ("egg_duck", "M011", "Duck egg (boiled)", "வாத்து முட்டை", ["vathu muttai"], "eggs", "duck egg", "cooked", {"piece": 65}, "piece", 1, "Eggs", ["egg"], None, "1 duck egg ≈ 65 g edible (estimate)."),
  # ---- Poultry (raw, edible portion)
  ("chicken_breast", "N003", "Chicken breast, skinless (raw)", "கோழி நெஞ்சுக்கறி", ["chicken breast"], "chicken", "breast", "raw", {}, "g", 120, "Poultry", [], 0.75, None),
  ("chicken_thigh", "N002", "Chicken thigh, skinless (raw)", "கோழி தொடைக்கறி", [], "chicken", "thigh", "raw", {}, "g", 120, "Poultry", [], 0.75, None),
  ("chicken_leg", "N001", "Chicken leg / drumstick, skinless (raw)", "கோழி கால்", ["drumstick", "chicken leg"], "chicken", "leg", "raw", {}, "g", 120, "Poultry", [], 0.75, "Weights are meat only; bones are not included."),
  ("chicken_wing", "N004", "Chicken wing, skinless (raw)", "கோழி இறக்கை", [], "chicken", "wing", "raw", {}, "g", 100, "Poultry", [], 0.75, "Weights are meat only; bones are not included."),
  ("chicken_liver", "N005", "Chicken liver (raw)", "கோழி ஈரல்", ["kozhi eeral"], "chicken", "liver", "raw", {}, "g", 80, "Poultry", [], 0.8, None),
  ("country_chicken", "N007", "Country chicken, leg with skin (raw)", "நாட்டுக்கோழி", ["nattu kozhi", "desi chicken"], "chicken", "country chicken", "raw", {}, "g", 120, "Poultry", [], 0.75, "IFCT lists country hen cuts with skin; leg is used here."),
  ("turkey_breast", "N018", "Turkey breast with skin (raw)", "வான்கோழி", ["vaan kozhi"], "turkey", "breast", "raw", {}, "g", 120, "Poultry", [], 0.75, None),
  ("duck_meat", "N011", "Duck meat with skin (raw)", "வாத்து இறைச்சி", ["vathu kari"], "duck", "meat", "raw", {}, "g", 120, "Poultry", [], 0.7, None),
  # ---- Red meat
  ("goat_shoulder", "O001", "Mutton (goat), shoulder (raw)", "ஆட்டுக்கறி", ["mutton", "aattu kari", "goat meat"], "goat", "shoulder", "raw", {}, "g", 100, "Meat", [], 0.7, "In India 'mutton' usually means goat meat."),
  ("goat_leg", "O003", "Mutton (goat), leg (raw)", "ஆட்டுக்கால் கறி", ["mutton leg"], "goat", "leg", "raw", {}, "g", 100, "Meat", [], 0.7, None),
  ("goat_chops", "O002", "Mutton (goat), chops (raw)", "", ["mutton chops"], "goat", "chops", "raw", {}, "g", 100, "Meat", [], 0.7, None),
  ("goat_liver", "O008", "Goat liver (raw)", "ஆட்டு ஈரல்", ["mutton liver", "eeral"], "goat", "liver", "raw", {}, "g", 80, "Meat", [], 0.8, None),
  ("lamb_shoulder", "O014", "Lamb / sheep, shoulder (raw)", "செம்மறி ஆட்டுக்கறி", ["lamb", "sheep meat"], "lamb", "shoulder", "raw", {}, "g", 100, "Meat", [], 0.7, "IFCT 'Sheep'."),
  ("lamb_leg", "O016", "Lamb / sheep, leg (raw)", "", ["lamb leg"], "lamb", "leg", "raw", {}, "g", 100, "Meat", [], 0.7, "IFCT 'Sheep'."),
  ("beef_round", "O027", "Beef, round / leg (raw)", "மாட்டிறைச்சி", ["beef"], "beef", "round", "raw", {}, "g", 100, "Meat", [], 0.7, None),
  ("beef_shoulder", "O025", "Beef, shoulder (raw)", "", [], "beef", "shoulder", "raw", {}, "g", 100, "Meat", [], 0.7, None),
  ("beef_liver", "O032", "Beef liver (raw)", "", [], "beef", "liver", "raw", {}, "g", 80, "Meat", [], 0.8, None),
  ("pork_shoulder", "O048", "Pork, shoulder (raw)", "பன்றி இறைச்சி", ["pork"], "pork", "shoulder", "raw", {}, "g", 100, "Meat", [], 0.7, None),
  ("pork_ham", "O050", "Pork, ham / leg (raw)", "", [], "pork", "ham", "raw", {}, "g", 100, "Meat", [], 0.7, None),
  ("pork_chops", "O049", "Pork, chops (raw)", "", [], "pork", "chops", "raw", {}, "g", 100, "Meat", [], 0.7, None),
  # ---- Fish (raw, edible portion)
  ("sardine", "P071", "Sardine, Indian oil sardine (raw)", "மத்தி", ["mathi", "chaala"], "fish", "marine", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("mackerel", "P034", "Mackerel, Indian (raw)", "கானாங்கெளுத்தி", ["ayala", "bangda", "kanangeluthi"], "fish", "marine", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("seer_fish", "P087", "Seer fish / king fish (raw)", "வஞ்சிரம்", ["vanjaram", "surmai", "neymeen"], "fish", "marine", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("tuna", "P084", "Tuna, little tuna (raw)", "சூரை", ["choora", "soorai"], "fish", "marine", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("salmon", "P068", "Salmon (raw)", "சால்மன்", [], "fish", "marine", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("pomfret_white", "P057", "Pomfret, white / silver (raw)", "வெள்ளை வாவல்", ["vavval", "avoli"], "fish", "marine", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("pomfret_black", "P055", "Pomfret, black (raw)", "கருப்பு வாவல்", ["karuppu vavval"], "fish", "marine", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("anchovy", "P003", "Anchovy (raw)", "நெத்திலி", ["nethili", "netholi"], "fish", "marine", "raw", {}, "g", 100, "Fish and seafood", ["fish"], 0.8, None),
  ("red_snapper", "P065", "Red snapper (raw)", "சங்கரா", ["sankara"], "fish", "marine", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("barramundi", "P005", "Barramundi / Asian sea bass (raw)", "கொடுவா", ["koduva", "bhetki"], "fish", "marine", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("mullet", "P039", "Mullet (raw)", "மடவை", ["madavai"], "fish", "marine", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("tilapia", "P083", "Tilapia (raw)", "திலாப்பியா", [], "fish", "freshwater", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("rohu", "S006", "Rohu (raw)", "ரோகு", ["rui"], "fish", "freshwater", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("catla", "S002", "Catla (raw)", "கட்லா", [], "fish", "freshwater", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  ("pearl_spot", "P026", "Pearl spot / karimeen (raw)", "கரிமீன்", ["karimeen"], "fish", "freshwater", "raw", {}, "g", 120, "Fish and seafood", ["fish"], 0.8, None),
  # ---- Seafood
  ("prawns", "Q008", "Prawns, tiger (raw, peeled)", "இறால்", ["eral", "shrimp", "chemmeen"], "prawns", "prawns", "raw", {}, "g", 100, "Fish and seafood", ["crustacean"], 0.75, None),
  ("shrimp_small", "S009", "Shrimp / small prawns (raw, peeled)", "சிறிய இறால்", ["shrimp"], "prawns", "shrimp", "raw", {}, "g", 100, "Fish and seafood", ["crustacean"], 0.75, None),
  ("crab", "Q002", "Crab, sea (raw meat)", "நண்டு", ["nandu"], "crab", "sea crab", "raw", {}, "g", 100, "Fish and seafood", ["crustacean"], 0.8, "Weights are crab meat; shell is not included."),
  ("crab_mud", "Q005", "Mud crab (raw meat)", "சேற்று நண்டு", [], "crab", "mud crab", "raw", {}, "g", 100, "Fish and seafood", ["crustacean"], 0.8, None),
  ("squid", "R006", "Squid (raw)", "கணவாய்", ["kanava", "kanavai"], "squid", "squid", "raw", {}, "g", 100, "Fish and seafood", ["mollusc"], 0.75, None),
  ("mussels", "R001", "Mussels, green (raw)", "", ["kallumakkaya", "green mussel"], "shellfish", "mussels", "raw", {}, "g", 100, "Fish and seafood", ["mollusc"], 0.8, None),
  ("clams", "R002", "Clams (raw)", "மட்டி", ["matti"], "shellfish", "clams", "raw", {}, "g", 100, "Fish and seafood", ["mollusc"], 0.8, None),
  ("oyster", "Q006", "Oyster (raw)", "சிப்பி", [], "shellfish", "oyster", "raw", {}, "g", 100, "Fish and seafood", ["mollusc"], 0.8, None),
  # ---- Dairy
  ("khoa", "L004", "Khoa", "கோவா", ["mawa"], "dairy_other", "khoa", "ready", {"tbsp": 15}, "g", 30, "Dairy", ["milk"], None, None),
  # ---- Nuts
  ("almonds", "H001", "Almonds", "பாதாம்", ["badam"], "nuts", "almond", "ready", {"piece": 1.2, "tbsp": 9}, "g", 20, "Nuts and seeds", ["tree_nut"], None, "1 almond ≈ 1.2 g (estimate)."),
  ("cashews", "H005", "Cashew nuts", "முந்திரி", ["munthiri", "kaju"], "nuts", "cashew", "ready", {"piece": 1.5, "tbsp": 9}, "g", 20, "Nuts and seeds", ["tree_nut"], None, "1 cashew ≈ 1.5 g (estimate)."),
  ("walnuts", "H021", "Walnuts", "அக்ரூட்", ["akhrot"], "nuts", "walnut", "ready", {"piece": 4, "tbsp": 7}, "g", 15, "Nuts and seeds", ["tree_nut"], None, "1 walnut half ≈ 2 g, 1 whole kernel ≈ 4 g (estimate)."),
  ("pistachios", "H018", "Pistachios", "பிஸ்தா", ["pista"], "nuts", "pistachio", "ready", {"piece": 0.7, "tbsp": 9}, "g", 15, "Nuts and seeds", ["tree_nut"], None, None),
  ("pine_nuts", "H017", "Pine nuts (chilgoza)", "", ["chilgoza"], "nuts", "pine nut", "ready", {"tbsp": 9}, "g", 10, "Nuts and seeds", ["tree_nut"], None, None),
  ("coconut_dry", "H006", "Coconut, dry (copra)", "கொப்பரை", ["kopparai"], "nuts", "coconut", "ready", {"tbsp": 6}, "g", 15, "Nuts and seeds", [], None, None),
  # ---- Seeds
  ("flax_seeds", "H014", "Flax seeds (linseed)", "ஆளி விதை", ["alsi", "linseed"], "seeds", "flax", "ready", {"tsp": 3, "tbsp": 10}, "g", 10, "Nuts and seeds", [], None, None),
  ("sesame_white", "H011", "Sesame seeds, white", "வெள்ளை எள்", ["ellu", "til"], "seeds", "sesame", "ready", {"tsp": 3, "tbsp": 9}, "g", 10, "Nuts and seeds", ["sesame"], None, None),
  ("sesame_black", "H009", "Sesame seeds, black", "கருப்பு எள்", ["karuppu ellu"], "seeds", "sesame", "ready", {"tsp": 3, "tbsp": 9}, "g", 10, "Nuts and seeds", ["sesame"], None, None),
  ("sunflower_seeds", "H020", "Sunflower seeds", "சூரியகாந்தி விதை", [], "seeds", "sunflower", "ready", {"tsp": 3, "tbsp": 9}, "g", 10, "Nuts and seeds", [], None, None),
  ("garden_cress_seeds", "H008", "Garden cress seeds (aliv / halim)", "", ["aliv", "halim"], "seeds", "garden cress", "ready", {"tsp": 3, "tbsp": 10}, "g", 5, "Nuts and seeds", [], None, None),
  # ---- Dried fruits
  ("dates", "E018", "Dates, dry (dark brown)", "பேரீச்சம்பழம்", ["pericham pazham", "khajur"], "dried_fruits", "dates", "ready", {"piece": 8}, "piece", 3, "Dried fruits", [], None, "1 date ≈ 8 g edible (estimate)."),
  ("raisins", "E057", "Raisins, black", "உலர் திராட்சை", ["kishmish", "ular thiratchai"], "dried_fruits", "raisins", "ready", {"tbsp": 10}, "g", 15, "Dried fruits", [], None, None),
  ("raisins_golden", "E058", "Raisins, golden", "", [], "dried_fruits", "raisins", "ready", {"tbsp": 10}, "g", 15, "Dried fruits", [], None, None),
  ("apricot_dried", "E005", "Apricot, dried", "உலர் ஆப்ரிகாட்", ["khubani"], "dried_fruits", "apricot", "ready", {"piece": 7}, "g", 20, "Dried fruits", [], None, None),
  # ---- Oils and fats
  ("sesame_oil", "T004", "Sesame oil (gingelly / nallennai)", "நல்லெண்ணெய்", ["nallennai", "gingelly oil"], "oils", "sesame oil", "ready", {"tsp": 4.5, "tbsp": 13.5}, "tsp", 1, "Oils and fats", ["sesame"], None, None),
  ("sunflower_oil", "T012", "Sunflower oil", "சூரியகாந்தி எண்ணெய்", [], "oils", "sunflower oil", "ready", {"tsp": 4.5, "tbsp": 13.5}, "tsp", 1, "Oils and fats", [], None, None),
  ("mustard_oil", "T006", "Mustard oil", "கடுகு எண்ணெய்", [], "oils", "mustard oil", "ready", {"tsp": 4.5, "tbsp": 13.5}, "tsp", 1, "Oils and fats", ["mustard"], None, None),
  ("rice_bran_oil", "T008", "Rice bran oil", "அரிசி தவிடு எண்ணெய்", [], "oils", "rice bran oil", "ready", {"tsp": 4.5, "tbsp": 13.5}, "tsp", 1, "Oils and fats", [], None, None),
  # ---- Grains and millets
  ("rice_brown", "A013", "Rice, brown (raw)", "கைக்குத்தல் அரிசி", ["brown rice"], "rice", "brown rice", "raw", {"cup": 185}, "g", 60, "Rice and grains", [], 2.8, "Cooked yield 2.8× is an estimate."),
  ("rice_flakes", "A011", "Rice flakes (aval / poha)", "அவல்", ["aval", "poha"], "rice", "flakes", "raw", {"cup": 80}, "g", 50, "Rice and grains", [], None, None),
  ("bajra", "A003", "Pearl millet (bajra)", "கம்பு", ["kambu"], "millets", "pearl millet", "raw", {"cup": 170}, "g", 50, "Rice and grains", [], None, None),
  ("jowar", "A005", "Sorghum (jowar)", "சோளம்", ["cholam"], "millets", "sorghum", "raw", {"cup": 170}, "g", 50, "Rice and grains", [], None, None),
  ("samai", "A016", "Little millet (samai)", "சாமை", ["samai"], "millets", "little millet", "raw", {"cup": 180}, "g", 50, "Rice and grains", [], 2.8, "Cooked yield 2.8× is an estimate."),
  ("varagu", "A017", "Kodo millet (varagu)", "வரகு", ["varagu"], "millets", "kodo millet", "raw", {"cup": 180}, "g", 50, "Rice and grains", [], 2.8, "Cooked yield 2.8× is an estimate."),
  ("quinoa", "A009", "Quinoa", "", [], "millets", "quinoa", "raw", {"cup": 170}, "g", 50, "Rice and grains", [], 2.7, None),
  ("barley", "A004", "Barley", "பார்லி", [], "wheat", "barley", "raw", {"cup": 200}, "g", 40, "Rice and grains", ["wheat"], None, "Barley contains gluten (listed under the wheat/gluten allergen)."),
  ("wheat_whole", "A020", "Wheat, whole grain", "கோதுமை", ["godhumai"], "wheat", "whole wheat", "raw", {"cup": 190}, "g", 40, "Rice and grains", ["wheat"], None, None),
  ("broken_wheat", "A021", "Broken wheat / bulgur", "சம்பா ரவை", ["dalia", "godhumai rava"], "wheat", "bulgur", "raw", {"cup": 140}, "g", 50, "Rice and grains", ["wheat"], None, None),
  # ---- Pulses, lentils, beans
  ("horse_gram", "B012", "Horse gram (kollu)", "கொள்ளு", ["kollu", "kulthi"], "beans", "horse gram", "raw", {"cup": 190}, "g", 40, "Pulses", [], 2.3, "Cooked yield is an estimate."),
  ("cowpea", "B005", "Cowpea, brown (karamani)", "காராமணி", ["karamani", "lobia"], "beans", "cowpea", "raw", {"cup": 170}, "g", 40, "Pulses", [], 2.3, "Cooked yield is an estimate."),
  ("masoor_dal", "B013", "Masoor dal (red lentil)", "மசூர் பருப்பு", ["red lentil"], "lentils", "masoor", "raw", {"cup": 190}, "g", 40, "Pulses", [], 2.5, "Cooked yield is an estimate."),
  ("soya_bean", "B025", "Soya bean, white (dry)", "சோயா பீன்ஸ்", ["soybean"], "soya", "soya bean", "raw", {"cup": 185}, "g", 40, "Pulses", ["soy"], 2.4, "Cooked yield is an estimate."),
  ("peas_dry", "B017", "Peas, dry (pattani)", "காய்ந்த பட்டாணி", ["dried peas", "pattani"], "beans", "peas", "raw", {"cup": 190}, "g", 40, "Pulses", [], 2.3, None),
  # ---- Vegetables
  ("okra", "D056", "Ladies finger / okra", "வெண்டைக்காய்", ["vendakkai", "bhindi"], "vegetables", "okra", "raw", {"piece": 12, "cup": 100}, "g", 100, "Vegetables", [], None, None),
  ("bitter_gourd", "D006", "Bitter gourd", "பாகற்காய்", ["pavakkai", "karela"], "vegetables", "gourd", "raw", {"cup": 95}, "g", 100, "Vegetables", [], None, None),
  ("snake_gourd", "D070", "Snake gourd", "புடலங்காய்", ["pudalangai"], "vegetables", "gourd", "raw", {"cup": 100}, "g", 100, "Vegetables", [], None, None),
  ("ridge_gourd", "D068", "Ridge gourd", "பீர்க்கங்காய்", ["peerkangai"], "vegetables", "gourd", "raw", {"cup": 100}, "g", 100, "Vegetables", [], None, None),
  ("bottle_gourd", "D007", "Bottle gourd", "சுரைக்காய்", ["suraikkai", "lauki"], "vegetables", "gourd", "raw", {"cup": 115}, "g", 100, "Vegetables", [], None, None),
  ("cauliflower", "D036", "Cauliflower", "காலிஃபிளவர்", ["gobi"], "vegetables", "cauliflower", "raw", {"cup": 100}, "g", 100, "Vegetables", [], None, None),
  ("capsicum", "D033", "Capsicum, green", "குடைமிளகாய்", ["kudai milagai", "bell pepper"], "vegetables", "capsicum", "raw", {"piece": 120, "cup": 90}, "g", 50, "Vegetables", [], None, None),
  ("cucumber", "D043", "Cucumber", "வெள்ளரிக்காய்", ["vellarikkai"], "vegetables", "cucumber", "raw", {"piece": 200, "cup": 120}, "g", 100, "Vegetables", [], None, None),
  ("raw_banana", "D063", "Raw banana / plantain", "வாழைக்காய்", ["vazhakkai"], "vegetables", "plantain", "raw", {"piece": 150}, "g", 100, "Vegetables", [], None, None),
  ("cluster_beans", "D039", "Cluster beans", "கொத்தவரங்காய்", ["kothavarangai", "guar"], "vegetables", "beans", "raw", {"cup": 100}, "g", 100, "Vegetables", [], None, None),
  ("broad_beans", "D032", "Broad beans (avarakkai)", "அவரைக்காய்", ["avarakkai"], "vegetables", "beans", "raw", {"cup": 100}, "g", 100, "Vegetables", [], None, None),
  ("pumpkin", "D066", "Pumpkin, orange", "மஞ்சள் பூசணி", ["parangikkai"], "vegetables", "pumpkin", "raw", {"cup": 115}, "g", 100, "Vegetables", [], None, None),
  ("mushroom", "J001", "Button mushroom", "காளான்", ["kaalan"], "vegetables", "mushroom", "raw", {"cup": 70}, "g", 100, "Vegetables", [], None, None),
  ("radish", "F010", "Radish, white", "முள்ளங்கி", ["mullangi"], "roots", "radish", "raw", {"piece": 150, "cup": 115}, "g", 100, "Vegetables", [], None, None),
  ("yam", "F017", "Elephant foot yam", "சேனைக்கிழங்கு", ["senai", "suran"], "roots", "yam", "raw", {"cup": 130}, "g", 100, "Vegetables", [], None, None),
  ("colocasia", "F004", "Colocasia (seppankizhangu)", "சேப்பங்கிழங்கு", ["arbi", "seppankizhangu"], "roots", "colocasia", "raw", {"piece": 40}, "g", 100, "Vegetables", [], None, None),
  ("tapioca", "F015", "Tapioca", "மரவள்ளிக்கிழங்கு", ["kappa", "maravalli"], "roots", "tapioca", "raw", {"cup": 200}, "g", 100, "Vegetables", [], None, None),
  # ---- Leafy greens
  ("fenugreek_leaves", "C020", "Fenugreek leaves (vendhaya keerai)", "வெந்தயக் கீரை", ["methi"], "leafy_greens", "fenugreek", "raw", {"cup": 20}, "g", 50, "Vegetables", [], None, None),
  ("agathi", "C001", "Agathi keerai", "அகத்திக் கீரை", ["agathi"], "leafy_greens", "agathi", "raw", {"cup": 25}, "g", 50, "Vegetables", [], None, None),
  ("ponnaganni", "C029", "Ponnaganni keerai", "பொன்னாங்கண்ணி", [], "leafy_greens", "ponnaganni", "raw", {"cup": 25}, "g", 50, "Vegetables", [], None, None),
  # ---- Fruits
  ("apple", "E001", "Apple", "ஆப்பிள்", [], "fruits", "apple", "ready", {"piece": 150}, "piece", 1, "Fruits", [], None, "1 medium ≈ 150 g edible (estimate)."),
  ("mango", "E036", "Mango, ripe (banganapalli)", "மாம்பழம்", ["mampazham"], "fruits", "mango", "ready", {"piece": 200, "cup": 165}, "g", 150, "Fruits", [], None, None),
  ("pomegranate", "E055", "Pomegranate", "மாதுளை", ["mathulai"], "fruits", "pomegranate", "ready", {"cup": 175}, "g", 100, "Fruits", [], None, None),
  ("watermelon", "E065", "Watermelon", "தர்பூசணி", ["tharpoosani"], "fruits", "melon", "ready", {"cup": 150}, "g", 200, "Fruits", [], None, None),
  ("grapes", "E027", "Grapes, black seedless", "திராட்சை", ["thiratchai"], "fruits", "grapes", "ready", {"cup": 150}, "g", 100, "Fruits", [], None, None),
  ("pineapple", "E053", "Pineapple", "அன்னாசி", ["annasi"], "fruits", "pineapple", "ready", {"cup": 165}, "g", 100, "Fruits", [], None, None),
  ("sapota", "E060", "Sapota (chikoo)", "சப்போட்டா", ["chikoo"], "fruits", "sapota", "ready", {"piece": 100}, "piece", 1, "Fruits", [], None, None),
  ("jackfruit", "E030", "Jackfruit, ripe", "பலாப்பழம்", ["pala pazham"], "fruits", "jackfruit", "ready", {"piece": 15, "cup": 165}, "g", 100, "Fruits", [], None, None),
  ("amla", "E021", "Amla / Indian gooseberry", "நெல்லிக்காய்", ["nellikkai"], "fruits", "amla", "ready", {"piece": 25}, "piece", 1, "Fruits", [], None, None),
  ("fig_fresh", "E020", "Fig, fresh", "அத்திப்பழம்", ["athi pazham", "anjeer"], "fruits", "fig", "ready", {"piece": 40}, "piece", 2, "Fruits", [], None, None),
]

# Existing built-in foods whose source string names an IFCT code: micronutrients only (macros are not changed).
EXISTING = {"rice_raw": "A015", "rice_parboiled": "A014", "atta": "A019", "rava": "A022", "ragi": "A010", "toor_dal": "B021",
  "urad_dal": "B003", "moong_dal": "B010", "green_gram": "B011", "chana_dal": "B001", "chickpea": "B002", "black_chana": "B002",
  "rajma": "B020", "peanuts": "H012", "milk_cow": "L002", "milk_buffalo": "L001", "paneer": "L003", "egg": "M004", "egg_raw": "M001",
  "ghee": "T013", "oil": "T005", "coconut_oil": "T001", "coconut": "H007", "jaggery": "I001", "tamarind": "E064", "banana": "E012",
  "guava": "E028", "papaya": "E049", "orange": "E047", "potato": "F006", "sweet_potato": "F013", "carrot": "F002", "beetroot": "F001",
  "beans": "D049", "cabbage": "C015", "drumstick_leaves": "C019", "spinach": "C033", "amaranth": "C002", "green_peas": "D061",
  "onion": "G017", "tomato": "D076", "drumstick": "D046", "brinjal": "D031", "ash_gourd": "D001", "curry_leaves": "G010"}

def ts(v): return json.dumps(v, ensure_ascii=False)
out = ["// GENERATED by scripts/build-ifct-foods.py from ICMR-NIN IFCT 2017 (npm @ifct2017/compositions). Do not edit by hand.",
       "import type { Micros } from \"../diet/types\";", "",
       "export interface IfctFoodRow { id: string; code: string; ifctName: string; name: string; nameTa: string; aliases: string[]; category: string; subcategory: string;",
       "  state: \"raw\" | \"cooked\" | \"ready\"; unitGrams: Record<string, number>; defaultUnit: string; defaultQty: number; grocery: string; allergens: string[];",
       "  cookedYield?: number; note?: string; per100: { kcal: number; protein: number; carbs: number; fat: number; fibre: number }; micros: Micros }", "",
       "export const IFCT_FOODS: IfctFoodRow[] = ["]
for (i, code, name, ta, al, cat, sub, st, ug, du, dq, gr, alg, cy, note) in F:
    r = rows[code]
    n0 = len(CHECK)
    o = {"id": i, "code": code, "ifctName": r[1], "name": name, "nameTa": ta, "aliases": al, "category": cat, "subcategory": sub, "state": st,
         "unitGrams": ug, "defaultUnit": du, "defaultQty": dq, "grocery": gr, "allergens": alg, "per100": macros(r), "micros": micros(r)}
    if cy: o["cookedYield"] = cy
    if len(CHECK) > n0:
        c = CHECK[-1]
        note = ((note + " ") if note else "") + f"IFCT lists {c[1]} kcal, which does not match its own protein/fat/carb values; energy is computed from them instead ({c[2]} kcal)."
    if note: o["note"] = note
    out.append("  " + ts(o) + ",")
out.append("];")
out.append("")
out.append("/** Micronutrients for foods that already shipped (their macros stay as they are). */")
out.append("export const IFCT_MICROS_EXISTING: Record<string, { code: string; micros: Micros }> = {")
for k, code in EXISTING.items():
    out.append(f"  {k}: {ts({'code': code, 'micros': micros(rows[code])})},")
out.append("};")
open("src/core/seed/foodsV7.ts", "w", encoding="utf-8").write("\n".join(out) + "\n")
print("energy fixed:", CHECK); print(len(F), "foods,", len(EXISTING), "existing enriched")
