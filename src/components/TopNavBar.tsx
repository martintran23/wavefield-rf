import { Activity } from "lucide-react";
import { useSimStore } from "../store/useSimStore";
import type { AppMode } from "../types/rf";

const MODES: { id: AppMode; label: string }[] = [
  { id: "simulation", label: "Simulation" },
  { id: "ray-tracer", label: "Ray Tracer" },
  { id: "link-budget", label: "Link Budget" },
];

export function TopNavBar() {
  const mode = useSimStore((state) => state.mode);
  const setMode = useSimStore((state) => state.setMode);
  const fps = useSimStore((state) => state.fps);
  const fpsTone = fps >= 50 ? "text-emerald-300" : fps >= 30 ? "text-amber-300" : "text-rose-300";

  return (
    <header className="glass-panel pointer-events-auto absolute left-3 right-3 top-3 flex h-12 items-center gap-4 rounded-xl px-3">
      <div className="flex items-center gap-2.5">
        <WaveMark />
        <div className="leading-tight">
          <div className="text-[13px] font-semibold tracking-[0.2em] text-slate-100">WAVEFIELD</div>
          <div className="text-[10px] tracking-[0.08em] text-slate-500">5G / 6G urban sandbox</div>
        </div>
      </div>
      <nav className="ml-auto flex items-center gap-1 sm:ml-4" aria-label="Workspace">
        {MODES.map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] tracking-wide transition-colors ${
                active ? "bg-white/10 text-[#00F0FF]" : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
              }`}
              aria-pressed={active}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
      <div className="ml-auto flex items-center gap-1.5 rounded-md border border-white/10 bg-black/30 px-2 py-1 font-mono text-[11px] tabular-nums">
        <Activity className={`h-3 w-3 ${fps > 0 ? fpsTone : "text-slate-500"}`} />
        <span className={fps > 0 ? fpsTone : "text-slate-500"}>{fps > 0 ? fps : "—"}</span>
        <span className="text-slate-500">FPS</span>
      </div>
    </header>
  );
}

function WaveMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <rect x="0.5" y="0.5" width="27" height="27" rx="6" fill="#0B1220" stroke="rgba(255,255,255,0.12)" />
      <path d="M5 17c2.2-4 3.4-4 5.2 0s3 4 5.2 0 3-4 5.2 0 3 4 4.4 0" fill="none" stroke="#00F0FF" strokeWidth="1.4" />
      <path d="M5 12c2.2-3 3.4-3 5.2 0s3 3 5.2 0 3-3 5.2 0 3 3 4.4 0" fill="none" stroke="#FF2A85" strokeWidth="1.2" opacity="0.85" />
    </svg>
  );
}
