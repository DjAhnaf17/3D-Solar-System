import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DEFAULT_CAMERA_POSITION, DEFAULT_CAMERA_TARGET } from '../config.js';
import { clamp, damp, easeInOutCubic } from '../utils/math.js';

const UP = new THREE.Vector3(0, 1, 0);
const CHASE_ZOOMS = [1, 1.8, 3];

/**
 * Owns all camera behaviour:
 *  - explore: OrbitControls with smooth fly-to transitions, then following the focused planet
 *  - chase:   third-person camera behind the rocket, with lagging offset, speed FOV & shake
 *  - cockpit: first-person view from the rocket's nose cone
 */
export class CameraRig {
  constructor(camera, domElement) {
    this.camera = camera;
    this.baseFov = camera.fov;

    this.controls = new OrbitControls(camera, domElement);
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.07,
      minDistance: 2,
      maxDistance: 900,
      rotateSpeed: 0.7,
      zoomSpeed: 1.1,
      panSpeed: 0.9,
      screenSpacePanning: true,
    });
    this.controls.target.set(...DEFAULT_CAMERA_TARGET);
    this.controls.update();

    this.mode = 'explore';
    this.cockpit = false;
    this.shake = 0;
    this.follow = null;
    this.lastFollow = new THREE.Vector3();
    this.transition = null;
    this.focusOffset = new THREE.Vector3();
    this.fromPos = new THREE.Vector3();
    this.fromTarget = new THREE.Vector3();
    this.toPos = new THREE.Vector3();
    this.toTarget = new THREE.Vector3();
    this.defaultPos = new THREE.Vector3(...DEFAULT_CAMERA_POSITION);
    this.defaultTarget = new THREE.Vector3(...DEFAULT_CAMERA_TARGET);

    this.chaseOffset = new THREE.Vector3();
    this.lookOffset = new THREE.Vector3();
    this.desired = new THREE.Vector3();
    this.zoomIndex = 0;
    this.userZoom = 1;
    this.chaseZoom = 1;
    this._tmp = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
  }

  setMode(mode, rocketObject) {
    this.mode = mode;
    this.transition = null;
    this.follow = null;
    if (mode === 'chase') {
      this.controls.enabled = false;
      this.chaseOffset.subVectors(this.camera.position, rocketObject.position);
      this.lookOffset.subVectors(this.controls.target, rocketObject.position);
    } else {
      this.cockpit = false;
      this.controls.enabled = true;
      this.controls.target.copy(rocketObject.position);
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
    }
  }

  toggleCockpit() {
    this.cockpit = !this.cockpit;
    return this.cockpit;
  }

  addShake(amount) {
    this.shake = Math.min(1, this.shake + amount);
  }

  /** Fly the camera to a body, then keep following it as it orbits. */
  focus(body) {
    if (this.mode !== 'explore') return;
    const pos = body.group.position;
    let dist;
    if (body.id === 'sun') {
      dist = 48;
      this._tmp.subVectors(this.camera.position, this.controls.target);
      if (this._tmp.lengthSq() < 1e-6) this._tmp.set(0, 0.4, 1);
      this._tmp.normalize();
    } else {
      dist = body.radius * 4.2 + 5;
      this._tmp.copy(pos).negate().normalize().applyAxisAngle(UP, 0.6);
      this._tmp.y += 0.45;
      this._tmp.normalize();
    }
    this.focusOffset.copy(this._tmp).multiplyScalar(dist);
    this.startTransition(body);
  }

  focusComparison() {
    if (this.mode !== 'explore') return;
    this.fromPos.copy(this.camera.position);
    this.fromTarget.copy(this.controls.target);
    this.toTarget.set(42, 0, 0);
    this.toPos.set(42, 22, 130);
    this.transition = { body: null, custom: true, t: 0, duration: 1.2 };
    this.follow = null;
    this.controls.enabled = false;
  }

  reset() {
    if (this.mode !== 'explore') return;
    this.startTransition(null);
  }

  stopFollow() {
    if (!this.transition) this.follow = null;
  }

  startTransition(body) {
    this.fromPos.copy(this.camera.position);
    this.fromTarget.copy(this.controls.target);
    const distance = this.fromPos.distanceTo(body ? body.group.position : this.defaultPos);
    this.transition = { body, t: 0, duration: clamp(0.9 + distance / 160, 1.1, 2.2) };
    this.follow = body;
    this.controls.enabled = false;
  }

  zoomChase(deltaY) {
    this.userZoom = clamp(this.userZoom * (deltaY > 0 ? 1.1 : 1 / 1.1), 0.6, 3.5);
  }

  cycleChaseZoom() {
    this.zoomIndex = (this.zoomIndex + 1) % CHASE_ZOOMS.length;
    this.userZoom = CHASE_ZOOMS[this.zoomIndex];
  }

  update(dt, controller) {
    if (this.mode === 'chase') this.updateChase(dt, controller);
    else this.updateExplore(dt);
  }

  updateExplore(dt) {
    const tr = this.transition;
    if (tr) {
      tr.t = Math.min(1, tr.t + dt / tr.duration);
      const e = easeInOutCubic(tr.t);
      if (tr.body) {
        this.toTarget.copy(tr.body.group.position);
        this.toPos.copy(this.toTarget).add(this.focusOffset);
      } else if (!tr.custom) {
        this.toTarget.copy(this.defaultTarget);
        this.toPos.copy(this.defaultPos);
      }
      this.camera.position.lerpVectors(this.fromPos, this.toPos, e);
      this.camera.position.y += Math.sin(e * Math.PI) * this.fromPos.distanceTo(this.toPos) * 0.16;
      this.controls.target.lerpVectors(this.fromTarget, this.toTarget, e);
      this.camera.lookAt(this.controls.target);
      if (tr.t >= 1) {
        this.transition = null;
        this.controls.enabled = true;
        if (tr.body) this.lastFollow.copy(tr.body.group.position);
      }
      return;
    }

    if (this.follow) {
      const p = this.follow.group.position;
      this._tmp.subVectors(p, this.lastFollow);
      this.camera.position.add(this._tmp);
      this.controls.target.add(this._tmp);
      this.lastFollow.copy(p);
    }
    this.controls.update();
  }

  updateChase(dt, controller) {
    const obj = controller.object;
    const fwd = controller.forward(this._fwd);

    if (this.cockpit) {
      // First-person cockpit camera mounted just ahead of the rocket nose.
      this.desired.set(0, 0.35, 1.35).applyQuaternion(obj.quaternion);
      this.camera.position.copy(obj.position).add(this.desired);
      this._tmp.copy(this.camera.position).addScaledVector(fwd, 20);
      this.camera.lookAt(this._tmp);
    } else {
      const orbiting = controller.mode === 'orbit';
      const orbitZoom = orbiting ? 1.4 + controller.orbitBody.radius * 0.12 : 1;
      this.chaseZoom = damp(this.chaseZoom, this.userZoom * orbitZoom, 3, dt);

      this.desired.set(0, 1.6, -6).multiplyScalar(this.chaseZoom).applyQuaternion(obj.quaternion);
      this.chaseOffset.lerp(this.desired, 1 - Math.exp(-4 * dt));
      this.camera.position.copy(obj.position).add(this.chaseOffset);

      this.desired.copy(fwd).multiplyScalar(4 * this.chaseZoom);
      this.desired.y += 0.5;
      this.lookOffset.lerp(this.desired, 1 - Math.exp(-6 * dt));
      this._tmp.copy(obj.position).add(this.lookOffset);
      this.camera.lookAt(this._tmp);
    }

    // Subtle camera shake during boost or collision
    const boostShake = controller.boosting ? 0.08 : 0;
    const totalShake = Math.max(this.shake, boostShake);
    if (totalShake > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * totalShake * 0.45;
      this.camera.position.y += (Math.random() - 0.5) * totalShake * 0.45;
      this.shake = damp(this.shake, 0, 7, dt);
    }

    const speedFactor = clamp((controller.speed - 30) / 65, 0, 1);
    const fov = damp(this.camera.fov, this.baseFov + (this.cockpit ? 10 : 4) + speedFactor * 18, 3, dt);
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  dispose() {
    this.controls.dispose();
  }
}
