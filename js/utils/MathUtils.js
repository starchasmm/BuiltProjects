// Deterministic RNG + noise + small math helpers. No allocations in hot paths.
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (v - a) / (b - a);
export const remap = (v, a, b, c, d) => c + ((v - a) / (b - a)) * (d - c);
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const smootherstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
/** Frame-rate independent exponential damping. */
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const angleDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

export function mulberry32(seed = 1) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export class Rng {
  constructor(seed = 1) { this.next = mulberry32(seed); }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
}

// ---- gradient noise (2D) with a fixed permutation table ----
const PERM = new Uint8Array(512);
(() => { const r = mulberry32(1337); const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; })();
const GX = new Float32Array(16), GY = new Float32Array(16);
for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; GX[i] = Math.cos(a); GY[i] = Math.sin(a); }
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
/** Perlin-like noise, range ~[-1,1]. */
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const X = xi & 255, Y = yi & 255;
  const g = (ix, iy, dx, dy) => { const h = PERM[PERM[ix & 255] + (iy & 255)] & 15; return GX[h] * dx + GY[h] * dy; };
  const u = fade(xf), v = fade(yf);
  const n00 = g(X, Y, xf, yf), n10 = g(X + 1, Y, xf - 1, yf), n01 = g(X, Y + 1, xf, yf - 1), n11 = g(X + 1, Y + 1, xf - 1, yf - 1);
  return (n00 + (n10 - n00) * u + ((n01 + (n11 - n01) * u) - (n00 + (n10 - n00) * u)) * v) * 1.41;
}
export function fbm2(x, y, oct = 4, lac = 2, gain = 0.5) {
  let a = 1, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += noise2(x * f, y * f) * a; n += a; a *= gain; f *= lac; }
  return s / n;
}
export function ridged2(x, y, oct = 4) {
  let a = 0.5, f = 1, s = 0;
  for (let i = 0; i < oct; i++) { s += (1 - Math.abs(noise2(x * f, y * f))) * a; a *= 0.5; f *= 2.1; }
  return s;
}
/** Periodic value noise for seamlessly tiling textures. */
function lat(ix, iy, per, seed) { ix = ((ix % per) + per) % per; iy = ((iy % per) + per) % per; let h = (ix * 374761393 + iy * 668265263 + seed * 144665) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function tnoise(u, v, per, seed = 0) {
  const x = u * per, y = v * per, xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const a = lat(xi, yi, per, seed), b = lat(xi + 1, yi, per, seed), c = lat(xi, yi + 1, per, seed), d = lat(xi + 1, yi + 1, per, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
export function tfbm(u, v, per = 4, oct = 4, seed = 0) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += tnoise(u, v, per << i, seed + i * 17) * a; n += a; a *= 0.5; }
  return s / n;
}
/** Anisotropic periodic noise (different lattice periods in x / y) for grain & streaks. */
export function tnoiseA(u, v, px, py, seed = 0) {
  const x = u * px, y = v * py, xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (ix, iy) => { ix = ((ix % px) + px) % px; iy = ((iy % py) + py) % py; let k = (ix * 374761393 + iy * 668265263 + seed * 144665) | 0; k = Math.imul(k ^ (k >>> 13), 1274126177); return ((k ^ (k >>> 16)) >>> 0) / 4294967296; };
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
/** Tileable cellular (Worley) noise → [F1, F2, cellHash]. */
export function worley(u, v, per, seed = 0) {
  const x = u * per, y = v * per, xi = Math.floor(x), yi = Math.floor(y); let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j; const wx = ((cx % per) + per) % per, wy = ((cy % per) + per) % per;
    let h = (wx * 73856093 ^ wy * 19349663 ^ seed * 83492791) | 0; h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 13;
    const px = cx + ((h & 1023) / 1023), py = cy + (((h >>> 10) & 1023) / 1023);
    const d = Math.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; id = ((h >>> 5) & 4095) / 4095; } else if (d < f2) f2 = d;
  }
  return [f1, f2, id];
}
