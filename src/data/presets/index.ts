import type { CityPreset, PresetId } from "../../types/rf";
import { downtownCanyon } from "./downtownCanyon";
import { suburbanGrid } from "./suburbanGrid";
import { techCampus } from "./techCampus";

export const PRESETS: Record<PresetId, CityPreset> = {
  "downtown-canyon": downtownCanyon,
  "tech-campus": techCampus,
  "suburban-grid": suburbanGrid,
};

export const PRESET_LIST: readonly CityPreset[] = [downtownCanyon, techCampus, suburbanGrid];
