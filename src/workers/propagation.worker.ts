import { fillSnrGrid } from "../engine/linkBudget";
import { unpackBuildings, type PropagationRequest } from "./protocol";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<PropagationRequest>) => void) | null;
  postMessage(message: { jobId: number; gridBuffer: Float32Array }, transfer: Transferable[]): void;
};

scope.onmessage = (event) => {
  const request = event.data;
  const buildings = unpackBuildings(request.buildings);
  const sourceBuildingId = request.sourceIndex < 0 ? null : (buildings[request.sourceIndex]?.id ?? null);
  const gridBuffer = fillSnrGrid({
    buildings,
    txX: request.txX,
    txY: request.txY,
    txZ: request.txZ,
    frequencyGHz: request.frequencyGHz,
    powerDbm: request.powerDbm,
    downtiltDeg: request.downtiltDeg,
    azimuthDeg: request.azimuthDeg,
    sourceBuildingId,
    extent: request.extent,
    resolution: request.resolution,
  });
  scope.postMessage({ jobId: request.jobId, gridBuffer }, [gridBuffer.buffer]);
};
