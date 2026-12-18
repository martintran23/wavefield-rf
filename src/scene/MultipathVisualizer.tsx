import { Html, TransformControls } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { TransformControls as TransformControlsImpl } from "three-stdlib";
import { PRESETS } from "../data/presets";
import { useSimStore } from "../store/useSimStore";
import { getBuildingMeshes, onBuildingsChanged } from "./buildingRegistry";
import { livePose } from "./livePose";
import { resolveReceiver } from "./placement";

const UP = new THREE.Vector3(0, 1, 0);

function aimCylinder(mesh: THREE.Mesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number, dir: THREE.Vector3, quat: THREE.Quaternion) {
  dir.set(bx - ax, by - ay, bz - az);
  const length = dir.length();
  if (length < 0.08) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  dir.multiplyScalar(1 / length);
  mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  quat.setFromUnitVectors(UP, dir);
  mesh.quaternion.copy(quat);
  mesh.scale.set(1, length, 1);
}

export function MultipathVisualizer() {
  const [target, setTarget] = useState<THREE.Group | null>(null);
  const controls = useRef<TransformControlsImpl>(null);
  const applying = useRef(false);
  const dirty = useRef(true);
  const shown = useRef<boolean | null>(null);

  const core = useRef<THREE.Mesh>(null);
  const glow = useRef<THREE.Mesh>(null);
  const blocked = useRef<THREE.Mesh>(null);
  const impact = useRef<THREE.Mesh>(null);

  const presetId = useSimStore((state) => state.presetId);

  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const origin = useMemo(() => new THREE.Vector3(), []);
  const direction = useMemo(() => new THREE.Vector3(), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  const place = (x: number, z: number) => {
    if (!target) return;
    const preset = PRESETS[useSimStore.getState().presetId];
    const rx = resolveReceiver(x, z, preset.buildings, preset.extent);
    target.position.set(rx.x, rx.y, rx.z);
    livePose.publish({ rxX: rx.x, rxY: rx.y, rxZ: rx.z, rxPushed: rx.pushed });
  };

  useLayoutEffect(() => {
    const state = useSimStore.getState();
    place(state.rxX, state.rxZ);
  }, [presetId, target]);

  useEffect(() => {
    dirty.current = true;
    const unsubPose = livePose.subscribe(() => {
      dirty.current = true;
    });
    const unsubCity = onBuildingsChanged(() => {
      dirty.current = true;
    });
    return () => {
      unsubPose();
      unsubCity();
    };
  }, []);

  useFrame(() => {
    const showLos = useSimStore.getState().showLos;
    if (!dirty.current && shown.current === showLos) return;
    dirty.current = false;
    shown.current = showLos;

    const pose = livePose.get();
    origin.set(pose.txX, pose.txY, pose.txZ);
    direction.set(pose.rxX - pose.txX, pose.rxY - pose.txY, pose.rxZ - pose.txZ);
    const distance = direction.length();
    let hitPoint: THREE.Vector3 | null = null;
    let los = true;

    if (distance > 0.2) {
      direction.multiplyScalar(1 / distance);
      raycaster.set(origin, direction);
      raycaster.near = 0.05;
      raycaster.far = distance - 0.35;
      const hits = raycaster.intersectObjects(getBuildingMeshes() as THREE.Mesh[], false);
      const foreign = hits.find((hit) => hit.object.userData.buildingId !== pose.txBuildingId);
      if (foreign) {
        los = false;
        hitPoint = foreign.point;
      }
    }

    if (pose.los !== los) livePose.publish({ los });

    const endX = hitPoint ? hitPoint.x : pose.rxX;
    const endY = hitPoint ? hitPoint.y : pose.rxY;
    const endZ = hitPoint ? hitPoint.z : pose.rxZ;
    if (core.current) {
      aimCylinder(core.current, pose.txX, pose.txY, pose.txZ, endX, endY, endZ, direction, quat);
      core.current.visible = showLos && core.current.visible;
    }
    if (glow.current) {
      aimCylinder(glow.current, pose.txX, pose.txY, pose.txZ, endX, endY, endZ, direction, quat);
      glow.current.visible = showLos && glow.current.visible;
    }
    if (blocked.current) {
      if (showLos && hitPoint) {
        aimCylinder(blocked.current, hitPoint.x, hitPoint.y, hitPoint.z, pose.rxX, pose.rxY, pose.rxZ, direction, quat);
      } else {
        blocked.current.visible = false;
      }
    }
    if (impact.current) {
      if (showLos && hitPoint) {
        impact.current.visible = true;
        impact.current.position.copy(hitPoint);
      } else {
        impact.current.visible = false;
      }
    }
  });

  const onDrag = () => {
    if (!target || applying.current) return;
    applying.current = true;
    place(target.position.x, target.position.z);
    applying.current = false;
  };

  const onRelease = () => {
    if (!target) return;
    place(target.position.x, target.position.z);
    const pose = livePose.get();
    useSimStore.getState().commitRx(pose.rxX, pose.rxZ);
  };

  return (
    <>
      <group ref={setTarget}>
        <mesh position={[0, -0.75, 0]}>
          <cylinderGeometry args={[0.035, 0.035, 1.5, 8]} />
          <meshStandardMaterial color="#64748b" metalness={0.45} roughness={0.4} />
        </mesh>
        <mesh>
          <cylinderGeometry args={[0.38, 0.46, 0.16, 24]} />
          <meshStandardMaterial color="#083344" emissive="#00F0FF" emissiveIntensity={0.85} roughness={0.32} metalness={0.25} />
        </mesh>
        <mesh position={[0, -1.38, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.65, 0.82, 40]} />
          <meshBasicMaterial color="#00F0FF" transparent opacity={0.75} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
        <Html position={[0, 0.7, 0]} center wrapperClass="wf-label" zIndexRange={[6, 0]} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-sm bg-black/60 px-1.5 py-0.5 font-mono text-[10px] tracking-[0.16em] text-[#00F0FF]">
            Rx-01
          </div>
        </Html>
      </group>
      {target && (
        <TransformControls
          ref={controls}
          object={target}
          mode="translate"
          space="world"
          size={0.9}
          showY={false}
          onObjectChange={onDrag}
          onMouseUp={onRelease}
        />
      )}
      <mesh ref={core} frustumCulled={false} raycast={() => undefined}>
        <cylinderGeometry args={[0.045, 0.045, 1, 8]} />
        <meshBasicMaterial color="#00F0FF" transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={glow} frustumCulled={false} raycast={() => undefined}>
        <cylinderGeometry args={[0.16, 0.16, 1, 8]} />
        <meshBasicMaterial color="#00F0FF" transparent opacity={0.18} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={blocked} frustumCulled={false} raycast={() => undefined}>
        <cylinderGeometry args={[0.02, 0.02, 1, 6]} />
        <meshBasicMaterial color="#64748b" transparent opacity={0.45} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={impact} frustumCulled={false} raycast={() => undefined} visible={false}>
        <sphereGeometry args={[0.35, 16, 16]} />
        <meshBasicMaterial color="#00F0FF" transparent opacity={0.9} toneMapped={false} />
      </mesh>
    </>
  );
}
