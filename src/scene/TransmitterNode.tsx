import { Html, TransformControls } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { TransformControls as TransformControlsImpl } from "three-stdlib";
import { PRESETS } from "../data/presets";
import { useSimStore } from "../store/useSimStore";
import { livePose } from "./livePose";
import { resolveTransmitter } from "./placement";

export function TransmitterNode() {
  const [target, setTarget] = useState<THREE.Group | null>(null);
  const mast = useRef<THREE.Mesh>(null);
  const deck = useRef<THREE.Group>(null);
  const pulses = useRef<THREE.Mesh[]>([]);
  const controls = useRef<TransformControlsImpl>(null);
  const reduceMotion = useRef(false);
  const applying = useRef(false);

  const azimuthDeg = useSimStore((state) => state.azimuthDeg);
  const downtiltDeg = useSimStore((state) => state.downtiltDeg);
  const antennaHeightM = useSimStore((state) => state.antennaHeightM);
  const presetId = useSimStore((state) => state.presetId);

  useEffect(() => {
    reduceMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const place = (x: number, z: number, height: number) => {
    if (!target) return;
    const buildings = PRESETS[useSimStore.getState().presetId].buildings;
    const tx = resolveTransmitter(x, z, height, buildings);
    target.position.set(tx.x, tx.y, tx.z);
    const mastHeight = Math.max(0.5, tx.y - tx.roofY);
    if (mast.current) {
      mast.current.scale.set(1, mastHeight, 1);
      mast.current.position.set(0, -mastHeight / 2, 0);
    }
    if (deck.current) deck.current.position.set(0, tx.roofY - tx.y, 0);
    livePose.publish({
      txX: tx.x,
      txY: tx.y,
      txZ: tx.z,
      roofY: tx.roofY,
      txBuildingId: tx.buildingId,
      clamped: tx.clamped,
    });
  };

  useLayoutEffect(() => {
    const state = useSimStore.getState();
    place(state.txX, state.txZ, state.antennaHeightM);
  }, [presetId, target]);

  useLayoutEffect(() => {
    if (!target) return;
    place(target.position.x, target.position.z, antennaHeightM);
  }, [antennaHeightM, target]);

  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    pulses.current.forEach((mesh, index) => {
      if (!mesh) return;
      const material = mesh.material as THREE.MeshBasicMaterial;
      if (reduceMotion.current) {
        mesh.scale.set(2 + index * 1.4, 2 + index * 1.4, 1);
        material.opacity = 0.16;
        return;
      }
      const phase = (time * 0.32 + index / 3) % 1;
      const span = 1.4 + phase * 7.5;
      mesh.scale.set(span, span, 1);
      material.opacity = (1 - phase) * 0.38;
    });
  });

  const onDrag = () => {
    if (!target || applying.current) return;
    applying.current = true;
    place(target.position.x, target.position.z, useSimStore.getState().antennaHeightM);
    applying.current = false;
  };

  const onRelease = () => {
    if (!target) return;
    place(target.position.x, target.position.z, useSimStore.getState().antennaHeightM);
    const pose = livePose.get();
    useSimStore.getState().commitTx(pose.txX, pose.txZ);
  };

  const azimuth = (azimuthDeg * Math.PI) / 180;
  const downtilt = (downtiltDeg * Math.PI) / 180;

  return (
    <>
      <group ref={setTarget}>
        <mesh ref={mast}>
          <cylinderGeometry args={[0.08, 0.18, 1, 10]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.72} roughness={0.32} />
        </mesh>
        <group ref={deck}>
          {([0, 1, 2] as const).map((index) => (
            <mesh
              key={index}
              ref={(mesh) => {
                pulses.current[index] = mesh as THREE.Mesh;
              }}
              rotation={[-Math.PI / 2, 0, 0]}
              position={[0, 0.05 + index * 0.01, 0]}
            >
              <ringGeometry args={[0.9, 1.02, 48]} />
              <meshBasicMaterial
                color="#00F0FF"
                transparent
                opacity={0.2}
                depthWrite={false}
                toneMapped={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          ))}
          <mesh position={[0.85, 0.28, 0.55]}>
            <boxGeometry args={[0.7, 0.42, 0.45]} />
            <meshStandardMaterial color="#1e293b" roughness={0.8} metalness={0.2} />
          </mesh>
        </group>
        <group rotation={[0, azimuth, 0]}>
          <group rotation={[downtilt, 0, 0]}>
            <mesh position={[0, 0, -0.02]}>
              <boxGeometry args={[0.95, 1.35, 0.08]} />
              <meshStandardMaterial color="#0f172a" metalness={0.55} roughness={0.4} />
            </mesh>
            <mesh position={[0, 0, 0.04]}>
              <boxGeometry args={[0.78, 1.15, 0.05]} />
              <meshStandardMaterial
                color="#155e75"
                emissive="#00F0FF"
                emissiveIntensity={0.65}
                roughness={0.28}
                metalness={0.35}
              />
            </mesh>
            {[-0.28, 0, 0.28].map((slot) => (
              <mesh key={slot} position={[0, slot, 0.08]}>
                <boxGeometry args={[0.62, 0.025, 0.02]} />
                <meshBasicMaterial color="#00F0FF" toneMapped={false} />
              </mesh>
            ))}
          </group>
        </group>
        <Html position={[0, 1.7, 0]} center wrapperClass="wf-label" zIndexRange={[6, 0]} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-sm bg-black/60 px-1.5 py-0.5 font-mono text-[10px] tracking-[0.16em] text-[#00F0FF]">
            gNB-01
          </div>
        </Html>
        <pointLight color="#00F0FF" intensity={4} distance={16} decay={2} position={[0, 0.2, 0]} />
      </group>
      {target && (
        <TransformControls
          ref={controls}
          object={target}
          mode="translate"
          space="world"
          size={1}
          showY={false}
          onObjectChange={onDrag}
          onMouseUp={onRelease}
        />
      )}
    </>
  );
}
