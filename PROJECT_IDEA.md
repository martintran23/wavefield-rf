# WaveField — Product & Engineering Specification

WaveField is an interactive, browser-based 3D sandbox for urban 5G/6G radio planning. A planner drops a rooftop gNB and a street-level probe into a city, then reads link quality that is computed from those coordinates, the antenna pattern, and the building geometry. Nothing on the telemetry strip is a canned demo value.

The vertical scale of the city matches 3GPP Urban Micro (UMi) practice: building roofs sit between about 6 m and 54 m, and the antenna phase center is commanded between 10 m and 60 m above ground. That keeps a rooftop site inside the height range a UMi link budget actually uses, while still producing street canyons deep enough for millimeter-wave shadowing.

## Problem

Spreadsheet link budgets and stochastic drop models answer a different question than a city block does. They draw line-of-sight from a probability curve. A planner looking at a downtown avenue, a campus courtyard, or a suburban arterial needs the opposite: a specific roof, a specific sidewalk, and a specific wall that either clears the path or cuts it.

WaveField is that map-based check, fast enough to drag.

### Use cases

1. **Urban small-cell siting.** Slide `gNB-01` across rooftops in a street canyon and watch which sidewalks stay in a usable modulation tier. The downtown preset is a regular UMi canyon (about 22 m footprints, 12 m streets, roofs up to 54 m) so canyon ratio, not a random skyline, is what changes the result.

2. **C-Band versus mmWave shadowing.** The same geometry is driven at 3.5 GHz and at 28 GHz (or anywhere from 0.7 GHz to 100 GHz). Frequency enters the 3GPP path-loss equations directly, so the heatmap and the probe SNR have to move when the carrier moves. Walls that are a nuisance at 3.5 GHz become outage at 28 GHz.

3. **Multipath delay spread.** A street probe rarely has only one arrival. The solver keeps the direct path (LoS or wall-penetrated) and first-order specular reflections, then reports RMS delay spread from those taps. Cyan marks the direct path. Magenta marks reflected paths. The number on the HUD is the RMS width of that tap set, in nanoseconds.

## Physics & link budget

All radio math lives in `src/engine/` as pure functions. The same inputs always produce the same outputs. Random shadow fading is not part of the model: the log-normal term is fixed at 0 dB so a screenshot is reproducible. Geometric line-of-sight comes from the building map. The stochastic UMi LoS probability in TR 38.901 is a no-map surrogate and is not used once footprints exist.

### Geometry

- World axes: +X east, +Y up, +Z north. Units are meters.
- Buildings are vertical extrusions of axis-aligned footprints `(x, z, width, depth, height)`.
- `gNB-01` phase center is `(txX, hBS, txZ)`. Requested `hBS` is the antenna-height slider (10–60 m). If that lies inside the roof under the site, the phase center is raised to `roof + 3 m` and the HUD labels the clamp. The value used in the equations is the effective height, never the slider alone when they differ.
- `Rx-01` is an outdoor UE at 1.5 m AGL. It is constrained to streets and open ground, outside every footprint.

Distances:

- `d2D = hypot(txX − rxX, txZ − rxZ)`
- `d3D = hypot(d2D, hBS − hUT)`

### 3GPP TR 38.901 Urban Micro, Street Canyon

Centre frequency `fc` is in GHz inside the path-loss formulas and in Hz inside the breakpoint distance. `c = 3.0×10^8 m/s`. Effective environment heights use `hE = 1.0 m`:

```text
h'BS = hBS − hE
h'UT = hUT − hE
d'BP = 4 · h'BS · h'UT · fc_Hz / c
```

LoS, with `d3D` in meters and `fc` in GHz:

```text
PL1 = 32.4 + 21·log10(d3D) + 20·log10(fc)
PL2 = 32.4 + 40·log10(d3D) + 20·log10(fc)
      − 9.5·log10((d'BP)^2 + (hBS − hUT)^2)

PL_LoS = PL1    when d2D ≤ d'BP
       = PL2    otherwise
```

NLoS (median, shadowing term removed):

```text
PL'_NLoS = 35.3·log10(d3D) + 22.4 + 21.3·log10(fc) − 0.3·(hUT − 1.5)
PL_NLoS  = max(PL_LoS, PL'_NLoS)
```

The published UMi table assumes `hBS = 10 m`. WaveField still evaluates these closed forms at the live antenna height. That is a deliberate extension: the breakpoint and the LoS/NLoS formulas keep their TR 38.901 shape, and `hBS` is the phase-center height of the rooftop site instead of the 10 m reference. Validity is aimed at `0.5 < fc < 100` GHz and outdoor `d2D` inside a few hundred meters (the sandbox ground is 250–280 m across).

### Antenna gain

Transmit gain is the 3GPP element pattern (TR 38.901 §7.3), steered by the live azimuth and downtilt. Azimuth is degrees clockwise from north (+Z): 0 north, 90 east. Downtilt is degrees below the horizon, limited to 0–15°.

Default element (small-cell panel):

```text
φ_3dB = 65°     θ_3dB = 65°     SLA_V = 30 dB     A_m = 30 dB     G_max = 8 dBi

A_H(φ) = −min{ 12 (φ / φ_3dB)^2 , A_m }
A_V(θ) = −min{ 12 ((θ − 90°) / θ_3dB)^2 , SLA_V }
A_dB(θ, φ) = G_max − min{ −(A_V(θ) + A_H(φ)) , A_m }
```

`θ` is the zenith angle after the boresight is rotated by azimuth about +Y and by downtilt about the panel's local X axis. The same rotation drives the 3D panel mesh, so the beam and the mesh cannot disagree. UE gain is `G_rx = 0 dBi` (isotropic).

### Building penetration

Outdoor LoS uses `PL_LoS` with no extra wall term. When the direct segment intersects one or more footprints, a penetrated candidate is kept alongside the reflected candidates:

```text
PL_tw = 5 − 10·log10( 0.3·10^(−L_glass/10) + 0.7·10^(−L_concrete/10) )
L_glass    = 2 + 0.2·fc
L_concrete = 5 + 4·fc
PL_in  = 0.5 · d_in
PL_pen = PL_LoS + PL_tw + PL_in
```

`fc` is in GHz. `d_in` is the sum of chord lengths of the direct segment inside intersected buildings, in meters. This is the TR 38.901 low-loss O2I model with the random `N(0, σ_P²)` term set to 0 dB. Glass weight 0.3, concrete weight 0.7. High-loss IRR glass is out of scope until a material toggle exists.

### Reflections

The ray tracer is 2.5D. Each footprint edge is a vertical wall.

- **Direct ray.** Segment from phase center to UE. Any intersection with a building other than the rooftop the gNB is standing on makes the direct path geometrically NLoS. The source roof is ignored so the mast does not shadow itself.
- **First-order specular bounce.** For each wall, mirror the UE (or the gNB) across the wall plane, accept the bounce only if the reflection point lies on that finite wall segment, and require both legs to be clear of other buildings. Path length is the unfolded length. Each accepted bounce adds a fixed `6 dB` reflection loss (a deterministic stand-in for a concrete Fresnel coefficient; angle dependence can replace the constant later without changing the geometry).

Candidates at the probe:

| Path | Loss | Delay |
| --- | --- | --- |
| Direct LoS | `PL_LoS − G_tx − G_rx` expressed as a path gain from `P_tx` | `d3D / c` |
| Penetrated direct | `PL_pen` | straight `d3D / c` |
| Specular NLoS | `PL_NLoS(d_unfolded)` plus 6 dB per bounce, with `G_tx` evaluated on the departure direction | `d_unfolded / c` |

Serving path = lowest path loss. Taps within 20 dB of the strongest are "significant" and enter the delay-spread sum. Insignificant taps are dropped so a numerical ghost cannot inflate RMS delay.

### Noise, SNR, modulation, capacity

Thermal noise at the UE, in dBm, with bandwidth `B` in Hz and noise figure `NF` in dB:

```text
N = −174 + 10·log10(B) + NF
```

Defaults: `B = 100 MHz` (`1×10^8` Hz), `NF = 7 dB`, so `N = −87 dBm`. Bandwidth and noise figure are constants until a control is added; they are inputs to the pure function, not hidden globals inside the formula.

Non-coherent RSRP across significant taps, with each tap power in dBm (`P_tx + G_tx + G_rx − PL`):

```text
RSRP = 10·log10( Σ 10^(P_i / 10) )
SNR  = RSRP − N
```

The sandbox is noise-limited: no inter-cell interference in this version.

SNR maps to a modulation tier. Throughput uses that tier's spectral efficiency times `B`, not a hand-waved bitrate. Shannon capacity is reported beside it but does not drive the tier.

| Tier | SNR | Modulation | SE (bit/s/Hz) | Notes |
| --- | --- | --- | --- | --- |
| Outage | `< 3 dB` | — | 0 | No usable MCS |
| QPSK | `3 ≤ SNR < 10` | QPSK | 0.877 | ~ MCS code rate 0.438 |
| 16-QAM | `10 ≤ SNR < 18` | 16-QAM | 1.914 | |
| 64-QAM | `18 ≤ SNR < 25` | 64-QAM | 2.730 | |
| 256-QAM | `≥ 25 dB` | 256-QAM | 5.555 | |

```text
C_mcs     = SE(SNR) · B          bits/s
C_shannon = B · log2(1 + 10^(SNR/10))
```

The HUD "Capacity" figure is `C_mcs`. Export includes both.

### RMS delay spread

Tap powers `p_i` are linear (watts, or any common unit). Delays `τ_i` are seconds.

```text
τ_bar  = Σ(p_i · τ_i) / Σ p_i
τ_rms  = sqrt( Σ(p_i · τ_i²) / Σ p_i  −  τ_bar² )
```

Displayed in nanoseconds. A single LoS tap has delay spread 0. Adding a magenta reflection is what moves the number.

### Spatial grid

The coverage heatmap is a `200 × 200` lattice (40,000 UE points) at 1.5 m AGL. Cell centers span the preset's ground extent. Each cell stores SNR in dB in a row-major `Float32Array` (`index = iz * 200 + ix`). Coverage statistics are the fraction of cells in each modulation tier, counted from that array after a solve. They are never typed in by hand.

## Architecture

The main thread renders. A worker computes. The engine knows neither React nor WebGL.

```text
┌────────────────────────────────────────────────────────────────────┐
│ Main thread                                                        │
│                                                                    │
│  React HUD (Zustand, slider-rate updates only)                     │
│    TopNav · ControlSidebar · ProbeTelemetryHUD · BottomStatusBar   │
│                                                                    │
│  live pose (module subscribers / refs, not React state)            │
│    gNB-01 and Rx-01 drag writes here every pointer move            │
│    HUD text nodes subscribe; the R3F tree does not re-render       │
│                                                                    │
│  Three.js / React Three Fiber viewport                            │
│    City meshes + three-mesh-bvh                                    │
│    GLSL heatmap: DataTexture(RedFormat, FloatType) ← grid buffer   │
│    Cyan LoS tube, magenta reflection tubes                         │
│    OrbitControls, TransformControls                                │
└───────────────────────────────┬────────────────────────────────────┘
                                │ postMessage
                                │ buildings: Float32Array
                                │   (x, z, width, depth, height)
                                │ tx/rx scalars, jobId
                                │ never a THREE.Mesh
                                ▼
┌────────────────────────────────────────────────────────────────────┐
│ Web Worker   src/workers/propagation.worker.ts                     │
│                                                                    │
│  src/engine/pathLoss3gpp.ts    UMi LoS/NLoS, pattern, wall loss    │
│  src/engine/rayTracer.ts       segment/AABB, specular wall bounce  │
│  src/engine/linkBudget.ts      RSRP, noise, SNR, MCS, delay spread │
│                                                                    │
│  200×200 loop → Float32Array SNR                                   │
│  postMessage({ jobId, gridBuffer }, [gridBuffer.buffer])           │
└────────────────────────────────────────────────────────────────────┘
```

Request coalescing: each drag or slider sample bumps `jobId`. The worker may finish an older job; the main thread applies a result only when `jobId` matches the latest request. At most one solve runs, and at most one is pending. Stale grids are dropped, not queued.

The heatmap upload is a `DataTexture` image-data write plus `needsUpdate`. No geometry rebuild and no React render for that frame.

## Repository map

```text
src/types/rf.ts            Shared contracts (Tx, Rx, buildings, grid, telemetry)
src/data/presets/          Downtown canyon, tech campus, suburban grid
src/engine/                Pure RF math. No react, three, zustand, window, or DOM
src/workers/               Off-thread grid + multipath solve
src/store/useSimStore.ts   Low-rate scenario state
src/scene/                 WebGL view, BVH city, gizmos, heatmap shader
src/components/            Glass HUD
tests/                     Deterministic engine tests
```

## Visual system

| Token | Value | Use |
| --- | --- | --- |
| Canvas | `#090D16` | Page and clear color |
| Panel | `#111827` at 80% opacity | Glass HUD, 16–18 px backdrop blur |
| Hairline | `1px solid rgba(255,255,255,0.08)` | Panel borders |
| Facade | `#1E293B` → `#334155` | Taller masses pick up the lighter slate |
| LoS ray | `#00F0FF` | Direct path |
| NLoS ray | `#FF2A85` | Specular reflections |
| Outage | `#0F172A` | SNR `< 3 dB` |
| QPSK | `#2563EB` | `3–10 dB` |
| 16-QAM | `#06B6D4` | `10–18 dB` |
| 64-QAM | `#F59E0B` | `18–25 dB` |
| 256-QAM | `#EF4444` | `≥ 25 dB` |

Telemetry digits use tabular monospace numerals. The heatmap is the brightest object in the scene; buildings stay matte so they read as occlusion, not as data.

## Phased roadmap

### Phase 0 — Specification, contracts, cities

- This document, `README.md`, and `.cursorrules`.
- Vite, React, TypeScript, Tailwind, Three.js, `three-mesh-bvh`, Zustand, Vitest.
- Strict interfaces in `src/types/rf.ts`.
- Three presets with real footprints: downtown canyon (~45 buildings), tech campus courtyard, suburban arterial grid.
- Placement helpers so a gNB is always on a roof and a probe is always in the street.

### Phase 1 — Viewport and HUD shell

- Full-bleed WebGL city, BVH on the building meshes, orbit camera, preset cameras (top-down, perspective, isometric).
- Draggable `gNB-01` (rooftops) and `Rx-01` (streets) with translate gizmos.
- Geometric LoS tube from a BVH raycast (cyan when the street is clear, stopped at the occluder when it is not). Magenta reflections wait for the ray tracer so they are not invented.
- Dark glass chrome: mode tabs, RF sliders, preset selector, modulation legend, probe card, constellation canvas, status bar, config export.
- Slider ranges: carrier 0.7–100 GHz, power 10–50 dBm, downtilt 0–15°, azimuth 0–360°, antenna height 10–60 m.
- Propagation metrics render as an explicit blank until the solver exists. Coordinates, slant range, and geometric visibility are live, because they come from the scene.

### Phase 2 — Deterministic engine and worker

- Implement `pathLoss3gpp.ts`, `rayTracer.ts`, and `linkBudget.ts` exactly to the formulas above.
- Vitest: LoS vs NLoS gap, 3.5 GHz vs 28 GHz scaling, QAM boundaries at 3 / 10 / 18 / 25 dB, delay spread of a known two-tap case, penetration increasing with `fc` and `d_in`.
- `propagation.worker.ts` solves the 200×200 grid off the main thread, transfers a `Float32Array`, and coalesces jobs.
- Probe telemetry (RSRP, noise, SNR, path loss, MCS capacity, delay spread) is filled only from that engine.

### Phase 3 — Heatmap, multipath drawing, coverage export

- `HeatmapShaderPlane.tsx`: custom GLSL samples the SNR `DataTexture` and colors it with the modulation ramp.
- Draw the serving LoS path in cyan and accepted reflections in magenta from the worker's tap list (or a dedicated probe-ray solve), updating as the gizmos move.
- Constellation canvas: ideal points for the live tier, plus isotropic EVM scatter whose radius comes from the live SNR.
- Export JSON adds coverage fractions (`%` of cells in 256-QAM, 64-QAM, 16-QAM, QPSK, outage) computed from the grid.

## Non-goals

- Inter-cell interference, scheduling, and full CSI feedback.
- Stochastic drops, random shadow fading, and the map-free LoS probability.
- Indoor floor plans beyond the penetration chord on the direct ray.
- Second-order and higher reflections (first bounce only).
- A claimed hardware twin of any vendor's radio. The MCS efficiencies are a fixed teaching table, not a chipset catalog.
