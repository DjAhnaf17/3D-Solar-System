import * as THREE from 'three';
import { mulberry32 } from '../utils/math.js';

const TINTS = [
  [1, 1, 1],
  [0.75, 0.85, 1],
  [1, 0.92, 0.78],
  [1, 0.8, 0.7],
  [0.85, 0.9, 1],
];

/** Galactic plane, so some stars cluster into a faint Milky Way band. */
const BAND_NORMAL = new THREE.Vector3(0.3, 1, 0.2).normalize();

function createStarLayer({ count, size, brightness, seed, map }) {
  const rand = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    v.set(s * Math.cos(theta), u, s * Math.sin(theta));
    if (rand() < 0.35) {
      v.addScaledVector(BAND_NORMAL, -v.dot(BAND_NORMAL) * 0.85).normalize();
    }
    const r = 1400 + rand() * 500;
    positions[i * 3] = v.x * r;
    positions[i * 3 + 1] = v.y * r;
    positions[i * 3 + 2] = v.z * r;

    const tint = TINTS[Math.floor(rand() * TINTS.length)];
    const b = brightness * (0.3 + 0.7 * rand() * rand());
    colors[i * 3] = tint[0] * b;
    colors[i * 3 + 1] = tint[1] * b;
    colors[i * 3 + 2] = tint[2] * b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size,
    map,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

/**
 * Two layers of point stars (many faint, few bright). The group is re-centred
 * on the camera every frame, so the sky is infinitely far away and you can never fly into it.
 */
export function createStarfield(starTexture) {
  const group = new THREE.Group();
  group.name = 'Starfield';
  group.add(
    createStarLayer({ count: 7000, size: 1.7, brightness: 1.0, seed: 101, map: starTexture }),
    createStarLayer({ count: 450, size: 3.4, brightness: 1.25, seed: 202, map: starTexture }),
  );
  group.renderOrder = -1;
  return group;
}
