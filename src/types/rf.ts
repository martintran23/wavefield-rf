/** Shared RF contracts. Engine, worker, scene, and HUD all import from here. */

export type PresetId = "downtown-canyon" | "tech-campus" | "suburban-grid";

export type AppMode = "simulation" | "ray-tracer" | "link-budget";

export type CameraPreset = "top-down" | "perspective" | "isometric";

export type ModulationTier = "outage" | "qpsk" | "16qam" | "64qam" | "256qam";

export interface BuildingFootprint {
  id: string;
  /** Center easting, meters. */
  x: number;
  /** Center northing, meters. */
  z: number;
  /** East-west size, meters. */
  width: number;
  /** North-south size, meters. */
  depth: number;
  /** Roof height above ground, meters. */
  height: number;
}

export interface TransmitterConfig {
  /** Easting of the site, meters. */
  x: number;
  /** Northing of the site, meters. */
  z: number;
  frequencyGHz: number;
  powerDbm: number;
  /** Degrees below the horizon, 0–15. */
  downtiltDeg: number;
  /** Degrees clockwise from north (+Z). */
  azimuthDeg: number;
  /** Requested phase-center height AGL, meters. May be clamped above a roof. */
  antennaHeightM: number;
}

export interface ReceiverConfig {
  x: number;
  z: number;
}

export interface CityPreset {
  id: PresetId;
  name: string;
  summary: string;
  /** Full ground width in meters, centered on the origin. */
  extent: number;
  buildings: BuildingFootprint[];
  transmitter: TransmitterConfig;
  receiver: ReceiverConfig;
}

/** Outdoor UE height used by the probe and the coverage grid. */
export const UE_HEIGHT_M = 1.5;

/** Minimum mast stick-up when the requested height is inside a roof. */
export const MIN_MAST_M = 3;

export const GRID_RESOLUTION = 200;

export const RF_LIMITS = {
  frequencyGHz: { min: 0.7, max: 100 },
  powerDbm: { min: 10, max: 50 },
  downtiltDeg: { min: 0, max: 15 },
  azimuthDeg: { min: 0, max: 360 },
  antennaHeightM: { min: 10, max: 60 },
} as const;

export interface ModulationStop {
  id: ModulationTier;
  label: string;
  range: string;
  /** Inclusive lower bound. Outage uses -Infinity. */
  minDb: number;
  /** Exclusive upper bound. 256-QAM uses Infinity. */
  maxDb: number;
  color: string;
}

export const MODULATION_RAMP: readonly ModulationStop[] = [
  { id: "outage", label: "Outage", range: "< 3 dB", minDb: Number.NEGATIVE_INFINITY, maxDb: 3, color: "#0F172A" },
  { id: "qpsk", label: "QPSK", range: "3–10 dB", minDb: 3, maxDb: 10, color: "#2563EB" },
  { id: "16qam", label: "16-QAM", range: "10–18 dB", minDb: 10, maxDb: 18, color: "#06B6D4" },
  { id: "64qam", label: "64-QAM", range: "18–25 dB", minDb: 18, maxDb: 25, color: "#F59E0B" },
  { id: "256qam", label: "256-QAM", range: "≥ 25 dB", minDb: 25, maxDb: Number.POSITIVE_INFINITY, color: "#EF4444" },
] as const;

export const RAY_COLORS = {
  los: "#00F0FF",
  nlos: "#FF2A85",
} as const;

/** Row-major SNR grid produced by the worker. Length is resolution². */
export interface GridResult {
  jobId: number;
  resolution: number;
  extent: number;
  snrDb: Float32Array;
}

/**
 * Probe metrics from the link-budget engine.
 * Null in an export only when that engine has not been asked yet.
 */
/**
 * Outdoor-cell shares from a solved SNR grid.
 * Indoor cells are NaN and stay out of the percentages.
 * `percent` is null when the grid has no outdoor cell.
 */
export interface CoverageFractions {
  outdoorCells: number;
  indoorCells: number;
  percent: Record<ModulationTier, number> | null;
}

export interface ProbeTelemetry {
  rsrpDbm: number;
  noiseDbm: number;
  snrDb: number;
  pathLossDb: number;
  capacityMbps: number;
  shannonMbps: number;
  delaySpreadNs: number;
  modulation: ModulationTier;
}
