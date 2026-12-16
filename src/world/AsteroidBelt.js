import * as THREE from 'three';
import { mulberry32 } from '../utils/math.js';

/**
 * Instanced asteroid belt between Mars and Jupiter.
 * Uses a single InstancedMesh for ~1,100 faceted asteroids at minimal GPU cost.
 */
export class AsteroidBelt {
  constructor({ count = 1100, innerRadius = 54, outerRadius = 68, height = 3.8 } = {}) {
    this.count = count;
    this.group = new THREE.Group();
    this.group.name = 'AsteroidBelt';

    // Build a slightly irregular faceted rock geometry.
    const geom = new THREE.IcosahedronGeometry(1, 0);
    const pos = geom.attributes.position;
    const rng = mulberry32(9123);
    for (let i = 0; i < pos.count; i++) {
      const jitter = 0.78 + rng() * 0.42;
      pos.setXYZ(i, pos.getX(i) * jitter, pos.getY(i) * jitter, pos.getZ(i) * jitter);
    }
    geom.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0x8e867c,
      roughness: 0.94,
      metalness: 0.08,
      flatShading: true,
    });

    this.mesh = new THREE.InstancedMesh(geom, mat, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.asteroids = new Array(count);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const radius = innerRadius + Math.pow(rng(), 0.9) * (outerRadius - innerRadius);
      const angle = rng() * Math.PI * 2;
      const y = (rng() - 0.5) * height * (0.4 + 0.6 * rng());
      const scale = 0.07 + Math.pow(rng(), 2.4) * 0.34;
      // Kepler-like angular speed: closer asteroids orbit faster.
      const orbitSpeed = (0.045 + rng() * 0.012) * Math.pow(60 / radius, 1.2);
      const spin = new THREE.Vector3((rng() - 0.5) * 1.6, (rng() - 0.5) * 1.6, (rng() - 0.5) * 1.6);
      const rot = new THREE.Euler(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);

      this.asteroids[i] = { radius, angle, y, scale, orbitSpeed, spin, rot };

      const shade = 0.55 + rng() * 0.45;
      color.setRGB(shade * 0.95, shade * 0.9, shade * 0.85);
      this.mesh.setColorAt(i, color);
    }
    this.mesh.instanceColor.needsUpdate = true;

    this.dummy = new THREE.Object3D();
    this.update(0);
    this.group.add(this.mesh);
  }

  update(dt) {
    const { dummy, asteroids } = this;
    for (let i = 0; i < this.count; i++) {
      const a = asteroids[i];
      a.angle += a.orbitSpeed * dt;
      a.rot.x += a.spin.x * dt;
      a.rot.y += a.spin.y * dt;
      a.rot.z += a.spin.z * dt;

      dummy.position.set(Math.cos(a.angle) * a.radius, a.y, Math.sin(a.angle) * a.radius);
      dummy.rotation.copy(a.rot);
      dummy.scale.setScalar(a.scale);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
