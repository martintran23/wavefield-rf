import type { CameraPreset } from "../types/rf";

export interface CameraGoal {
  position: [number, number, number];
  target: [number, number, number];
  up: [number, number, number];
}

/** Frame the live gNB. Top-down keeps north (+Z) toward the top of the screen. */
export function computeCameraGoal(preset: CameraPreset, txX: number, txY: number, txZ: number): CameraGoal {
  const focusY = Math.min(18, Math.max(6, txY * 0.22));
  if (preset === "top-down") {
    return {
      position: [txX, 380, txZ + 0.2],
      target: [txX, 0, txZ],
      up: [0, 0, 1],
    };
  }
  if (preset === "isometric") {
    return {
      position: [txX + 96, 120, txZ + 96],
      target: [txX, focusY, txZ],
      up: [0, 1, 0],
    };
  }
  return {
    position: [txX + 70, 118, txZ + 84],
    target: [txX, focusY, txZ + 8],
    up: [0, 1, 0],
  };
}
