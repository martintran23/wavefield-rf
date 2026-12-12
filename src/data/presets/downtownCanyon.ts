import type { BuildingFootprint, CityPreset } from "../../types/rf";
import { bearingDegrees } from "../../scene/placement";

const COLUMNS = 7;
const STEP = 34;
const FOOTPRINT = 22;
const ORIGIN = -((COLUMNS - 1) * STEP) / 2;

function downtownHeight(column: number, row: number): number {
  const ridge = (column * 17 + row * 11) % 13;
  let height = 22 + ridge * 1.6;
  if ((column * 3 + row) % 8 === 0) height += 8;
  if (column === 3 && row === 3) height = 54;
  if (column === 2 && row === 4) height = 48;
  if (column === 4 && row === 1) height = 50;
  return Math.round(Math.min(54, height) * 10) / 10;
}

function buildDowntown(): BuildingFootprint[] {
  const buildings: BuildingFootprint[] = [];
  for (let row = 0; row < COLUMNS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      const plaza = (column === 0 || column === COLUMNS - 1) && (row === 0 || row === COLUMNS - 1);
      if (plaza) continue;
      buildings.push({
        id: `dt-${column}-${row}`,
        x: ORIGIN + column * STEP,
        z: ORIGIN + row * STEP,
        width: FOOTPRINT,
        depth: FOOTPRINT,
        height: downtownHeight(column, row),
      });
    }
  }
  return buildings;
}

const buildings = buildDowntown();
const site = buildings.find((building) => building.id === "dt-3-2");
if (!site) throw new Error("Downtown preset is missing site dt-3-2");

/** East parapet of the site, looking up the north-south avenue. */
const txX = Math.round((site.x + site.width / 2 - 0.8) * 10) / 10;
const txZ = site.z;
const rxX = 21;
const rxZ = 70;

export const downtownCanyon: CityPreset = {
  id: "downtown-canyon",
  name: "Downtown canyon",
  summary: "UMi street canyon. 45 blocks, 12 m avenues, roofs from 22 m to 54 m.",
  extent: 250,
  buildings,
  transmitter: {
    x: txX,
    z: txZ,
    frequencyGHz: 28,
    powerDbm: 40,
    downtiltDeg: 8,
    azimuthDeg: Math.round(bearingDegrees(txX, txZ, rxX, rxZ)),
    antennaHeightM: Math.round((site.height + 6) * 10) / 10,
  },
  receiver: { x: rxX, z: rxZ },
};
