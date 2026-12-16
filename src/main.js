import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import './styles.css';

import { MAX_PIXEL_RATIO } from './config.js';
import { PLANETS, SUN_DATA } from './data/planets.js';
import { createCamera, createComposer, createLabelRenderer, createRenderer } from './core/renderer.js';
import { CameraRig } from './core/CameraRig.js';
import { Input } from './core/Input.js';
import { AudioEngine } from './core/AudioEngine.js';
import { generateTextures } from './world/textures.js';
import { createStarfield } from './world/Starfield.js';
import { disposeShared } from './world/bodyFactory.js';
import { Sun } from './world/Sun.js';
import { Planet } from './world/Planet.js';
import { AsteroidBelt } from './world/AsteroidBelt.js';
import { Comet } from './world/Comet.js';
import { TrajectoryLine } from './world/TrajectoryLine.js';
import { Rocket } from './world/Rocket.js';
import { RocketController } from './rocket/RocketController.js';
import { UI } from './ui/UI.js';

const STORAGE_KEY = 'interactive-solar-system:visited';
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

class SolarSystemApp {
  constructor(container) {
    this.container = container;
    this.clock = new THREE.Clock(false);
    this.elapsed = 0;
    this.simDateMs = Date.now();
    this.paused = false;
    this.timeScale = 1;
    this.mode = 'explore';
    this.compareMode = false;
    this.selected = null;
    this.hasLaunched = false;
    this.rafId = 0;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDown = { x: 0, y: 0 };
    this.hoverPending = null;

    this.loop = this.loop.bind(this);
  }

  async init() {
    const { container } = this;
    this.ui = new UI();
    this.audio = new AudioEngine();

    this.renderer = createRenderer(container);
    this.labelRenderer = createLabelRenderer(container);
    this.camera = createCamera(container.clientWidth / container.clientHeight);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02030a);

    const { composer } = createComposer(
      this.renderer,
      this.scene,
      this.camera,
      container.clientWidth,
      container.clientHeight,
    );
    this.composer = composer;

    this.textures = await generateTextures(PLANETS, (p, label) => this.ui.setLoading(p, label));

    this.buildWorld();
    this.buildRocket();
    this.alignToDate(new Date());

    this.rig = new CameraRig(this.camera, this.renderer.domElement);

    this.ui.buildMenu(this.bodies);
    this.ui.bind(this.createUiHandlers());
    this.ui.setVisited(this.controller.visited, this.bodies.length);
    this.ui.setMode('explore');
    this.ui.setDate(new Date(this.simDateMs));
    this.bindEvents();

    this.ui.hideLoading();
    this.clock.start();
    this.loop();
    this.applyUrlParams();
  }

  /** Shareable deep links: ?select=saturn  ·  ?mode=rocket  ·  ?fly=jupiter */
  applyUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const select = this.bodyById.get(params.get('select'));
    const fly = this.bodyById.get(params.get('fly'));
    if (params.get('mode') === 'rocket' || fly) this.setMode('rocket');
    if (select || fly) this.select(fly || select);
    if (fly) this.controller.engageAutopilot(fly);
  }

  // ------------------------------------------------------------ scene construction

  buildWorld() {
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.16));

    this.stars = createStarfield(this.textures.star);
    this.scene.add(this.stars);

    this.sun = new Sun(this.textures);
    this.scene.add(this.sun.group);

    this.planets = PLANETS.map((data) => new Planet(data, this.textures));
    this.orbitGroup = new THREE.Group();
    this.orbitGroup.name = 'OrbitPaths';
    for (const planet of this.planets) {
      this.scene.add(planet.group);
      this.orbitGroup.add(planet.orbit);
    }

    this.asteroidBelt = new AsteroidBelt({ count: 1100, innerRadius: 50, outerRadius: 57, height: 3.4 });
    this.scene.add(this.asteroidBelt.group);

    this.comet = new Comet(this.textures.glow);
    this.scene.add(this.comet.group);
    this.orbitGroup.add(this.comet.orbit);

    this.scene.add(this.orbitGroup);

    this.bodies = [this.sun, ...this.planets, this.comet];
    this.bodyById = new Map(this.bodies.map((b) => [b.id, b]));
    this.pickables = this.bodies.map((b) => b.picker);
  }

  buildRocket() {
    this.rocket = new Rocket(this.textures);
    this.trajectory = new TrajectoryLine();
    this.scene.add(this.rocket.object, this.rocket.exhaust.points, this.trajectory.line);

    const tag = document.createElement('div');
    tag.className = 'planet-label rocket-label';
    tag.dataset.id = 'rocket';
    tag.textContent = 'Board Spacecraft';
    this.rocketLabel = new CSS2DObject(tag);
    this.rocketLabel.position.set(0, -0.8, 0);
    this.rocketLabel.center.set(0.5, 0);
    this.rocket.object.add(this.rocketLabel);

    this.input = new Input();
    this.input.onAction = (code) => {
      this.audio.unlock();
      this.handleAction(code);
    };

    this.controller = new RocketController(this.rocket, this.bodies, this.input, {
      onDiscover: (body) => this.onDiscover(body),
      onOrbit: (body) => {
        this.audio.playOrbitLock();
        this.ui.toast(`Entered orbit around ${body.data.name}`, 'accent');
        if (this.mode === 'rocket') this.select(body);
      },
      onBump: (body) => {
        this.audio.playBump();
        this.rig.addShake(0.8);
        this.ui.toast(
          body.id === 'sun' ? 'Thermal shields overloaded near the Sun.' : `Hull impact on ${body.data.name}.`,
          'warn',
        );
      },
      onAutopilot: (body) => this.ui.toast(`Autopilot engaged → ${body.data.name}`, 'accent'),
      onAutopilotCancel: () => this.ui.toast('Autopilot disengaged. Manual control.'),
      onMission: (id, label) => {
        this.audio.playDiscover();
        this.ui.markMission(id);
        this.ui.toast(label, 'gold', 4500);
      },
      onMessage: (text) => this.ui.toast(text),
    });
    this.controller.visited = this.loadVisited();
    this.controller.respawn(this.bodyById.get('earth'));
  }

  alignToDate(date) {
    this.simDateMs = date.getTime();
    const daysSinceJ2000 = (this.simDateMs - J2000_MS) / 86400000;
    for (const planet of this.planets) planet.setAngleFromDate(daysSinceJ2000);
    this.ui.setDate(date);
  }

  setComparisonMode(on) {
    if (this.compareMode === on) return;
    this.compareMode = on;
    this.ui.setCompare(on);

    if (on && this.mode === 'rocket') this.setMode('explore');
    this.orbitGroup.visible = !on && this.ui.el.btnOrbits.classList.contains('active');
    this.asteroidBelt.group.visible = !on && this.ui.el.btnAsteroids.classList.contains('active');
    this.comet.group.visible = !on;
    this.rocket.object.visible = !on;
    this.rocketLabel.visible = !on && this.mode !== 'rocket';

    if (on) {
      // Scale planets by true diameter relative to Jupiter = 7.5 scene units
      const jupiterKm = 139820;
      let cursorX = 16;
      for (const planet of this.planets) {
        const scaledR = Math.max(0.28, (planet.data.realDiameterKm / jupiterKm) * 7.5);
        cursorX += scaledR + 3.2;
        planet.setComparisonMode(true, cursorX, scaledR);
        cursorX += scaledR;
      }
      this.rig.focusComparison();
      this.ui.toast('True relative diameter scale (Sun at left, Pluto at right)', 'accent', 4200);
    } else {
      for (const planet of this.planets) planet.setComparisonMode(false);
      this.rig.reset();
    }
  }

  // ------------------------------------------------------------ interaction

  createUiHandlers() {
    return {
      onSelect: (id) => {
        this.audio.playClick();
        this.select(this.bodyById.get(id));
      },
      onMode: (mode) => {
        this.audio.playClick();
        this.setMode(mode);
      },
      onTogglePause: () => {
        this.audio.playClick();
        this.togglePause();
      },
      onSpeed: (v) => {
        this.timeScale = v;
        this.ui.setSpeed(v);
      },
      onReset: () => {
        this.audio.playClick();
        this.resetView();
      },
      onToggleLabels: (on) => {
        this.audio.playClick();
        this.labelRenderer.domElement.style.display = on ? '' : 'none';
      },
      onToggleOrbits: (on) => {
        this.audio.playClick();
        if (!this.compareMode) this.orbitGroup.visible = on;
      },
      onToggleAsteroids: (on) => {
        this.audio.playClick();
        if (!this.compareMode) this.asteroidBelt.group.visible = on;
      },
      onToggleCompare: (on) => {
        this.audio.playClick();
        this.setComparisonMode(on);
      },
      onJumpToday: () => {
        this.audio.playClick();
        if (this.compareMode) this.setComparisonMode(false);
        this.alignToDate(new Date());
        this.ui.toast('Aligned planets to today’s real heliocentric longitudes', 'accent');
      },
      onToggleAudio: () => {
        this.audio.unlock();
        const muted = !this.audio.muted;
        this.audio.setMuted(muted);
        this.ui.setMuted(muted);
      },
      onToggleCockpit: () => {
        if (this.mode !== 'rocket') return;
        this.audio.playClick();
        const cockpit = this.rig.toggleCockpit();
        this.rocket.object.visible = !cockpit;
        this.ui.setCockpit(cockpit);
      },
      onFocus: () => {
        if (!this.selected) return;
        this.audio.playClick();
        if (this.mode === 'rocket') this.setMode('explore');
        this.rig.focus(this.selected);
      },
      onFly: () => {
        if (!this.selected) return;
        this.audio.playClick();
        if (this.compareMode) this.setComparisonMode(false);
        if (this.mode !== 'rocket') this.setMode('rocket');
        this.controller.engageAutopilot(this.selected);
      },
      onCloseInfo: () => this.deselect(),
      onVirtualKey: (code, down) => this.input.setVirtual(code, down),
      onOrbitAction: () => this.controller.toggleOrbit(),
      onAutopilotAction: () => this.autopilotToSelected(),
    };
  }

  bindEvents() {
    const canvas = this.renderer.domElement;

    this._onResize = () => this.onResize();
    this._onPointerDown = (e) => {
      this.audio.unlock();
      this.pointerDown.x = e.clientX;
      this.pointerDown.y = e.clientY;
    };
    this._onPointerUp = (e) => {
      if (e.button !== 0) return;
      if (Math.hypot(e.clientX - this.pointerDown.x, e.clientY - this.pointerDown.y) > 6) return;
      const body = this.pick(e.clientX, e.clientY);
      if (body) this.select(body);
    };
    this._onPointerMove = (e) => {
      if (e.pointerType === 'mouse') this.hoverPending = { x: e.clientX, y: e.clientY };
    };
    this._onWheel = (e) => {
      if (this.mode === 'rocket') this.rig.zoomChase(e.deltaY);
    };
    this._onLabelClick = (e) => {
      this.audio.unlock();
      const el = e.target.closest('[data-id]');
      if (!el) return;
      if (el.dataset.id === 'rocket') this.setMode('rocket');
      else this.select(this.bodyById.get(el.dataset.id));
    };

    window.addEventListener('resize', this._onResize);
    canvas.addEventListener('pointerdown', this._onPointerDown);
    canvas.addEventListener('pointerup', this._onPointerUp);
    canvas.addEventListener('pointermove', this._onPointerMove);
    canvas.addEventListener('wheel', this._onWheel, { passive: true });
    this.labelRenderer.domElement.addEventListener('click', this._onLabelClick);
  }

  handleAction(code) {
    switch (code) {
      case 'KeyR':
        this.setMode(this.mode === 'rocket' ? 'explore' : 'rocket');
        return;
      case 'Escape':
        if (this.mode === 'rocket') this.setMode('explore');
        else this.deselect();
        return;
      case 'KeyP':
        this.togglePause();
        return;
      case 'KeyH':
        this.ui.toggleHelp();
        return;
      default:
        break;
    }

    if (code.startsWith('Digit')) {
      const body = this.bodies[Number(code.slice(5))];
      if (body) this.select(body);
      return;
    }

    if (this.mode !== 'rocket') return;
    if (code === 'KeyL') this.controller.toggleOrbit();
    else if (code === 'KeyT') this.autopilotToSelected();
    else if (code === 'KeyC') this.rig.cycleChaseZoom();
    else if (code === 'KeyV') {
      const cockpit = this.rig.toggleCockpit();
      this.rocket.object.visible = !cockpit;
      this.ui.setCockpit(cockpit);
    }
  }

  autopilotToSelected() {
    if (this.selected) this.controller.engageAutopilot(this.selected);
    else this.ui.toast('Select a destination first (click a body or press 1–9).');
  }

  pick(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.pickables, false)[0];
    return hit ? this.bodyById.get(hit.object.userData.bodyId) : null;
  }

  select(body) {
    if (!body) return;
    if (this.selected && this.selected !== body) this.selected.setSelected(false);
    this.selected = body;
    body.setSelected(true);
    this.ui.showInfo(body, this.controller.visited.has(body.id));
    this.ui.setActive(body.id);
    this.controller.setTarget(body);
    if (this.mode === 'explore') this.rig.focus(body);
  }

  deselect() {
    this.selected?.setSelected(false);
    this.selected = null;
    this.controller.setTarget(null);
    this.ui.hideInfo();
    this.ui.setActive(null);
    this.rig.stopFollow();
  }

  setMode(mode) {
    if (mode === this.mode) return;
    if (mode === 'rocket' && this.compareMode) this.setComparisonMode(false);
    this.mode = mode;
    const rocketMode = mode === 'rocket';

    this.input.gameMode = rocketMode;
    this.input.clearVirtual();
    this.controller.controlsEnabled = rocketMode;
    this.rig.setMode(rocketMode ? 'chase' : 'explore', this.rocket.object);
    this.rocket.object.visible = true;
    this.rocketLabel.visible = !rocketMode;
    this.ui.setMode(mode);
    document.activeElement?.blur?.();

    if (rocketMode && !this.hasLaunched) {
      this.hasLaunched = true;
      this.ui.toast('Welcome aboard, Commander. Press W to break orbit.', 'accent', 5000);
      setTimeout(() => this.ui.toast('Tip: select a body and press T for autopilot, or V for cockpit.', 'info', 5000), 1800);
    }
  }

  togglePause() {
    this.paused = !this.paused;
    this.ui.setPaused(this.paused);
  }

  resetView() {
    if (this.mode === 'rocket') {
      this.controller.respawn(this.bodyById.get('earth'));
      this.ui.toast('Spacecraft returned to Earth orbit');
    } else {
      if (this.compareMode) this.setComparisonMode(false);
      else this.rig.reset();
    }
  }

  onDiscover(body) {
    const total = this.bodies.length;
    const count = this.controller.visited.size;
    this.audio.playDiscover();
    this.saveVisited();
    this.ui.setVisited(this.controller.visited, total);
    if (this.selected === body) this.ui.showInfo(body, true);
    this.ui.toast(`Discovered ${body.data.name} (${count}/${total})`, 'success');
    if (count === total) {
      setTimeout(() => this.ui.toast('Grand Tour complete — every body visited.', 'gold', 7000), 900);
    }
  }

  loadVisited() {
    try {
      const ids = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return new Set(ids.filter((id) => this.bodyById.has(id)));
    } catch {
      return new Set();
    }
  }

  saveVisited() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.controller.visited]));
    } catch {
      /* storage unavailable */
    }
  }

  onResize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.composer.setSize(w, h);
    this.labelRenderer.setSize(w, h);
  }

  // ------------------------------------------------------------ main loop

  loop() {
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;
    const simDt = this.paused ? 0 : dt * this.timeScale;

    if (simDt > 0 && !this.compareMode) {
      // Advance simulation date (~11.6 Earth days per sim second at 1x)
      this.simDateMs += simDt * 11.6 * 86400000;
      this.ui.setDate(new Date(this.simDateMs));
    }

    this.sun.update(simDt, this.elapsed);
    for (let i = 0; i < this.planets.length; i++) this.planets[i].update(simDt);
    this.asteroidBelt.update(simDt);
    this.comet.update(simDt);

    this.controller.update(dt);
    this.rocket.update(dt, this.elapsed, {
      throttle: this.controller.throttle,
      boosting: this.controller.boosting,
      bank: this.controller.bank,
      velocity: this.controller.velocity,
      forward: this.controller.forward(),
    });

    this.trajectory.update(this.controller, this.mode === 'rocket' && !this.rig.cockpit);
    this.audio.updateThruster(this.controller.throttle, this.controller.boosting, this.mode === 'rocket');

    this.rig.update(dt, this.controller);
    this.stars.position.copy(this.camera.position);

    if (this.mode === 'rocket') {
      this.ui.updateHud(this.controller);
      this.ui.updateTargetIndicator(this.camera, this.controller, this.container.clientWidth, this.container.clientHeight);
    } else if (this.hoverPending) {
      const { x, y } = this.hoverPending;
      this.hoverPending = null;
      this.renderer.domElement.style.cursor = this.pick(x, y) ? 'pointer' : '';
    }

    this.composer.render();
    this.labelRenderer.render(this.scene, this.camera);
  }

  // ------------------------------------------------------------ cleanup

  dispose() {
    cancelAnimationFrame(this.rafId);
    const canvas = this.renderer.domElement;
    window.removeEventListener('resize', this._onResize);
    canvas.removeEventListener('pointerdown', this._onPointerDown);
    canvas.removeEventListener('pointerup', this._onPointerUp);
    canvas.removeEventListener('pointermove', this._onPointerMove);
    canvas.removeEventListener('wheel', this._onWheel);
    this.labelRenderer.domElement.removeEventListener('click', this._onLabelClick);

    this.audio.dispose();
    this.input.dispose();
    this.rig.dispose();
    this.bodies.forEach((b) => b.dispose());
    this.asteroidBelt.dispose();
    this.trajectory.dispose();
    this.rocket.dispose();
    this.stars.children.forEach((layer) => {
      layer.geometry.dispose();
      layer.material.dispose();
    });
    Object.values(this.textures).forEach((t) => t.dispose());
    disposeShared();

    this.composer.dispose();
    this.renderer.dispose();
    canvas.remove();
    this.labelRenderer.domElement.remove();
  }
}

const app = new SolarSystemApp(document.getElementById('canvas-container'));
app.init().catch((err) => {
  console.error(err);
  const text = document.getElementById('loader-text');
  if (text) text.textContent = 'Failed to start: your browser may not support WebGL.';
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => app.dispose());
}
