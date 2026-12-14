/**
 * 3GPP TR 38.901 Urban Micro street-canyon path loss and element pattern.
 * Shadow fading is 0 dB. Distances are meters, frequency is GHz, angles are degrees.
 */

/** Speed of light used by the UMi breakpoint (TR 38.901). */
export const SPEED_OF_LIGHT_M_S = 3e8;

/** Effective environment height h_E. */
const ENVIRONMENT_HEIGHT_M = 1;

const PHI_3DB_DEG = 65;
const THETA_3DB_DEG = 65;
/** Vertical side-lobe limit SLA_V. */
const SLA_V_DB = 30;
/** Front-to-back ratio A_m. */
const A_M_DB = 30;
/** Small-cell element peak gain. */
export const G_MAX_DBI = 8;

/** UE is isotropic. */
export const G_RX_DBI = 0;

/** Deterministic stand-in for one concrete specular bounce. */
export const REFLECTION_LOSS_DB = 6;

export const DEFAULT_BANDWIDTH_HZ = 1e8;
export const DEFAULT_NOISE_FIGURE_DB = 7;

/** Taps weaker than the strongest by more than this are dropped from RSRP and delay spread. */
export const SIGNIFICANT_TAP_DB = 20;

export function umiBreakpointM(frequencyGHz: number, hBsM: number, hUtM: number): number {
  const hBs = hBsM - ENVIRONMENT_HEIGHT_M;
  const hUt = hUtM - ENVIRONMENT_HEIGHT_M;
  return (4 * hBs * hUt * frequencyGHz * 1e9) / SPEED_OF_LIGHT_M_S;
}

/** LoS path loss. d2D selects PL1 vs PL2; the log uses d3D. */
export function umiLosPathLossDb(
  d2dM: number,
  d3dM: number,
  frequencyGHz: number,
  hBsM: number,
  hUtM: number,
): number {
  const d3 = Math.max(d3dM, 1e-3);
  const fc = Math.max(frequencyGHz, 1e-6);
  const pl1 = 32.4 + 21 * Math.log10(d3) + 20 * Math.log10(fc);
  const dBp = umiBreakpointM(fc, hBsM, hUtM);
  if (d2dM <= dBp) return pl1;
  const heightGap = hBsM - hUtM;
  const pl2 =
    32.4 +
    40 * Math.log10(d3) +
    20 * Math.log10(fc) -
    9.5 * Math.log10(dBp * dBp + heightGap * heightGap);
  return pl2;
}

/** Median NLoS path loss with the shadowing term removed. Never below LoS. */
export function umiNlosPathLossDb(
  d2dM: number,
  d3dM: number,
  frequencyGHz: number,
  hBsM: number,
  hUtM: number,
): number {
  const d3 = Math.max(d3dM, 1e-3);
  const fc = Math.max(frequencyGHz, 1e-6);
  const plPrime = 35.3 * Math.log10(d3) + 22.4 + 21.3 * Math.log10(fc) - 0.3 * (hUtM - 1.5);
  const plLos = umiLosPathLossDb(d2dM, d3, fc, hBsM, hUtM);
  return Math.max(plLos, plPrime);
}

/**
 * Low-loss O2I excess (PL_tw + PL_in). The random N(0, σ_P²) term is 0 dB.
 * `indoorM` is the summed chord length inside buildings.
 */
export function o2iExcessLossDb(frequencyGHz: number, indoorM: number): number {
  const fc = Math.max(frequencyGHz, 1e-6);
  const lGlass = 2 + 0.2 * fc;
  const lConcrete = 5 + 4 * fc;
  const transmitted = 0.3 * 10 ** (-lGlass / 10) + 0.7 * 10 ** (-lConcrete / 10);
  const plTw = 5 - 10 * Math.log10(transmitted);
  const plIn = 0.5 * Math.max(0, indoorM);
  return plTw + plIn;
}

/** 3GPP element pattern. θ is zenith (90° = horizon), φ is azimuth off boresight. */
export function elementGainDbi(thetaDeg: number, phiDeg: number): number {
  const aH = -Math.min(12 * (phiDeg / PHI_3DB_DEG) ** 2, A_M_DB);
  const aV = -Math.min(12 * ((thetaDeg - 90) / THETA_3DB_DEG) ** 2, SLA_V_DB);
  return G_MAX_DBI - Math.min(-(aV + aH), A_M_DB);
}

/**
 * Gain toward a world direction.
 * Azimuth is clockwise from north (+Z). Downtilt pitches the panel about its local X axis,
 * matching the gNB mesh: R_y(azimuth) then R_x(downtilt), boresight along local +Z.
 */
export function gainTowardDbi(
  directionX: number,
  directionY: number,
  directionZ: number,
  azimuthDeg: number,
  downtiltDeg: number,
): number {
  const length = Math.hypot(directionX, directionY, directionZ);
  if (length < 1e-9) return G_MAX_DBI;
  const wx = directionX / length;
  const wy = directionY / length;
  const wz = directionZ / length;

  const az = (azimuthDeg * Math.PI) / 180;
  const dt = (downtiltDeg * Math.PI) / 180;
  const cosAz = Math.cos(az);
  const sinAz = Math.sin(az);
  const cosDt = Math.cos(dt);
  const sinDt = Math.sin(dt);

  const x1 = cosAz * wx - sinAz * wz;
  const y1 = wy;
  const z1 = sinAz * wx + cosAz * wz;
  const localX = x1;
  const localY = cosDt * y1 + sinDt * z1;
  const localZ = -sinDt * y1 + cosDt * z1;

  const thetaDeg = (Math.acos(Math.min(1, Math.max(-1, localY))) * 180) / Math.PI;
  const phiDeg = (Math.atan2(localX, localZ) * 180) / Math.PI;
  return elementGainDbi(thetaDeg, phiDeg);
}
