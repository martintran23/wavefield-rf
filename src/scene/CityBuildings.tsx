import { Edges } from "@react-three/drei";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { PRESETS } from "../data/presets";
import { useSimStore } from "../store/useSimStore";
import type { BuildingFootprint } from "../types/rf";
import { setBuildingMeshes } from "./buildingRegistry";
import { ensureBvh } from "./bvhSetup";

const LOW = new THREE.Color("#1E293B");
const HIGH = new THREE.Color("#334155");

function facadeColor(height: number): string {
  const t = Math.min(1, Math.max(0, (height - 8) / 46));
  return `#${LOW.clone().lerp(HIGH, t).getHexString()}`;
}

export function CityBuildings() {
  const presetId = useSimStore((state) => state.presetId);
  const showBuildings = useSimStore((state) => state.showBuildings);
  const buildings = PRESETS[presetId].buildings;
  const root = useRef<THREE.Group>(null);

  const geometry = useMemo(() => {
    ensureBvh();
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    box.computeBoundsTree();
    return box;
  }, []);

  const roofGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);

  const colors = useMemo(() => buildings.map((building) => facadeColor(building.height)), [buildings]);

  useLayoutEffect(() => {
    const found: THREE.Mesh[] = [];
    root.current?.traverse((object) => {
      if (object instanceof THREE.Mesh && typeof object.userData.buildingId === "string") {
        found.push(object);
      }
    });
    setBuildingMeshes(found);
    return () => setBuildingMeshes([]);
  }, [buildings]);

  useLayoutEffect(() => {
    return () => {
      geometry.disposeBoundsTree();
      geometry.dispose();
      roofGeometry.dispose();
    };
  }, [geometry, roofGeometry]);

  return (
    <group ref={root} visible={showBuildings}>
      {buildings.map((building, index) => (
        <Building
          key={building.id}
          building={building}
          geometry={geometry}
          roofGeometry={roofGeometry}
          color={colors[index]}
        />
      ))}
    </group>
  );
}

function Building({
  building,
  geometry,
  roofGeometry,
  color,
}: {
  building: BuildingFootprint;
  geometry: THREE.BoxGeometry;
  roofGeometry: THREE.PlaneGeometry;
  color: string;
}) {
  return (
    <group>
      <mesh
        geometry={geometry}
        position={[building.x, 0, building.z]}
        scale={[building.width, building.height, building.depth]}
        userData={{ buildingId: building.id }}
        castShadow={false}
        receiveShadow={false}
      >
        <meshStandardMaterial color={color} roughness={0.94} metalness={0.04} />
        <Edges color="#64748b" threshold={15} />
      </mesh>
      <mesh
        geometry={roofGeometry}
        position={[building.x, building.height + 0.03, building.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[building.width * 0.97, building.depth * 0.97, 1]}
      >
        <meshStandardMaterial color="#334155" roughness={1} metalness={0} />
      </mesh>
    </group>
  );
}
