import { useEffect, useState } from "react";
import { getDB } from "@/core/db";
import { usePrefs } from "@/state/hooks";
import { run, toast } from "@/state/ui";
import { authenticate, lockAvailability } from "@/services/lock";
import { Card, Group, Note, Screen, T, ToggleRow } from "@/ui/kit";

export default function Privacy() {
  const prefs = usePrefs();
  const [avail, setAvail] = useState<Awaited<ReturnType<typeof lockAvailability>> | null>(null);
  useEffect(() => { lockAvailability().then(setAvail).catch(() => setAvail(null)); }, []);
  if (!prefs) return null;
  const canLock = !!avail && (avail.enrolled || avail.canUsePasscode);
  const toggle = async (on: boolean) => {
    const r = await authenticate(on ? "Turn on app lock" : "Turn off app lock");
    if (!r.ok) { toast(r.error === "user_cancel" ? "Cancelled" : `Couldn't verify (${r.error ?? "unknown"})`, "error"); return; }
    await run(() => getDB().preferences.update("prefs", { appLock: on }), on ? "App lock on" : "App lock off");
  };
  const name = avail?.faceId ? "Face ID" : "Touch ID / fingerprint";
  return (
    <Screen>
      <Group title="App lock" footer={canLock ? `Asks for ${name} (or your phone passcode) when FitGain opens or returns from the background.` : "Set up Face ID, Touch ID or a passcode in your phone's Settings to use app lock."}>
        <ToggleRow icon="lock-closed-outline" title={`Require ${avail?.faceId ? "Face ID" : "biometrics"} to open`} value={prefs.appLock} onChange={(v) => { if (canLock || !v) void toggle(v); }} />
      </Group>
      <Card style={{ gap: 6 }}>
        <T v="headline">What app lock does and doesn't do</T>
        <T v="sub">It stops someone who picks up your unlocked phone from opening FitGain. It does not encrypt the database by itself.</T>
        <T v="sub" c="text2">Your data is protected at rest by the phone's own encryption, which iOS and Android turn on when the phone has a passcode. FitGain's SQLite file is not separately encrypted with its own key.</T>
      </Card>
      <Card style={{ gap: 6 }}>
        <T v="headline">Your data</T>
        <T v="sub">• Stored only on this phone, in FitGain's private storage.</T>
        <T v="sub">• No account, no cloud sync, no ads, no analytics, no tracking. Nothing is sent to AI services.</T>
        <T v="sub">• Progress photos stay inside FitGain and are not added to your photo library.</T>
        <T v="sub">• Apple Health / Health Connect stays off unless you turn it on and grant permission.</T>
        <T v="sub">• Exports and backups leave the phone only where you send them from the share sheet.</T>
      </Card>
      <Note tone="warn" icon="warning-outline">Deleting the app deletes its data unless you have exported a backup.</Note>
      <Card style={{ gap: 4 }}>
        <T v="caption" c="text2">Nutrition sources: ICMR-NIN Indian Food Composition Tables 2017 (via the open @ifct2017/compositions dataset); USDA FoodData Central for oats and sugar; typical Indian packet labels for toned milk, curd and soya chunks. Cooked dishes are recipe-based estimates.</T>
        <T v="caption" c="text2">FitGain gives general fitness and nutrition estimates. It is not a medical device and does not diagnose. Consult a qualified professional for medical concerns.</T>
      </Card>
    </Screen>
  );
}
