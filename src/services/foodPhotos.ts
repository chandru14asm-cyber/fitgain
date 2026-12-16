import { Directory, File, Paths } from "expo-file-system";

/** Custom food photos live in the app's private Documents/foods folder. Never uploaded. */
function dir() {
  const d = new Directory(Paths.document, "foods");
  if (!d.exists) d.create({ intermediates: true });
  return d;
}
export function saveFoodPhoto(id: string, sourceUri: string): string {
  const dest = new File(dir(), `${id}-${Date.now()}.jpg`);
  new File(sourceUri).copySync(dest);
  return dest.uri;
}
export function deleteFoodPhoto(uri: string | undefined) {
  if (!uri) return;
  try { const f = new File(uri); if (f.exists) f.delete(); } catch { /* already gone */ }
}
