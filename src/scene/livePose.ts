import { UE_HEIGHT_M } from "../types/rf";
import { slantRange } from "./placement";

/** High-rate gizmo pose. Subscribers patch DOM or meshes; React does not render on drag. */
export interface LivePose {
  txX: number;
  txY: number;
  txZ: number;
  roofY: number;
  txBuildingId: string | null;
  clamped: boolean;
  rxX: number;
  rxY: number;
  rxZ: number;
  rxPushed: boolean;
  los: boolean | null;
  slantM: number;
}

const pose: LivePose = {
  txX: 0,
  txY: 25,
  txZ: 0,
  roofY: 0,
  txBuildingId: null,
  clamped: false,
  rxX: 0,
  rxY: UE_HEIGHT_M,
  rxZ: 0,
  rxPushed: false,
  los: null,
  slantM: 0,
};

const listeners = new Set<() => void>();

function same(a: LivePose, b: LivePose): boolean {
  return (
    a.txX === b.txX &&
    a.txY === b.txY &&
    a.txZ === b.txZ &&
    a.roofY === b.roofY &&
    a.txBuildingId === b.txBuildingId &&
    a.clamped === b.clamped &&
    a.rxX === b.rxX &&
    a.rxY === b.rxY &&
    a.rxZ === b.rxZ &&
    a.rxPushed === b.rxPushed &&
    a.los === b.los &&
    a.slantM === b.slantM
  );
}

export const livePose = {
  get(): LivePose {
    return pose;
  },
  publish(patch: Partial<Omit<LivePose, "slantM">>): void {
    const next: LivePose = { ...pose, ...patch, slantM: 0 };
    next.slantM = slantRange(next.txX, next.txY, next.txZ, next.rxX, next.rxY, next.rxZ);
    if (same(next, pose)) return;
    Object.assign(pose, next);
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
