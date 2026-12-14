import { describe, expect, it } from "vitest";
import { downtownCanyon } from "../src/data/presets/downtownCanyon";
import { evaluateLink } from "../src/engine/linkBudget";
import { UE_HEIGHT_M } from "../src/types/rf";
import { createCoalescer } from "../src/workers/propagationClient";
import { packBuildings, unpackBuildings } from "../src/workers/protocol";

describe("worker queue", () => {
  it("keeps one in-flight solve and replaces the single pending job", () => {
    const queue = createCoalescer<string>();
    expect(queue.push("a")).toEqual({ id: 1, job: "a" });
    expect(queue.push("b")).toBeNull();
    expect(queue.push("c")).toBeNull();
    const stale = queue.finish(1);
    expect(stale.accept).toBe(false);
    expect(stale.send).toEqual({ id: 3, job: "c" });
    const done = queue.finish(3);
    expect(done.accept).toBe(true);
    expect(done.send).toBeNull();
  });

  it("sends again after the in-flight solve is aborted", () => {
    const queue = createCoalescer<string>();
    expect(queue.push("a")).toEqual({ id: 1, job: "a" });
    expect(queue.push("b")).toBeNull();
    queue.abort();
    expect(queue.push("c")).toEqual({ id: 3, job: "c" });
  });
});

describe("building transfer", () => {
  it("keeps the downtown probe SNR after a Float32 round trip", () => {
    const packed = packBuildings(downtownCanyon.buildings, "dt-3-2");
    const restored = unpackBuildings(packed.buildings);
    expect(restored).toHaveLength(45);
    expect(packed.sourceIndex).toBeGreaterThanOrEqual(0);
    const source = downtownCanyon.buildings[packed.sourceIndex];
    expect(restored[packed.sourceIndex]?.height).toBeCloseTo(source?.height ?? 0, 5);

    const tx = downtownCanyon.transmitter;
    const shared = {
      txX: tx.x,
      txY: tx.antennaHeightM,
      txZ: tx.z,
      rxX: downtownCanyon.receiver.x,
      rxY: UE_HEIGHT_M,
      rxZ: downtownCanyon.receiver.z,
      frequencyGHz: tx.frequencyGHz,
      powerDbm: tx.powerDbm,
      downtiltDeg: tx.downtiltDeg,
      azimuthDeg: tx.azimuthDeg,
    };
    const original = evaluateLink({
      ...shared,
      buildings: downtownCanyon.buildings,
      sourceBuildingId: "dt-3-2",
    });
    const viaPack = evaluateLink({
      ...shared,
      buildings: restored,
      sourceBuildingId: `b${packed.sourceIndex}`,
    });
    expect(viaPack.geometricLos).toBe(original.geometricLos);
    expect(viaPack.snrDb).toBeCloseTo(original.snrDb, 2);
  });
});
