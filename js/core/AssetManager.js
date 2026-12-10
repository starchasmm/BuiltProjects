import * as THREE from 'three';
import { tfbm, tnoise, tnoiseA, worley, clamp, lerp, smoothstep, TAU } from '../utils/MathUtils.js';

const tick = () => new Promise(r => setTimeout(r, 0));
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Procedural texture factory + optional external asset loading with graceful fallbacks. */
export class AssetManager {
  constructor(events) { this.events = events; this.tex = {}; this.anisotropy = 4; this.failed = []; }

  static canvasTexture(size, draw, { srgb = true, repeat = false, w = size, h = size } = {}) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d'); draw(ctx, w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
  }
  static label(text, { font = '600 54px "Playfair Display", Georgia, serif', color = '#f6ecd0', w = 768, h = 160, glow = '#101a16', blur = 14, sub = null, subFont = '400 28px "DM Sans", sans-serif' } = {}) {
    return AssetManager.canvasTexture(w, (ctx) => { ctx.clearRect(0, 0, w, h); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = glow; ctx.shadowBlur = blur; ctx.fillStyle = color; ctx.font = font; ctx.fillText(text, w / 2, sub ? h * 0.38 : h / 2);
      if (sub) { ctx.font = subFont; ctx.globalAlpha = 0.8; ctx.fillText(sub, w / 2, h * 0.76); } }, { w, h });
  }

  _pix(size, fn, { srgb = true } = {}) {
    const c = document.createElement('canvas'); c.width = c.height = size; const ctx = c.getContext('2d'); const img = ctx.createImageData(size, size); const d = img.data;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const o = fn(x / size, y / size), i = (y * size + x) * 4; d[i] = clamp(o[0], 0, 1) * 255; d[i + 1] = clamp(o[1], 0, 1) * 255; d[i + 2] = clamp(o[2], 0, 1) * 255; d[i + 3] = (o[3] ?? 1) * 255; }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = this.anisotropy; t.userData.shared = true; t.needsUpdate = true; return t;
  }

  async generate(onProgress = () => {}) {
    const T = this.tex; const steps = [
      ['grass', () => this._pix(512, (u, v) => { const n = tfbm(u, v, 6, 5, 1), f = tnoise(u, v, 96, 3), s = tnoiseA(u, v, 160, 22, 5); let c = mix3([.36, .52, .2], [.64, .8, .36], clamp(n * .85 + f * .25 + (s - .5) * .35, 0, 1));
        if (tnoise(u, v, 40, 9) > .8) c = mix3(c, [.78, .78, .38], .45); if (tnoise(u, v, 24, 4) < .12) c = mix3(c, [.3, .46, .2], .3); return c; })],
      ['dirt', () => this._pix(512, (u, v) => { const n = tfbm(u, v, 8, 4, 2), g = tnoise(u, v, 128, 6); let c = mix3([.52, .43, .3], [.72, .62, .46], n); c = c.map(x => x * (.88 + g * .24)); if (tnoise(u, v, 30, 11) > .86) c = c.map(x => x * .72); return c; })],
      ['cobble', () => this._pix(512, (u, v) => { const [f1, f2, id] = worley(u, v, 9, 3), e = f2 - f1, s = smoothstep(.03, .12, e); const n = tfbm(u, v, 24, 3, 7);
        const base = mix3([.55, .5, .43], [.78, .72, .62], id); const col = base.map(x => x * (.82 + n * .36)); const mortar = [.24, .22, .18]; return mix3(mortar, col, s); })],
      ['rock', () => this._pix(512, (u, v) => { const n = tfbm(u, v, 4, 5, 3), st = Math.sin(TAU * (6 * v + n * 1.3)) * .5 + .5, cr = Math.abs(tfbm(u, v, 7, 4, 8) - .5); let c = mix3([.4, .38, .35], [.7, .66, .6], clamp(n * .7 + st * .3, 0, 1)); if (cr < .018) c = c.map(x => x * .5); const warm = tnoise(u, v, 12, 2); c = mix3(c, [.62, .52, .4], warm * .25); return c; })],
      ['bark', () => this._pix(256, (u, v) => { const r = tnoiseA(u, v, 22, 3, 4), r2 = tnoiseA(u, v, 44, 7, 5), n = tfbm(u, v, 6, 3, 2); const k = clamp(r * .6 + r2 * .3 + n * .2, 0, 1); const c = mix3([.2, .14, .1], [.52, .4, .3], k); return k < .28 ? c.map(x => x * .6) : c; })],
      ['birchBark', () => this._pix(256, (u, v) => { const n = tfbm(u, v, 5, 3, 6), mark = tnoiseA(u, v, 4, 16, 8); let c = mix3([.82, .8, .76], [.94, .93, .9], n); if (mark > .78) c = mix3(c, [.12, .1, .09], .85); return c; })],
      ['leaf', () => this._pix(256, (u, v) => { const [f1, f2, id] = worley(u, v, 16, 5), e = smoothstep(.0, .28, f1 * .7 + (f2 - f1) * .0); const base = mix3([.42, .62, .26], [.85, 1, .55], id); const edge = 1 - smoothstep(.15, .5, f1); return base.map((x, i) => x * (.8 + edge * .32) * (.9 + tfbm(u, v, 20, 2, 1) * .2)); })],
      ['leafPink', () => this._pix(256, (u, v) => { const [f1, f2, id] = worley(u, v, 16, 5); const base = mix3([.95, .6, .72], [1, .93, .95], id); const edge = 1 - smoothstep(.15, .5, f1); return base.map(x => x * (.82 + edge * .28) * (.92 + tfbm(u, v, 20, 2, 1) * .16)); })],
      ['plank', () => this._pix(256, (u, v) => { const rows = 6, r = Math.floor(v * rows), fy = v * rows - r; const g = tnoiseA(u, v, 3, 90, r + 1), tone = tnoise(r / rows, 0.3, 6, 3); let c = mix3([.4, .27, .16], [.66, .48, .3], clamp(g * .5 + tone * .6, 0, 1)); if (fy < .05 || fy > .96) c = c.map(x => x * .35); return c; })],
      ['ashlar', () => this._pix(512, (u, v) => { const rows = 8, r = Math.floor(v * rows), fy = v * rows - r; const cols = 3 + (r % 3), off = (r % 2) * .5 / cols; let uu = (u + off) * cols; const ci = Math.floor(uu), fx = uu - ci; const id = tnoise(ci / cols, r / rows, 8, r * 3 + ci);
        const n = tfbm(u, v, 12, 4, 9); let c = mix3([.62, .56, .46], [.82, .76, .64], id * .6 + n * .5); c = c.map(x => x * (.9 + tnoise(u, v, 128, 4) * .2)); const edge = Math.min(fx, 1 - fx, fy, 1 - fy); if (edge < .035) c = mix3([.28, .25, .21], c, smoothstep(.0, .035, edge)); return c; })],
      ['marble', () => this._pix(512, (u, v) => { const n = 8, i = Math.floor(u * n), j = Math.floor(v * n), chk = (i + j) % 2; const vein = Math.abs(tfbm(u, v, 5, 5, chk + 3) - .5); let c = chk ? mix3([.82, .8, .72], [.9, .88, .8], tnoise(u, v, 20, 2)) : mix3([.28, .34, .3], [.38, .45, .4], tnoise(u, v, 20, 1));
        if (vein < .02) c = c.map(x => x * (chk ? .8 : 1.35)); const fx = u * n - i, fy = v * n - j; if (Math.min(fx, 1 - fx, fy, 1 - fy) < .012) c = c.map(x => x * .4); return c; })],
      ['parquet', () => this._pix(512, (u, v) => { const n = 8, i = Math.floor(u * n), j = Math.floor(v * n), vert = (i + j) % 2; const fx = u * n - i, fy = v * n - j; const planks = 4; let c; const pu = vert ? fy : fx, pv = vert ? fx : fy; const pi = Math.floor(pu * planks), pf = pu * planks - pi;
        const g = tnoiseA(vert ? v : u, vert ? u : v, 4, 70, (i * 7 + j * 3 + pi) % 50); c = mix3([.36, .22, .12], [.6, .4, .24], clamp(g * .6 + tnoise(i / n, j / n, 8, pi) * .5, 0, 1)); if (pf < .06 || pf > .95) c = c.map(x => x * .4); return c; })],
      ['waterNormal', () => { const size = 512, h = new Float32Array(size * size); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = x / size, v = y / size; h[y * size + x] = tfbm(u, v, 6, 5, 4) * .7 + tfbm(u, v, 14, 3, 9) * .3; }
        return this._pix(size, (u, v) => { const x = Math.floor(u * size), y = Math.floor(v * size), g = (xx, yy) => h[((yy + size) % size) * size + ((xx + size) % size)]; const dx = (g(x + 1, y) - g(x - 1, y)) * 7, dy = (g(x, y + 1) - g(x, y - 1)) * 7; const l = Math.hypot(dx, dy, 1); return [-dx / l * .5 + .5, -dy / l * .5 + .5, 1 / l * .5 + .5]; }, { srgb: false }); }],
    ];
    let i = 0;
    for (const [key, make] of steps) { try { T[key] = make(); } catch (e) { console.error('[assets] texture failed:', key, e); this.failed.push(key); T[key] = this.fallback(); } onProgress(++i / (steps.length + 2), `Weaving ${key}…`); await tick(); }
    // soft sprites
    T.dot = AssetManager.canvasTexture(64, (c, w) => { const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w); }); T.dot.userData.shared = true;
    T.rune = AssetManager.canvasTexture(256, (c, w) => { c.clearRect(0, 0, w, w); c.strokeStyle = '#fff'; c.lineWidth = 6; c.lineCap = 'round'; for (let r = 0; r < 3; r++) { c.beginPath(); c.arc(w / 2, w / 2, 40 + r * 36, 0, TAU); c.globalAlpha = .7 - r * .2; c.stroke(); } c.globalAlpha = 1; for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; c.beginPath(); c.moveTo(w / 2 + Math.cos(a) * 40, w / 2 + Math.sin(a) * 40); c.lineTo(w / 2 + Math.cos(a) * 112, w / 2 + Math.sin(a) * 112); c.stroke(); } }); T.rune.userData.shared = true;
    onProgress((steps.length + 1) / (steps.length + 2), 'Checking for optional asset overrides…'); await this.loadManifest();
    for (const t of Object.values(T)) { t.anisotropy = this.anisotropy; t.userData.shared = true; }
    onProgress(1, 'Ready'); return T;
  }
  fallback() { const t = AssetManager.canvasTexture(8, (c, w) => { c.fillStyle = '#8a9a78'; c.fillRect(0, 0, w, w); }, { repeat: true }); t.userData.shared = true; return t; }

  /** Optional: assets/manifest.json can map texture keys to image files that override procedural ones. Missing manifest is fine. */
  async loadManifest() {
    if (!document.querySelector('meta[name="etherea-assets"]')) return; // opt-in: add <meta name="etherea-assets"> to enable assets/manifest.json overrides
    try { const r = await fetch('./assets/manifest.json', { cache: 'no-store' }); if (!r.ok) return; const m = await r.json(); const loader = new THREE.TextureLoader();
      await Promise.all(Object.entries(m.textures || {}).map(([key, url]) => new Promise(res => loader.load(url, t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; this.tex[key] = t; res(); }, undefined, () => { console.warn('[assets] override failed:', url); this.failed.push(url); res(); }))));
    } catch (e) { /* no manifest: expected */ }
  }
  async loadAudioBuffer(ctx, url) { try { const r = await fetch(url); if (!r.ok) return null; return await ctx.decodeAudioData(await r.arrayBuffer()); } catch (e) { console.warn('[assets] audio unavailable:', url); return null; } }
}
