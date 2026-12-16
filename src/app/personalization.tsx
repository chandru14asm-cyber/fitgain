import { router } from "expo-router";
import { useT } from "@/state/i18n";
import { useLive } from "@/state/live";
import { Group, ListItem, Screen, T } from "@/ui/kit";
import { goalName } from "@/core/personal/goals";
import { activeGoals } from "@/core/personal/store";

/** One place to see and change everything FitGain knows about you. Every row opens an editor; changing a plan always asks first. */
export default function Personalization() {
  const { lang } = useT();
  const L = (en: string, ta: string) => (lang === "ta" ? ta : en);
  const goals = useLive((db) => activeGoals(db), []);
  const go = (p: string) => () => router.push(p as never);
  const sec = (s: string) => go(`/personalization-edit?section=${s}`);
  return (
    <Screen>
      <T v="sub" c="text2">{L("Everything here is private to this profile. When you change something, FitGain shows which plans it affects and asks before touching them.", "இங்குள்ள அனைத்தும் இந்த சுயவிவரத்துக்கு மட்டும். எதையாவது மாற்றும்போது எந்த திட்டங்கள் பாதிக்கப்படும் என்று காட்டி, தொடும் முன் கேட்கும்.")}</T>
      <Group title={L("You", "நீங்கள்")}>
        <ListItem icon="person-outline" title={L("Personal information", "தனிப்பட்ட தகவல்")} subtitle={L("Name, age, height, time zone", "பெயர், வயது, உயரம், நேர மண்டலம்")} onPress={sec("personal")} />
        <ListItem icon="flag-outline" title={L("Fitness goals", "ஃபிட்னஸ் இலக்குகள்")} subtitle={goals?.length ? goals.map((g) => goalName(g, lang)).join(", ") : L("None chosen", "தேர்வு இல்லை")} onPress={go("/fitness-goals")} />
        <ListItem icon="sparkles-outline" title={L("Your personal plan", "உங்கள் தனிப்பட்ட திட்டம்")} subtitle={L("Targets and weekly workouts for your goals", "உங்கள் இலக்குகளுக்கான இலக்குகள், பயிற்சிகள்")} onPress={go("/my-plan")} />
        <ListItem icon="trail-sign-outline" title={L("Fitness journey", "உடற்பயணம்")} subtitle={L("Your current phase and history", "தற்போதைய நிலை, வரலாறு")} onPress={go("/journey")} />
        <ListItem icon="pulse-outline" title={L("Fitness today", "இன்றைய ஃபிட்னஸ்")} subtitle={L("Activity level, experience, limitations", "செயல்பாட்டு நிலை, அனுபவம், வரம்புகள்")} onPress={sec("fitness")} />
        <ListItem icon="medkit-outline" title={L("Health considerations", "சுகாதார கருத்துகள்")} subtitle={L("Optional, with your consent", "விருப்பம், உங்கள் ஒப்புதலுடன்")} onPress={sec("health")} />
      </Group>
      <Group title={L("Food", "உணவு")}>
        <ListItem icon="nutrition-outline" title={L("Nutrition targets", "ஊட்டச்சத்து இலக்குகள்")} onPress={go("/targets")} />
        <ListItem icon="options-outline" title={L("Dietary preferences and allergies", "உணவு விருப்பங்கள், ஒவ்வாமை")} onPress={go("/food-preferences")} />
        <ListItem icon="restaurant-outline" title={L("Meals, cooking and grocery budget", "உணவு வேளைகள், சமையல், மளிகை பட்ஜெட்")} onPress={sec("meals")} />
        <ListItem icon="alarm-outline" title={L("Meal timings", "உணவு நேரங்கள்")} onPress={go("/reminders")} />
      </Group>
      <Group title={L("Training and day", "பயிற்சி, நாள்")}>
        <ListItem icon="barbell-outline" title={L("Workout preferences and schedule", "பயிற்சி விருப்பங்கள், அட்டவணை")} onPress={sec("workout")} />
        <ListItem icon="construct-outline" title={L("Equipment", "உபகரணம்")} onPress={go("/equipment")} />
        <ListItem icon="moon-outline" title={L("Lifestyle schedule", "வாழ்க்கை அட்டவணை")} subtitle={L("Work, sleep, rest days", "வேலை, தூக்கம், ஓய்வு நாட்கள்")} onPress={sec("lifestyle")} />
      </Group>
      <Group title={L("App", "ஆப்")}>
        <ListItem icon="grid-outline" title={L("Home screen cards", "முகப்புத் திரை அட்டைகள்")} onPress={go("/dashboard-edit")} />
        <ListItem icon="language-outline" title={L("Language and units", "மொழி, அலகுகள்")} onPress={sec("units")} />
        <ListItem icon="notifications-outline" title={L("Notification preferences", "அறிவிப்பு விருப்பங்கள்")} onPress={go("/notification-settings")} />
        <ListItem icon="lock-closed-outline" title={L("Privacy settings", "தனியுரிமை அமைப்புகள்")} onPress={go("/privacy")} />
      </Group>
    </Screen>
  );
}
