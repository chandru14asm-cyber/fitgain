import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { useEffect, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import * as THREE from "three";
import type { LibExercise } from "@/core/library/catalog";
import type { Pose } from "@/core/library/poses";
import { CAMERA } from "@/core/three/rig";
import { useColors, useScheme } from "../theme";
import { cameraFor, FigureScene } from "./figureScene";
import { GlbBody } from "./glbBody";
import { loadTrainer } from "./trainerModel";

/**
 * FitGain's own 3D muscle figure, drawn live on the phone (no video files).
 * The pose comes from the parent's animation clock; drag sideways to turn it.
 * If the phone can't create a 3D view, onUnsupported lets the parent fall back
 * to the line diagram.
 */
export function Figure3D({ exercise, pose, angle, height, onUnsupported, model = "trainer" }: {
  exercise: LibExercise; pose: Pose; angle: "front" | "side" | "rear"; height: number; onUnsupported?: () => void;
  /** "trainer": the Blender-made trainer model; "simple": the built-in capsule figure (also the fallback). */
  model?: "trainer" | "simple";
}) {
  const c = useColors();
  const dark = useScheme() === "dark";
  const poseRef = useRef(pose);
  poseRef.current = pose;
  const turn = useRef(0);
  const azimuth = useRef(CAMERA[angle].azimuth);
  azimuth.current = CAMERA[angle].azimuth;
  const raf = useRef(0);
  const sceneRef = useRef<FigureScene | null>(null);
  const [key, setKey] = useState(0);
  useEffect(() => { turn.current = 0; }, [angle]);
  useEffect(() => () => { cancelAnimationFrame(raf.current); sceneRef.current?.dispose(); sceneRef.current = null; }, []);
  const first = useRef(true);
  const gen = useRef(0);
  useEffect(() => { if (first.current) { first.current = false; return; } setKey((k) => k + 1); }, [exercise.id, dark, model]);

  const base = useRef(0);
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: () => { base.current = turn.current; },
    onPanResponderMove: (_, g) => { turn.current = base.current + g.dx / 120; },
  })).current;

  const onContextCreate = async (gl: ExpoWebGLRenderingContext) => {
    const mine = ++gen.current;
    let body: GlbBody | undefined;
    if (model === "trainer") {
      try { body = new GlbBody(await loadTrainer()); } catch { body = undefined; }
    }
    // a newer view replaced this one while the model was loading
    if (mine !== gen.current || gl.isContextLost?.()) return;
    try {
      cancelAnimationFrame(raf.current);
      sceneRef.current?.dispose();
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const canvas = { width: w, height: h, style: {}, addEventListener: () => {}, removeEventListener: () => {}, clientHeight: h, clientWidth: w } as unknown as HTMLCanvasElement;
      const renderer = new THREE.WebGLRenderer({ canvas, context: gl as unknown as WebGL2RenderingContext, antialias: true });
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      renderer.setClearColor(new THREE.Color(c.cardAlt), 1);
      const fig = new FigureScene(exercise, poseRef.current, {
        neutral: dark ? "#6B7280" : "#AEB6B2", skin: dark ? "#8B949E" : "#C7CCC9",
        primary: dark ? "#22C55E" : "#16A34A", secondary: dark ? "#FB923C" : "#EA580C",
        metal: "#9CA3AF", ground: dark ? "#1F2925" : "#DDE3E0",
      }, body);
      sceneRef.current = fig;
      const cam = new THREE.PerspectiveCamera(35, w / h, 0.05, 50);
      const loop = () => {
        fig.setPose(poseRef.current);
        cameraFor(cam, fig.center, fig.extent, azimuth.current + turn.current);
        renderer.render(fig.scene, cam);
        (gl as { endFrameEXP?: () => void }).endFrameEXP?.();
        raf.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      onUnsupported?.();
    }
  };

  return (
    <View {...pan.panHandlers} style={{ height, borderRadius: 12, overflow: "hidden", backgroundColor: c.cardAlt }}>
      <GLView key={key} style={{ flex: 1 }} onContextCreate={onContextCreate} />
    </View>
  );
}
