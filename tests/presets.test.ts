import { describe, expect, it } from "vitest";
import { PRESETS } from "../src/data/presets";
import { computeCameraGoal } from "../src/scene/cameraGoals";
import {
  bearingDegrees,
  footprintAt,
  footprintsOnSegment,
  footprintsOverlap,
  resolveReceiver,
  resolveTransmitter,
  slantRange,
} from "../src/scene/placement";
import { RF_LIMITS } from "../src/types/rf";
import type { BuildingFootprint } from "../src/types/rf";

function overlapsRect(building: BuildingFootprint, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  const minBX = building.x - building.width / 2;
  const maxBX = building.x + building.width / 2;
  const minBZ = building.z - building.depth / 2;
  const maxBZ = building.z + building.depth / 2;
  return minBX < maxX && maxBX > minX && minBZ < maxZ && maxBZ > minZ;
}

describe("bearings", () => {
  it("measures clockwise from north", () => {
    expect(bearingDegrees(0, 0, 0, 10)).toBe(0);
    expect(bearingDegrees(0, 0, 10, 0)).toBe(90);
    expect(bearingDegrees(0, 0, 0, -10)).toBe(180);
    expect(bearingDegrees(0, 0, -10, 0)).toBe(270);
  });
});

describe("slant range", () => {
  it("is the 3D distance", () => {
    expect(slantRange(0, 0, 0, 3, 4, 12)).toBe(13);
  });
});

describe("camera goals", () => {
  it("looks straight down with north up", () => {
    const goal = computeCameraGoal("top-down", 10, 40, -30);
    expect(goal.up).toEqual([0, 0, 1]);
    expect(goal.position[1]).toBeGreaterThan(200);
    expect(goal.position[0]).toBeCloseTo(goal.target[0]);
    expect(goal.target[2]).toBeCloseTo(-30);
    expect(goal.target[0]).toBeCloseTo(10);
  });
});

describe("city presets", () => {
  it("builds the downtown canyon from 45 blocks", () => {
    expect(PRESETS["downtown-canyon"].buildings).toHaveLength(45);
  });

  it("keeps the suburban crossroads open", () => {
    const blocking = PRESETS["suburban-grid"].buildings.filter((building) => overlapsRect(building, -12, 12, -12, 12));
    expect(blocking).toEqual([]);
  });

  for (const preset of Object.values(PRESETS)) {
    describe(preset.name, () => {
      it("uses unique ids, disjoint footprints, and the ground square", () => {
        expect(new Set(preset.buildings.map((building) => building.id)).size).toBe(preset.buildings.length);
        for (let i = 0; i < preset.buildings.length; i += 1) {
          const building = preset.buildings[i];
          expect(building.height).toBeGreaterThan(0);
          expect(building.height).toBeLessThanOrEqual(54);
          const half = preset.extent / 2;
          expect(Math.abs(building.x) + building.width / 2).toBeLessThanOrEqual(half + 1e-6);
          expect(Math.abs(building.z) + building.depth / 2).toBeLessThanOrEqual(half + 1e-6);
          for (let j = i + 1; j < preset.buildings.length; j += 1) {
            expect(footprintsOverlap(building, preset.buildings[j])).toBe(false);
          }
        }
      });

      it("puts the gNB on a roof and the probe in the street, with a clear horizontal chord", () => {
        const { transmitter, receiver, buildings } = preset;
        expect(transmitter.frequencyGHz).toBeGreaterThanOrEqual(RF_LIMITS.frequencyGHz.min);
        expect(transmitter.frequencyGHz).toBeLessThanOrEqual(RF_LIMITS.frequencyGHz.max);
        expect(transmitter.powerDbm).toBeGreaterThanOrEqual(RF_LIMITS.powerDbm.min);
        expect(transmitter.powerDbm).toBeLessThanOrEqual(RF_LIMITS.powerDbm.max);
        expect(transmitter.downtiltDeg).toBeGreaterThanOrEqual(0);
        expect(transmitter.downtiltDeg).toBeLessThanOrEqual(15);
        expect(transmitter.azimuthDeg).toBeGreaterThanOrEqual(0);
        expect(transmitter.azimuthDeg).toBeLessThanOrEqual(360);
        expect(transmitter.antennaHeightM).toBeGreaterThanOrEqual(10);
        expect(transmitter.antennaHeightM).toBeLessThanOrEqual(60);

        const site = footprintAt(transmitter.x, transmitter.z, buildings);
        expect(site).not.toBeNull();
        expect(footprintAt(receiver.x, receiver.z, buildings)).toBeNull();

        const tx = resolveTransmitter(transmitter.x, transmitter.z, transmitter.antennaHeightM, buildings);
        expect(tx.buildingId).toBe(site?.id ?? null);
        expect(tx.y).toBeGreaterThan(tx.roofY);
        expect(tx.y).toBeGreaterThanOrEqual(transmitter.antennaHeightM);

        const hits = footprintsOnSegment(transmitter.x, transmitter.z, receiver.x, receiver.z, buildings, 0.4);
        expect(hits.filter((building) => building.id !== site?.id)).toEqual([]);
      });
    });
  }
});

describe("placement constraints", () => {
  const downtown = PRESETS["downtown-canyon"];

  it("snaps a street coordinate onto the nearest roof", () => {
    const tx = resolveTransmitter(17, -34, 30, downtown.buildings);
    expect(tx.buildingId).not.toBeNull();
    expect(footprintAt(tx.x, tx.z, downtown.buildings)?.id).toBe(tx.buildingId);
  });

  it("pushes a rooftop probe out to the street", () => {
    const site = downtown.buildings.find((building) => building.id === "dt-3-2");
    expect(site).toBeDefined();
    const rx = resolveReceiver(site!.x, site!.z, downtown.buildings, downtown.extent);
    expect(rx.pushed).toBe(true);
    expect(rx.y).toBe(1.5);
    expect(footprintAt(rx.x, rx.z, downtown.buildings)).toBeNull();
  });

  it("lifts the phase center above a roof that the slider cannot clear", () => {
    const tower = downtown.buildings.find((building) => building.id === "dt-3-3");
    expect(tower).toBeDefined();
    expect(tower!.height).toBeGreaterThan(20);
    const tx = resolveTransmitter(tower!.x, tower!.z, 10, downtown.buildings);
    expect(tx.clamped).toBe(true);
    expect(tx.y).toBeCloseTo(tower!.height + 3, 5);
  });
});
