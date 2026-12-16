import * as THREE from 'three';
import { AU_IN_UNITS } from '../config.js';

const $ = (id) => document.getElementById(id);

/**
 * All DOM interaction lives here. The 3D app talks to the UI only through these
 * methods, and the UI reports user intent back through the handlers passed to bind().
 * Per-frame HUD writes are cached, so the DOM is touched only when a value changes.
 */
export class UI {
  constructor() {
    this.el = {
      loading: $('loading'),
      loaderFill: $('loader-fill'),
      loaderText: $('loader-text'),
      simDate: $('sim-date'),
      btnToday: $('btn-today'),
      btnCompare: $('btn-compare'),
      btnAudio: $('btn-audio'),
      icoAudioOn: $('ico-audio-on'),
      icoAudioOff: $('ico-audio-off'),
      planetMenu: $('planet-menu'),
      menuCollapse: $('menu-collapse'),
      planetList: $('planet-list'),
      discoverCount: $('discover-count'),
      discoverFill: $('discover-fill'),
      info: $('info-panel'),
      infoName: $('info-name'),
      infoType: $('info-type'),
      infoStats: $('info-stats'),
      infoFact: $('info-fact'),
      infoVisited: $('info-visited'),
      infoClose: $('info-close'),
      btnFocus: $('btn-focus'),
      btnFly: $('btn-fly'),
      modeExplore: $('mode-explore'),
      modeRocket: $('mode-rocket'),
      btnPause: $('btn-pause'),
      speed: $('speed-slider'),
      speedValue: $('speed-value'),
      btnReset: $('btn-reset'),
      btnLabels: $('btn-labels'),
      btnOrbits: $('btn-orbits'),
      btnAsteroids: $('btn-asteroids'),
      btnCockpit: $('btn-cockpit'),
      cockpitReticle: $('cockpit-reticle'),
      instructions: $('instructions'),
      helpToggle: $('help-toggle'),
      helpExplore: $('help-explore'),
      helpRocket: $('help-rocket'),
      hud: $('hud'),
      hudMode: $('hud-mode'),
      hudSpeed: $('hud-speed'),
      hudSpeedBar: $('hud-speed-bar'),
      hudFuel: $('hud-fuel'),
      hudFuelBar: $('hud-fuel-bar'),
      hudNearest: $('hud-nearest'),
      hudVisited: $('hud-visited'),
      hudMissions: $('hud-missions'),
      prompt: $('prompt'),
      warning: $('warning'),
      toasts: $('toasts'),
      indicator: $('target-indicator'),
      touchPad: $('touch-pad'),
    };
    this.el.indicatorLabel = this.el.indicator.querySelector('.ti-label');
    this.el.indicatorArrow = this.el.indicator.querySelector('.ti-arrow');

    this.cache = new Map();
    this.menuItems = new Map();
    this._proj = new THREE.Vector3();

    if (window.matchMedia('(max-width: 820px), (max-height: 640px)').matches) {
      this.el.planetMenu.classList.add('collapsed');
    }
  }

  // ------------------------------------------------------------ helpers

  setText(el, text) {
    if (this.cache.get(el) !== text) {
      this.cache.set(el, text);
      el.textContent = text;
    }
  }

  setVisible(el, visible) {
    const key = `${el.id}:visible`;
    if (this.cache.get(key) !== visible) {
      this.cache.set(key, visible);
      el.classList.toggle('hidden', !visible);
    }
  }

  // ------------------------------------------------------------ setup

  bind(h) {
    const { el } = this;
    el.planetList.addEventListener('click', (e) => {
      const item = e.target.closest('[data-id]');
      if (item) h.onSelect(item.dataset.id);
    });
    el.menuCollapse.addEventListener('click', () => {
      const collapsed = el.planetMenu.classList.toggle('collapsed');
      el.menuCollapse.textContent = collapsed ? '▸' : '▾';
    });
    el.btnToday.addEventListener('click', () => h.onJumpToday());
    el.btnCompare.addEventListener('click', () => h.onToggleCompare(el.btnCompare.classList.toggle('active')));
    el.btnAudio.addEventListener('click', () => h.onToggleAudio());
    el.modeExplore.addEventListener('click', () => h.onMode('explore'));
    el.modeRocket.addEventListener('click', () => h.onMode('rocket'));
    el.btnPause.addEventListener('click', () => h.onTogglePause());
    el.speed.addEventListener('input', () => h.onSpeed(parseFloat(el.speed.value)));
    el.speed.addEventListener('change', () => el.speed.blur());
    el.btnReset.addEventListener('click', () => h.onReset());
    el.btnLabels.addEventListener('click', () => h.onToggleLabels(el.btnLabels.classList.toggle('active')));
    el.btnOrbits.addEventListener('click', () => h.onToggleOrbits(el.btnOrbits.classList.toggle('active')));
    el.btnAsteroids.addEventListener('click', () => h.onToggleAsteroids(el.btnAsteroids.classList.toggle('active')));
    el.btnCockpit.addEventListener('click', () => h.onToggleCockpit());
    el.helpToggle.addEventListener('click', () => this.toggleHelp());
    el.btnFocus.addEventListener('click', () => h.onFocus());
    el.btnFly.addEventListener('click', () => h.onFly());
    el.infoClose.addEventListener('click', () => h.onCloseInfo());

    el.touchPad.querySelectorAll('[data-key]').forEach((btn) => {
      const code = btn.dataset.key;
      const press = (e) => {
        e.preventDefault();
        btn.setPointerCapture?.(e.pointerId);
        btn.classList.add('pressed');
        h.onVirtualKey(code, true);
      };
      const release = () => {
        btn.classList.remove('pressed');
        h.onVirtualKey(code, false);
      };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
    });
    el.touchPad.querySelector('[data-action="orbit"]').addEventListener('click', () => h.onOrbitAction());
    el.touchPad.querySelector('[data-action="autopilot"]').addEventListener('click', () => h.onAutopilotAction());
    el.touchPad.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('click', (e) => e.target.closest?.('button')?.blur());
  }

  buildMenu(bodies) {
    const frag = document.createDocumentFragment();
    bodies.forEach((body, index) => {
      const li = document.createElement('li');
      li.dataset.id = body.id;
      li.style.setProperty('--c', body.data.color);
      const keyLabel = index < 10 ? index : '·';
      li.innerHTML = `<span class="dot"></span><span class="name"></span><span class="check" title="Visited">✓</span><kbd>${keyLabel}</kbd>`;
      li.querySelector('.name').textContent = body.data.name;
      li.tabIndex = 0;
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') li.click();
      });
      frag.appendChild(li);
      this.menuItems.set(body.id, li);
    });
    this.el.planetList.appendChild(frag);
  }

  setLoading(progress, label) {
    this.el.loaderFill.style.width = `${Math.round(progress * 100)}%`;
    this.el.loaderText.textContent = label === 'complete' ? 'Systems nominal — ready.' : `Synthesizing ${label}…`;
  }

  hideLoading() {
    this.el.loading.classList.add('done');
    setTimeout(() => this.el.loading.remove(), 900);
  }

  // ------------------------------------------------------------ state

  setDate(date) {
    const iso = date.toISOString().slice(0, 10);
    this.setText(this.el.simDate, iso);
  }

  setMuted(muted) {
    this.el.icoAudioOn.classList.toggle('hidden', muted);
    this.el.icoAudioOff.classList.toggle('hidden', !muted);
    this.el.btnAudio.classList.toggle('muted', muted);
  }

  setCockpit(on) {
    this.el.btnCockpit.classList.toggle('active', on);
    this.el.cockpitReticle.classList.toggle('hidden', !on);
  }

  setCompare(on) {
    this.el.btnCompare.classList.toggle('active', on);
  }

  markMission(id) {
    const el = this.el.hudMissions.querySelector(`[data-mission="${id}"]`);
    if (el) el.classList.add('done');
  }

  showInfo(body, visited) {
    const { el } = this;
    const { data } = body;
    el.info.style.setProperty('--c', data.color);
    el.infoName.textContent = data.name;
    el.infoType.textContent = data.info.type;
    el.infoStats.replaceChildren(
      ...data.info.stats.map(([k, v]) => {
        const row = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = k;
        dd.textContent = v;
        row.append(dt, dd);
        return row;
      }),
    );
    el.infoFact.textContent = data.info.fact;
    el.infoVisited.classList.toggle('hidden', !visited);
    el.info.classList.remove('hidden');
  }

  hideInfo() {
    this.el.info.classList.add('hidden');
  }

  setActive(id) {
    this.menuItems.forEach((li, key) => li.classList.toggle('active', key === id));
  }

  setMode(mode) {
    const rocket = mode === 'rocket';
    document.body.dataset.mode = mode;
    this.el.modeExplore.classList.toggle('active', !rocket);
    this.el.modeRocket.classList.toggle('active', rocket);
    this.el.helpExplore.hidden = rocket;
    this.el.helpRocket.hidden = !rocket;
    this.el.hud.classList.toggle('hidden', !rocket);
    this.el.touchPad.classList.toggle('hidden', !rocket);
    this.el.btnReset.textContent = rocket ? 'Respawn' : 'Reset View';
    if (!rocket) {
      this.setCockpit(false);
      this.setVisible(this.el.prompt, false);
      this.setVisible(this.el.warning, false);
      this.setVisible(this.el.indicator, false);
    }
  }

  setPaused(paused) {
    this.el.btnPause.textContent = paused ? 'Resume' : 'Pause';
    this.el.btnPause.classList.toggle('active', paused);
  }

  setSpeed(v) {
    this.el.speedValue.textContent = `${v.toFixed(1)}×`;
  }

  setVisited(visited, total) {
    const text = `${visited.size}/${total}`;
    this.el.discoverCount.textContent = text;
    this.el.hudVisited.textContent = text;
    this.el.discoverFill.style.width = `${(visited.size / total) * 100}%`;
    this.menuItems.forEach((li, id) => li.classList.toggle('visited', visited.has(id)));
  }

  toggleHelp() {
    this.el.instructions.classList.toggle('collapsed');
  }

  toast(text, kind = 'info', duration = 3200) {
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = text;
    this.el.toasts.appendChild(t);
    while (this.el.toasts.children.length > 4) this.el.toasts.firstElementChild.remove();
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 400);
    }, duration);
  }

  // ------------------------------------------------------------ per-frame (rocket mode)

  updateHud(c) {
    const { el } = this;
    let mode;
    if (c.mode === 'orbit') mode = `ORBITING · ${c.orbitBody.data.name.toUpperCase()}`;
    else if (c.mode === 'autopilot') mode = `AUTOPILOT → ${c.destination.data.name.toUpperCase()}`;
    else mode = c.boosting ? 'MANUAL · AFTERBURNER' : 'MANUAL FLIGHT';
    this.setText(el.hudMode, mode);

    const speed = Math.round(c.speed * 10);
    if (this.cache.get('speed') !== speed) {
      this.cache.set('speed', speed);
      el.hudSpeed.textContent = (speed / 10).toFixed(0);
      el.hudSpeedBar.style.width = `${Math.min(100, (c.speed / 98) * 100)}%`;
      el.hudSpeedBar.classList.toggle('boost', c.speed > 42);
    }

    const fuelPct = Math.round(c.fuel);
    if (this.cache.get('fuel') !== fuelPct) {
      this.cache.set('fuel', fuelPct);
      el.hudFuel.textContent = c.solarChargeRate > 0.5 ? `${fuelPct}% +` : `${fuelPct}%`;
      el.hudFuelBar.style.width = `${fuelPct}%`;
      el.hudFuelBar.classList.toggle('low', fuelPct < 20);
    }

    const near = c.nearest
      ? `${c.nearest.data.name} · ${(Math.max(c.nearestDistance, 0) / AU_IN_UNITS).toFixed(2)} AU`
      : '—';
    this.setText(el.hudNearest, near);

    let prompt = '';
    if (c.mode === 'orbit') prompt = '<kbd>W</kbd> break orbit  ·  pick a body + <kbd>T</kbd> autopilot';
    else if (c.canOrbit) prompt = `<kbd>L</kbd> enter orbit around ${c.nearest.data.name}`;
    else if (c.mode === 'manual' && c.target) prompt = `<kbd>T</kbd> autopilot to ${c.target.data.name}`;
    else if (c.mode === 'manual') prompt = 'Click a body (or press <kbd>1</kbd>–<kbd>9</kbd>) to set destination';
    if (this.cache.get('prompt') !== prompt) {
      this.cache.set('prompt', prompt);
      el.prompt.innerHTML = prompt;
    }
    this.setVisible(el.prompt, prompt !== '');

    let warning = '';
    if (c.warning === 'heat') warning = 'THERMAL WARNING — TOO CLOSE TO THE SUN';
    else if (c.warning === 'edge') warning = 'BOUNDARY REACHED — TURN BACK';
    else if (c.warning === 'fuel') warning = 'LOW PROPELLANT — COAST TO SOLAR RECHARGE';
    this.setText(el.warning, warning);
    this.setVisible(el.warning, warning !== '');
  }

  /** Shows a bracket around the selected planet, or an edge arrow when it is off-screen. */
  updateTargetIndicator(camera, controller, width, height) {
    const { el } = this;
    const body = controller.target;
    if (!body || controller.orbitBody === body) {
      this.setVisible(el.indicator, false);
      return;
    }
    this.setVisible(el.indicator, true);

    const p = this._proj.copy(body.group.position).project(camera);
    const behind = p.z > 1;
    let x = behind ? -p.x : p.x;
    let y = behind ? -p.y : p.y;
    const onScreen = !behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.88;

    if (!onScreen) {
      const m = Math.max(Math.abs(x) / 0.88, Math.abs(y) / 0.8, 1e-4);
      x /= m;
      y /= m;
      el.indicatorArrow.style.transform = `rotate(${-Math.atan2(y, x)}rad)`;
    }
    const sx = ((x + 1) / 2) * width;
    const sy = ((1 - y) / 2) * height;
    el.indicator.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
    el.indicator.classList.toggle('edge', !onScreen);

    const dist = Math.max(controller.position.distanceTo(body.group.position) - body.radius, 0) / AU_IN_UNITS;
    this.setText(el.indicatorLabel, `${body.data.name} · ${dist.toFixed(2)} AU`);
  }
}
