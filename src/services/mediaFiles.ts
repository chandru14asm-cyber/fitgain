import { Directory, File, Paths } from "expo-file-system";
import * as Network from "expo-network";
import type { MediaFileIO, NetKind, NetworkInfo } from "@/core/media/io";

/** Downloaded exercise clips live in the app's private Documents/exercise-clips folder (not the cache, so the system keeps them). */
function dir() {
  const d = new Directory(Paths.document, "exercise-clips");
  if (!d.exists) d.create({ intermediates: true });
  return d;
}

export const mediaIO: MediaFileIO = {
  async download(url, name, onBytes, signal) {
    const dest = new File(dir(), name);
    if (dest.exists) dest.delete();
    const f = await File.downloadFileAsync(url, dest, { idempotent: true, signal, onProgress: (p) => onBytes(p.bytesWritten, p.totalBytes) });
    return f.size ?? 0;
  },
  async remove(name) { const f = new File(dir(), name); if (f.exists) f.delete(); },
  async exists(name) { return new File(dir(), name).exists; },
  pathOf: (name) => new File(dir(), name).uri,
};

export const networkKind: NetworkInfo = async () => {
  try {
    const s = await Network.getNetworkStateAsync();
    if (s.isConnected === false || s.isInternetReachable === false) return "none";
    const t = s.type;
    const k: NetKind = t === Network.NetworkStateType.WIFI || t === Network.NetworkStateType.ETHERNET ? "wifi"
      : t === Network.NetworkStateType.CELLULAR ? "cellular" : t === Network.NetworkStateType.NONE ? "none" : "unknown";
    return k;
  } catch { return "unknown"; }
};
