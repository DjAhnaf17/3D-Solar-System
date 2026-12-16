import * as THREE from 'three';
import { ORBIT_BASE_SPEED } from '../config.js';
import { createAtmosphereMesh } from './Atmosphere.js';
import {
  ORBIT_MATERIALS,
  createBodyMesh,
  createLabel,
  createOrbitPath,
  createPicker,
} from './bodyFactory.js';

const DEG = Math.PI / 180;

/**
 * A planet with an elliptical/inclined orbit anchor, axial tilt, spin,
 * atmospheric rim shader, optional ring system, and optional moon(s).
 */
export class Planet {
  constructor(data, textures) {
    this.id = data.id;
    this.data = data;
    this.radius = data.radius;
    this.baseRadius = data.radius;
    this.distance = data.distance;
    this.eccentricity = data.eccentricity ?? 0;
    this.inclination = (data.inclination ?? 0) * DEG;
    this.angle = data.startAngle ?? 0;
    this.comparisonMode = false;

    // Real ratios are compressed (power 0.8), so the outer planets still visibly move.
    this.orbitSpeed = ORBIT_BASE_SPEED / Math.pow(data.period, 0.8);
    const spin = Math.min(Math.max(24 / Math.abs(data.dayHours), 0.05), 2.5);
    this.spinSpeed = Math.sign(data.dayHours) * spin * 0.6;

    this.group = new THREE.Group();
    this.group.name = data.name;

    this.tiltGroup = new THREE.Group();
    this.tiltGroup.rotation.z = data.tilt * DEG;
    this.group.add(this.tiltGroup);

    this.material = new THREE.MeshStandardMaterial({
      map: textures[data.id],
      roughness: data.roughness ?? 0.92,
      metalness: 0.02,
    });
    this.mesh = createBodyMesh(this.radius, this.material);
    this.mesh.name = `${data.name}-surface`;
    this.tiltGroup.add(this.mesh);

    if (data.atmosphere) {
      this.atmosphere = createAtmosphereMesh(this.radius, data.atmosphere);
      this.tiltGroup.add(this.atmosphere);
    }

    if (data.rings) this.createRings(data.rings, textures[`${data.id}-ring`]);

    this.moons = [];
    if (data.moons?.length) {
      for (const m of data.moons) this.createMoon(m, textures.moon);
    } else if (data.moon) {
      this.createMoon({ name: 'Moon', radius: 0.38, distance: this.radius + 1.8, speed: 0.8, color: '#d0d0d0', tilt: 0.09 }, textures.moon);
    }

    this.picker = createPicker(Math.max(this.radius * 1.25, this.radius + 1.2), this.id);
    this.label = createLabel(data.name, this.id, data.color, this.radius + 0.9);
    this.group.add(this.picker, this.label);

    this.orbit = createOrbitPath(this.distance, this.eccentricity, this.inclination);
    this.updatePosition();
  }

  createRings({ inner, outer }, texture) {
    const ri = inner * this.radius;
    const ro = outer * this.radius;
    this.ringGeometry = new THREE.RingGeometry(ri, ro, 128, 1);

    // Remap the UVs radially so the 1D ring texture runs from the inner to the outer edge.
    const pos = this.ringGeometry.attributes.position;
    const uv = this.ringGeometry.attributes.uv;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      uv.setXY(i, (v.length() - ri) / (ro - ri), 0.5);
    }

    this.ringMaterial = new THREE.MeshLambertMaterial({
      map: texture,
      emissive: 0x555555,
      emissiveMap: texture,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    this.rings = new THREE.Mesh(this.ringGeometry, this.ringMaterial);
    this.rings.rotation.x = -Math.PI / 2;
    this.tiltGroup.add(this.rings);
  }

  createMoon(moonData, texture) {
    const pivot = new THREE.Group();
    pivot.rotation.z = moonData.tilt ?? 0.06;
    pivot.rotation.y = Math.random() * Math.PI * 2;
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      color: moonData.color || '#cccccc',
      roughness: 0.96,
    });
    const mesh = createBodyMesh(moonData.radius, material);
    mesh.position.set(moonData.distance, 0, 0);
    pivot.add(mesh);
    this.group.add(pivot);
    this.moons.push({ pivot, mesh, material, speed: moonData.speed ?? 0.8 });
  }

  setAngleFromDate(daysSinceJ2000) {
    if (!this.data.j2000) return;
    const { L0, n } = this.data.j2000;
    const deg = (L0 + n * daysSinceJ2000) % 360;
    this.angle = deg * DEG;
    if (!this.comparisonMode) this.updatePosition();
  }

  setComparisonMode(on, xPos = 0, scaleRadius = this.baseRadius) {
    this.comparisonMode = on;
    const factor = on ? scaleRadius / this.baseRadius : 1;
    this.radius = this.baseRadius * factor;

    this.tiltGroup.scale.setScalar(factor);
    this.picker.scale.setScalar(Math.max(this.radius * 1.25, this.radius + 1.2));
    this.label.position.y = this.radius + 0.9;
    for (const m of this.moons) m.pivot.visible = !on;

    if (on) {
      this.group.position.set(xPos, 0, 0);
    } else {
      this.updatePosition();
    }
  }

  updatePosition() {
    const e = this.eccentricity;
    const r = e > 0 ? (this.distance * (1 - e * e)) / (1 + e * Math.cos(this.angle)) : this.distance;
    const x = Math.cos(this.angle) * r;
    const zFlat = -Math.sin(this.angle) * r;
    this.group.position.set(
      x,
      Math.sin(this.inclination) * zFlat,
      Math.cos(this.inclination) * zFlat,
    );
  }

  /** @param {number} simDt simulation delta time (already scaled by speed and pause state) */
  update(simDt) {
    if (simDt === 0) return;
    if (!this.comparisonMode) {
      this.angle += this.orbitSpeed * simDt;
      this.updatePosition();
    }
    this.mesh.rotation.y += this.spinSpeed * simDt;
    for (let i = 0; i < this.moons.length; i++) {
      const m = this.moons[i];
      m.pivot.rotation.y += simDt * m.speed;
      m.mesh.rotation.y += simDt * m.speed;
    }
  }

  setSelected(on) {
    this.orbit.material = on ? ORBIT_MATERIALS.active : ORBIT_MATERIALS.normal;
    this.label.element.classList.toggle('selected', on);
  }

  dispose() {
    this.material.dispose();
    this.atmosphere?.material.dispose();
    this.ringGeometry?.dispose();
    this.ringMaterial?.dispose();
    if (this.eccentricity > 0 || this.inclination !== 0) this.orbit.geometry.dispose();
    for (const m of this.moons) m.material.dispose();
    this.label.element.remove();
  }
}
