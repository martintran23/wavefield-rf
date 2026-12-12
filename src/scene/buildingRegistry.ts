import type { Mesh } from "three";

let meshes: Mesh[] = [];
const listeners = new Set<() => void>();

export function setBuildingMeshes(next: Mesh[]): void {
  meshes = next;
  listeners.forEach((listener) => listener());
}

export function getBuildingMeshes(): readonly Mesh[] {
  return meshes;
}

export function onBuildingsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
