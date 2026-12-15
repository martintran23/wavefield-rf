import { create } from "zustand";
import { PRESETS } from "../data/presets";
import { livePose } from "../scene/livePose";
import { clamp, resolveReceiver, resolveTransmitter } from "../scene/placement";
import {
  RF_LIMITS,
  type AppMode,
  type CameraPreset,
  type PresetId,
} from "../types/rf";

function roundTo(value: number, step: number): number {
  const rounded = Math.round(value / step) * step;
  const places = step < 1 ? 1 : 0;
  return Number(rounded.toFixed(places));
}

interface Scenario {
  presetId: PresetId;
  frequencyGHz: number;
  powerDbm: number;
  downtiltDeg: number;
  azimuthDeg: number;
  antennaHeightM: number;
  txX: number;
  txZ: number;
  rxX: number;
  rxZ: number;
}

function scenarioFromPreset(id: PresetId, keep?: Pick<Scenario, "frequencyGHz" | "powerDbm">): Scenario {
  const preset = PRESETS[id];
  const tx = resolveTransmitter(
    preset.transmitter.x,
    preset.transmitter.z,
    preset.transmitter.antennaHeightM,
    preset.buildings,
  );
  const rx = resolveReceiver(preset.receiver.x, preset.receiver.z, preset.buildings, preset.extent);
  return {
    presetId: id,
    frequencyGHz: keep?.frequencyGHz ?? preset.transmitter.frequencyGHz,
    powerDbm: keep?.powerDbm ?? preset.transmitter.powerDbm,
    downtiltDeg: preset.transmitter.downtiltDeg,
    azimuthDeg: preset.transmitter.azimuthDeg,
    antennaHeightM: preset.transmitter.antennaHeightM,
    txX: tx.x,
    txZ: tx.z,
    rxX: rx.x,
    rxZ: rx.z,
  };
}

function publishScenario(fields: Scenario, los: boolean | null): void {
  const preset = PRESETS[fields.presetId];
  const tx = resolveTransmitter(fields.txX, fields.txZ, fields.antennaHeightM, preset.buildings);
  const rx = resolveReceiver(fields.rxX, fields.rxZ, preset.buildings, preset.extent);
  livePose.publish({
    txX: tx.x,
    txY: tx.y,
    txZ: tx.z,
    roofY: tx.roofY,
    txBuildingId: tx.buildingId,
    clamped: tx.clamped,
    rxX: rx.x,
    rxY: rx.y,
    rxZ: rx.z,
    rxPushed: rx.pushed,
    los,
  });
}

const initial = scenarioFromPreset("downtown-canyon");
publishScenario(initial, null);

interface SimState extends Scenario {
  mode: AppMode;
  showBuildings: boolean;
  showGrid: boolean;
  showLos: boolean;
  showReflections: boolean;
  showHeatmap: boolean;
  cameraPreset: CameraPreset | null;
  cameraNonce: number;
  fps: number;
  /** Worker coverage solve. The heatmap uploads when this returns to ready. */
  gridSolve: "idle" | "running" | "ready";
  setMode: (mode: AppMode) => void;
  setPreset: (id: PresetId) => void;
  setFrequencyGHz: (value: number) => void;
  setPowerDbm: (value: number) => void;
  setDowntiltDeg: (value: number) => void;
  setAzimuthDeg: (value: number) => void;
  setAntennaHeightM: (value: number) => void;
  commitTx: (x: number, z: number) => void;
  commitRx: (x: number, z: number) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  releaseCamera: () => void;
  setFps: (fps: number) => void;
  setShowBuildings: (value: boolean) => void;
  setShowGrid: (value: boolean) => void;
  setShowLos: (value: boolean) => void;
  setShowReflections: (value: boolean) => void;
  setShowHeatmap: (value: boolean) => void;
  resetSite: () => void;
}

export const useSimStore = create<SimState>()((set, get) => ({
  mode: "simulation",
  ...initial,
  showBuildings: true,
  showGrid: true,
  showLos: true,
  showReflections: true,
  showHeatmap: true,
  cameraPreset: "perspective",
  cameraNonce: 0,
  fps: 0,
  gridSolve: "idle",
  setMode: (mode) =>
    set(mode === "ray-tracer" ? { mode, showLos: true, showReflections: true } : { mode }),
  setPreset: (id) => {
    const next = scenarioFromPreset(id, {
      frequencyGHz: get().frequencyGHz,
      powerDbm: get().powerDbm,
    });
    publishScenario(next, null);
    set((state) => ({
      ...next,
      cameraNonce: state.cameraNonce + 1,
      cameraPreset: state.cameraPreset ?? "perspective",
    }));
  },
  setFrequencyGHz: (value) =>
    set({
      frequencyGHz: clamp(
        Math.round(value * 100) / 100,
        RF_LIMITS.frequencyGHz.min,
        RF_LIMITS.frequencyGHz.max,
      ),
    }),
  setPowerDbm: (value) =>
    set({ powerDbm: clamp(roundTo(value, 0.5), RF_LIMITS.powerDbm.min, RF_LIMITS.powerDbm.max) }),
  setDowntiltDeg: (value) =>
    set({
      downtiltDeg: clamp(roundTo(value, 0.5), RF_LIMITS.downtiltDeg.min, RF_LIMITS.downtiltDeg.max),
    }),
  setAzimuthDeg: (value) =>
    set({ azimuthDeg: clamp(roundTo(value, 1), RF_LIMITS.azimuthDeg.min, RF_LIMITS.azimuthDeg.max) }),
  setAntennaHeightM: (value) => {
    const antennaHeightM = clamp(
      roundTo(value, 0.5),
      RF_LIMITS.antennaHeightM.min,
      RF_LIMITS.antennaHeightM.max,
    );
    const live = livePose.get();
    const preset = PRESETS[get().presetId];
    const tx = resolveTransmitter(live.txX, live.txZ, antennaHeightM, preset.buildings);
    livePose.publish({
      txX: tx.x,
      txY: tx.y,
      txZ: tx.z,
      roofY: tx.roofY,
      txBuildingId: tx.buildingId,
      clamped: tx.clamped,
    });
    set({ antennaHeightM, txX: tx.x, txZ: tx.z });
  },
  commitTx: (x, z) => {
    const preset = PRESETS[get().presetId];
    const tx = resolveTransmitter(x, z, get().antennaHeightM, preset.buildings);
    livePose.publish({
      txX: tx.x,
      txY: tx.y,
      txZ: tx.z,
      roofY: tx.roofY,
      txBuildingId: tx.buildingId,
      clamped: tx.clamped,
    });
    set({ txX: tx.x, txZ: tx.z });
  },
  commitRx: (x, z) => {
    const preset = PRESETS[get().presetId];
    const rx = resolveReceiver(x, z, preset.buildings, preset.extent);
    livePose.publish({ rxX: rx.x, rxY: rx.y, rxZ: rx.z, rxPushed: rx.pushed });
    set({ rxX: rx.x, rxZ: rx.z });
  },
  setCameraPreset: (cameraPreset) => set((state) => ({ cameraPreset, cameraNonce: state.cameraNonce + 1 })),
  releaseCamera: () => set((state) => (state.cameraPreset === null ? state : { cameraPreset: null })),
  setFps: (fps) => set((state) => (state.fps === fps ? state : { fps })),
  setShowBuildings: (showBuildings) => set({ showBuildings }),
  setShowGrid: (showGrid) => set({ showGrid }),
  setShowLos: (showLos) => set({ showLos }),
  setShowReflections: (showReflections) => set({ showReflections }),
  setShowHeatmap: (showHeatmap) => set({ showHeatmap }),
  resetSite: () => {
    const next = scenarioFromPreset(get().presetId, {
      frequencyGHz: get().frequencyGHz,
      powerDbm: get().powerDbm,
    });
    publishScenario(next, null);
    set((state) => ({
      ...next,
      cameraNonce: state.cameraNonce + 1,
      cameraPreset: state.cameraPreset ?? "perspective",
    }));
  },
}));
