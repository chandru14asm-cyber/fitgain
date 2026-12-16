import { Directory, File, Paths } from "expo-file-system";
import type { AssetIO } from "@/core/library/library";

/**
 * Downloaded exercise illustrations live in the app's private Documents/exercise-library folder.
 * Nothing is fetched from the internet: each file is generated on this phone.
 */
function dir() {
  const d = new Directory(Paths.document, "exercise-library");
  if (!d.exists) d.create({ intermediates: true });
  return d;
}

export const assetIO: AssetIO = {
  async write(name, text) {
    const f = new File(dir(), name);
    if (f.exists) f.delete();
    f.create();
    f.write(text);
    return f.size ?? new TextEncoder().encode(text).length;
  },
  async remove(name) {
    const f = new File(dir(), name);
    if (f.exists) f.delete();
  },
  async exists(name) {
    return new File(dir(), name).exists;
  },
};
