import { Html, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { PRESETS } from "../data/presets";
import { useSimStore } from "../store/useSimStore";
import { computeCameraGoal } from "./cameraGoals";
import { CityBuildings } from "./CityBuildings";
import { HeatmapShaderPlane } from "./HeatmapShaderPlane";
import { livePose } from "./livePose";
import { MultipathVisualizer } from "./MultipathVisualizer";
import { ReflectionRays } from "./ReflectionRays";
import { TransmitterNode } from "./TransmitterNode";

function Ground() {
  const presetId = useSimStore((state) => state.presetId);
  const showGrid = useSimStore((state) => state.showGrid);
  const extent = PRESETS[presetId].extent;
  const divisions = Math.max(8, Math.round(extent / 10));

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]}>
        <planeGeometry args={[extent, extent]} />
        <meshStandardMaterial color="#070B12" roughness={1} metalness={0} />
      </mesh>
      {showGrid ? <gridHelper args={[extent, divisions, "#334155", "#1e293b"]} position={[0, 0.03, 0]} /> : null}
      <mesh position={[0, 0.15, extent / 2 - 8]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.7, 2.4, 4]} />
        <meshStandardMaterial color="#334155" roughness={0.8} />
      </mesh>
      <Html position={[0, 1.2, extent / 2 - 8]} center wrapperClass="wf-label" zIndexRange={[6, 0]} style={{ pointerEvents: "none" }}>
        <span className="font-mono text-[10px] tracking-[0.22em] text-slate-500">N</span>
      </Html>
    </group>
  );
}

function CameraRig({ orbitRef }: { orbitRef: RefObject<OrbitControlsImpl | null> }) {
  const nonce = useSimStore((state) => state.cameraNonce);
  const preset = useSimStore((state) => state.cameraPreset);
  const camera = useThree((state) => state.camera);
  const animating = useRef(false);
  const intro = useRef(true);
  const goalPos = useRef(new THREE.Vector3());
  const goalTarget = useRef(new THREE.Vector3());
  const goalUp = useRef(new THREE.Vector3(0, 1, 0));
  const scratchUp = useRef(new THREE.Vector3());

  useLayoutEffect(() => {
    const controls = orbitRef.current;
    if (!preset || !controls) return;
    const pose = livePose.get();
    const goal = computeCameraGoal(preset, pose.txX, pose.txY, pose.txZ);
    goalPos.current.set(...goal.position);
    goalTarget.current.set(...goal.target);
    goalUp.current.set(...goal.up);
    if (intro.current) {
      camera.position.copy(goalPos.current);
      controls.target.copy(goalTarget.current);
      camera.up.copy(goalUp.current);
      controls.update();
      intro.current = false;
      animating.current = false;
      return;
    }
    animating.current = true;
  }, [nonce, preset, orbitRef, camera]);

  useEffect(() => {
    const controls = orbitRef.current;
    if (!controls) return;
    const onStart = () => {
      animating.current = false;
      useSimStore.getState().releaseCamera();
    };
    controls.addEventListener("start", onStart);
    return () => controls.removeEventListener("start", onStart);
  }, [orbitRef]);

  useFrame((_, delta) => {
    const controls = orbitRef.current;
    if (!animating.current || !controls) return;
    const blend = 1 - Math.exp(-4.5 * delta);
    camera.position.lerp(goalPos.current, blend);
    controls.target.lerp(goalTarget.current, blend);
    scratchUp.current.copy(camera.up).lerp(goalUp.current, blend).normalize();
    camera.up.copy(scratchUp.current);
    const settled =
      camera.position.distanceTo(goalPos.current) < 0.2 && controls.target.distanceTo(goalTarget.current) < 0.2;
    if (settled) {
      camera.position.copy(goalPos.current);
      controls.target.copy(goalTarget.current);
      camera.up.copy(goalUp.current);
      animating.current = false;
      controls.update();
    }
  });

  return null;
}

function FpsProbe() {
  const frames = useRef(0);
  const last = useRef(performance.now());
  useFrame(() => {
    frames.current += 1;
    const now = performance.now();
    const elapsed = now - last.current;
    if (elapsed < 500) return;
    useSimStore.getState().setFps(Math.round((frames.current * 1000) / elapsed));
    frames.current = 0;
    last.current = now;
  });
  return null;
}

export function Viewport3D() {
  const orbitRef = useRef<OrbitControlsImpl>(null);
  return (
    <Canvas
      className="h-full w-full"
      style={{ touchAction: "none" }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      camera={{ position: [68, 46, 30], fov: 42, near: 0.1, far: 2000 }}
      onCreated={({ gl, camera }) => {
        gl.setClearColor("#090D16");
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.22;
        const pose = livePose.get();
        const goal = computeCameraGoal("perspective", pose.txX, pose.txY, pose.txZ);
        camera.position.set(...goal.position);
        camera.up.set(...goal.up);
        camera.lookAt(...goal.target);
      }}
    >
      <color attach="background" args={["#090D16"]} />
      <fog attach="fog" args={["#090D16", 420, 980]} />
      <hemisphereLight args={["#64748b", "#020617", 0.9]} />
      <ambientLight intensity={0.72} color="#e2e8f0" />
      <directionalLight position={[-60, 110, 36]} intensity={4.4} color="#f8fafc" />
      <directionalLight position={[48, 40, -24]} intensity={1.15} color="#bae6fd" />
      <Ground />
      <HeatmapShaderPlane />
      <CityBuildings />
      <TransmitterNode />
      <MultipathVisualizer />
      <ReflectionRays />
      <OrbitControls
        ref={orbitRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2 - 0.04}
        minDistance={8}
        maxDistance={720}
      />
      <CameraRig orbitRef={orbitRef} />
      <FpsProbe />
    </Canvas>
  );
}
