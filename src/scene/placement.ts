import {
  MIN_MAST_M,
  UE_HEIGHT_M,
  type BuildingFootprint,
} from "../types/rf";

export interface ResolvedTransmitter {
  x: number;
  y: number;
  z: number;
  roofY: number;
  buildingId: string | null;
  /** True when the phase center was lifted so the mast clears the roof. */
  clamped: boolean;
}

export interface ResolvedReceiver {
  x: number;
  y: number;
  z: number;
  pushed: boolean;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function buildingBounds(building: BuildingFootprint, margin = 0) {
  return {
    minX: building.x - building.width / 2 - margin,
    maxX: building.x + building.width / 2 + margin,
    minZ: building.z - building.depth / 2 - margin,
    maxZ: building.z + building.depth / 2 + margin,
  };
}

export function pointInFootprint(
  x: number,
  z: number,
  building: BuildingFootprint,
  margin = 0,
): boolean {
  const b = buildingBounds(building, margin);
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

export function footprintAt(
  x: number,
  z: number,
  buildings: readonly BuildingFootprint[],
  margin = 0,
): BuildingFootprint | null {
  for (const building of buildings) {
    if (pointInFootprint(x, z, building, margin)) return building;
  }
  return null;
}

/** Compass bearing in degrees, clockwise from north (+Z). East is 90. */
export function bearingDegrees(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const degrees = (Math.atan2(toX - fromX, toZ - fromZ) * 180) / Math.PI;
  const wrapped = (degrees + 360) % 360;
  return Math.round(wrapped * 10) / 10;
}

export function slantRange(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  return Math.hypot(ax - bx, ay - by, az - bz);
}

function clampToExtent(x: number, z: number, extent: number) {
  const limit = extent / 2 - 1;
  return {
    x: clamp(x, -limit, limit),
    z: clamp(z, -limit, limit),
  };
}

/**
 * Keep the gNB on a roof. A point already inside a footprint stays put.
 * A street point snaps to the nearest roof, one meter in from the parapet.
 */
export function resolveTransmitter(
  x: number,
  z: number,
  requestedHeightM: number,
  buildings: readonly BuildingFootprint[],
): ResolvedTransmitter {
  if (buildings.length === 0) {
    const y = clamp(requestedHeightM, 10, 60);
    return { x, y, z, roofY: 0, buildingId: null, clamped: false };
  }

  let inside: BuildingFootprint | null = null;
  let nearest: { building: BuildingFootprint; x: number; z: number; distSq: number } | null = null;

  for (const building of buildings) {
    const b = buildingBounds(building);
    const cx = clamp(x, b.minX, b.maxX);
    const cz = clamp(z, b.minZ, b.maxZ);
    const insideNow = x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
    if (insideNow) {
      inside = building;
      break;
    }
    const distSq = (cx - x) ** 2 + (cz - z) ** 2;
    if (!nearest || distSq < nearest.distSq) {
      nearest = { building, x: cx, z: cz, distSq };
    }
  }

  let site = inside;
  let sx = x;
  let sz = z;
  if (!site && nearest) {
    site = nearest.building;
    const inset = Math.min(1, site.width / 2 - 0.2, site.depth / 2 - 0.2);
    sx = nearest.x + Math.sign(site.x - nearest.x || site.x - x) * Math.min(inset, Math.abs(site.x - nearest.x));
    sz = nearest.z + Math.sign(site.z - nearest.z || site.z - z) * Math.min(inset, Math.abs(site.z - nearest.z));
    if (!pointInFootprint(sx, sz, site)) {
      sx = site.x;
      sz = site.z;
    }
  }

  const roofY = site?.height ?? 0;
  const minClear = roofY + MIN_MAST_M;
  const y = Math.max(requestedHeightM, minClear);
  return {
    x: sx,
    y,
    z: sz,
    roofY,
    buildingId: site?.id ?? null,
    clamped: y > requestedHeightM + 1e-6,
  };
}

function nearestClearEdge(
  building: BuildingFootprint,
  x: number,
  z: number,
  margin: number,
): { x: number; z: number } {
  const b = buildingBounds(building);
  const options = [
    { x: b.minX - margin, z, dist: x - b.minX },
    { x: b.maxX + margin, z, dist: b.maxX - x },
    { x, z: b.minZ - margin, dist: z - b.minZ },
    { x, z: b.maxZ + margin, dist: b.maxZ - z },
  ];
  options.sort((a, c) => a.dist - c.dist);
  return options[0];
}

/** Push a probe out of every footprint and keep it inside the ground square. */
export function resolveReceiver(
  x: number,
  z: number,
  buildings: readonly BuildingFootprint[],
  extent: number,
): ResolvedReceiver {
  const bounded = clampToExtent(x, z, extent);
  let px = bounded.x;
  let pz = bounded.z;
  let pushed = px !== x || pz !== z;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const hit = footprintAt(px, pz, buildings, 0.4);
    if (!hit) break;
    pushed = true;
    const next = nearestClearEdge(hit, px, pz, 0.8);
    const clamped = clampToExtent(next.x, next.z, extent);
    px = clamped.x;
    pz = clamped.z;
  }

  if (footprintAt(px, pz, buildings, 0)) {
    pushed = true;
    let best: { x: number; z: number; distSq: number } | null = null;
    for (const building of buildings) {
      const edge = nearestClearEdge(building, px, pz, 1);
      const candidate = clampToExtent(edge.x, edge.z, extent);
      if (footprintAt(candidate.x, candidate.z, buildings, 0)) continue;
      const distSq = (candidate.x - x) ** 2 + (candidate.z - z) ** 2;
      if (!best || distSq < best.distSq) best = { ...candidate, distSq };
    }
    if (best) {
      px = best.x;
      pz = best.z;
    }
  }

  return { x: px, y: UE_HEIGHT_M, z: pz, pushed };
}

/**
 * True when the horizontal segment intersects an axis-aligned footprint.
 * Used to prove a preset's demo ray does not cut a neighboring block.
 */
export function segmentHitsFootprint(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  building: BuildingFootprint,
  pad = 0,
): boolean {
  const b = buildingBounds(building, pad);
  let t0 = 0;
  let t1 = 1;
  const dx = x1 - x0;
  const dz = z1 - z0;
  const p = [-dx, dx, -dz, dz];
  const q = [x0 - b.minX, b.maxX - x0, z0 - b.minZ, b.maxZ - z0];
  for (let i = 0; i < 4; i += 1) {
    if (Math.abs(p[i]) < 1e-12) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

export function footprintsOnSegment(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  buildings: readonly BuildingFootprint[],
  pad = 0,
): BuildingFootprint[] {
  return buildings.filter((building) => segmentHitsFootprint(x0, z0, x1, z1, building, pad));
}

export function footprintsOverlap(a: BuildingFootprint, b: BuildingFootprint, epsilon = 0.05): boolean {
  const aa = buildingBounds(a);
  const bb = buildingBounds(b);
  return aa.minX < bb.maxX - epsilon && aa.maxX > bb.minX + epsilon && aa.minZ < bb.maxZ - epsilon && aa.maxZ > bb.minZ + epsilon;
}
