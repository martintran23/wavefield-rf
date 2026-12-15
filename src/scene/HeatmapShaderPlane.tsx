import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { useSimStore } from "../store/useSimStore";
import { GRID_RESOLUTION, MODULATION_RAMP, type ModulationTier } from "../types/rf";
import { getLatestSnrGrid } from "../workers/propagationClient";

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// PlaneGeometry puts v = 1 on the south edge after the ground rotation.
// Grid row 0 is the south edge and is the first row of the DataTexture.
const FRAGMENT = /* glsl */ `
uniform sampler2D uSnr;
uniform vec3 uOutage;
uniform vec3 uQpsk;
uniform vec3 uQam16;
uniform vec3 uQam64;
uniform vec3 uQam256;
varying vec2 vUv;

void main() {
  float snr = texture2D(uSnr, vec2(vUv.x, 1.0 - vUv.y)).r;
  if (snr != snr) discard;
  vec3 color = uOutage;
  if (snr >= 25.0) color = uQam256;
  else if (snr >= 18.0) color = uQam64;
  else if (snr >= 10.0) color = uQam16;
  else if (snr >= 3.0) color = uQpsk;
  gl_FragColor = vec4(color, 1.0);
}
`;

function rampColor(id: ModulationTier): THREE.Color {
  const hex = MODULATION_RAMP.find((stop) => stop.id === id)?.color ?? "#000000";
  return new THREE.Color(hex);
}

function createSnrTexture(): THREE.DataTexture {
  const data = new Float32Array(GRID_RESOLUTION * GRID_RESOLUTION);
  data.fill(Number.NaN);
  const texture = new THREE.DataTexture(data, GRID_RESOLUTION, GRID_RESOLUTION, THREE.RedFormat, THREE.FloatType);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function HeatmapShaderPlane() {
  const showHeatmap = useSimStore((state) => state.showHeatmap);
  const gridSolve = useSimStore((state) => state.gridSolve);
  const texture = useMemo(() => createSnrTexture(), []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uSnr: { value: texture },
          uOutage: { value: rampColor("outage") },
          uQpsk: { value: rampColor("qpsk") },
          uQam16: { value: rampColor("16qam") },
          uQam64: { value: rampColor("64qam") },
          uQam256: { value: rampColor("256qam") },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        toneMapped: false,
        depthWrite: true,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    [texture],
  );
  const [extent, setExtent] = useState<number | null>(null);

  useEffect(() => {
    if (gridSolve !== "ready") return;
    const grid = getLatestSnrGrid();
    if (!grid || grid.resolution !== GRID_RESOLUTION || grid.snrDb.length !== GRID_RESOLUTION * GRID_RESOLUTION) return;
    const image = texture.image as { data: Float32Array; width: number; height: number };
    image.data = grid.snrDb;
    image.width = grid.resolution;
    image.height = grid.resolution;
    texture.needsUpdate = true;
    setExtent(grid.extent);
  }, [gridSolve, texture]);

  if (!showHeatmap || extent === null) return null;

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} frustumCulled={false} raycast={() => undefined}>
      <planeGeometry args={[extent, extent]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
}
