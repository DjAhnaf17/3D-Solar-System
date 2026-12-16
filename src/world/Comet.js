import * as THREE from 'three';
import { createLabel, createOrbitPath, createPicker } from './bodyFactory.js';

const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);

/**
 * A comet on an eccentric, inclined orbit with a glowing coma and an anti-solar tail
 * that grows brighter and longer near perihelion.
 */
export class Comet {
  constructor(glowTexture) {
    this.id = 'halley';
    this.radius = 0.55;
    this.semiMajor = 115;
    this.eccentricity = 0.68;
    this.inclination = 16 * DEG;
    this.angle = 1.1;
    this.orbitSpeed = 0.085;

    this.data = {
      id: 'halley',
      name: "Halley's Comet",
      color: '#7ef0ff',
      radius: this.radius,
      realDiameterKm: 11,
      info: {
        type: 'Periodic comet',
        stats: [
          ['Nucleus size', '15 × 8 km'],
          ['Orbital period', '75–76 years'],
          ['Eccentricity', '0.967'],
          ['Next perihelion', 'July 2061'],
        ],
        fact: "A comet's tail always points away from the Sun, pushed by solar wind and radiation pressure — not behind its direction of travel.",
      },
    };

    this.group = new THREE.Group();
    this.group.name = "Halley's Comet";

    // Nucleus
    this.nucleusGeo = new THREE.DodecahedronGeometry(this.radius, 0);
    this.nucleusMat = new THREE.MeshStandardMaterial({
      color: 0xaad8e6,
      emissive: 0x226688,
      emissiveIntensity: 0.6,
      roughness: 0.85,
      flatShading: true,
    });
    this.mesh = new THREE.Mesh(this.nucleusGeo, this.nucleusMat);
    this.group.add(this.mesh);

    // Glowing coma sprite
    this.comaMat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0x8ef3ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coma = new THREE.Sprite(this.comaMat);
    this.coma.scale.setScalar(3.8);
    this.group.add(this.coma);

    // Anti-solar ion tail (cone pointing +Y, rotated each frame away from the Sun)
    this.tailGeo = new THREE.ConeGeometry(1.1, 1, 20, 1, true);
    this.tailGeo.translate(0, 0.5, 0);
    this.tailMat = new THREE.MeshBasicMaterial({
      color: 0x67dcff,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.tail = new THREE.Mesh(this.tailGeo, this.tailMat);
    this.group.add(this.tail);

    this.picker = createPicker(2.4, this.id);
    this.label = createLabel("Halley's Comet", this.id, this.data.color, 1.8);
    this.group.add(this.picker, this.label);

    this.orbit = createOrbitPath(this.semiMajor, this.eccentricity, this.inclination);
    this._dir = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this.updatePosition();
  }

  setSelected(selected) {
    this.orbit.material = selected ? this.orbit.userData.activeMat : this.orbit.userData.normalMat;
    this.label.element.classList.toggle('selected', selected);
  }

  updatePosition() {
    const e = this.eccentricity;
    const r = (this.semiMajor * (1 - e * e)) / (1 + e * Math.cos(this.angle));
    const x = Math.cos(this.angle) * r;
    const zFlat = Math.sin(this.angle) * r;
    const y = Math.sin(this.inclination) * zFlat;
    const z = Math.cos(this.inclination) * zFlat;
    this.group.position.set(x, y, z);

    // Point tail away from the Sun (origin) and scale with proximity.
    const dist = this.group.position.length();
    const proximity = Math.max(0.25, Math.min(1.6, 55 / Math.max(dist, 20)));
    this._dir.copy(this.group.position).normalize();
    this._quat.setFromUnitVectors(UP, this._dir);
    this.tail.quaternion.copy(this._quat);
    this.tail.scale.set(0.6 + proximity * 0.7, 8 + proximity * 14, 0.6 + proximity * 0.7);
    this.tailMat.opacity = 0.12 + proximity * 0.22;
    this.coma.scale.setScalar(2.6 + proximity * 2.0);
  }

  update(dt) {
    if (dt === 0) return;
    // Kepler's 2nd law approximation: move faster near perihelion.
    const dist = Math.max(this.group.position.length(), 18);
    const keplerBoost = Math.pow(this.semiMajor / dist, 1.25);
    this.angle += this.orbitSpeed * keplerBoost * dt;
    this.mesh.rotation.y += 1.2 * dt;
    this.mesh.rotation.x += 0.5 * dt;
    this.updatePosition();
  }

  dispose() {
    this.nucleusGeo.dispose();
    this.nucleusMat.dispose();
    this.comaMat.dispose();
    this.tailGeo.dispose();
    this.tailMat.dispose();
    this.orbit.geometry?.dispose();
    this.label.element.remove();
  }
}
