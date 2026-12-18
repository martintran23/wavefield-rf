import { useEffect, useLayoutEffect, useRef } from "react";
import { evmFraction } from "../engine/linkBudget";
import { currentProbeLink } from "../scene/probeLink";
import { livePose, type LivePose } from "../scene/livePose";
import { useSimStore } from "../store/useSimStore";
import { MODULATION_RAMP, type ModulationTier } from "../types/rf";

export function ProbeTelemetryHUD() {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frequencyGHz = useSimStore((state) => state.frequencyGHz);
  const powerDbm = useSimStore((state) => state.powerDbm);
  const downtiltDeg = useSimStore((state) => state.downtiltDeg);
  const azimuthDeg = useSimStore((state) => state.azimuthDeg);
  const antennaHeightM = useSimStore((state) => state.antennaHeightM);
  const presetId = useSimStore((state) => state.presetId);
  const mode = useSimStore((state) => state.mode);

  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const paint = () => {
      paintPose(node, livePose.get());
      const link = paintLink(node);
      const plot = canvas.current;
      if (plot && link) drawConstellation(plot, link.modulation, link.snrDb);
    };
    paint();
    return livePose.subscribe(paint);
  }, [frequencyGHz, powerDbm, downtiltDeg, azimuthDeg, antennaHeightM, presetId]);

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const draw = () => {
      const link = currentProbeLink();
      drawConstellation(node, link.modulation, link.snrDb);
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const pose = livePose.get();

  return (
    <section
      ref={root}
      className="glass-panel pointer-events-auto absolute bottom-16 left-3 w-[272px] max-h-[calc(100%-8.25rem)] max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-xl"
    >
      <header className="flex items-start justify-between gap-3 border-b border-white/8 px-3.5 py-2">
        <div>
          <div className="font-mono text-[10px] tracking-[0.18em] text-[#00F0FF]">Rx-01</div>
          <div className="text-[12px] text-slate-400">Street probe · 1.5 m UE</div>
        </div>
        <div className="text-right font-mono text-[11px] tabular-nums text-slate-300">
          <div>{formatFrequency(frequencyGHz)} GHz</div>
          <div className="text-slate-500">{powerDbm.toFixed(1)} dBm</div>
        </div>
      </header>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 px-3.5 py-2.5 text-[12px]">
        <dt className="text-slate-500">gNB-01</dt>
        <dd data-pose="tx" className="text-right font-mono text-[12px] tabular-nums text-slate-100">
          {formatSite(pose.txX, pose.txZ, pose.txY)}
        </dd>
        <dt className="text-slate-500">Probe</dt>
        <dd data-pose="rx" className="text-right font-mono text-[12px] tabular-nums text-slate-100">
          {formatSite(pose.rxX, pose.rxZ, pose.rxY)}
        </dd>
        <dt className="text-slate-500">Slant range</dt>
        <dd data-pose="slant" className="text-right font-mono text-[12px] tabular-nums text-slate-100">
          {pose.slantM.toFixed(1)} m
        </dd>
        <dt className="text-slate-500">Visibility</dt>
        <dd data-pose="los" className={losClass(pose.los)}>
          {losLabel(pose.los)}
        </dd>
        <dt className="col-span-2 text-[11px] leading-snug text-slate-500" data-pose="roof">
          {roofLabel(pose)}
        </dt>
      </dl>

      <div className="border-t border-white/8 px-3.5 py-2">
        <div className="mb-1.5 flex items-baseline justify-between">
          <span className="text-[10px] uppercase tracking-[0.16em] text-slate-500">Propagation</span>
          <span data-pose="tier" className="font-mono text-[10px] tabular-nums text-slate-500">
            —
          </span>
        </div>
        <dl className="grid grid-cols-1 gap-y-1 font-mono text-[12px] tabular-nums">
          <Metric label="RSRP" pose="rsrp" unit="dBm" />
          <Metric label="SNR" pose="snr" unit="dB" />
          <Metric label="Path loss" pose="path" unit="dB" />
          <Metric label="Capacity" pose="capacity" unit="Mb/s" />
          <Metric label="Delay spread" pose="delay" unit="ns" />
          <Metric label="Noise floor" pose="noise" unit="dBm" />
        </dl>
      </div>

      <div className={`border-t border-white/8 px-3.5 py-2.5 ${mode === "link-budget" ? "bg-white/[0.03]" : ""}`}>
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-[10px] uppercase tracking-[0.16em] text-slate-500">Constellation</span>
          <span data-pose="evm" className="font-mono text-[10px] tabular-nums text-slate-500">
            —
          </span>
        </div>
        <canvas ref={canvas} className="h-24 w-full rounded-md bg-[#070B12]" />
      </div>
    </section>
  );
}

function Metric({ label, pose, unit }: { label: string; pose: string; unit: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-slate-500">
      <span className="font-sans text-[11px]">{label}</span>
      <span className="shrink-0 whitespace-nowrap text-slate-100">
        <span data-pose={pose}>—</span>
        <span className="text-slate-500"> {unit}</span>
      </span>
    </div>
  );
}

const TIER_LABEL: Record<ModulationTier, string> = {
  outage: "Outage",
  qpsk: "QPSK",
  "16qam": "16-QAM",
  "64qam": "64-QAM",
  "256qam": "256-QAM",
};

function paintLink(root: HTMLElement) {
  const link = currentProbeLink();
  setText(root, "rsrp", link.rsrpDbm.toFixed(1));
  setText(root, "snr", link.snrDb.toFixed(1));
  setText(root, "path", link.pathLossDb.toFixed(1));
  setText(root, "capacity", link.capacityMbps.toFixed(1));
  setText(root, "delay", link.delaySpreadNs.toFixed(1));
  setText(root, "noise", link.noiseDbm.toFixed(1));
  setText(
    root,
    "evm",
    link.modulation === "outage" ? "Outage" : `EVM ${(evmFraction(link.snrDb) * 100).toFixed(1)}%`,
  );
  const tier = root.querySelector<HTMLElement>('[data-pose="tier"]');
  if (tier) {
    tier.textContent = TIER_LABEL[link.modulation];
    tier.style.color = link.modulation === "outage" ? "#94a3b8" : rampColor(link.modulation);
  }
  return link;
}

function rampColor(id: ModulationTier): string {
  return MODULATION_RAMP.find((stop) => stop.id === id)?.color ?? "#94a3b8";
}

function paintPose(root: HTMLElement, pose: LivePose) {
  setText(root, "tx", formatSite(pose.txX, pose.txZ, pose.txY));
  setText(root, "rx", formatSite(pose.rxX, pose.rxZ, pose.rxY));
  setText(root, "slant", `${pose.slantM.toFixed(1)} m`);
  const los = root.querySelector<HTMLElement>('[data-pose="los"]');
  if (los) {
    los.textContent = losLabel(pose.los);
    los.className = losClass(pose.los);
  }
  const roof = root.querySelector<HTMLElement>('[data-pose="roof"]');
  if (roof) roof.textContent = roofLabel(pose);
}

function setText(root: HTMLElement, key: string, value: string) {
  const node = root.querySelector<HTMLElement>(`[data-pose="${key}"]`);
  if (node) node.textContent = value;
}

function formatSite(x: number, z: number, y: number): string {
  return `${x.toFixed(1)} E  ${z.toFixed(1)} N  ${y.toFixed(1)} m`;
}

function losLabel(los: boolean | null): string {
  if (los === null) return "—";
  return los ? "LoS" : "Blocked";
}

function losClass(los: boolean | null): string {
  const tone = los === true ? "text-[#00F0FF]" : los === false ? "text-amber-300" : "text-slate-500";
  return `text-right font-mono text-[12px] tabular-nums ${tone}`;
}

function roofLabel(pose: LivePose): string {
  if (pose.clamped) {
    return `Phase center lifted to ${pose.txY.toFixed(1)} m to clear a ${pose.roofY.toFixed(1)} m roof.`;
  }
  return `Roof ${pose.roofY.toFixed(1)} m · mast ${(pose.txY - pose.roofY).toFixed(1)} m`;
}

function formatFrequency(ghz: number): string {
  return ghz >= 10 ? ghz.toFixed(1) : ghz.toFixed(2);
}

function drawConstellation(canvas: HTMLCanvasElement, tier: ModulationTier, snrDb: number) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width < 2 || height < 2) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);

  const cx = width / 2;
  const cy = height / 2;
  context.strokeStyle = "rgba(148, 163, 184, 0.28)";
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(12, cy);
  context.lineTo(width - 12, cy);
  context.moveTo(cx, 10);
  context.lineTo(cx, height - 10);
  context.stroke();

  const levels = constellationLevels(tier);
  if (levels.length === 0) return;
  const order = levels.length;
  const maxLevel = order - 1;
  const unit = (Math.min(width, height) * 0.4) / maxLevel;
  const symbolPower = (2 * (order * order - 1)) / 3;
  const sigma = evmFraction(snrDb) * Math.sqrt(symbolPower) * unit;
  const color = rampColor(tier);
  const point = Math.min(3.2, Math.max(1.15, unit * 0.42));

  for (const i of levels) {
    for (const q of levels) {
      const x = cx + i * unit;
      const y = cy - q * unit;
      if (sigma > 1.5) {
        context.fillStyle = hexAlpha(color, 0.22);
        context.beginPath();
        context.arc(x, y, sigma, 0, Math.PI * 2);
        context.fill();
      }
      context.fillStyle = color;
      context.beginPath();
      context.arc(x, y, point, 0, Math.PI * 2);
      context.fill();
    }
  }

  context.fillStyle = "rgba(148, 163, 184, 0.7)";
  context.font = "10px ui-monospace, monospace";
  context.fillText("I", width - 16, cy - 4);
  context.fillText("Q", cx + 4, 14);
}

function constellationLevels(tier: ModulationTier): number[] {
  const order = tier === "qpsk" ? 2 : tier === "16qam" ? 4 : tier === "64qam" ? 8 : tier === "256qam" ? 16 : 0;
  const levels: number[] = [];
  for (let index = 0; index < order; index += 1) levels.push(-(order - 1) + index * 2);
  return levels;
}

function hexAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}
