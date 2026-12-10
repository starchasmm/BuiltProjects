import { Emitter, ListenerGroup } from '../utils/EventManager.js';

/** Keyboard + mouse. Pointer-lock look with a click-drag fallback when lock is refused. */
export class InputManager extends Emitter {
  constructor(canvas) {
    super(); this.canvas = canvas; this.keys = new Set(); this.dx = 0; this.dy = 0; this.locked = false; this.lockFailed = false; this.dragging = false; this.expectUnlock = false; this.L = new ListenerGroup(); this.enabled = true;
    const L = this.L;
    L.add(window, 'keydown', e => this._key(e, true)); L.add(window, 'keyup', e => this._key(e, false)); L.add(window, 'blur', () => this.keys.clear());
    L.add(document, 'mousemove', e => { if (!this.enabled) return; if (this.locked || this.dragging) { this.dx += e.movementX || 0; this.dy += e.movementY || 0; } this.emit('pointer', e); });
    L.add(canvas, 'mousedown', e => { if (e.button === 0) { this.dragging = !this.locked; this.emit('canvas-down', e); } });
    L.add(window, 'mouseup', () => { this.dragging = false; });
    L.add(document, 'pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === canvas; if (was !== this.locked) this.emit('lockchange', this.locked, this.expectUnlock); this.expectUnlock = false; });
    L.add(document, 'pointerlockerror', () => { this.lockFailed = true; this.emit('lockerror'); });
    L.add(canvas, 'contextmenu', e => e.preventDefault());
  }
  _key(e, down) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.code !== 'Escape') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    if (down) { if (!e.repeat) { this.keys.add(e.code); this.emit('keydown', e.code, e); } } else this.keys.delete(e.code);
  }
  down(...codes) { return codes.some(c => this.keys.has(c)); }
  axis(neg, pos) { return (this.down(...pos) ? 1 : 0) - (this.down(...neg) ? 1 : 0); }
  consumeLook() { const d = [this.dx, this.dy]; this.dx = this.dy = 0; return d; }
  requestLock() { if (!this.canvas.requestPointerLock || this.locked) return; try { const r = this.canvas.requestPointerLock(); r?.catch?.(() => { this.lockFailed = true; this.emit('lockerror'); }); } catch { this.lockFailed = true; } }
  releaseLock() { if (document.pointerLockElement) { this.expectUnlock = true; document.exitPointerLock(); } }
  dispose() { this.L.removeAll(); }
}
