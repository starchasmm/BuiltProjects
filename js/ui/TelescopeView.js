import { SHAPES } from '../content/constellations.js';
import { BY_ID } from '../content/discoveries.js';
import { Rng, TAU, clamp } from '../utils/MathUtils.js';

const FIELD = { w: 3400, h: 2200 };
const PLACE = { 'constellation-orion': [-950, -260], 'constellation-ursa': [760, -560], 'constellation-lyra': [-260, 520], 'constellation-cassiopeia': [1060, 380], 'constellation-cygnus': [180, -700], 'constellation-sagittarius': [-1150, 520] };
const $ = id => document.getElementById(id);

/** An immersive eyepiece: drift across a night sky, find the constellations you've gathered, and read what they say. */
export class TelescopeView {
  constructor(game) {
    this.game = game; this.active = false; this.canvas = $('scope-canvas'); this.ctx = this.canvas.getContext('2d'); this.raf = 0; this.view = { x: -300, y: 0 }; this.mouse = { x: 0, y: 0 }; this.t = 0; this.open_t = 0; this.dwell = 0; this.focusId = null; this.epigraph = false; this.epiShown = 0;
    const r = new Rng(77); this.stars = Array.from({ length: 1100 }, () => ({ x: (r.next() - 0.5) * FIELD.w, y: (r.next() - 0.5) * FIELD.h, m: Math.pow(r.next(), 2.6), ph: r.next() * TAU, c: r.next() }));
    this._move = e => { const b = this.canvas.getBoundingClientRect(); this.mouse.x = ((e.clientX - b.left) / b.width) * 2 - 1; this.mouse.y = ((e.clientY - b.top) / b.height) * 2 - 1; }; this._loop = this._loop.bind(this);
  }
  open() {
    if (this.active) return; this.active = true; this.t = 0; this.open_t = 0; this.dwell = 0; this.focusId = null; this.epigraph = false; this.mouse.x = this.mouse.y = 0; this.game.ui.open('scope'); this._resize(); const rd = $('scope-reading'); rd.classList.remove('on'); $('scope-hint').style.opacity = 1; $('scope-hint').textContent = 'Move the mouse to drift across the sky.';
    window.addEventListener('mousemove', this._move); window.addEventListener('resize', this._rs = () => this._resize()); this.last = performance.now(); this.raf = requestAnimationFrame(this._loop); this.game.audio.chime(1175);
  }
  close() { if (!this.active) return; this.active = false; cancelAnimationFrame(this.raf); window.removeEventListener('mousemove', this._move); window.removeEventListener('resize', this._rs); this.game.ui.close('scope'); }
  _resize() { this.canvas.width = this.canvas.clientWidth || window.innerWidth; this.canvas.height = this.canvas.clientHeight || window.innerHeight; }
  _found() { return Object.keys(PLACE).filter(id => this.game.save.has(id)); }
  _loop(now) {
    if (!this.active) return; const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.t += dt; this.open_t += dt; this.step(dt); this.draw(); this.raf = requestAnimationFrame(this._loop);
  }
  step(dt, keyDx = 0, keyDy = 0) {
    const inp = this.game.input; const kx = (inp.down('KeyD', 'ArrowRight') ? 1 : 0) - (inp.down('KeyA', 'ArrowLeft') ? 1 : 0) + keyDx, ky = (inp.down('KeyS', 'ArrowDown') ? 1 : 0) - (inp.down('KeyW', 'ArrowUp') ? 1 : 0) + keyDy;
    const dz = (v) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86); const vx = clamp(dz(this.mouse.x) + kx, -1.5, 1.5), vy = clamp(dz(this.mouse.y) + ky, -1.5, 1.5), sp = 420;
    this.view.x = clamp(this.view.x + vx * sp * dt, -FIELD.w / 2 + 300, FIELD.w / 2 - 300); this.view.y = clamp(this.view.y + vy * sp * dt, -FIELD.h / 2 + 260, FIELD.h / 2 - 260);
    // what is at the centre of the lens?
    let best = null, bd = 150; for (const id of this._found()) { const [px, py] = PLACE[id], d = Math.hypot(px - this.view.x, py - this.view.y); if (d < bd) { bd = d; best = id; } }
    if (best !== this.focusId) { this.focusId = best; this.dwell = 0; if (!this.epigraph) $('scope-reading').classList.remove('on'); } else if (best) this.dwell += dt;
    const rd = $('scope-reading');
    if (this.focusId && this.dwell > 0.9 && !this.epigraph) { const d = BY_ID[this.focusId]; if (rd.querySelector('h3').textContent !== d.title) { rd.querySelector('h3').textContent = d.title; rd.querySelector('p').textContent = d.body; } rd.classList.add('on'); $('scope-hint').style.opacity = 0; }
    // after a while of simply looking, the sky offers a quiet thought (kept in the journal as an optional discovery)
    if (!this.epigraph && this.open_t > 9) { this.epigraph = true; this.epiShown = 0; const d = BY_ID['optional-telescope']; const isNew = this.game.save.add(d.id); if (isNew) { this.game.events.emit('discovery:found', d); this.game.audio.discovery('optional'); } rd.querySelector('h3').textContent = d.title; rd.querySelector('p').textContent = d.body; rd.classList.add('on'); $('scope-hint').style.opacity = 0; }
    if (this.epigraph) { this.epiShown += dt; if (this.epiShown > 9) { this.epigraph = false; this.epiShown = -1e9; rd.classList.remove('on'); } }
  }
  draw() {
    const c = this.ctx, w = this.canvas.width, h = this.canvas.height, R = Math.min(w, h) * 0.47, cx = w / 2, cy = h / 2; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#01030a'; c.fillRect(0, 0, w, h);
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.clip(); const bg = c.createRadialGradient(cx, cy, 0, cx, cy, R); bg.addColorStop(0, '#0b1634'); bg.addColorStop(1, '#030612'); c.fillStyle = bg; c.fillRect(0, 0, w, h);
    const X = x => cx + (x - this.view.x), Y = y => cy + (y - this.view.y); const t = this.t;
    for (const s of this.stars) { const x = X(s.x), y = Y(s.y); if (x < cx - R || x > cx + R || y < cy - R || y > cy + R) continue; const tw = 0.7 + 0.3 * Math.sin(t * (1 + s.c * 2) + s.ph), r = 0.6 + s.m * 2.6, a = (0.3 + s.m * 0.7) * tw; c.fillStyle = s.c < 0.2 ? `rgba(255,220,180,${a})` : s.c > 0.8 ? `rgba(180,210,255,${a})` : `rgba(235,242,255,${a})`; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); if (s.m > 0.3) { const g = c.createRadialGradient(x, y, 0, x, y, r * 5); g.addColorStop(0, `rgba(190,215,255,${a * 0.35})`); g.addColorStop(1, 'rgba(190,215,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 5, 0, TAU); c.fill(); } }
    const found = new Set(this._found());
    for (const [id, [px, py]] of Object.entries(PLACE)) { const sh = SHAPES[id], sc = 190, on = found.has(id), fo = this.focusId === id; const P = sh.stars.map(([x, y, m], i) => { let ox = 0, oy = 0; if (on && sh.pair?.includes(i)) { const k = sh.pair.indexOf(i) ? 1 : -1; ox = Math.sin(t * 0.35 + k) * 7; oy = Math.cos(t * 0.27 + k * 2) * 6; } return [X(px + x * sc + ox), Y(py - y * sc + oy), m, i]; });
      if (on) { c.strokeStyle = `rgba(160,195,255,${fo ? 0.75 : 0.35})`; c.lineWidth = 1.4; for (const [a, b] of sh.lines) { c.beginPath(); c.moveTo(P[a][0], P[a][1]); c.lineTo(P[b][0], P[b][1]); c.stroke(); } }
      for (const [x, y, m, i] of P) { const pair = on && sh.pair?.includes(i), r = (on ? 2.2 : 1.4) + m * (on ? 4 : 2), g = c.createRadialGradient(x, y, 0, x, y, r * 5); g.addColorStop(0, pair ? 'rgba(255,224,160,.9)' : on ? 'rgba(220,235,255,.85)' : 'rgba(210,225,255,.35)'); g.addColorStop(1, 'rgba(180,210,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 5, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r * 0.55, 0, TAU); c.fill(); }
      if (on && Math.hypot(X(px) - cx, Y(py) - cy) < R * 0.9) { c.fillStyle = `rgba(214,225,255,${fo ? 0.9 : 0.5})`; c.font = '500 18px "Playfair Display", Georgia, serif'; c.textAlign = 'center'; c.fillText(BY_ID[id].title, X(px), Y(py) + sc + 36); } }
    c.restore();
    const lens = c.createRadialGradient(cx, cy, R * 0.72, cx, cy, R); lens.addColorStop(0, 'rgba(0,0,0,0)'); lens.addColorStop(1, 'rgba(0,0,0,.75)'); c.fillStyle = lens; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(214,183,126,.8)'; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy, R + 3, 0, TAU); c.stroke(); c.strokeStyle = 'rgba(214,183,126,.2)'; c.lineWidth = 1; c.beginPath(); c.moveTo(cx - 14, cy); c.lineTo(cx + 14, cy); c.moveTo(cx, cy - 14); c.lineTo(cx, cy + 14); c.stroke();
  }
}
