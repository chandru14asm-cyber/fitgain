import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Print from "expo-print";

/** Write a file to the cache and open the system share sheet (Save to Files, AirDrop, Mail…). */
export async function shareText(filename: string, text: string, mimeType: string, uti?: string) {
  const f = new File(Paths.cache, filename);
  if (f.exists) f.delete();
  f.create();
  f.write(text);
  await share(f.uri, mimeType, uti);
}

export async function share(uri: string, mimeType: string, uti?: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  await Sharing.shareAsync(uri, { mimeType, UTI: uti, dialogTitle: "Export from FitGain" });
}

/** Render HTML to a PDF on the device (no network) and share it. */
export async function sharePdf(html: string, filename: string) {
  const { uri } = await Print.printToFileAsync({ html });
  const dest = new File(Paths.cache, filename);
  if (dest.exists) dest.delete();
  new File(uri).moveSync(dest);
  await share(dest.uri, "application/pdf", "com.adobe.pdf");
}

export function readText(uri: string): Promise<string> {
  return new File(uri).text();
}
