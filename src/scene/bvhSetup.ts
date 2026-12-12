import * as THREE from "three";
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from "three-mesh-bvh";

let installed = false;

/** Patch Three.js once so city meshes raycast through a BVH. */
export function ensureBvh(): void {
  if (installed) return;
  installed = true;
  const geometryProto = THREE.BufferGeometry.prototype as unknown as {
    computeBoundsTree: typeof computeBoundsTree;
    disposeBoundsTree: typeof disposeBoundsTree;
  };
  geometryProto.computeBoundsTree = computeBoundsTree;
  geometryProto.disposeBoundsTree = disposeBoundsTree;
  THREE.Mesh.prototype.raycast = acceleratedRaycast;
}
