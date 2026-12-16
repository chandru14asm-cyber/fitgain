import * as DocumentPicker from "expo-document-picker";
import { Stack } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { getDB } from "@/core/db";
import { fetchManifestText, importManifest, parseManifest, removeManifest, summarizeManifests, type MediaManifest } from "@/core/media/manifest";
import { formatMB } from "@/core/media/downloads";
import { readText } from "@/services/files";
import { mediaIO } from "@/services/mediaFiles";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Badge, Button, Card, Group, Input, ListItem, Note, Row, Screen, T, ToggleRow } from "@/ui/kit";

export default function MediaImport() {
  const media = useLive((db) => db.exerciseMedia.toArray(), []);
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState<MediaManifest | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [rights, setRights] = useState(false);

  const load = (text: string) => {
    const r = parseManifest(text);
    if (r.ok) { setPending(r.manifest); setErrors([]); setRights(false); } else { setPending(null); setErrors(r.errors); }
  };
  const pick = () => run(async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/plain", "*/*"], copyToCacheDirectory: true });
    if (res.canceled || !res.assets[0]) return;
    load(await readText(res.assets[0].uri));
  });
  const fromUrl = () => run(async () => load(await fetchManifestText(url)));
  const doImport = () => run(async () => {
    const r = await importManifest(getDB(), mediaIO, pending!, rights);
    setPending(null); setUrl(""); setRights(false);
    return r;
  }, "Manifest imported");
  const remove = (id: string) => Alert.alert("Remove this manifest?", "Its clips and downloaded files are deleted from this phone. Your workout records are not touched.", [
    { text: "Cancel", style: "cancel" },
    { text: "Remove", style: "destructive", onPress: () => run(() => removeManifest(getDB(), mediaIO, id), "Removed") },
  ]);

  const installed = summarizeManifests(media ?? []);
  const licences = pending ? [...new Set(pending.clips.map((c) => c.license.license))] : [];
  return (
    <Screen>
      <Stack.Screen options={{ title: "Import licensed clips" }} />
      <Note icon="shield-checkmark-outline">FitGain bundles no filmed videos and never fetches clips by itself. Add only clips you made or are licensed to use. A manifest is a small JSON file that lists them, so new videos need no app update.</Note>
      <Card style={{ gap: 10 }}>
        <T v="headline">Add a manifest</T>
        <Button title="Choose a file" icon="document-outline" kind="secondary" onPress={pick} />
        <Input label="Or a link you type (https only)" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://…/manifest.json" />
        <Button title="Check link" icon="link-outline" kind="secondary" disabled={!url.trim()} onPress={fromUrl} />
      </Card>
      {errors.length > 0 && (
        <Card style={{ gap: 4 }}>
          <T v="headline" c="danger">This manifest can’t be used</T>
          {errors.map((e, i) => <T key={i} v="sub" c="text2">• {e}</T>)}
          <T v="sub" c="text2">Nothing was imported.</T>
        </Card>
      )}
      {pending && (
        <Card style={{ gap: 8 }}>
          <T v="headline">{pending.name}</T>
          <T v="sub" c="text2">{pending.clips.length} clips · {new Set(pending.clips.map((c) => c.exerciseId)).size} exercises{pending.publisher ? ` · ${pending.publisher}` : ""}</T>
          <T v="sub" c="text2">Licences: {licences.join(", ")}</T>
          <T v="sub" c="text2">Clips load from: {[...new Set(pending.clips.map((c) => new URL(c.url).host))].join(", ")}</T>
          <ToggleRow title="I have the right to use these clips" subtitle="Required. You are responsible for the licence." value={rights} onChange={setRights} />
          <Button title="Import" icon="checkmark-circle-outline" disabled={!rights} onPress={doImport} />
        </Card>
      )}
      <Group title="Installed manifests" footer={installed.length ? undefined : "None yet. The built-in animated diagrams work without any."}>
        {installed.map((m) => (
          <ListItem key={m.manifestId} icon="film-outline" title={m.manifestId} subtitle={`${m.clips} clips · ${m.downloaded} saved (${formatMB(m.bytes)})`} right={<Row><Badge label={m.downloaded ? "Offline" : "Online"} tone={m.downloaded ? "accent" : "muted"} /></Row>} onPress={() => remove(m.manifestId)} />
        ))}
      </Group>
      <View />
    </Screen>
  );
}
