import type { BuildingFootprint } from "../types/rf";

/** Main thread → propagation worker. Buildings are packed (x, z, width, depth, height). */
export interface PropagationRequest {
  jobId: number;
  extent: number;
  resolution: number;
  txX: number;
  txY: number;
  txZ: number;
  frequencyGHz: number;
  powerDbm: number;
  downtiltDeg: number;
  azimuthDeg: number;
  /** Index into the packed building list. −1 when the mast is not on a roof. */
  sourceIndex: number;
  buildings: Float32Array;
}

export interface PropagationResponse {
  jobId: number;
  gridBuffer: Float32Array;
}

export function packBuildings(
  buildings: readonly BuildingFootprint[],
  sourceBuildingId: string | null,
): { buildings: Float32Array; sourceIndex: number } {
  const packed = new Float32Array(buildings.length * 5);
  let sourceIndex = -1;
  for (let i = 0; i < buildings.length; i += 1) {
    const building = buildings[i];
    const offset = i * 5;
    packed[offset] = building.x;
    packed[offset + 1] = building.z;
    packed[offset + 2] = building.width;
    packed[offset + 3] = building.depth;
    packed[offset + 4] = building.height;
    if (building.id === sourceBuildingId) sourceIndex = i;
  }
  return { buildings: packed, sourceIndex };
}

export function unpackBuildings(packed: Float32Array): BuildingFootprint[] {
  const count = Math.floor(packed.length / 5);
  const buildings: BuildingFootprint[] = [];
  for (let i = 0; i < count; i += 1) {
    const offset = i * 5;
    buildings.push({
      id: `b${i}`,
      x: packed[offset],
      z: packed[offset + 1],
      width: packed[offset + 2],
      depth: packed[offset + 3],
      height: packed[offset + 4],
    });
  }
  return buildings;
}
