import type { BuildingFootprint, CityPreset } from "../../types/rf";
import { bearingDegrees } from "../../scene/placement";

const buildings: BuildingFootprint[] = [
  { id: "tc-north", x: 0, z: -46, width: 90, depth: 14, height: 22 },
  { id: "tc-south", x: 0, z: 46, width: 90, depth: 14, height: 18 },
  { id: "tc-east", x: 50, z: 0, width: 14, depth: 62, height: 28 },
  { id: "tc-west", x: -50, z: 0, width: 14, depth: 62, height: 16 },
  { id: "tc-ne", x: 78, z: -46, width: 20, depth: 16, height: 14 },
  { id: "tc-nw", x: -78, z: -46, width: 20, depth: 16, height: 12 },
  { id: "tc-se", x: 78, z: 46, width: 20, depth: 16, height: 15 },
  { id: "tc-sw", x: -78, z: 46, width: 20, depth: 16, height: 13 },
  { id: "tc-library", x: -78, z: -78, width: 36, depth: 22, height: 24 },
  { id: "tc-union", x: 78, z: -78, width: 32, depth: 20, height: 18 },
  { id: "tc-annex", x: 0, z: -78, width: 40, depth: 16, height: 20 },
  { id: "tc-dorm-a", x: -100, z: 0, width: 16, depth: 28, height: 21 },
  { id: "tc-dorm-b", x: -100, z: 36, width: 16, depth: 24, height: 19 },
  { id: "tc-dorm-c", x: -100, z: -36, width: 16, depth: 24, height: 17 },
  { id: "tc-athletics", x: 90, z: 0, width: 18, depth: 40, height: 12 },
  { id: "tc-parking", x: 90, z: 70, width: 28, depth: 16, height: 8 },
  { id: "tc-auditorium", x: 0, z: 78, width: 50, depth: 18, height: 16 },
  { id: "tc-engineering", x: -40, z: 78, width: 24, depth: 16, height: 23 },
  { id: "tc-sciences", x: 40, z: 78, width: 24, depth: 16, height: 25 },
  { id: "tc-cafe", x: 40, z: -78, width: 16, depth: 14, height: 10 },
  { id: "tc-facilities", x: -40, z: -102, width: 30, depth: 12, height: 9 },
  { id: "tc-gate", x: 0, z: -102, width: 12, depth: 10, height: 8 },
];

const site = buildings.find((building) => building.id === "tc-east");
if (!site) throw new Error("Campus preset is missing tc-east");

const txX = site.x;
const txZ = site.z;
const rxX = 0;
const rxZ = 0;

export const techCampus: CityPreset = {
  id: "tech-campus",
  name: "Tech campus",
  summary: "Mid-rise quad around an open courtyard, with labs, dorms, and a low parking deck.",
  extent: 260,
  buildings,
  transmitter: {
    x: txX,
    z: txZ,
    frequencyGHz: 3.5,
    powerDbm: 30,
    downtiltDeg: 8,
    azimuthDeg: Math.round(bearingDegrees(txX, txZ, rxX, rxZ)),
    antennaHeightM: Math.round((site.height + 6) * 10) / 10,
  },
  receiver: { x: rxX, z: rxZ },
};
