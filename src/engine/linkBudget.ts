import {
  GRID_RESOLUTION,
  UE_HEIGHT_M,
  type BuildingFootprint,
  type CoverageFractions,
  type ModulationTier,
  type ProbeTelemetry,
} from "../types/rf";
import {
  DEFAULT_BANDWIDTH_HZ,
  DEFAULT_NOISE_FIGURE_DB,
  G_RX_DBI,
  REFLECTION_LOSS_DB,
  SIGNIFICANT_TAP_DB,
  gainTowardDbi,
  o2iExcessLossDb,
  umiLosPathLossDb,
  umiNlosPathLossDb,
} from "./pathLoss3gpp";
import { pointInsideFootprint, prepareCity, tracePaths, type PathKind, type PreparedCity, type TracedPath } from "./rayTracer";

export { DEFAULT_BANDWIDTH_HZ, DEFAULT_NOISE_FIGURE_DB };

export interface LinkTap {
  kind: PathKind;
  /** Propagation loss, including wall and reflection terms. Antenna gain is separate. */
  pathLossDb: number;
  gainDbi: number;
  powerDbm: number;
  delayS: number;
  bounceX: number | null;
  bounceY: number | null;
  bounceZ: number | null;
}

export interface LinkEvaluation extends ProbeTelemetry {
  geometricLos: boolean;
  taps: LinkTap[];
}

export interface LinkQuery {
  buildings: readonly BuildingFootprint[];
  txX: number;
  txY: number;
  txZ: number;
  rxX: number;
  rxY: number;
  rxZ: number;
  frequencyGHz: number;
  powerDbm: number;
  downtiltDeg: number;
  azimuthDeg: number;
  sourceBuildingId: string | null;
  bandwidthHz?: number;
  noiseFigureDb?: number;
}

const SE: Record<ModulationTier, number> = {
  outage: 0,
  qpsk: 0.877,
  "16qam": 1.914,
  "64qam": 2.730,
  "256qam": 5.555,
};

/** N = −174 + 10 log10(B) + NF, in dBm. B is Hz. */
export function thermalNoiseDbm(bandwidthHz: number, noiseFigureDb: number): number {
  return -174 + 10 * Math.log10(bandwidthHz) + noiseFigureDb;
}

/** RMS EVM as a fraction of the symbol amplitude: 10^(−SNR/20). */
export function evmFraction(snrDb: number): number {
  return 10 ** (-snrDb / 20);
}

/** Inclusive lower edges: 3, 10, 18, and 25 dB. */
export function tierFromSnr(snrDb: number): ModulationTier {
  if (snrDb < 3) return "outage";
  if (snrDb < 10) return "qpsk";
  if (snrDb < 18) return "16qam";
  if (snrDb < 25) return "64qam";
  return "256qam";
}

const EMPTY_COUNTS: Record<ModulationTier, number> = {
  outage: 0,
  qpsk: 0,
  "16qam": 0,
  "64qam": 0,
  "256qam": 0,
};

/** Percent of outdoor cells in each tier. Non-finite samples are indoor and excluded. */
export function coverageFromGrid(snr: ArrayLike<number>): CoverageFractions {
  const counts = { ...EMPTY_COUNTS };
  let indoorCells = 0;
  for (let index = 0; index < snr.length; index += 1) {
    const value = snr[index] ?? Number.NaN;
    if (!Number.isFinite(value)) {
      indoorCells += 1;
      continue;
    }
    counts[tierFromSnr(value)] += 1;
  }
  const outdoorCells = snr.length - indoorCells;
  if (outdoorCells === 0) return { outdoorCells, indoorCells, percent: null };
  const percent = { ...EMPTY_COUNTS };
  (Object.keys(counts) as ModulationTier[]).forEach((tier) => {
    percent[tier] = (100 * counts[tier]) / outdoorCells;
  });
  return { outdoorCells, indoorCells, percent };
}

export function spectralEfficiency(snrDb: number): number {
  return SE[tierFromSnr(snrDb)];
}

export function mcsMbps(snrDb: number, bandwidthHz: number): number {
  return (spectralEfficiency(snrDb) * bandwidthHz) / 1e6;
}

export function shannonMbps(snrDb: number, bandwidthHz: number): number {
  return (bandwidthHz * Math.log2(1 + 10 ** (snrDb / 10))) / 1e6;
}

/** RMS delay of taps within 20 dB of the strongest, in nanoseconds. One tap is 0. */
export function rmsDelaySpreadNs(taps: readonly { powerDbm: number; delayS: number }[]): number {
  let strongest = Number.NEGATIVE_INFINITY;
  for (const tap of taps) if (tap.powerDbm > strongest) strongest = tap.powerDbm;
  if (!Number.isFinite(strongest)) return 0;
  const floor = strongest - SIGNIFICANT_TAP_DB;
  let count = 0;
  let sumP = 0;
  let sumPT = 0;
  let sumPT2 = 0;
  for (const tap of taps) {
    if (tap.powerDbm < floor) continue;
    count += 1;
    const power = 10 ** (tap.powerDbm / 10);
    sumP += power;
    sumPT += power * tap.delayS;
    sumPT2 += power * tap.delayS * tap.delayS;
  }
  if (count < 2 || sumP <= 0) return 0;
  const mean = sumPT / sumP;
  const variance = Math.max(0, sumPT2 / sumP - mean * mean);
  return Math.sqrt(variance) * 1e9;
}

export function evaluateLink(query: LinkQuery): LinkEvaluation {
  const city = prepareCity(query.buildings);
  return evaluatePrepared(city, query);
}

function evaluatePrepared(city: PreparedCity, query: LinkQuery): LinkEvaluation {
  const bandwidthHz = query.bandwidthHz ?? DEFAULT_BANDWIDTH_HZ;
  const noiseFigureDb = query.noiseFigureDb ?? DEFAULT_NOISE_FIGURE_DB;
  const noiseDbm = thermalNoiseDbm(bandwidthHz, noiseFigureDb);
  const traced = tracePaths(
    city,
    query.txX,
    query.txY,
    query.txZ,
    query.rxX,
    query.rxY,
    query.rxZ,
    query.sourceBuildingId,
  );
  const taps = traced.map((path) => toTap(path, query));
  const significant = significantTaps(taps);
  const rsrpDbm = sumPowerDbm(significant);
  const snrDb = rsrpDbm - noiseDbm;
  const serving = strongest(taps);
  return {
    geometricLos: traced[0]?.kind === "los",
    taps,
    rsrpDbm,
    noiseDbm,
    snrDb,
    pathLossDb: serving.pathLossDb,
    capacityMbps: mcsMbps(snrDb, bandwidthHz),
    shannonMbps: shannonMbps(snrDb, bandwidthHz),
    delaySpreadNs: rmsDelaySpreadNs(taps),
    modulation: tierFromSnr(snrDb),
  };
}

/**
 * Row-major SNR grid, index = iz * resolution + ix.
 * Cells whose center lies inside a footprint are NaN: the UE model is outdoor.
 */
export function fillSnrGrid(
  query: Omit<LinkQuery, "rxX" | "rxY" | "rxZ"> & { extent: number; resolution?: number },
): Float32Array {
  const resolution = query.resolution ?? GRID_RESOLUTION;
  const grid = new Float32Array(resolution * resolution);
  const city = prepareCity(query.buildings);
  const cell = query.extent / resolution;
  const origin = -query.extent / 2;
  const probe: LinkQuery = {
    ...query,
    rxX: 0,
    rxY: UE_HEIGHT_M,
    rxZ: 0,
  };
  for (let iz = 0; iz < resolution; iz += 1) {
    const z = origin + (iz + 0.5) * cell;
    for (let ix = 0; ix < resolution; ix += 1) {
      const x = origin + (ix + 0.5) * cell;
      const index = iz * resolution + ix;
      if (pointInsideFootprint(x, z, city)) {
        grid[index] = Number.NaN;
        continue;
      }
      probe.rxX = x;
      probe.rxZ = z;
      grid[index] = evaluatePrepared(city, probe).snrDb;
    }
  }
  return grid;
}

function toTap(path: TracedPath, query: LinkQuery): LinkTap {
  const gainDbi =
    gainTowardDbi(path.dirX, path.dirY, path.dirZ, query.azimuthDeg, query.downtiltDeg) + G_RX_DBI;
  let pathLossDb: number;
  if (path.kind === "reflected") {
    pathLossDb =
      umiNlosPathLossDb(path.d2dM, path.d3dM, query.frequencyGHz, query.txY, query.rxY) + REFLECTION_LOSS_DB;
  } else {
    pathLossDb = umiLosPathLossDb(path.d2dM, path.d3dM, query.frequencyGHz, query.txY, query.rxY);
    if (path.kind === "penetrated") pathLossDb += o2iExcessLossDb(query.frequencyGHz, path.indoorM);
  }
  return {
    kind: path.kind,
    pathLossDb,
    gainDbi,
    powerDbm: query.powerDbm + gainDbi - pathLossDb,
    delayS: path.delayS,
    bounceX: path.bounceX,
    bounceY: path.bounceY,
    bounceZ: path.bounceZ,
  };
}

function significantTaps(taps: readonly LinkTap[]): LinkTap[] {
  const best = strongest(taps).powerDbm;
  return taps.filter((tap) => tap.powerDbm >= best - SIGNIFICANT_TAP_DB);
}

function strongest(taps: readonly LinkTap[]): LinkTap {
  let best: LinkTap | undefined;
  for (const tap of taps) {
    if (!best || tap.powerDbm > best.powerDbm) best = tap;
  }
  if (!best) throw new Error("Link budget received no paths");
  return best;
}

function sumPowerDbm(taps: readonly LinkTap[]): number {
  let linear = 0;
  for (const tap of taps) linear += 10 ** (tap.powerDbm / 10);
  return 10 * Math.log10(linear);
}
