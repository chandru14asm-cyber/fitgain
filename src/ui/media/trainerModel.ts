import { Asset } from "expo-asset";
import { Platform } from "react-native";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { parseGlb } from "./glbBody";

/** The demo trainer model: the person's rigged toon figure, converted for phones by tools/blender/build_trainer.py. Loaded once, shared by every 3D view. */
let cached: Promise<GLTF> | null = null;

async function readBytes(): Promise<ArrayBuffer> {
  const asset = Asset.fromModule(require("../../../assets/models/trainer.glb"));
  await asset.downloadAsync();
  const uri = asset.localUri ?? asset.uri;
  if (Platform.OS === "web") return (await fetch(uri)).arrayBuffer();
  const { File } = await import("expo-file-system");
  return new File(uri).arrayBuffer();
}

export function loadTrainer(): Promise<GLTF> {
  if (!cached) cached = readBytes().then(parseGlb).catch((e) => { cached = null; throw e; });
  return cached;
}
