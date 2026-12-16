import * as THREE from 'three';

/**
 * Pooled exhaust particles, using a fixed ring buffer with no allocation per frame.
 * Particles live in world space, so they trail behind the rocket.
 */
class Exhaust {
  constructor(texture, max = 320) {
    this.max = max;
    this.next = 0;
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.velocities = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max).fill(1);
    this.hot = new Float32Array(max);
    this.accumulator = 0;

    this.geometry = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.positionAttr);
    this.geometry.setAttribute('color', this.colorAttr);

    this.material = new THREE.PointsMaterial({
      size: 0.32,
      map: texture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.name = 'RocketExhaust';
  }

  emit(dt, rate, origin, backward, baseVelocity, boosting) {
    this.accumulator += rate * dt;
    while (this.accumulator >= 1) {
      this.accumulator -= 1;
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const i3 = i * 3;
      const spread = 1.4;
      const speed = 7 + Math.random() * 5;
      this.positions[i3] = origin.x + (Math.random() - 0.5) * 0.15;
      this.positions[i3 + 1] = origin.y + (Math.random() - 0.5) * 0.15;
      this.positions[i3 + 2] = origin.z + (Math.random() - 0.5) * 0.15;
      // Particles inherit the rocket's velocity, so the trail stays short and never reaches the chase camera.
      this.velocities[i3] = backward.x * speed + (Math.random() - 0.5) * spread + baseVelocity.x * 0.92;
      this.velocities[i3 + 1] = backward.y * speed + (Math.random() - 0.5) * spread + baseVelocity.y * 0.92;
      this.velocities[i3 + 2] = backward.z * speed + (Math.random() - 0.5) * spread + baseVelocity.z * 0.92;
      const life = (boosting ? 0.25 : 0.35) + Math.random() * 0.25;
      this.life[i] = life;
      this.maxLife[i] = life;
      this.hot[i] = boosting ? 1 : 0;
    }
  }

  update(dt) {
    const { positions: p, velocities: v, colors: c, life, maxLife, hot } = this;
    for (let i = 0; i < this.max; i++) {
      const i3 = i * 3;
      if (life[i] <= 0) {
        c[i3] = c[i3 + 1] = c[i3 + 2] = 0;
        continue;
      }
      life[i] -= dt;
      p[i3] += v[i3] * dt;
      p[i3 + 1] += v[i3 + 1] * dt;
      p[i3 + 2] += v[i3 + 2] * dt;
      const t = Math.max(life[i] / maxLife[i], 0);
      if (hot[i]) {
        // Boost: blue-white plasma.
        c[i3] = t * t * 0.25;
        c[i3 + 1] = t * 0.5;
        c[i3 + 2] = t * 0.85;
      } else {
        // Normal: white-hot → orange → red ember.
        c[i3] = t * 0.95;
        c[i3 + 1] = t * t * 0.6;
        c[i3 + 2] = t * t * t * 0.25;
      }
    }
    this.positionAttr.needsUpdate = true;
    this.colorAttr.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * A stylised toy rocket built entirely from primitives.
 * Its nose points along local +Z, the default "forward" for Object3D.lookAt.
 */
export class Rocket {
  constructor(textures) {
    this.object = new THREE.Group();
    this.object.name = 'Rocket';
    this.object.rotation.order = 'YXZ'; // yaw, then pitch: no unwanted roll

    this.model = new THREE.Group(); // receives the visual banking roll
    this.object.add(this.model);

    this.geometries = [];
    this.materials = [];

    const build = new THREE.Group();
    build.rotation.x = Math.PI / 2; // modelled along +Y, rotated so +Y → +Z
    this.model.add(build);
    this.model.scale.setScalar(0.75);

    const mat = (m) => (this.materials.push(m), m);
    const hull = mat(new THREE.MeshStandardMaterial({ color: 0xeef1f6, metalness: 0.35, roughness: 0.35, emissive: 0x1a1f2a }));
    const accent = mat(new THREE.MeshStandardMaterial({ color: 0xe5483f, metalness: 0.2, roughness: 0.45, emissive: 0x2a0808 }));
    const dark = mat(new THREE.MeshStandardMaterial({ color: 0x3a3f4b, metalness: 0.7, roughness: 0.35, emissive: 0x0a0c10 }));
    const glass = mat(new THREE.MeshStandardMaterial({ color: 0x7fd8ff, emissive: 0x1d7fb8, emissiveIntensity: 0.9, metalness: 0.1, roughness: 0.1 }));

    const add = (geometry, material, x = 0, y = 0, z = 0, parent = build) => {
      this.geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };

    add(new THREE.CylinderGeometry(0.34, 0.4, 1.5, 28), hull);
    add(new THREE.ConeGeometry(0.34, 0.75, 28), accent, 0, 1.125, 0);
    add(new THREE.CylinderGeometry(0.41, 0.41, 0.1, 28), accent, 0, -0.35, 0);
    add(new THREE.SphereGeometry(0.15, 20, 14), glass, 0, 0.3, -0.33);
    add(new THREE.TorusGeometry(0.155, 0.03, 10, 24), dark, 0, 0.3, -0.37);
    add(new THREE.CylinderGeometry(0.2, 0.3, 0.28, 24), dark, 0, -0.89, 0);

    // Swept fins at the four diagonals.
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0.35);
    finShape.lineTo(0.42, -0.15);
    finShape.lineTo(0.45, -0.5);
    finShape.lineTo(0, -0.3);
    finShape.closePath();
    const finGeometry = new THREE.ExtrudeGeometry(finShape, { depth: 0.05, bevelEnabled: false });
    finGeometry.translate(0, 0, -0.025);
    this.geometries.push(finGeometry);
    for (let k = 0; k < 4; k++) {
      const pivot = new THREE.Group();
      pivot.rotation.y = Math.PI / 4 + (k * Math.PI) / 2;
      const fin = new THREE.Mesh(finGeometry, accent);
      fin.position.set(0.3, -0.5, 0);
      pivot.add(fin);
      build.add(pivot);
    }

    // Engine flame: two additive cones that flicker and stretch with throttle.
    const flameGeometry = (radius) => {
      const g = new THREE.ConeGeometry(radius, 1, 20, 1, true);
      g.rotateX(Math.PI);
      g.translate(0, -0.5, 0); // base at y=0, tip at y=-1
      return g;
    };
    this.flameOuterMaterial = mat(
      new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    const flameInnerMaterial = mat(
      new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.flameOuter = add(flameGeometry(0.2), this.flameOuterMaterial, 0, -1.03, 0);
    this.flameInner = add(flameGeometry(0.1), flameInnerMaterial, 0, -1.03, 0);

    this.engineGlow = new THREE.Sprite(
      mat(new THREE.SpriteMaterial({ map: textures.glow, color: 0xff9944, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })),
    );
    this.engineGlow.position.set(0, -1.15, 0);
    build.add(this.engineGlow);

    // Blinking nav beacon on the nose, so the rocket is easy to spot from afar.
    this.beacon = new THREE.Sprite(
      mat(new THREE.SpriteMaterial({ map: textures.glow, color: 0xff3344, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })),
    );
    this.beacon.position.set(0, 1.55, 0);
    this.beacon.scale.setScalar(0.9);
    build.add(this.beacon);

    this.nozzle = new THREE.Object3D();
    this.nozzle.position.set(0, -1.1, 0);
    build.add(this.nozzle);

    this.exhaust = new Exhaust(textures.star);
    this.boostColor = new THREE.Color(0x5fc8ff);
    this.normalColor = new THREE.Color(0xff8a2a);
    this.wasBoosting = false;
    this._nozzlePos = new THREE.Vector3();
  }

  /**
   * @param {number} dt
   * @param {number} elapsed
   * @param {object} state  { throttle, boosting, bank, velocity, forward }
   */
  update(dt, elapsed, { throttle, boosting, bank, velocity, forward }) {
    this.model.rotation.z = bank;

    const t = Math.max(throttle, 0);
    const flick = 0.85 + Math.random() * 0.3;
    const visible = t > 0.02;
    this.flameOuter.visible = this.flameInner.visible = visible;
    this.flameOuter.scale.set(1, 0.15 + t * 1.1 * flick, 1);
    this.flameInner.scale.set(1, 0.1 + t * 0.7 * flick, 1);
    this.engineGlow.scale.setScalar(visible ? 0.5 + Math.min(t, 1) * 0.7 * flick : 0.001);

    if (boosting !== this.wasBoosting) {
      this.flameOuterMaterial.color.copy(boosting ? this.boostColor : this.normalColor);
      this.engineGlow.material.color.copy(boosting ? this.boostColor : this.normalColor);
      this.wasBoosting = boosting;
    }

    this.beacon.material.opacity = Math.sin(elapsed * 5) > 0.55 ? 1 : 0.12;

    // Exhaust particles from the nozzle, in world space.
    this.object.updateMatrixWorld();
    this.nozzle.getWorldPosition(this._nozzlePos);
    const rate = visible ? 30 + Math.min(t, 1) * (boosting ? 150 : 120) : 0;
    forward.negate();
    this.exhaust.emit(dt, rate, this._nozzlePos, forward, velocity, boosting);
    forward.negate();
    this.exhaust.update(dt);
  }

  dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.exhaust.dispose();
  }
}
