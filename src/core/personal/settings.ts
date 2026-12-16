import type { FitGainDB } from "../db";
import { setTimeZone, todayKey } from "../time";
import { cautionFor, newDraft, draftAge, type OnboardingDraft } from "./onboarding";
import { getPersonalization, savePersonalization } from "./store";
import { saveDietSettings } from "../diet/engine";
import type { ChangeArea } from "./impact";

/**
 * Personalization settings (spec section 18). Each section reads the saved
 * records into the same draft shape that onboarding uses, so the same forms
 * edit it, then writes back only that section. Saving a section never touches
 * plans: the caller shows what is affected and lets the person decide.
 */
export type Section = "units" | "personal" | "fitness" | "meals" | "workout" | "lifestyle" | "health";

export const SECTION_AREAS: Record<Section, ChangeArea[]> = {
  units: ["units"], personal: ["body"], fitness: ["activity"], meals: ["diet", "budget"], workout: ["workout"], lifestyle: ["schedule"], health: ["health"],
};

export async function draftFromRecords(db: FitGainDB): Promise<OnboardingDraft> {
  const [p, per, diet, prefs] = await Promise.all([db.profile.get("me"), getPersonalization(db), db.dietSettings.get("diet"), db.preferences.get("prefs")]);
  const latest = (await db.weights.toArray()).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).at(-1);
  return newDraft({
    name: p?.name ?? "", dob: per.dateOfBirth, ageYears: per.dateOfBirth ? null : p?.age ?? null, sex: p?.gender ?? null,
    heightCm: p?.heightCm ?? null, weightKg: latest?.kg ?? p?.startWeightKg ?? null, units: per.units, country: per.country,
    language: prefs?.language ?? "en", timezone: p?.timezone ?? "Asia/Kolkata", avatarUri: per.avatarUri,
    activity: p?.activityLevel ?? null, experience: per.fitness.experience, workoutsPerWeekNow: per.fitness.workoutsPerWeekNow, selfRating: per.fitness.selfRating,
    lifestyleText: per.fitness.lifestyle, limitations: per.fitness.limitations,
    preset: diet?.preset ?? "vegetarian", allergies: diet?.allergies ?? [], intolerances: diet?.intolerances ?? [], restrictions: diet?.restrictions ?? [],
    dislikedText: per.food.disliked.join(", "), cuisine: diet?.cuisine ?? "south_indian", weeklyBudget: diet?.weeklyBudget ?? 0,
    mealsPerDay: per.food.mealsPerDay, cookingSkill: per.food.cookingSkill, cookMinutes: per.food.cookMinutesPerDay ?? (diet?.maxCookMinutes || null), servings: per.food.householdServings,
    location: per.workout.location, workoutDays: per.workout.days, workoutTime: per.workout.preferredTime, maxMinutes: per.workout.maxMinutes, styles: per.workout.styles,
    enjoys: per.workout.enjoys.join(", "), avoids: per.workout.avoids.join(", "),
    occupation: per.lifestyle.occupation, shift: per.lifestyle.shift, workStart: per.lifestyle.workStart, workEnd: per.lifestyle.workEnd, wake: per.lifestyle.wake, bed: per.lifestyle.bed,
    commuteMinutes: per.lifestyle.commuteMinutes, restDays: per.lifestyle.restDays, weekend: per.lifestyle.weekend,
    healthConsent: per.health.consentAt !== null, conditions: per.health.conditions.join(", "), injuries: per.health.injuries.join(", "), takesMedication: per.health.takesMedication,
    pregnancy: per.health.pregnancy, underProfessionalCare: per.health.underProfessionalCare, eatingDisorderHistory: per.health.eatingDisorderHistory, exerciseRestrictions: per.health.exerciseRestrictions,
  });
}

const list = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 40);

/** Which sections differ between two drafts. Used to decide whether to ask about plans. */
export function changedSections(a: OnboardingDraft, b: OnboardingDraft): Section[] {
  const eq = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  const pick = (d: OnboardingDraft, ks: (keyof OnboardingDraft)[]) => ks.map((k) => d[k]);
  const map: Record<Section, (keyof OnboardingDraft)[]> = {
    units: ["units", "language"],
    personal: ["name", "dob", "ageYears", "sex", "heightCm", "country", "timezone"],
    fitness: ["activity", "experience", "workoutsPerWeekNow", "selfRating", "lifestyleText", "limitations"],
    meals: ["mealsPerDay", "cookingSkill", "cookMinutes", "servings", "weeklyBudget", "cuisine", "dislikedText", "likedText"],
    workout: ["location", "workoutDays", "workoutTime", "maxMinutes", "styles", "enjoys", "avoids"],
    lifestyle: ["occupation", "shift", "workStart", "workEnd", "wake", "bed", "commuteMinutes", "restDays", "weekend"],
    health: ["healthConsent", "conditions", "injuries", "takesMedication", "pregnancy", "underProfessionalCare", "eatingDisorderHistory", "exerciseRestrictions"],
  };
  return (Object.keys(map) as Section[]).filter((s) => !eq(pick(a, map[s]), pick(b, map[s])));
}

/** Writes one section of a draft to the real records. Validation messages are plain language. */
export async function saveSection(db: FitGainDB, section: Section, d: OnboardingDraft, now = Date.now(), today = todayKey()): Promise<void> {
  if (section === "units") {
    await savePersonalization(db, { units: d.units });
    await db.preferences.update("prefs", { language: d.language });
    return;
  }
  if (section === "personal") {
    const age = draftAge(d, today);
    if (age === null || age < 13 || age > 100) throw new Error("Enter an age between 13 and 100.");
    if (!d.sex) throw new Error("Choose an option for the energy estimate.");
    if (!d.heightCm || d.heightCm < 100 || d.heightCm > 250) throw new Error("Height must be between 100 and 250 cm.");
    try { new Intl.DateTimeFormat("en", { timeZone: d.timezone }); } catch { throw new Error("Time zone not recognised (example: Asia/Kolkata)."); }
    await db.transaction("rw", [db.profile, db.personalization], async () => {
      await db.profile.update("me", { name: d.name.trim(), age, gender: d.sex!, heightCm: d.heightCm!, timezone: d.timezone });
      await savePersonalization(db, { dateOfBirth: d.dob, country: d.country.trim() });
    });
    setTimeZone(d.timezone);
    return;
  }
  if (section === "fitness") {
    await db.transaction("rw", [db.profile, db.personalization], async () => {
      if (d.activity) await db.profile.update("me", { activityLevel: d.activity });
      await savePersonalization(db, { fitness: { experience: d.experience, workoutsPerWeekNow: d.workoutsPerWeekNow, selfRating: d.selfRating, lifestyle: d.lifestyleText.trim(), limitations: d.limitations.map((x) => x.trim()).filter(Boolean) } });
    });
    return;
  }
  if (section === "meals") {
    await db.transaction("rw", [db.personalization, db.dietSettings], async () => {
      await savePersonalization(db, { food: { mealsPerDay: d.mealsPerDay, cookingSkill: d.cookingSkill, cookMinutesPerDay: d.cookMinutes, householdServings: d.servings, disliked: list(d.dislikedText) } });
      await saveDietSettings(db, { cuisine: d.cuisine, weeklyBudget: d.weeklyBudget, maxCookMinutes: d.cookMinutes ?? 0 });
    });
    return;
  }
  if (section === "workout") {
    await db.transaction("rw", [db.profile, db.personalization], async () => {
      if (d.location) await db.profile.update("me", { workoutLocation: d.location });
      await savePersonalization(db, { workout: { location: d.location, days: [...d.workoutDays].sort(), preferredTime: d.workoutTime, maxMinutes: d.maxMinutes, styles: d.styles, enjoys: list(d.enjoys), avoids: list(d.avoids) } });
    });
    return;
  }
  if (section === "lifestyle") {
    await savePersonalization(db, { lifestyle: { occupation: d.occupation.trim(), workStart: d.workStart, workEnd: d.workEnd, shift: d.shift, wake: d.wake, bed: d.bed, commuteMinutes: d.commuteMinutes, restDays: d.restDays, weekend: d.weekend.trim() } });
    return;
  }
  // health: only stored while consent is on; turning consent off removes the answers
  const cur = await getPersonalization(db);
  const manual = cur.manualTargets || cautionFor(d, today).level === "manual";
  await savePersonalization(db, {
    health: d.healthConsent
      ? { consentAt: cur.health.consentAt ?? now, conditions: list(d.conditions), injuries: list(d.injuries), takesMedication: d.takesMedication, pregnancy: d.pregnancy, underProfessionalCare: d.underProfessionalCare, exerciseRestrictions: d.exerciseRestrictions.trim(), eatingDisorderHistory: d.eatingDisorderHistory }
      : { consentAt: null, conditions: [], injuries: [], takesMedication: null, pregnancy: null, underProfessionalCare: false, exerciseRestrictions: "", eatingDisorderHistory: null },
    manualTargets: manual,
  });
}

