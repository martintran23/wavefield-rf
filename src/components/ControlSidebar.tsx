import { PRESET_LIST, PRESETS } from "../data/presets";
import { resolveTransmitter } from "../scene/placement";
import { useSimStore } from "../store/useSimStore";
import { MODULATION_RAMP, RAY_COLORS, RF_LIMITS, type PresetId } from "../types/rf";

const FREQUENCY_CHIPS = [0.7, 3.5, 28, 39, 100];

export function ControlSidebar() {
  const mode = useSimStore((state) => state.mode);
  const presetId = useSimStore((state) => state.presetId);
  const setPreset = useSimStore((state) => state.setPreset);
  const frequencyGHz = useSimStore((state) => state.frequencyGHz);
  const powerDbm = useSimStore((state) => state.powerDbm);
  const downtiltDeg = useSimStore((state) => state.downtiltDeg);
  const azimuthDeg = useSimStore((state) => state.azimuthDeg);
  const antennaHeightM = useSimStore((state) => state.antennaHeightM);
  const showBuildings = useSimStore((state) => state.showBuildings);
  const showGrid = useSimStore((state) => state.showGrid);
  const showLos = useSimStore((state) => state.showLos);
  const showReflections = useSimStore((state) => state.showReflections);
  const showHeatmap = useSimStore((state) => state.showHeatmap);
  const setFrequencyGHz = useSimStore((state) => state.setFrequencyGHz);
  const setPowerDbm = useSimStore((state) => state.setPowerDbm);
  const setDowntiltDeg = useSimStore((state) => state.setDowntiltDeg);
  const setAzimuthDeg = useSimStore((state) => state.setAzimuthDeg);
  const setAntennaHeightM = useSimStore((state) => state.setAntennaHeightM);
  const setShowBuildings = useSimStore((state) => state.setShowBuildings);
  const setShowGrid = useSimStore((state) => state.setShowGrid);
  const setShowLos = useSimStore((state) => state.setShowLos);
  const setShowReflections = useSimStore((state) => state.setShowReflections);
  const setShowHeatmap = useSimStore((state) => state.setShowHeatmap);

  const freqSlider = frequencyToSlider(frequencyGHz);

  return (
    <aside className="pointer-events-auto absolute bottom-16 right-3 top-16 flex w-[272px] max-w-[calc(100%-1.5rem)] flex-col">
      <div className="glass-panel flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl">
        <div className="wf-scroll min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
          <section>
            <SectionLabel>Environment</SectionLabel>
            <select
              className="mt-2 w-full rounded-md border border-white/10 bg-[#0B1220] px-2.5 py-2 text-[13px] text-slate-100 outline-none focus:border-[#00F0FF]/50"
              value={presetId}
              onChange={(event) => setPreset(event.target.value as PresetId)}
              aria-label="Environment preset"
            >
              {PRESET_LIST.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>
            <p className="mt-2 text-[12px] leading-snug text-slate-400">{PRESETS[presetId].summary}</p>
          </section>

          {mode === "ray-tracer" ? <RayTracerNote /> : null}
          {mode === "link-budget" ? <LinkBudgetNote /> : null}

          <section className="space-y-4">
            <SectionLabel>gNB-01 radio</SectionLabel>
            <label className="block">
              <ValueRow label="Carrier frequency" value={formatFrequency(frequencyGHz)} unit="GHz" />
              <input
                className="wf-slider"
                style={{ background: track(freqSlider / 10) }}
                type="range"
                min={0}
                max={1000}
                step={1}
                value={freqSlider}
                aria-label="Carrier frequency"
                onChange={(event) => setFrequencyGHz(sliderToFrequency(Number(event.target.value)))}
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {FREQUENCY_CHIPS.map((chip) => {
                  const active = Math.abs(frequencyGHz - chip) < 0.02;
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setFrequencyGHz(chip)}
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] tabular-nums ${
                        active ? "bg-[#00F0FF]/15 text-[#00F0FF]" : "bg-white/5 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {formatFrequency(chip)}
                    </button>
                  );
                })}
              </div>
            </label>
            <Slider
              label="Tx power"
              min={RF_LIMITS.powerDbm.min}
              max={RF_LIMITS.powerDbm.max}
              step={0.5}
              value={powerDbm}
              unit="dBm"
              display={powerDbm.toFixed(1)}
              onChange={setPowerDbm}
            />
            <Slider
              label="Antenna downtilt"
              min={RF_LIMITS.downtiltDeg.min}
              max={RF_LIMITS.downtiltDeg.max}
              step={0.5}
              value={downtiltDeg}
              unit="°"
              display={downtiltDeg.toFixed(1)}
              onChange={setDowntiltDeg}
            />
            <Slider
              label="Azimuth"
              min={RF_LIMITS.azimuthDeg.min}
              max={RF_LIMITS.azimuthDeg.max}
              step={1}
              value={azimuthDeg}
              unit="° from N"
              display={azimuthDeg.toFixed(0)}
              onChange={setAzimuthDeg}
            />
            <Slider
              label="Antenna height"
              min={RF_LIMITS.antennaHeightM.min}
              max={RF_LIMITS.antennaHeightM.max}
              step={0.5}
              value={antennaHeightM}
              unit="m AGL"
              display={antennaHeightM.toFixed(1)}
              onChange={setAntennaHeightM}
            />
            <ClampNote />
          </section>

          <section>
            <SectionLabel>Layers</SectionLabel>
            <div className="mt-2 space-y-1.5">
              <Toggle label="Buildings" checked={showBuildings} onChange={setShowBuildings} />
              <Toggle label="Coordinate grid" checked={showGrid} onChange={setShowGrid} />
              <Toggle label="Direct LoS ray" checked={showLos} onChange={setShowLos} />
              <Toggle
                label="Reflected multipath"
                checked={showReflections}
                onChange={setShowReflections}
                hint="First-order wall bounces from the probe solve. Bright magenta is within 20 dB of the strongest tap."
              />
              <Toggle
                label="SNR heatmap"
                checked={showHeatmap}
                onChange={setShowHeatmap}
                hint="Outdoor SNR from the 200×200 worker grid, colored with the modulation ramp."
              />
            </div>
          </section>

          <section>
            <SectionLabel>Modulation legend</SectionLabel>
            <ul className="mt-2 space-y-1.5">
              {MODULATION_RAMP.map((stop) => (
                <li key={stop.id} className="flex items-center gap-2 text-[12px]">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-white/20"
                    style={{ background: stop.color }}
                  />
                  <span className="text-slate-200">{stop.label}</span>
                  <span className="ml-auto font-mono text-[11px] tabular-nums text-slate-500">{stop.range}</span>
                </li>
              ))}
              <li className="flex items-center gap-2 pt-1 text-[12px]">
                <span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: RAY_COLORS.los }} />
                <span className="text-slate-200">Direct LoS</span>
              </li>
              <li className="flex items-center gap-2 text-[12px]">
                <span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: RAY_COLORS.nlos }} />
                <span className="text-slate-200">Reflected NLoS</span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </aside>
  );
}

function ClampNote() {
  const presetId = useSimStore((state) => state.presetId);
  const txX = useSimStore((state) => state.txX);
  const txZ = useSimStore((state) => state.txZ);
  const antennaHeightM = useSimStore((state) => state.antennaHeightM);
  const pose = resolveTransmitter(txX, txZ, antennaHeightM, PRESETS[presetId].buildings);
  if (!pose.clamped) return null;
  return (
    <p className="text-[11px] leading-snug text-amber-200/90">
      Phase center sits at {pose.y.toFixed(1)} m AGL so the mast clears the {pose.roofY.toFixed(1)} m roof.
    </p>
  );
}

function RayTracerNote() {
  return (
    <section className="rounded-lg border border-white/8 bg-black/25 px-3 py-2.5 text-[12px] leading-snug text-slate-300">
      <p>
        Cyan is the geometric ray from the phase center to Rx-01. It stops on the first facade the BVH reports.
        Magenta is a first-order wall bounce from the link solver. A bright ray is within 20 dB of the strongest tap and is what moves the delay spread.
      </p>
    </section>
  );
}

function LinkBudgetNote() {
  return (
    <section className="rounded-lg border border-white/8 bg-black/25 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-slate-300">
      <p>PL = 3GPP TR 38.901 UMi LoS / NLoS</p>
      <p>N = −174 + 10 log10(B) + NF</p>
      <p>SNR = RSRP − N</p>
      <p className="mt-1.5 font-sans text-[11px] text-slate-500">
        The probe card reads RSRP, SNR, capacity, and delay spread from that engine. The heatmap colors the same tiers, and the export counts them on the worker grid.
      </p>
    </section>
  );
}

function SectionLabel({ children }: { children: string }) {
  return <h2 className="text-[10px] uppercase tracking-[0.18em] text-slate-500">{children}</h2>;
}

function ValueRow({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <span className="mb-1.5 flex items-baseline justify-between gap-3">
      <span className="text-[10px] uppercase tracking-[0.16em] text-slate-500">{label}</span>
      <span className="font-mono text-[12px] tabular-nums text-slate-100">
        {value} <span className="text-slate-500">{unit}</span>
      </span>
    </span>
  );
}

function Slider({
  label,
  min,
  max,
  step,
  value,
  unit,
  display,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  unit: string;
  display: string;
  onChange: (value: number) => void;
}) {
  const span = max - min;
  const percent = span === 0 ? 0 : ((value - min) / span) * 100;
  return (
    <label className="block">
      <ValueRow label={label} value={display} unit={unit} />
      <input
        className="wf-slider"
        style={{ background: track(percent) }}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function Toggle({
  label,
  checked,
  disabled,
  hint,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  hint?: string;
  onChange?: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={hint}
      aria-pressed={checked}
      onClick={() => onChange?.(!checked)}
      className={`flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-[12px] ${
        disabled ? "cursor-not-allowed text-slate-500" : "text-slate-200 hover:bg-white/5"
      }`}
    >
      <span
        className={`flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border ${
          checked ? "border-[#00F0FF] bg-[#00F0FF]" : "border-white/20 bg-transparent"
        }`}
      >
        {checked ? <span className="h-1.5 w-1.5 rounded-[1px] bg-[#041016]" /> : null}
      </span>
      <span>{label}</span>
      {disabled ? <span className="ml-auto font-mono text-[10px] tracking-wider text-slate-600">SOON</span> : null}
    </button>
  );
}

function track(percent: number): string {
  const clamped = Math.min(100, Math.max(0, percent));
  return `linear-gradient(90deg, #00F0FF ${clamped}%, #1f2937 ${clamped}%)`;
}

function frequencyToSlider(ghz: number): number {
  const { min, max } = RF_LIMITS.frequencyGHz;
  const t = (Math.log(ghz) - Math.log(min)) / (Math.log(max) - Math.log(min));
  return Math.min(1000, Math.max(0, t * 1000));
}

function sliderToFrequency(slider: number): number {
  const { min, max } = RF_LIMITS.frequencyGHz;
  const t = slider / 1000;
  return Math.exp(Math.log(min) + t * (Math.log(max) - Math.log(min)));
}

function formatFrequency(ghz: number): string {
  return ghz >= 10 ? ghz.toFixed(1) : ghz.toFixed(2);
}
