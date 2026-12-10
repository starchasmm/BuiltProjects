// Tiny pub/sub + tracked DOM listeners so nothing leaks between realm changes / restarts.
export class Emitter {
  constructor() { this.map = new Map(); }
  on(name, fn) { (this.map.get(name) ?? this.map.set(name, new Set()).get(name)).add(fn); return () => this.off(name, fn); }
  once(name, fn) { const off = this.on(name, (...a) => { off(); fn(...a); }); return off; }
  off(name, fn) { this.map.get(name)?.delete(fn); }
  emit(name, ...args) {
    const set = this.map.get(name); if (!set) return;
    for (const fn of [...set]) { try { fn(...args); } catch (e) { console.error(`[events] handler for "${name}" failed`, e); } }
  }
}
export class ListenerGroup {
  constructor() { this.list = []; }
  add(target, type, fn, opts) { target.addEventListener(type, fn, opts); this.list.push([target, type, fn, opts]); return this; }
  removeAll() { for (const [t, ty, f, o] of this.list) t.removeEventListener(ty, f, o); this.list.length = 0; }
}
