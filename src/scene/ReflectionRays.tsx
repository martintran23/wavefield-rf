import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { type LinkTap } from "../engine/linkBudget";
import { SIGNIFICANT_TAP_DB } from "../engine/pathLoss3gpp";
import { useSimStore } from "../store/useSimStore";
import { livePose } from "./livePose";
import { currentProbeLink } from "./probeLink";

const MAX_RAYS = 12;
const UP = new THREE.Vector3(0, 1, 0);

function aimCylinder(
  mesh: THREE.Mesh,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  dir: THREE.Vector3,
  quat: THREE.Quaternion,
) {
  dir.set(bx - ax, by - ay, bz - az);
  const length = dir.length();
  if (length < 0.2) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  dir.multiplyScalar(1 / length);
  mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  quat.setFromUnitVectors(UP, dir);
  mesh.quaternion.copy(quat);
  mesh.scale.set(1, length, 1);
}

/** Geometrically accepted bounces, strongest first. The 20 dB window is drawn brighter. */
function acceptedReflections(taps: readonly LinkTap[]): LinkTap[] {
  return taps
    .filter((tap) => tap.kind === "reflected" && tap.bounceX !== null)
    .sort((a, b) => b.powerDbm - a.powerDbm)
    .slice(0, MAX_RAYS);
}

export function ReflectionRays() {
  const showReflections = useSimStore((state) => state.showReflections);
  const frequencyGHz = useSimStore((state) => state.frequencyGHz);
  const powerDbm = useSimStore((state) => state.powerDbm);
  const downtiltDeg = useSimStore((state) => state.downtiltDeg);
  const azimuthDeg = useSimStore((state) => state.azimuthDeg);
  const presetId = useSimStore((state) => state.presetId);
  const dirty = useRef(true);
  const dir = useMemo(() => new THREE.Vector3(), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  const { cores, glows, marks } = useMemo(() => {
    const geometry = new THREE.CylinderGeometry(0.035, 0.035, 1, 8);
    const glowGeometry = new THREE.CylinderGeometry(0.12, 0.12, 1, 8);
    const markGeometry = new THREE.SphereGeometry(0.28, 12, 12);
    const coreMaterial = new THREE.MeshBasicMaterial({
      color: "#FF2A85",
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const glowMaterial = new THREE.MeshBasicMaterial({
      color: "#FF2A85",
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const markMaterial = new THREE.MeshBasicMaterial({
      color: "#FF2A85",
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      toneMapped: false,
    });
    const make = (geo: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.Mesh(geo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.raycast = () => undefined;
      return mesh;
    };
    return {
      cores: Array.from({ length: MAX_RAYS * 2 }, () => make(geometry, coreMaterial.clone())),
      glows: Array.from({ length: MAX_RAYS * 2 }, () => make(glowGeometry, glowMaterial.clone())),
      marks: Array.from({ length: MAX_RAYS }, () => make(markGeometry, markMaterial.clone())),
    };
  }, []);

  useEffect(() => {
    dirty.current = true;
    return livePose.subscribe(() => {
      dirty.current = true;
    });
  }, []);

  useEffect(() => {
    dirty.current = true;
  }, [showReflections, frequencyGHz, powerDbm, downtiltDeg, azimuthDeg, presetId]);

  useFrame(() => {
    if (!dirty.current) return;
    dirty.current = false;
    const link = showReflections ? currentProbeLink() : null;
    const rays = link ? acceptedReflections(link.taps) : [];
    const pose = livePose.get();
    let best = Number.NEGATIVE_INFINITY;
    if (link) for (const tap of link.taps) if (tap.powerDbm > best) best = tap.powerDbm;
    rays.forEach((tap, index) => {
      const bounceX = tap.bounceX;
      const bounceY = tap.bounceY;
      const bounceZ = tap.bounceZ;
      const coreA = cores[index * 2];
      const coreB = cores[index * 2 + 1];
      const glowA = glows[index * 2];
      const glowB = glows[index * 2 + 1];
      const mark = marks[index];
      if (bounceX === null || bounceY === null || bounceZ === null || !coreA || !coreB || !glowA || !glowB || !mark) return;
      const significant = tap.powerDbm >= best - SIGNIFICANT_TAP_DB;
      const coreOpacity = significant ? 0.92 : 0.45;
      const glowOpacity = significant ? 0.28 : 0.12;
      (coreA.material as THREE.MeshBasicMaterial).opacity = coreOpacity;
      (coreB.material as THREE.MeshBasicMaterial).opacity = coreOpacity;
      (glowA.material as THREE.MeshBasicMaterial).opacity = glowOpacity;
      (glowB.material as THREE.MeshBasicMaterial).opacity = glowOpacity;
      (mark.material as THREE.MeshBasicMaterial).opacity = coreOpacity;
      aimCylinder(coreA, pose.txX, pose.txY, pose.txZ, bounceX, bounceY, bounceZ, dir, quat);
      aimCylinder(glowA, pose.txX, pose.txY, pose.txZ, bounceX, bounceY, bounceZ, dir, quat);
      aimCylinder(coreB, bounceX, bounceY, bounceZ, pose.rxX, pose.rxY, pose.rxZ, dir, quat);
      aimCylinder(glowB, bounceX, bounceY, bounceZ, pose.rxX, pose.rxY, pose.rxZ, dir, quat);
      mark.visible = true;
      mark.position.set(bounceX, bounceY, bounceZ);
    });
    for (let index = rays.length * 2; index < cores.length; index += 1) {
      const core = cores[index];
      const glow = glows[index];
      if (core) core.visible = false;
      if (glow) glow.visible = false;
    }
    for (let index = rays.length; index < marks.length; index += 1) {
      const mark = marks[index];
      if (mark) mark.visible = false;
    }
  });

  return (
    <group>
      {cores.map((mesh, index) => (
        <primitive key={`c${index}`} object={mesh} />
      ))}
      {glows.map((mesh, index) => (
        <primitive key={`g${index}`} object={mesh} />
      ))}
      {marks.map((mesh, index) => (
        <primitive key={`m${index}`} object={mesh} />
      ))}
    </group>
  );
}
