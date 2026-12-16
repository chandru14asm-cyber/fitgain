import { Directory, File, Paths } from "expo-file-system";
import { folderFor } from "@/core/userFolders";
import type { PhotoIO } from "@/core/backup";
import type { FitGainDB } from "@/core/db";
import { latestWeight } from "@/core/analytics";
import type { ProgressPhoto } from "@/core/types";
import { uid } from "@/core/time";

/**
 * Progress photos are copied into the app's private Documents/photos folder.
 * FitGain never uploads them. Like all app documents they are included in the
 * phone's own iCloud/computer backup if the user has that turned on.
 * Uninstalling the app deletes them.
 */
function dir() {
  const d = new Directory(Paths.document, folderFor("photos"));
  if (!d.exists) d.create({ intermediates: true });
  return d;
}

export function savePhotoFromUri(id: string, sourceUri: string): string {
  const dest = new File(dir(), `${id}.jpg`);
  if (dest.exists) dest.delete();
  new File(sourceUri).copySync(dest);
  return dest.uri;
}

export function deletePhotoFile(uri: string) {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    /* already gone */
  }
}

export function deleteAllPhotoFiles() {
  const d = new Directory(Paths.document, folderFor("photos"));
  if (d.exists) d.delete();
}

export const photoIO: PhotoIO = {
  read: (uri) => new File(uri).base64(),
  write: async (id, base64) => {
    const f = new File(dir(), `${id}.jpg`);
    if (f.exists) f.delete();
    f.create();
    f.write(base64, { encoding: "base64" });
    return f.uri;
  },
};

/** Save (or replace) the photo for one date + view. Copies the image into private storage first. */
export async function storeProgressPhoto(db: FitGainDB, date: string, view: ProgressPhoto["view"], sourceUri: string) {
  const existing = await db.photos.where("date").equals(date).filter((p) => p.view === view).first();
  const id = uid("ph");
  const uri = savePhotoFromUri(id, sourceUri);
  try {
    const w = latestWeight((await db.weights.toArray()).filter((x) => x.date <= date));
    await db.transaction("rw", db.photos, async () => {
      if (existing) await db.photos.delete(existing.id);
      await db.photos.add({ id, date, view, uri, weightKg: w?.kg ?? null, createdAt: Date.now() });
    });
  } catch (e) {
    deletePhotoFile(uri);
    throw e;
  }
  if (existing) deletePhotoFile(existing.uri);
  return id;
}

export async function removeProgressPhoto(db: FitGainDB, p: ProgressPhoto) {
  await db.photos.delete(p.id);
  deletePhotoFile(p.uri);
}

/** Remove photo files that no database row points to (e.g. after a restore). */
export async function pruneOrphanPhotos(db: FitGainDB) {
  const d = new Directory(Paths.document, folderFor("photos"));
  if (!d.exists) return 0;
  const keep = new Set((await db.photos.toArray()).map((p) => p.uri));
  let n = 0;
  for (const item of d.list()) {
    if (item instanceof File && !keep.has(item.uri)) { item.delete(); n++; }
  }
  return n;
}
