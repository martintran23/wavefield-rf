import { describe, expect, it } from "vitest";
import { downtownCanyon } from "../src/data/presets/downtownCanyon";
import {
  coverageFromGrid,
  evaluateLink,
  evmFraction,
  fillSnrGrid,
  mcsMbps,
  rmsDelaySpreadNs,
  shannonMbps,
  tierFromSnr,
} from "../src/engine/linkBudget";
import { chordLengthM } from "../src/engine/rayTracer";
import { UE_HEIGHT_M, type BuildingFootprint } from "../src/types/rf";

const wall: BuildingFootprint = { id: "wall", x: 9, z: 14, width: 10, depth: 32, height: 30 };

describe("modulation tiers", () => {
  it("changes at 3, 10, 18, and 25 dB", () => {
    expect(tierFromSnr(2.999)).toBe("outage");
    expect(tierFromSnr(3)).toBe("qpsk");
    expect(tierFromSnr(9.999)).toBe("qpsk");
    expect(tierFromSnr(10)).toBe("16qam");
    expect(tierFromSnr(17.999)).toBe("16qam");
    expect(tierFromSnr(18)).toBe("64qam");
    expect(tierFromSnr(24.999)).toBe("64qam");
    expect(tierFromSnr(25)).toBe("256qam");
  });

  it("maps those edges onto the teaching spectral efficiencies", () => {
    expect(mcsMbps(2.999, 1e8)).toBe(0);
    expect(mcsMbps(3, 1e8)).toBeCloseTo(87.7, 6);
    expect(mcsMbps(10, 1e8)).toBeCloseTo(191.4, 6);
    expect(mcsMbps(18, 1e8)).toBeCloseTo(273, 6);
    expect(mcsMbps(25, 1e8)).toBeCloseTo(555.5, 6);
    expect(shannonMbps(0, 1e8)).toBeCloseTo(100, 6);
  });

  it("turns 20 dB of SNR into a 10% EVM", () => {
    expect(evmFraction(20)).toBeCloseTo(0.1, 12);
    expect(evmFraction(0)).toBeCloseTo(1, 12);
    expect(evmFraction(40)).toBeCloseTo(0.01, 12);
  });
});

describe("RMS delay spread", () => {
  it("is half the separation of two equal taps", () => {
    const ns = rmsDelaySpreadNs([
      { powerDbm: 0, delayS: 0 },
      { powerDbm: 0, delayS: 100e-9 },
    ]);
    expect(ns).toBeCloseTo(50, 6);
  });

  it("drops a tap more than 20 dB down and keeps one exactly 20 dB down", () => {
    const pair = [
      { powerDbm: 0, delayS: 0 },
      { powerDbm: 0, delayS: 100e-9 },
    ];
    const ignored = rmsDelaySpreadNs([...pair, { powerDbm: -21, delayS: 0 }]);
    const kept = rmsDelaySpreadNs([...pair, { powerDbm: -20, delayS: 0 }]);
    expect(ignored).toBeCloseTo(50, 6);
    expect(kept).toBeCloseTo(49.9994, 3);
  });

  it("is zero for a single tap", () => {
    expect(rmsDelaySpreadNs([{ powerDbm: -80, delayS: 400e-9 }])).toBe(0);
  });
});

describe("geometric paths", () => {
  it("measures a 4 m chord through a box", () => {
    const chord = chordLengthM(-10, 5, 0, 10, 5, 0, -2, 2, -2, 2, 10);
    expect(chord).toBeCloseTo(4, 6);
  });

  it("ignores the roof under the mast", () => {
    const roof: BuildingFootprint = { id: "src", x: 0, z: 0, width: 20, depth: 20, height: 15 };
    const cleared = evaluateLink({
      buildings: [roof],
      txX: 0,
      txY: 18,
      txZ: 0,
      rxX: 2,
      rxY: 1.5,
      rxZ: 0,
      frequencyGHz: 3.5,
      powerDbm: 30,
      downtiltDeg: 0,
      azimuthDeg: 0,
      sourceBuildingId: "src",
    });
    const shadowed = evaluateLink({ ...clearedInput(roof), sourceBuildingId: null });
    expect(cleared.geometricLos).toBe(true);
    expect(shadowed.geometricLos).toBe(false);
    expect(shadowed.taps[0]?.kind).toBe("penetrated");
    expect(shadowed.taps[0]?.pathLossDb).toBeGreaterThan(cleared.taps[0]?.pathLossDb ?? 0);
  });

  it("keeps a specular bounce on the finite wall", () => {
    const link = evaluateLink({
      buildings: [wall],
      txX: 0,
      txY: 15,
      txZ: 0,
      rxX: 0,
      rxY: 1.5,
      rxZ: 20,
      frequencyGHz: 3.5,
      powerDbm: 30,
      downtiltDeg: 0,
      azimuthDeg: 0,
      sourceBuildingId: null,
    });
    const reflected = link.taps.filter((tap) => tap.kind === "reflected");
    expect(link.geometricLos).toBe(true);
    expect(reflected).toHaveLength(1);
    expect(reflected[0]?.bounceX).toBeCloseTo(4, 4);
    expect(reflected[0]?.bounceY).toBeCloseTo(8.25, 4);
    expect(reflected[0]?.bounceZ).toBeCloseTo(10, 4);
    expect(link.delaySpreadNs).toBeGreaterThan(0);
  });

  it("adds penetration loss on a blocked direct path and gets worse at 28 GHz", () => {
    const blocker: BuildingFootprint = { id: "block", x: 50, z: 0, width: 20, depth: 20, height: 40 };
    const at = (frequencyGHz: number) =>
      evaluateLink({
        buildings: [blocker],
        txX: 0,
        txY: 20,
        txZ: 0,
        rxX: 100,
        rxY: UE_HEIGHT_M,
        rxZ: 0,
        frequencyGHz,
        powerDbm: 40,
        downtiltDeg: 0,
        azimuthDeg: 90,
        sourceBuildingId: null,
      });
    const open = evaluateLink({
      buildings: [],
      txX: 0,
      txY: 20,
      txZ: 0,
      rxX: 100,
      rxY: UE_HEIGHT_M,
      rxZ: 0,
      frequencyGHz: 3.5,
      powerDbm: 40,
      downtiltDeg: 0,
      azimuthDeg: 90,
      sourceBuildingId: null,
    });
    const blocked = at(3.5);
    const penetrated = blocked.taps.find((tap) => tap.kind === "penetrated");
    expect(blocked.geometricLos).toBe(false);
    expect(penetrated).toBeTruthy();
    expect((penetrated?.pathLossDb ?? 0) - open.pathLossDb).toBeGreaterThan(10);
    expect(at(28).snrDb).toBeLessThan(blocked.snrDb);
  });
});

describe("link budget", () => {
  it("raises SNR by the same amount as transmit power", () => {
    const low = freeSpace(20, 3.5);
    const high = freeSpace(30, 3.5);
    expect(high.snrDb - low.snrDb).toBeCloseTo(10, 6);
    expect(low.noiseDbm).toBeCloseTo(-87, 8);
    expect(low.rsrpDbm).toBeCloseTo(low.taps[0]?.powerDbm ?? 0, 6);
    expect(low.delaySpreadNs).toBe(0);
  });

  it("matches a grid cell to the single-link SNR and leaves rooftops blank", () => {
    const grid = fillSnrGrid({
      buildings: [wall],
      txX: 0,
      txY: 15,
      txZ: 0,
      frequencyGHz: 3.5,
      powerDbm: 30,
      downtiltDeg: 0,
      azimuthDeg: 0,
      sourceBuildingId: null,
      extent: 80,
      resolution: 4,
    });
    expect(grid).toHaveLength(16);
    const link = evaluateLink({
      buildings: [wall],
      txX: 0,
      txY: 15,
      txZ: 0,
      rxX: -30,
      rxY: UE_HEIGHT_M,
      rxZ: -30,
      frequencyGHz: 3.5,
      powerDbm: 30,
      downtiltDeg: 0,
      azimuthDeg: 0,
      sourceBuildingId: null,
    });
    // Cell (0, 0) is centered at (−30, −30) on an 80 m ground with 4 cells.
    expect(grid[0]).toBeCloseTo(link.snrDb, 5);
    const indoor = grid[2 * 4 + 2];
    expect(Number.isNaN(indoor)).toBe(true);
  });
});

describe("downtown probe", () => {
  it("is line-of-sight, and 28 GHz is weaker than 3.5 GHz", () => {
    const mmWave = downtown(28);
    const cBand = downtown(3.5);
    expect(mmWave.geometricLos).toBe(true);
    expect(mmWave.snrDb).toBeLessThan(cBand.snrDb);
    expect(cBand.snrDb - mmWave.snrDb).toBeGreaterThan(15);
    expect(mmWave.modulation).not.toBe("outage");
  });

  it("fills the 200×200 grid from the same link, with rooftops left blank", () => {
    const tx = downtownCanyon.transmitter;
    const started = performance.now();
    const grid = fillSnrGrid({
      buildings: downtownCanyon.buildings,
      txX: tx.x,
      txY: tx.antennaHeightM,
      txZ: tx.z,
      frequencyGHz: 28,
      powerDbm: tx.powerDbm,
      downtiltDeg: tx.downtiltDeg,
      azimuthDeg: tx.azimuthDeg,
      sourceBuildingId: "dt-3-2",
      extent: downtownCanyon.extent,
      resolution: 200,
    });
    expect(performance.now() - started).toBeLessThan(8000);
    expect(grid).toHaveLength(40000);

    const cell = downtownCanyon.extent / 200;
    const origin = -downtownCanyon.extent / 2;
    const ix = Math.floor((downtownCanyon.receiver.x - origin) / cell);
    const iz = Math.floor((downtownCanyon.receiver.z - origin) / cell);
    const link = evaluateLink({
      buildings: downtownCanyon.buildings,
      txX: tx.x,
      txY: tx.antennaHeightM,
      txZ: tx.z,
      rxX: origin + (ix + 0.5) * cell,
      rxY: UE_HEIGHT_M,
      rxZ: origin + (iz + 0.5) * cell,
      frequencyGHz: 28,
      powerDbm: tx.powerDbm,
      downtiltDeg: tx.downtiltDeg,
      azimuthDeg: tx.azimuthDeg,
      sourceBuildingId: "dt-3-2",
    });
    expect(grid[iz * 200 + ix]).toBeCloseTo(link.snrDb, 4);

    let blank = 0;
    for (const value of grid) if (Number.isNaN(value)) blank += 1;
    expect(blank).toBeGreaterThan(1000);

    const coverage = coverageFromGrid(grid);
    expect(coverage.outdoorCells + coverage.indoorCells).toBe(40000);
    expect(coverage.indoorCells).toBe(blank);
    expect(coverage.percent).not.toBeNull();
    if (!coverage.percent) return;
    const share = Object.values(coverage.percent).reduce((sum, value) => sum + value, 0);
    expect(share).toBeCloseTo(100, 6);
  });
});

describe("coverage fractions", () => {
  it("counts outdoor tiers and leaves NaN cells out of the percentage", () => {
    const coverage = coverageFromGrid([2, 5, 12, 20, 30, Number.NaN]);
    expect(coverage.outdoorCells).toBe(5);
    expect(coverage.indoorCells).toBe(1);
    expect(coverage.percent).toEqual({
      outage: 20,
      qpsk: 20,
      "16qam": 20,
      "64qam": 20,
      "256qam": 20,
    });
  });

  it("returns a null percentage when every cell is blank", () => {
    expect(coverageFromGrid([Number.NaN, Number.NaN]).percent).toBeNull();
    expect(coverageFromGrid([Number.NaN, Number.NaN]).indoorCells).toBe(2);
  });
});

function clearedInput(roof: BuildingFootprint) {
  return {
    buildings: [roof],
    txX: 0,
    txY: 18,
    txZ: 0,
    rxX: 2,
    rxY: 1.5,
    rxZ: 0,
    frequencyGHz: 3.5,
    powerDbm: 30,
    downtiltDeg: 0,
    azimuthDeg: 0,
    sourceBuildingId: null as string | null,
  };
}

function freeSpace(powerDbm: number, frequencyGHz: number) {
  return evaluateLink({
    buildings: [],
    txX: 0,
    txY: 25,
    txZ: 0,
    rxX: 80,
    rxY: UE_HEIGHT_M,
    rxZ: 0,
    frequencyGHz,
    powerDbm,
    downtiltDeg: 0,
    azimuthDeg: 90,
    sourceBuildingId: null,
  });
}

function downtown(frequencyGHz: number) {
  const tx = downtownCanyon.transmitter;
  return evaluateLink({
    buildings: downtownCanyon.buildings,
    txX: tx.x,
    txY: tx.antennaHeightM,
    txZ: tx.z,
    rxX: downtownCanyon.receiver.x,
    rxY: UE_HEIGHT_M,
    rxZ: downtownCanyon.receiver.z,
    frequencyGHz,
    powerDbm: tx.powerDbm,
    downtiltDeg: tx.downtiltDeg,
    azimuthDeg: tx.azimuthDeg,
    sourceBuildingId: "dt-3-2",
  });
}
