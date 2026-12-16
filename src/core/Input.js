const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight',
]);

/**
 * Keyboard state, plus "virtual" keys pressed by the on-screen touch pad.
 * onAction(code) fires once per physical key press (no auto-repeat), for discrete commands.
 */
export class Input {
  constructor() {
    this.keys = new Set();
    this.virtual = new Set();
    this.gameMode = false;
    this.onAction = null;

    this._onKeyDown = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'range'))) return;
      // In flight, keep arrows / space from moving sliders or scrolling the page.
      if (this.gameMode && GAME_KEYS.has(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (!e.repeat) this.onAction?.(e.code, e);
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onBlur = () => {
      this.keys.clear();
      this.virtual.clear();
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  isDown(codes) {
    for (const c of codes) if (this.keys.has(c) || this.virtual.has(c)) return true;
    return false;
  }

  setVirtual(code, down) {
    if (down) this.virtual.add(code);
    else this.virtual.delete(code);
  }

  clearVirtual() {
    this.virtual.clear();
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }
}
