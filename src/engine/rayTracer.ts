import type { BuildingFootprint } from "../types/rf";
import { SPEED_OF_LIGHT_M_S } from "./pathLoss3gpp";

export type PathKind = "los" | "penetrated" | "reflected";

export interface TracedPath {
  kind: PathKind;
  /** Horizontal path length. Unfolded for a reflection. */
  d2dM: number;
  /** 3D path length. Unfolded for a reflection. */
  d3dM: number;
  /** Sum of 3D chords inside buildings on the straight direct segment. 0 for reflections. */
  indoorM: number;
  delayS: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  bounceX: number | null;
  bounceY: number | null;
  bounceZ: number | null;
}

interface Box {
  index: number;
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

interface Wall {
  buildingIndex: number;
  /** 'x' means the plane is x = plane. */
  axis: "x" | "z";
  plane: number;
  /** +1 when the outward normal points toward increasing axis. */
  outward: 1 | -1;
  minAlong: number;
  maxAlong: number;
  height: number;
}

export interface PreparedCity {
  boxes: Box[];
  walls: Wall[];
}

const OUTSIDE_EPS_M = 1e-3;
const CHORD_EPS_M = 1e-3;

export function prepareCity(buildings: readonly BuildingFootprint[]): PreparedCity {
  const boxes: Box[] = buildings.map((building, index) => ({
    index,
    id: building.id,
    minX: building.x - building.width / 2,
    maxX: building.x + building.width / 2,
    minZ: building.z - building.depth / 2,
    maxZ: building.z + building.depth / 2,
    height: building.height,
  }));
  const walls: Wall[] = [];
  for (const box of boxes) {
    walls.push(
      { buildingIndex: box.index, axis: "x", plane: box.maxX, outward: 1, minAlong: box.minZ, maxAlong: box.maxZ, height: box.height },
      { buildingIndex: box.index, axis: "x", plane: box.minX, outward: -1, minAlong: box.minZ, maxAlong: box.maxZ, height: box.height },
      { buildingIndex: box.index, axis: "z", plane: box.maxZ, outward: 1, minAlong: box.minX, maxAlong: box.maxX, height: box.height },
      { buildingIndex: box.index, axis: "z", plane: box.minZ, outward: -1, minAlong: box.minX, maxAlong: box.maxX, height: box.height },
    );
  }
  return { boxes, walls };
}

export function pointInsideFootprint(x: number, z: number, city: PreparedCity): boolean {
  for (const box of city.boxes) {
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) return true;
  }
  return false;
}

/** 3D chord length of a segment through an AABB standing on y = 0. 0 when it misses. */
export function chordLengthM(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  height: number,
): number {
  if ((x0 < minX && x1 < minX) || (x0 > maxX && x1 > maxX)) return 0;
  if ((y0 < 0 && y1 < 0) || (y0 > height && y1 > height)) return 0;
  if ((z0 < minZ && z1 < minZ) || (z0 > maxZ && z1 > maxZ)) return 0;
  const span = intersectT(x0, y0, z0, x1, y1, z1, minX, maxX, minZ, maxZ, height);
  if (!span) return 0;
  const length = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  return Math.max(0, span.tExit - span.tEnter) * length;
}

/**
 * Direct path plus first-order specular wall bounces.
 * The building under the mast is ignored so the roof does not shadow its own antenna.
 */
export function tracePaths(
  city: PreparedCity,
  txX: number,
  txY: number,
  txZ: number,
  rxX: number,
  rxY: number,
  rxZ: number,
  sourceBuildingId: string | null,
): TracedPath[] {
  const source = sourceBuildingId === null ? -1 : city.boxes.findIndex((box) => box.id === sourceBuildingId);
  const dx = rxX - txX;
  const dy = rxY - txY;
  const dz = rxZ - txZ;
  const d2d = Math.hypot(dx, dz);
  const d3d = Math.hypot(d2d, dy);
  let indoor = 0;
  for (const box of city.boxes) {
    if (box.index === source) continue;
    indoor += chordLengthM(txX, txY, txZ, rxX, rxY, rxZ, box.minX, box.maxX, box.minZ, box.maxZ, box.height);
  }
  const direct: TracedPath = {
    kind: indoor > CHORD_EPS_M ? "penetrated" : "los",
    d2dM: d2d,
    d3dM: d3d,
    indoorM: indoor,
    delayS: d3d / SPEED_OF_LIGHT_M_S,
    dirX: dx,
    dirY: dy,
    dirZ: dz,
    bounceX: null,
    bounceY: null,
    bounceZ: null,
  };

  const paths: TracedPath[] = [direct];
  for (const wall of city.walls) {
    const bounce = reflectWall(wall, txX, txY, txZ, rxX, rxY, rxZ);
    if (!bounce) continue;
    if (legBlocked(city, txX, txY, txZ, bounce.x, bounce.y, bounce.z, source, wall.buildingIndex)) continue;
    if (legBlocked(city, bounce.x, bounce.y, bounce.z, rxX, rxY, rxZ, source, wall.buildingIndex)) continue;
    const leg1h = Math.hypot(bounce.x - txX, bounce.z - txZ);
    const leg2h = Math.hypot(rxX - bounce.x, rxZ - bounce.z);
    const leg1 = Math.hypot(leg1h, bounce.y - txY);
    const leg2 = Math.hypot(leg2h, rxY - bounce.y);
    paths.push({
      kind: "reflected",
      d2dM: leg1h + leg2h,
      d3dM: leg1 + leg2,
      indoorM: 0,
      delayS: (leg1 + leg2) / SPEED_OF_LIGHT_M_S,
      dirX: bounce.x - txX,
      dirY: bounce.y - txY,
      dirZ: bounce.z - txZ,
      bounceX: bounce.x,
      bounceY: bounce.y,
      bounceZ: bounce.z,
    });
  }
  return paths;
}

function reflectWall(
  wall: Wall,
  txX: number,
  txY: number,
  txZ: number,
  rxX: number,
  rxY: number,
  rxZ: number,
): { x: number; y: number; z: number } | null {
  const tx = wall.axis === "x" ? txX : txZ;
  const rx = wall.axis === "x" ? rxX : rxZ;
  if ((tx - wall.plane) * wall.outward <= OUTSIDE_EPS_M) return null;
  if ((rx - wall.plane) * wall.outward <= OUTSIDE_EPS_M) return null;

  const mirror = 2 * wall.plane - rx;
  const denom = mirror - tx;
  if (Math.abs(denom) < 1e-9) return null;
  const t = (wall.plane - tx) / denom;
  if (t <= 1e-4 || t >= 1 - 1e-4) return null;

  const y = txY + t * (rxY - txY);
  if (y < -OUTSIDE_EPS_M || y > wall.height + OUTSIDE_EPS_M) return null;
  const along = wall.axis === "x" ? txZ + t * (rxZ - txZ) : txX + t * (rxX - txX);
  if (along < wall.minAlong - OUTSIDE_EPS_M || along > wall.maxAlong + OUTSIDE_EPS_M) return null;

  if (wall.axis === "x") return { x: wall.plane, y, z: along };
  return { x: along, y, z: wall.plane };
}

function legBlocked(
  city: PreparedCity,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  skipA: number,
  skipB: number,
): boolean {
  for (const box of city.boxes) {
    if (box.index === skipA || box.index === skipB) continue;
    const chord = chordLengthM(x0, y0, z0, x1, y1, z1, box.minX, box.maxX, box.minZ, box.maxZ, box.height);
    if (chord > CHORD_EPS_M) return true;
  }
  return false;
}

function intersectT(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  height: number,
): { tEnter: number; tExit: number } | null {
  let span = slab(x0, x1 - x0, minX, maxX, 0, 1);
  if (!span) return null;
  span = slab(y0, y1 - y0, 0, height, span.tEnter, span.tExit);
  if (!span) return null;
  span = slab(z0, z1 - z0, minZ, maxZ, span.tEnter, span.tExit);
  if (!span || span.tExit < span.tEnter) return null;
  return span;
}

function slab(
  origin: number,
  delta: number,
  min: number,
  max: number,
  tEnter: number,
  tExit: number,
): { tEnter: number; tExit: number } | null {
  if (Math.abs(delta) < 1e-15) {
    if (origin < min || origin > max) return null;
    return { tEnter, tExit };
  }
  let t0 = (min - origin) / delta;
  let t1 = (max - origin) / delta;
  if (t0 > t1) {
    const swap = t0;
    t0 = t1;
    t1 = swap;
  }
  const enter = t0 > tEnter ? t0 : tEnter;
  const exit = t1 < tExit ? t1 : tExit;
  if (enter > exit) return null;
  return { tEnter: enter, tExit: exit };
}
