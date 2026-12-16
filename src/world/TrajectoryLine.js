import * as THREE from 'three';

const STEPS = 28;
const STEP_DT = 0.14;

/**
 * Predicts the rocket's path over the next ~4 seconds in manual flight,
 * accounting for velocity and nearby gravitational pull.
 */
export class TrajectoryLine {
  constructor() {
    this.positions = new Float32Array(STEPS * 3);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));

    this.material = new THREE.LineBasicMaterial({
      color: 0x59d0ff,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });

    this.line = new THREE.Line(this.geometry, this.material);
    this.line.frustumCulled = false;
    this.line.visible = false;
    this.line.name = 'TrajectoryPredictor';

    this._pos = new THREE.Vector3();
    this._vel = new THREE.Vector3();
    this._diff = new THREE.Vector3();
  }

  update(controller, visible) {
    if (!visible || controller.mode !== 'manual' || controller.speed < 2) {
      this.line.visible = false;
      return;
    }

    this.line.visible = true;
    this._pos.copy(controller.object.position);
    this._vel.copy(controller.velocity);

    for (let i = 0; i < STEPS; i++) {
      this.positions[i * 3] = this._pos.x;
      this.positions[i * 3 + 1] = this._pos.y;
      this.positions[i * 3 + 2] = this._pos.z;

      // Integrate simplified gravity
      for (let b = 0; b < controller.bodies.length; b++) {
        const body = controller.bodies[b];
        this._diff.subVectors(body.group.position, this._pos);
        const distSq = this._diff.lengthSq();
        const maxRange = body.id === 'sun' ? 90 : body.radius * 10 + 16;
        if (distSq > 1 && distSq < maxRange * maxRange) {
          const mass = body.id === 'sun' ? 420 : body.radius * 18;
          const pull = Math.min(mass / distSq, 14);
          this._diff.normalize().multiplyScalar(pull * STEP_DT);
          this._vel.add(this._diff);
        }
      }

      this._pos.addScaledVector(this._vel, STEP_DT);
    }
    this.geometry.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
