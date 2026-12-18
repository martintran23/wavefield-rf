import { PRESETS } from "../data/presets";
import { livePose } from "../scene/livePose";
import { useSimStore } from "../store/useSimStore";
import { GRID_RESOLUTION } from "../types/rf";
import { packBuildings, type PropagationRequest, type PropagationResponse } from "./protocol";

export interface Slot<T> {
  id: number;
  job: T;
}

/**
 * One solve in flight and at most one waiting. A newer request replaces the waiting job
 * so a slider drag cannot queue a stale grid.
 */
export function createCoalescer<T>() {
  let latest = 0;
  let inflight: number | null = null;
  let pending: Slot<T> | null = null;
  return {
    push(job: T): Slot<T> | null {
      latest += 1;
      const slot: Slot<T> = { id: latest, job };
      if (inflight !== null) {
        pending = slot;
        return null;
      }
      inflight = latest;
      return slot;
    },
    finish(id: number): { accept: boolean; send: Slot<T> | null } {
      const accept = id === latest;
      inflight = null;
      let send: Slot<T> | null = null;
      if (pending && pending.id === latest) {
        send = pending;
        inflight = pending.id;
      }
      pending = null;
      return { accept, send };
    },
    /** Drop the in-flight slot so a failed worker can accept a later request. */
    abort(): void {
      inflight = null;
      pending = null;
    },
  };
}

type SolveJob = Omit<PropagationRequest, "jobId">;

const coalescer = createCoalescer<SolveJob>();
let worker: Worker | null = null;
let started = false;
let lastKey = "";
export interface AppliedSnrGrid {
  snrDb: Float32Array;
  extent: number;
  resolution: number;
}

let latestGrid: AppliedSnrGrid | null = null;

/** Latest applied SNR grid. Null until a solve matching the newest job returns. */
export function getLatestSnrGrid(): AppliedSnrGrid | null {
  return latestGrid;
}

export function startPropagation(): void {
  if (started || typeof Worker === "undefined") return;
  started = true;
  worker = new Worker(new URL("./propagation.worker.ts", import.meta.url), { type: "module" });
  worker.onerror = () => {
    coalescer.abort();
    lastKey = coverageKey();
    useSimStore.setState({ gridSolve: "idle" });
  };
  worker.onmessage = (event: MessageEvent<PropagationResponse>) => {
    const { accept, send } = coalescer.finish(event.data.jobId);
    if (accept && event.data.gridBuffer.length > 0) {
      const extent = PRESETS[useSimStore.getState().presetId].extent;
      const resolution = Math.round(Math.sqrt(event.data.gridBuffer.length));
      latestGrid = { snrDb: event.data.gridBuffer, extent, resolution };
    }
    if (send) {
      dispatch(send);
      return;
    }
    if (accept) useSimStore.setState({ gridSolve: "ready" });
  };
  const unsubscribePose = livePose.subscribe(schedule);
  const unsubscribeStore = useSimStore.subscribe(schedule);
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      unsubscribePose();
      unsubscribeStore();
      worker?.terminate();
      worker = null;
      started = false;
      coalescer.abort();
    });
  }
  schedule();
}

function schedule(): void {
  const key = coverageKey();
  if (key === lastKey) return;
  lastKey = key;
  const slot = coalescer.push(buildJob());
  if (slot) dispatch(slot);
  else if (useSimStore.getState().gridSolve !== "running") useSimStore.setState({ gridSolve: "running" });
}

function dispatch(slot: Slot<SolveJob>): void {
  if (!worker) return;
  if (useSimStore.getState().gridSolve !== "running") useSimStore.setState({ gridSolve: "running" });
  const message: PropagationRequest = { ...slot.job, jobId: slot.id };
  worker.postMessage(message, [message.buildings.buffer]);
}

function buildJob(): SolveJob {
  const state = useSimStore.getState();
  const pose = livePose.get();
  const preset = PRESETS[state.presetId];
  const packed = packBuildings(preset.buildings, pose.txBuildingId);
  return {
    extent: preset.extent,
    resolution: GRID_RESOLUTION,
    txX: pose.txX,
    txY: pose.txY,
    txZ: pose.txZ,
    frequencyGHz: state.frequencyGHz,
    powerDbm: state.powerDbm,
    downtiltDeg: state.downtiltDeg,
    azimuthDeg: state.azimuthDeg,
    sourceIndex: packed.sourceIndex,
    buildings: packed.buildings,
  };
}

/** The coverage grid does not depend on the probe, so Rx drags do not start a solve. */
function coverageKey(): string {
  const state = useSimStore.getState();
  const pose = livePose.get();
  return [
    state.presetId,
    state.frequencyGHz,
    state.powerDbm,
    state.downtiltDeg,
    state.azimuthDeg,
    pose.txX,
    pose.txY,
    pose.txZ,
    pose.txBuildingId,
  ].join("|");
}
