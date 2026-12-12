# WaveField

Interactive 3D sandbox for urban 5G/6G coverage. Drag a rooftop gNB and a street probe through a city model and read a link budget that is computed from those coordinates, the antenna, and the buildings.

Phase 0 and Phase 1 are in the tree now: the specification, three city presets, the WebGL viewport, and the glass HUD. The 3GPP solver, the coverage worker, and the SNR heatmap shader are specified in `PROJECT_IDEA.md` and land in later phases. Until they do, RSRP, SNR, path loss, capacity, and delay spread stay blank on purpose. Slant range and geometric line-of-sight are live, because they come from the mesh.

## Highlights

- **Map-based LoS, not a coin flip.** Building meshes carry a `three-mesh-bvh` tree. A ray from the gNB phase center to `Rx-01` either clears the street or stops on a facade.
- **Drag path stays off the React render loop.** Gizmo motion writes a tiny external pose store. The HUD patches text nodes from that subscription. Slider-rate scenario state stays in Zustand.
- **UMi-scaled cities.** Downtown is a street canyon (~45 blocks, 12 m streets, roofs up to 54 m). The campus is a courtyard of mid-rise bars. The suburb is a low-rise grid split by an arterial cross.
- **Radio controls are real state.** Carrier (log-scaled 0.7–100 GHz), power, downtilt, azimuth, and antenna height drive the mast and the panel mesh. They are the inputs the Phase 2 engine will consume without a second source of truth.

## Tech stack

| Layer | Choice |
| --- | --- |
| App shell | Vite, React 19, TypeScript |
| UI | Tailwind CSS 4, lucide-react |
| Scene | Three.js, React Three Fiber, drei (`OrbitControls`, `TransformControls`) |
| Acceleration | `three-mesh-bvh` on the extruded city |
| Scenario state | Zustand |
| Tests | Vitest |

React Three Fiber is the scene graph only. Radio math is not allowed to import it. See `.cursorrules`.

## Layout

```text
src/types/rf.ts             Tx, Rx, buildings, grid, telemetry contracts
src/data/presets/           downtownCanyon, techCampus, suburbanGrid
src/scene/                  Viewport, city + BVH, gNB, probe ray, placement
src/store/useSimStore.ts    Preset, RF sliders, camera, layer toggles
src/components/             Top bar, sidebar, probe HUD, status bar
src/engine/                 Phase 2 — pure path loss, rays, link budget
src/workers/                Phase 2 — 200×200 solve, transferable Float32Array
```

`src/scene/placement.ts` is plain TypeScript (no Three.js, no React). It snaps the gNB onto a roof and pushes the probe out of footprints. The viewport consumes the same functions the tests do.

## Scripts

```bash
npm install
npm run dev       # Vite dev server
npm test          # Vitest, once
npm run build     # tsc --noEmit, then Vite production build
npm run preview   # serve the production build
```

The dev server defaults to `http://localhost:5173`.

## Controls

The canvas is full-bleed. Glass panels sit over it: top bar, right sidebar, bottom-left probe card, bottom status strip. Pointer events pass through empty overlay space, so orbit still works around the panels.

### Camera

- **Orbit** — left drag on empty ground. Scroll to dolly. The polar angle stops at the horizon so the city is not viewed from underground.
- **Perspective** — three-quarter frame centered on the live gNB.
- **Top-down** — plan view, north up (+Z).
- **Isometric** — elevated north-east view of the site.

Dragging the camera clears the active preset button. Picking a preset frames the current gNB again.

### gNB-01 and Rx-01

Both markers expose a translate gizmo (horizontal axes).

- **`gNB-01`** stays on a rooftop. Dragging into a street snaps back to the nearest roof. The mast runs from that roof to the phase center. Antenna height is meters above ground (10–60). If the requested height is inside the roof, the phase center lifts to 3 m above the parapet and the probe card says so.
- **`Rx-01`** stays in the street at 1.5 m. Dragging into a building slides it out to the nearest wall.
- **Azimuth** (0–360°, clockwise from north) yaws the panel. **Downtilt** (0–15°) pitches the boresight down. The cyan ray is the geometric path to the probe, not the electrical boresight. They match only when both controls point at the UE.

A cyan beam means the BVH ray reaches the probe without hitting another building. If a facade is in the way, the beam stops on that hit and the card reads **Blocked**. Magenta multipath is reserved for the ray tracer (Phase 2–3) and is not drawn as a placeholder.

### Radio and environment

| Control | Range | Notes |
| --- | --- | --- |
| Environment | Downtown canyon, Tech campus, Suburban grid | Reloads footprints and site positions. Carrier and power are kept. |
| Carrier | 0.7–100 GHz | Log slider. Chips: 0.7, 3.5, 28, 39, 100. |
| Tx power | 10–50 dBm | |
| Downtilt | 0–15° | |
| Azimuth | 0–360° | 0° = north (+Z), 90° = east (+X) |
| Antenna height | 10–60 m | AGL of the phase center, before roof clamp |

**Layers**

- **Buildings** and **Coordinate grid** toggle the city and the ground grid. Hiding the meshes leaves them in the ray test, so a facade still blocks geometric LoS.
- **Direct LoS ray** toggles the geometric beam.
- **Reflected multipath** and **SNR heatmap** are present and switched off until the worker and the GLSL heatmap exist. Turning them on early would mean drawing numbers the solver did not compute.

**Modes** (top bar) change the sidebar's emphasis, not the city:

- **Simulation** — site and radio controls.
- **Ray tracer** — LoS / NLoS legend and what the bounce pass will add.
- **Link budget** — the UMi, noise, and SNR relations the engine will evaluate.

### Telemetry

The probe card (`Rx-01`) shows:

- Live easting, northing, and heights for the gNB and the probe, plus slant range.
- Geometric visibility from the BVH ray (`LoS` or `Blocked`).
- RSRP, noise, SNR, path loss, MCS capacity, and RMS delay spread as an em dash until Phase 2 fills them from `src/engine/`.

The constellation canvas draws an ideal **16-QAM** reference (no noise). EVM scatter tied to live SNR arrives with the link budget. The sidebar legend is the heatmap ramp the shader will use:

| Color | Tier | SNR |
| --- | --- | --- |
| `#0F172A` | Outage | `< 3 dB` |
| `#2563EB` | QPSK | `3–10 dB` |
| `#06B6D4` | 16-QAM | `10–18 dB` |
| `#F59E0B` | 64-QAM | `18–25 dB` |
| `#EF4444` | 256-QAM | `≥ 25 dB` |

Cyan `#00F0FF` is direct LoS. Magenta `#FF2A85` is a reflection.

### Status bar

- Active camera preset, ground extent, and the planned grid (`200×200` cells, cell size = extent / 200).
- **Reset site** restores the preset's gNB and probe.
- **Export data** downloads the live configuration: preset, antenna, coordinates, slant range, geometric LoS. `propagation` and `coverage` are `null` until the grid solver is running. Coverage percentages will be counts over the transferred SNR array, not constants.

## Tests

`npm test` covers placement and the presets: rooftop sites, street probes, no overlapping footprints, the downtown count (45), compass bearings, and a direct segment that does not cut a neighboring block. Path-loss and link-budget suites are part of Phase 2 (`tests/pathLoss3gpp.test.ts`, `tests/linkBudget.test.ts`).

## Phase status

| Phase | State |
| --- | --- |
| 0 — Spec, scaffold, presets | Done |
| 1 — Viewport, city, BVH, HUD | Done |
| 2 — 3GPP engine, worker, probe metrics | Not started |
| 3 — GLSL heatmap, magenta rays, coverage export | Not started |

Formulas, the worker transfer protocol, and the shader contract are in `PROJECT_IDEA.md`.
