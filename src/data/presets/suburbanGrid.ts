import type { BuildingFootprint, CityPreset } from "../../types/rf";
import { bearingDegrees } from "../../scene/placement";

const LOTS = [-108, -76, -44, -22, 22, 44, 76, 108];
const HEIGHTS = [6.5, 7.2, 8.0, 9.6, 7.8, 6.9, 10.8, 8.4, 7.5, 11.0];

function buildSuburban(): BuildingFootprint[] {
  const buildings: BuildingFootprint[] = [];
  for (let j = 0; j < LOTS.length; j += 1) {
    for (let i = 0; i < LOTS.length; i += 1) {
      if ((i + j) % 11 === 0) continue;
      const width = 8 + ((i * 3 + j) % 4);
      const depth = 7 + ((i + j * 5) % 3);
      let height = HEIGHTS[(i * 5 + j * 3) % HEIGHTS.length];
      if (i === 5 && j === 4) height = 13;
      buildings.push({
        id: `sub-${i}-${j}`,
        x: LOTS[i],
        z: LOTS[j],
        width,
        depth,
        height,
      });
    }
  }
  return buildings;
}

const buildings = buildSuburban();
const site = buildings.find((building) => building.id === "sub-3-2");
if (!site) throw new Error("Suburban preset is missing sub-3-2");

const txX = site.x;
const txZ = site.z;
const rxX = 0;
const rxZ = site.z;

export const suburbanGrid: CityPreset = {
  id: "suburban-grid",
  name: "Suburban grid",
  summary: "Low-rise lots split by a north-south and east-west arterial.",
  extent: 280,
  buildings,
  transmitter: {
    x: txX,
    z: txZ,
    frequencyGHz: 3.5,
    powerDbm: 33,
    downtiltDeg: 8,
    azimuthDeg: Math.round(bearingDegrees(txX, txZ, rxX, rxZ)),
    antennaHeightM: Math.round((site.height + 6) * 10) / 10,
  },
  receiver: { x: rxX, z: rxZ },
};
