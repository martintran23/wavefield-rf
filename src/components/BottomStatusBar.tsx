import { Download, RotateCcw } from "lucide-react";
import { PRESETS } from "../data/presets";
import { coverageFromGrid, DEFAULT_BANDWIDTH_HZ, DEFAULT_NOISE_FIGURE_DB } from "../engine/linkBudget";
import { currentProbeLink } from "../scene/probeLink";
import { livePose } from "../scene/livePose";
import { useSimStore } from "../store/useSimStore";
import { GRID_RESOLUTION, type CameraPreset } from "../types/rf";
import { getLatestSnrGrid } from "../workers/propagationClient";

const CAMERAS: { id: CameraPreset; label: string }[] = [
  { id: "top-down", label: "Top-Down" },
  { id: "perspective", label: "Perspective" },
  { id: "isometric", label: "Isometric" },
];

export function BottomStatusBar() {
  const presetId = useSimStore((state) => state.presetId);
  const cameraPreset = useSimStore((state) => state.cameraPreset);
  const setCameraPreset = useSimStore((state) => state.setCameraPreset);
  const resetSite = useSimStore((state) => state.resetSite);
  const extent = PRESETS[presetId].extent;
  const cell = extent / GRID_RESOLUTION;
  const gridSolve = useSimStore((state) => state.gridSolve);
  const gridLabel = gridSolve === "ready" ? "ready" : gridSolve === "running" ? "solving" : "idle";

  return (
    <footer className="glass-panel pointer-events-auto absolute bottom-3 left-3 right-3 flex h-10 items-center gap-3 rounded-xl px-3 text-[11px]">
      <div className="flex items-center gap-1">
        {CAMERAS.map((camera) => {
          const active = cameraPreset === camera.id;
          return (
            <button
              key={camera.id}
              type="button"
              onClick={() => setCameraPreset(camera.id)}
              className={`rounded-md px-2 py-1 tracking-wide ${
                active ? "bg-white/10 text-[#00F0FF]" : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
              }`}
              aria-pressed={active}
            >
              {camera.label}
            </button>
          );
        })}
      </div>
      <div className="mx-1 hidden h-4 w-px bg-white/10 sm:block" />
      <div className="hidden font-mono tabular-nums text-slate-400 md:block">
        Ground {extent.toFixed(0)} m
        <span className="mx-2 text-slate-600">·</span>
        Grid {GRID_RESOLUTION}×{GRID_RESOLUTION}
        <span className="mx-2 text-slate-600">·</span>
        {cell.toFixed(2)} m cells
        <span className="mx-2 text-slate-600">·</span>
        {gridLabel}
      </div>
      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={resetSite}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-slate-300 hover:bg-white/5"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset site
        </button>
        <button
          type="button"
          onClick={exportSnapshot}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#00F0FF]/10 px-2.5 py-1 text-[#00F0FF] hover:bg-[#00F0FF]/15"
        >
          <Download className="h-3.5 w-3.5" />
          Export data
        </button>
      </div>
    </footer>
  );
}

function exportSnapshot() {
  const state = useSimStore.getState();
  const pose = livePose.get();
  const preset = PRESETS[state.presetId];
  const payload = {
    application: "WaveField",
    exportedAt: new Date().toISOString(),
    preset: {
      id: preset.id,
      name: preset.name,
      extentM: preset.extent,
      buildingCount: preset.buildings.length,
    },
    transmitter: {
      id: "gNB-01",
      xM: round(pose.txX),
      yM: round(pose.txY),
      zM: round(pose.txZ),
      roofHeightM: round(pose.roofY),
      buildingId: pose.txBuildingId,
      frequencyGHz: state.frequencyGHz,
      powerDbm: state.powerDbm,
      downtiltDeg: state.downtiltDeg,
      azimuthDeg: state.azimuthDeg,
      requestedAntennaHeightM: state.antennaHeightM,
      effectiveAntennaHeightM: round(pose.txY),
      heightClampedToRoof: pose.clamped,
    },
    receiver: {
      id: "Rx-01",
      xM: round(pose.rxX),
      yM: round(pose.rxY),
      zM: round(pose.rxZ),
    },
    geometry: {
      slantRangeM: round(pose.slantM),
      lineOfSight: pose.los,
    },
    propagation: propagationSnapshot(),
    coverage: coverageSnapshot(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `wavefield-${preset.id}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function propagationSnapshot() {
  const link = currentProbeLink();
  return {
    model: "3gpp-tr-38.901-umi",
    bandwidthHz: DEFAULT_BANDWIDTH_HZ,
    noiseFigureDb: DEFAULT_NOISE_FIGURE_DB,
    geometricLos: link.geometricLos,
    rsrpDbm: round(link.rsrpDbm),
    noiseDbm: round(link.noiseDbm),
    snrDb: round(link.snrDb),
    pathLossDb: round(link.pathLossDb),
    capacityMbps: round(link.capacityMbps),
    shannonMbps: round(link.shannonMbps),
    delaySpreadNs: round(link.delaySpreadNs),
    modulation: link.modulation,
  };
}

function coverageSnapshot() {
  if (useSimStore.getState().gridSolve !== "ready") return null;
  const grid = getLatestSnrGrid();
  if (!grid) return null;
  const coverage = coverageFromGrid(grid.snrDb);
  if (!coverage.percent) {
    return { outdoorCells: coverage.outdoorCells, indoorCells: coverage.indoorCells, percent: null };
  }
  return {
    outdoorCells: coverage.outdoorCells,
    indoorCells: coverage.indoorCells,
    percent: {
      outage: round(coverage.percent.outage),
      qpsk: round(coverage.percent.qpsk),
      "16qam": round(coverage.percent["16qam"]),
      "64qam": round(coverage.percent["64qam"]),
      "256qam": round(coverage.percent["256qam"]),
    },
  };
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
