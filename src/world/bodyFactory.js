import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

/*
 * Shared building blocks for celestial bodies.
 * One unit sphere and one unit circle are reused (scaled) for every planet and circular orbit,
 * while eccentric/inclined orbits generate a tailored ellipse.
 */

export const SPHERE_GEOMETRY = new THREE.SphereGeometry(1, 64, 32);

const PICKER_MATERIAL = new THREE.MeshBasicMaterial({ visible: false });

let unitCircle = null;
function getUnitCircle(segments = 256) {
  if (!unitCircle) {
    const pts = new Float32Array(segments * 3);
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts[i * 3] = Math.cos(a);
      pts[i * 3 + 1] = 0;
      pts[i * 3 + 2] = -Math.sin(a);
    }
    unitCircle = new THREE.BufferGeometry();
    unitCircle.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  }
  return unitCircle;
}

export const ORBIT_MATERIALS = {
  normal: new THREE.LineBasicMaterial({ color: 0x5c80cc, transparent: true, opacity: 0.24, depthWrite: false }),
  active: new THREE.LineBasicMaterial({ color: 0x6ce0ff, transparent: true, opacity: 0.92, depthWrite: false }),
};

/**
 * Orbital path: reuses unit circle when circular & flat; builds an elliptical inclined
 * loop when eccentricity > 0 or inclination != 0.
 */
export function createOrbitPath(semiMajor, eccentricity = 0, inclination = 0, segments = 256) {
  let line;
  if (eccentricity === 0 && inclination === 0) {
    line = new THREE.LineLoop(getUnitCircle(segments), ORBIT_MATERIALS.normal);
    line.scale.set(semiMajor, 1, semiMajor);
  } else {
    const pts = new Float32Array(segments * 3);
    const sinI = Math.sin(inclination);
    const cosI = Math.cos(inclination);
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const r = (semiMajor * (1 - eccentricity * eccentricity)) / (1 + eccentricity * Math.cos(a));
      const x = Math.cos(a) * r;
      const zFlat = -Math.sin(a) * r;
      pts[i * 3] = x;
      pts[i * 3 + 1] = sinI * zFlat;
      pts[i * 3 + 2] = cosI * zFlat;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    line = new THREE.LineLoop(geom, ORBIT_MATERIALS.normal);
  }
  line.userData.normalMat = ORBIT_MATERIALS.normal;
  line.userData.activeMat = ORBIT_MATERIALS.active;
  line.name = 'orbit';
  return line;
}

export function createBodyMesh(radius, material) {
  const mesh = new THREE.Mesh(SPHERE_GEOMETRY, material);
  mesh.scale.setScalar(radius);
  return mesh;
}

/** Invisible, slightly larger sphere that makes small planets easy to click. */
export function createPicker(radius, id) {
  const picker = new THREE.Mesh(SPHERE_GEOMETRY, PICKER_MATERIAL);
  picker.scale.setScalar(radius);
  picker.userData.bodyId = id;
  return picker;
}

export function createLabel(text, id, color, height) {
  const el = document.createElement('div');
  el.className = 'planet-label';
  el.dataset.id = id;
  el.textContent = text;
  el.style.setProperty('--c', color);
  const label = new CSS2DObject(el);
  label.position.set(0, height, 0);
  label.center.set(0.5, 1);
  return label;
}

export function disposeShared() {
  SPHERE_GEOMETRY.dispose();
  PICKER_MATERIAL.dispose();
  unitCircle?.dispose();
  ORBIT_MATERIALS.normal.dispose();
  ORBIT_MATERIALS.active.dispose();
}
