import * as THREE from 'three';
import { SUN_RADIUS, SYSTEM_BOUNDARY } from '../config.js';
import { clamp, damp, dampAngle, easeInOutCubic, wrapAngle } from '../utils/math.js';

const KEYS = {
  thrust: ['KeyW'],
  reverse: ['KeyS'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  boost: ['ShiftLeft', 'ShiftRight'],
  brake: ['Space'],
};

const MAX_SPEED = 42;
const MAX_BOOST_SPEED = 98;
const ORBIT_LINEAR_SPEED = 6;

/**
 * Flight model for the rocket with gravity wells, solar-recharging fuel,
 * autopilot, and parking orbits.
 */
export class RocketController {
  constructor(rocket, bodies, input, callbacks = {}) {
    this.rocket = rocket;
    this.object = rocket.object;
    this.bodies = bodies;
    this.input = input;
    this.cb = callbacks;

    this.controlsEnabled = false;
    this.mode = 'manual';
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.bank = 0;
    this.throttle = 0;
    this.boosting = false;
    this.speed = 0;
    this.fuel = 100;
    this.solarChargeRate = 0;

    this.target = null; // selected body (target indicator)
    this.destination = null; // autopilot destination
    this.orbitBody = null;
    this.orbitAngle = 0;
    this.orbitRadius = 0;
    this.orbitBlend = 1;
    this.orbitEntry = new THREE.Vector3();

    this.nearest = null;
    this.nearestDistance = Infinity;
    this.canOrbit = false;
    this.warning = null;
    this.visited = new Set();
    this.missions = new Set();
    this.bumpCooldown = 0;

    this._fwd = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
    this._aim = new THREE.Vector3();
  }

  get position() {
    return this.object.position;
  }

  key(name) {
    return this.controlsEnabled && this.input.isDown(KEYS[name]);
  }

  forward(target = this._fwd) {
    const cp = Math.cos(this.pitch);
    return target.set(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp);
  }

  orbitRadiusFor(body) {
    return body.id === 'sun' ? body.radius * 1.9 : body.radius * 2.2 + 2.2;
  }

  discoverRangeFor(body) {
    return body.id === 'sun' ? body.radius * 1.5 + 8 : body.radius * 2.5 + 7;
  }

  // ------------------------------------------------------------ commands

  respawn(body) {
    this.velocity.set(0, 0, 0);
    this.pitch = 0;
    this.fuel = 100;
    this.destination = null;
    this.object.position.copy(body.group.position);
    this.enterOrbit(body, { silent: true, instant: true });
  }

  enterOrbit(body, { silent = false, instant = false } = {}) {
    const center = body.group.position;
    this.mode = 'orbit';
    this.orbitBody = body;
    this.destination = null;
    this.orbitRadius = this.orbitRadiusFor(body);
    this.orbitEntry.subVectors(this.object.position, center);
    this.orbitAngle = Math.atan2(this.orbitEntry.z, this.orbitEntry.x);
    this.orbitBlend = instant ? 1 : 0;
    this.velocity.set(0, 0, 0);
    if (!silent) {
      this.cb.onOrbit?.(body);
      if (body.id === 'jupiter' || body.id === 'saturn') {
        this.completeMission('gas-giant', 'Mission Complete: Orbit a Gas Giant');
      }
    }
  }

  leaveOrbit() {
    if (this.mode !== 'orbit') return;
    this.mode = 'manual';
    this.orbitBody = null;
    this.velocity.copy(this.forward()).multiplyScalar(14);
    this.completeMission('break-orbit', 'Mission Complete: Break Earth Orbit');
  }

  toggleOrbit() {
    if (this.mode === 'orbit') {
      this.leaveOrbit();
    } else if (this.canOrbit && this.nearest) {
      this.enterOrbit(this.nearest);
    } else {
      this.cb.onMessage?.('Fly closer to a planet to enter its orbit.');
    }
  }

  engageAutopilot(body) {
    if (!body) return;
    if (this.mode === 'orbit' && this.orbitBody === body) {
      this.cb.onMessage?.(`Already orbiting ${body.data.name}.`);
      return;
    }
    if (this.mode === 'orbit') this.leaveOrbit();
    this.mode = 'autopilot';
    this.destination = body;
    this.cb.onAutopilot?.(body);
  }

  cancelAutopilot(notify = true) {
    if (this.mode !== 'autopilot') return;
    this.mode = 'manual';
    this.destination = null;
    if (notify) this.cb.onAutopilotCancel?.();
  }

  setTarget(body) {
    this.target = body;
  }

  completeMission(id, label) {
    if (this.missions.has(id)) return;
    this.missions.add(id);
    this.cb.onMission?.(id, label);
  }

  // ------------------------------------------------------------ simulation

  update(dt) {
    this.bumpCooldown -= dt;
    this.warning = null;

    if (this.mode === 'orbit' && (this.key('thrust') || this.key('reverse'))) this.leaveOrbit();
    if (
      this.mode === 'autopilot' &&
      (this.key('left') || this.key('right') || this.key('up') || this.key('down') || this.key('reverse') || this.key('brake'))
    ) {
      this.cancelAutopilot();
    }

    if (this.mode === 'orbit') this.updateOrbit(dt);
    else if (this.mode === 'autopilot') this.updateAutopilot(dt);
    else this.updateManual(dt);

    if (this.mode !== 'orbit') {
      if (this.mode === 'manual') this.applyGravity(dt);
      this.object.position.addScaledVector(this.velocity, dt);
      this.resolveCollisions();
      this.enforceBoundary();
      this.speed = this.velocity.length();
    } else {
      this.speed = ORBIT_LINEAR_SPEED;
    }

    this.updateFuel(dt);

    this.yaw = wrapAngle(this.yaw);
    this.object.rotation.set(this.pitch, this.yaw, 0);
    this.updateProximity();
  }

  applyGravity(dt) {
    const pos = this.object.position;
    for (let i = 0; i < this.bodies.length; i++) {
      const body = this.bodies[i];
      this._tmp.subVectors(body.group.position, pos);
      const distSq = this._tmp.lengthSq();
      const maxRange = body.id === 'sun' ? 90 : body.radius * 10 + 16;
      if (distSq > 1 && distSq < maxRange * maxRange) {
        const mass = body.id === 'sun' ? 420 : body.radius * 18;
        const pull = Math.min(mass / distSq, 14);
        this._tmp.normalize().multiplyScalar(pull * dt);
        this.velocity.add(this._tmp);
      }
    }
  }

  updateFuel(dt) {
    const sunDist = Math.max(this.object.position.length(), 14);
    const solarFlux = clamp(55 / sunDist, 0.25, 3.2);

    if (this.mode === 'manual' && (this.key('thrust') || this.key('reverse'))) {
      const drain = this.boosting ? 9.5 : 3.2;
      this.fuel = Math.max(0, this.fuel - drain * dt);
      this.solarChargeRate = 0;
    } else {
      const recharge = (this.mode === 'orbit' ? 7.5 : 2.2) * solarFlux;
      this.solarChargeRate = this.fuel < 99.9 ? recharge : 0;
      this.fuel = Math.min(100, this.fuel + recharge * dt);
    }

    if (this.fuel < 15 && this.mode === 'manual' && !this.warning) {
      this.warning = 'fuel';
    }
  }

  updateManual(dt) {
    const turn = (this.key('left') ? 1 : 0) - (this.key('right') ? 1 : 0);
    const pitchIn = (this.key('up') ? 1 : 0) - (this.key('down') ? 1 : 0);

    this.yawVel = damp(this.yawVel, turn * 1.9, 10, dt);
    this.yaw += this.yawVel * dt;
    this.pitchVel = damp(this.pitchVel, pitchIn * 1.5, 10, dt);
    this.pitch = clamp(this.pitch - this.pitchVel * dt, -1.3, 1.3);
    if (pitchIn === 0) this.pitch = damp(this.pitch, 0, 0.35, dt);

    const thrustIn = this.key('thrust') ? 1 : this.key('reverse') ? -0.6 : 0;
    const hasFuel = this.fuel > 0.5;
    this.boosting = thrustIn > 0 && this.key('boost') && hasFuel;
    const powerScale = hasFuel ? 1 : 0.38; // emergency solar ion trickle
    const accel = (this.boosting ? 78 : 31) * powerScale;
    const fwd = this.forward();
    this.velocity.addScaledVector(fwd, thrustIn * accel * dt);

    // "Grip": velocity bends towards the heading, so steering is forgiving.
    const speed = this.velocity.length();
    if (speed > 0.01) {
      const sign = this.velocity.dot(fwd) >= 0 ? 1 : -1;
      this._tmp.copy(fwd).multiplyScalar(speed * sign);
      this.velocity.lerp(this._tmp, 1 - Math.exp(-2.0 * dt));
    }

    const drag = this.key('brake') ? 3.5 : thrustIn === 0 ? 0.35 : 0.14;
    this.velocity.multiplyScalar(Math.exp(-drag * dt));

    const max = this.boosting ? MAX_BOOST_SPEED : MAX_SPEED;
    const len = this.velocity.length();
    if (len > max) this.velocity.setLength(damp(len, max, 2.5, dt));

    this.throttle = damp(this.throttle, Math.abs(thrustIn) * powerScale * (this.boosting ? 1.6 : 1), 8, dt);
    this.bank = damp(this.bank, -turn * 0.55, 5, dt);
  }

  updateAutopilot(dt) {
    const body = this.destination;
    const center = body.group.position;
    const pos = this.object.position;

    // Sun avoidance: if the straight path crosses the Sun, aim for a point beside it.
    this._aim.copy(center);
    if (body.id !== 'sun') {
      const d = this._tmp.subVectors(center, pos);
      const lenSq = d.lengthSq();
      const t = lenSq > 0 ? clamp(-pos.dot(d) / lenSq, 0, 1) : 0;
      const closest = this._tmp2.copy(pos).addScaledVector(d, t);
      if (t > 0 && t < 1 && closest.length() < SUN_RADIUS * 1.8) {
        if (closest.lengthSq() < 1e-4) closest.set(0, 1, 0);
        this._aim.copy(closest).setLength(SUN_RADIUS * 2.6);
      }
    }

    const dir = this._tmp.subVectors(this._aim, pos);
    const dist = Math.max(dir.length(), 1e-4);
    const desiredYaw = Math.atan2(dir.x, dir.z);
    const desiredPitch = clamp(-Math.asin(clamp(dir.y / dist, -1, 1)), -1.2, 1.2);
    const prevYaw = this.yaw;
    this.yaw = dampAngle(this.yaw, desiredYaw, 2.8, dt);
    this.pitch = damp(this.pitch, desiredPitch, 2.8, dt);

    const fwd = this.forward();
    dir.divideScalar(dist);
    const align = Math.max(0, fwd.dot(dir));
    const arrive = pos.distanceTo(center) - this.orbitRadiusFor(body);
    const desiredSpeed = Math.max(3, clamp(arrive * 1.1, 8, MAX_BOOST_SPEED) * align * align);

    this._tmp2.copy(fwd).multiplyScalar(desiredSpeed);
    this.velocity.lerp(this._tmp2, 1 - Math.exp(-1.8 * dt));

    this.boosting = desiredSpeed > 50;
    this.throttle = damp(this.throttle, clamp(desiredSpeed / 55, 0.2, 1.6), 6, dt);
    const yawRate = dt > 0 ? wrapAngle(this.yaw - prevYaw) / dt : 0;
    this.bank = damp(this.bank, clamp(-yawRate * 0.4, -0.6, 0.6), 5, dt);

    if (arrive < 1.2) {
      this.enterOrbit(body);
      this.cb.onArrive?.(body);
    }
  }

  updateOrbit(dt) {
    const body = this.orbitBody;
    const center = body.group.position;
    const R = this.orbitRadius;

    this.orbitAngle += (ORBIT_LINEAR_SPEED / R) * dt;
    const a = this.orbitAngle;
    this._tmp.set(Math.cos(a) * R, R * 0.12, Math.sin(a) * R);

    if (this.orbitBlend < 1) {
      this.orbitBlend = Math.min(1, this.orbitBlend + dt / 1.4);
      this._tmp.lerpVectors(this.orbitEntry, this._tmp, easeInOutCubic(this.orbitBlend));
    }
    this.object.position.copy(center).add(this._tmp);

    this.yaw = dampAngle(this.yaw, Math.atan2(-Math.sin(a), Math.cos(a)), 6, dt);
    this.pitch = damp(this.pitch, 0, 4, dt);
    this.velocity.set(0, 0, 0);
    this.boosting = false;
    this.throttle = damp(this.throttle, 0.25, 4, dt);
    this.bank = damp(this.bank, -0.3, 3, dt);
  }

  resolveCollisions() {
    const pos = this.object.position;
    for (const body of this.bodies) {
      const d = this._tmp.subVectors(pos, body.group.position);
      const len = d.length();
      const min = body.radius + (body.id === 'sun' ? 1.5 : 0.7);
      if (len >= min) continue;
      if (len < 1e-6) d.set(0, 1, 0);
      else d.divideScalar(len);
      pos.copy(body.group.position).addScaledVector(d, min);
      const vn = this.velocity.dot(d);
      if (vn < 0) this.velocity.addScaledVector(d, -vn * 1.4);
      if (this.bumpCooldown <= 0) {
        this.bumpCooldown = 1.5;
        this.cb.onBump?.(body);
      }
    }
  }

  enforceBoundary() {
    const pos = this.object.position;
    const len = pos.length();
    if (len <= SYSTEM_BOUNDARY) return;
    const n = this._tmp.copy(pos).divideScalar(len);
    const vn = this.velocity.dot(n);
    if (vn > 0) this.velocity.addScaledVector(n, -vn * 1.5);
    pos.setLength(SYSTEM_BOUNDARY);
    this.warning = 'edge';
  }

  updateProximity() {
    const pos = this.object.position;
    let nearest = null;
    let best = Infinity;
    for (const body of this.bodies) {
      const s = pos.distanceTo(body.group.position) - body.radius;
      if (s < best) {
        best = s;
        nearest = body;
      }
    }
    this.nearest = nearest;
    this.nearestDistance = best;

    const inRange = nearest && best < this.discoverRangeFor(nearest);
    this.canOrbit = inRange && this.mode !== 'orbit';

    if (nearest?.id === 'sun' && best < 9 && !this.warning) this.warning = 'heat';

    if (inRange && this.controlsEnabled && !this.visited.has(nearest.id)) {
      this.visited.add(nearest.id);
      if (nearest.id === 'halley') {
        this.completeMission('comet-flyby', "Mission Complete: Halley's Comet Flyby");
      }
      this.cb.onDiscover?.(nearest);
    }
  }
}
