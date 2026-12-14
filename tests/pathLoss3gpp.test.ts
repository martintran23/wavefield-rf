import { describe, expect, it } from "vitest";
import {
  DEFAULT_BANDWIDTH_HZ,
  DEFAULT_NOISE_FIGURE_DB,
  elementGainDbi,
  gainTowardDbi,
  o2iExcessLossDb,
  umiBreakpointM,
  umiLosPathLossDb,
  umiNlosPathLossDb,
} from "../src/engine/pathLoss3gpp";
import { thermalNoiseDbm } from "../src/engine/linkBudget";

describe("UMi LoS path loss", () => {
  it("uses PL1 below the breakpoint", () => {
    // d3D = 100 m, fc = 2 GHz, d2D = 10 m is inside the 120 m breakpoint at hBS = 10 m.
    const loss = umiLosPathLossDb(10, 100, 2, 10, 1.5);
    expect(loss).toBeCloseTo(80.4206, 3);
  });

  it("uses PL2 past the breakpoint", () => {
    expect(umiBreakpointM(2, 10, 1.5)).toBeCloseTo(120, 6);
    const loss = umiLosPathLossDb(300, 300.1203925094061, 2, 10, 1.5);
    expect(loss).toBeCloseTo(97.9873, 3);
    expect(loss).toBeGreaterThan(umiLosPathLossDb(10, 300.1203925094061, 2, 10, 1.5));
  });

  it("scales 20 dB per decade of carrier between 3.5 and 28 GHz in the PL1 region", () => {
    const low = umiLosPathLossDb(40, 50, 3.5, 10, 1.5);
    const high = umiLosPathLossDb(40, 50, 28, 10, 1.5);
    expect(high - low).toBeCloseTo(20 * Math.log10(8), 6);
  });
});

describe("UMi NLoS path loss", () => {
  it("never falls below LoS", () => {
    const los = umiLosPathLossDb(1, 1, 3.5, 10, 1.5);
    expect(umiNlosPathLossDb(1, 1, 3.5, 10, 1.5)).toBeCloseTo(los, 6);
  });

  it("is about 15 dB above LoS at 50 m and 3.5 GHz", () => {
    const los = umiLosPathLossDb(50, 50, 3.5, 10, 1.5);
    const nlos = umiNlosPathLossDb(50, 50, 3.5, 10, 1.5);
    expect(los).toBeCloseTo(78.9597, 3);
    expect(nlos - los).toBeCloseTo(15.0026, 3);
  });
});

describe("O2I penetration", () => {
  it("is higher at 28 GHz than at 3.5 GHz", () => {
    const cBand = o2iExcessLossDb(3.5, 0);
    const mmWave = o2iExcessLossDb(28, 0);
    expect(cBand).toBeCloseTo(12.6975, 3);
    expect(mmWave).toBeCloseTo(17.8288, 3);
    expect(mmWave).toBeGreaterThan(cBand);
  });

  it("adds 0.5 dB per indoor meter", () => {
    const open = o2iExcessLossDb(3.5, 0);
    expect(o2iExcessLossDb(3.5, 20) - open).toBeCloseTo(10, 6);
  });
});

describe("element pattern", () => {
  it("peaks at 8 dBi on boresight", () => {
    expect(elementGainDbi(90, 0)).toBeCloseTo(8, 6);
    expect(gainTowardDbi(0, 0, 1, 0, 0)).toBeCloseTo(8, 6);
    expect(gainTowardDbi(1, 0, 0, 90, 0)).toBeCloseTo(8, 6);
    const downtilt = 8;
    const rad = (downtilt * Math.PI) / 180;
    expect(gainTowardDbi(0, -Math.sin(rad), Math.cos(rad), 0, downtilt)).toBeCloseTo(8, 5);
  });

  it("is −4 dBi at the 65° azimuth point and about −15 dBi at 90°", () => {
    const rad = (65 * Math.PI) / 180;
    expect(gainTowardDbi(Math.sin(rad), 0, Math.cos(rad), 0, 0)).toBeCloseTo(-4, 5);
    expect(gainTowardDbi(1, 0, 0, 0, 0)).toBeCloseTo(-15.0059, 3);
  });
});

describe("thermal noise", () => {
  it("is −87 dBm at 100 MHz and NF = 7 dB", () => {
    expect(thermalNoiseDbm(DEFAULT_BANDWIDTH_HZ, DEFAULT_NOISE_FIGURE_DB)).toBeCloseTo(-87, 8);
  });
});
