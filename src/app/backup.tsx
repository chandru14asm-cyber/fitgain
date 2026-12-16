import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Platform } from "react-native";
import { getDB } from "@/core/db";
import { deleteAllData, exportBackup, importBackup } from "@/core/backup";
import { ensureSeeded } from "@/core/seed";
import { useSession } from "@/services/bootstrap";
import { ensureToday } from "@/core/mealLog";
import { usePrefs } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run, toast } from "@/state/ui";
import { readText, shareText } from "@/services/files";
import { deleteAllPhotoFiles, photoIO, pruneOrphanPhotos } from "@/services/photos";
import { syncReminders } from "@/services/notifications";
import { Button, Card, Note, Screen, T, ToggleRow, Group } from "@/ui/kit";

export default function Backup() {
  const prefs = usePrefs();
  const photoCount = useLive((db) => db.photos.count(), []);
  const [photos, setPhotos] = useState(false);
  if (!prefs) return null;

  const exportNow = () => run(async () => {
    const db = getDB();
    const json = await exportBackup(db, { includePhotos: photos, io: photoIO });
    const stamp = new Date().toISOString().slice(0, 10);
    await shareText(`fitgain-backup-${stamp}.json`, json, "application/json", "public.json");
    await db.preferences.update("prefs", { lastBackupAt: new Date().toISOString() });
  }, "Backup completed");

  const restore = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/plain", "*/*"], copyToCacheDirectory: true });
    if (res.canceled || !res.assets[0]) return;
    const uri = res.assets[0].uri;
    Alert.alert("Replace all data?", "Restoring REPLACES everything in this profile with the backup. Other profiles on this phone are not touched. The file is checked first; if anything is invalid nothing changes.", [
      { text: "Cancel", style: "cancel" },
      { text: "Restore", style: "destructive", onPress: async () => {
        const r = await run(async () => {
          const text = await readText(uri);
          const out = await importBackup(getDB(), text, photoIO);
          await ensureToday(getDB());
          await pruneOrphanPhotos(getDB()).catch(() => 0);
          await syncReminders(getDB()).catch(() => {});
          return out;
        });
        if (r && typeof r === "object") { toast(r.fromOtherProfile ? `Restored ${r.rows} records from another profile's backup into this profile` : `Restored ${r.rows} records`, r.fromOtherProfile ? "info" : "ok"); router.replace("/"); }
      } },
    ]);
  };

  const wipe = () => Alert.alert("Delete all FitGain data?", "Every log, photo and setting in this profile will be erased and the starting plan restored. Other profiles are not touched. This cannot be undone. Export a backup first if you might need it.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete everything", style: "destructive", onPress: () => Alert.alert("Are you sure?", "Last chance: this permanently deletes your FitGain data.", [
      { text: "Keep my data", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        const ok = await run(async () => { const db = getDB(); await deleteAllData(db); deleteAllPhotoFiles(); await ensureSeeded(db, useSession.getState().user?.kind === "owner" ? "original" : "neutral"); await syncReminders(db).catch(() => {}); }, "All data deleted");
        if (ok) router.replace("/");
      } },
    ]) },
  ]);

  return (
    <Screen>
      <Note tone="warn" icon="warning-outline">FitGain keeps your data only on this phone. Deleting the app deletes its data, including progress photos. Export a backup regularly and keep it somewhere safe (Files, iCloud Drive, a computer).</Note>
      <Card style={{ gap: 10 }}>
        <T v="headline">Export backup</T>
        <T v="sub" c="text2">Last backup: {prefs.lastBackupAt ? new Date(prefs.lastBackupAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "never"}</T>
        <Group>
          <ToggleRow icon="images-outline" title="Include progress photos" subtitle={`${photoCount ?? 0} photos · larger file, keep it private`} value={photos} onChange={setPhotos} />
        </Group>
        <Button title="Export backup" icon="share-outline" onPress={exportNow} />
        <T v="caption" c="text2">Creates a JSON file on the phone and opens the share sheet. Choose "Save to Files" to keep it. FitGain never uploads it anywhere.</T>
      </Card>
      <Card style={{ gap: 10 }}>
        <T v="headline">Restore</T>
        <T v="sub" c="text2">Pick a FitGain backup file. Every record is validated before anything is replaced.</T>
        <Button kind="secondary" title="Restore from file" icon="folder-open-outline" onPress={restore} />
      </Card>
      <Card style={{ gap: 10 }}>
        <T v="headline" c="danger">Delete all data</T>
        <T v="sub" c="text2">Erases every log, photo and setting on this phone and restores the starting plan.</T>
        <Button kind="danger" title="Delete everything" icon="trash-outline" onPress={wipe} />
      </Card>
      {Platform.OS === "ios" && <Note>If iCloud Backup is on for this iPhone, Apple's device backup also includes FitGain's data. That is Apple's backup, separate from FitGain's export.</Note>}
    </Screen>
  );
}
