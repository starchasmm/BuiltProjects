import * as THREE from 'three';
import { Rng, smoothstep, lerp, clamp, noise2, fbm2, TAU } from '../utils/MathUtils.js';
import { lump, tube, paint, merge, xform, bakeAO, tint, boxUV } from '../utils/GeometryUtils.js';

/** Shared wind clock; Game updates .uTime.value each frame. */
export const WIND = { uTime: { value: 0 }, uStr: { value: 1 } };

export function applyWind(material, { amp = 0.05, hScale = 1, freq = 1.3, fadeFar = 0, key = '' } = {}) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uWTime = WIND.uTime; sh.uniforms.uWStr = WIND.uStr;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWTime; uniform float uWStr;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 iw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 iw = vec3(0.0);
        #endif
        float wph = iw.x*0.21 + iw.z*0.17;
        float whf = max(position.y, 0.0) * ${hScale.toFixed(4)};
        float wsw = sin(uWTime*${freq.toFixed(3)} + wph + position.y*0.25) + 0.5*sin(uWTime*${(freq * 2.3).toFixed(3)} + wph*1.7 + position.x);
        float wsz = cos(uWTime*${(freq * 0.8).toFixed(3)} + wph*1.3) ;
        transformed.x += wsw * ${amp.toFixed(4)} * whf*whf * uWStr;
        transformed.z += wsz * ${(amp * 0.7).toFixed(4)} * whf*whf * uWStr;
        ${fadeFar ? `float wfd = 1.0 - smoothstep(${(fadeFar * 0.7).toFixed(1)}, ${fadeFar.toFixed(1)}, distance(cameraPosition, iw)); transformed.y *= wfd; transformed.xz *= mix(0.3, 1.0, wfd);` : ''}`);
  };
  material.customProgramCacheKey = () => `wind_${amp}_${hScale}_${freq}_${fadeFar}_${key}`;
  return material;
}

/** Dart-throwing scatter with minimum spacing; `accept` returns a 0..1 probability or false. */
export function scatter({ rng, count, cx = 0, cz = 0, r = 100, minDist = 2, accept = () => 1, tries = 30, existing = [] }) {
  const out = [], cell = Math.max(minDist, 1), grid = new Map(), key = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
  const near = (x, z) => { const gx = Math.floor(x / cell), gz = Math.floor(z / cell); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = grid.get(`${gx + i},${gz + j}`); if (l) for (const p of l) if ((p.x - x) ** 2 + (p.z - z) ** 2 < (minDist * (p.m ?? 1)) ** 2) return true; } return false; };
  for (const e of existing) { const k = key(e.x, e.z); (grid.get(k) ?? grid.set(k, []).get(k)).push(e); }
  let attempts = 0; const maxAttempts = count * tries;
  while (out.length < count && attempts++ < maxAttempts) {
    const a = rng.next() * TAU, d = Math.sqrt(rng.next()) * r, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    const p = accept(x, z); if (!p || (p !== true && rng.next() > p)) continue; if (near(x, z)) continue;
    const pt = { x, z }; out.push(pt); const k = key(x, z); (grid.get(k) ?? grid.set(k, []).get(k)).push(pt);
  }
  return out;
}

// ----------------------------------------------------------------------------- trees
const PAL = {
  oak: [0xcfe8a0, 0xb4d98a, 0xdff0a8, 0xa8cf84], pine: [0x8fb27c, 0x7da36d, 0x9bbd86], birch: [0xe6f2a8, 0xd2e890, 0xeaf6b8], blossom: [0xffe6ee, 0xffd4e2, 0xfff2f6, 0xffc8da], great: [0xd6ecaa, 0xbfe08c, 0xe4f4b4],
};
function crown(rng, q, { cx, cy, cz, spread, rMin, rMax, count, palette, squash = [1, 0.82, 1], seed, aoMin }) {
  const parts = [];
  for (let i = 0; i < count; i++) {
    const a = rng.next() * TAU, d = Math.sqrt(rng.next()) * spread, r = rng.range(rMin, rMax), y = cy + (rng.next() - 0.45) * spread * 0.9;
    const g = lump(r, q.lumpDetail, 0.3, 1.5, seed + i * 3.1, squash); xform(g, [cx + Math.cos(a) * d, y, cz + Math.sin(a) * d]);
    paint(g, palette[Math.floor(rng.next() * palette.length)], 0.1, seed + i); bakeAO(g, { minY: y - r, maxY: y + r, strength: 0.55 }); parts.push(g);
  }
  const m = boxUV(merge(parts), 1.1);
  // darker toward crown centre/bottom (inner AO), lighter on top
  tint(m, (x, y, z) => { const k = clamp((y - (cy - spread)) / (spread * 2.2), 0, 1); const inner = 1 - 0.22 * (1 - Math.min(1, Math.hypot(x - cx, z - cz) / (spread + rMax))); const v = (0.72 + 0.4 * k) * inner; return [v, v, v]; });
  return m;
}
function barkUV(g) { return boxUV(g, 0.5); }
function oak(rng, q, big = 1, palette = PAL.oak, seed = 1) {
  const H = rng.range(5.0, 6.6) * big, lx = rng.range(-0.5, 0.5) * big, lz = rng.range(-0.5, 0.5) * big, parts = [];
  const trunk = tube([[0, -0.4, 0], [lx * 0.25, H * 0.3, lz * 0.25], [lx * 0.7, H * 0.58, lz * 0.7], [lx, H * 0.72, lz]], 0.36 * big, 0.15 * big, 9, 8); paint(trunk, 0xe8d8c8, 0.06, seed); parts.push(trunk);
  const flare = new THREE.CylinderGeometry(0.32 * big, 0.78 * big, 1.0 * big, 9, 1, true); xform(flare, [0, 0.35 * big, 0]); paint(flare, 0xd8c6b2, 0.05, seed); parts.push(flare);
  const nb = rng.int(4, 6), ends = [];
  for (let i = 0; i < nb; i++) { const a = (i / nb) * TAU + rng.range(-0.4, 0.4), t = rng.range(0.5, 0.78), sx = lx * t, sz = lz * t, sy = H * t, len = rng.range(1.8, 3.0) * big;
    const ex = sx + Math.cos(a) * len, ez = sz + Math.sin(a) * len, ey = sy + rng.range(0.8, 1.9) * big; const br = tube([[sx, sy, sz], [(sx + ex) / 2, sy + 0.4 * big, (sz + ez) / 2], [ex, ey, ez]], 0.15 * big, 0.04 * big, 6, 4); paint(br, 0xe0d0c0, 0.06, seed + i); parts.push(br); ends.push([ex, ey, ez]); }
  const tr = merge(parts.map(barkUV));
  const lumps = [];
  const cy = H * 0.9, spread = 2.2 * big;
  lumps.push(crown(rng, q, { cx: lx, cy: cy + 0.5 * big, cz: lz, spread: spread * 0.8, rMin: 1.6 * big, rMax: 2.3 * big, count: Math.round(3 * (big > 1.5 ? 2 : 1)), palette, seed }));
  for (const e of ends) lumps.push(crown(rng, q, { cx: e[0], cy: e[1] + 0.4 * big, cz: e[2], spread: 0.8 * big, rMin: 1.1 * big, rMax: 1.7 * big, count: big > 1.5 ? 3 : 2, palette, seed: seed + 5 }));
  return { trunk: tr, leaf: merge(lumps), crownR: spread + 2 * big, trunkR: 0.45 * big, height: H + 3 * big };
}
function pine(rng, q, seed = 1) {
  const H = rng.range(7, 10.5), tiers = rng.int(6, 8), parts = [];
  const trunk = tube([[0, -0.3, 0], [rng.range(-0.1, 0.1), H * 0.5, 0], [0, H, 0]], 0.26, 0.05, 7, 6); paint(trunk, 0xdccab6, 0.06, seed);
  const leaves = [];
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1), y = 1.3 + t * (H - 2.2), r = lerp(2.0, 0.35, Math.pow(t, 0.85)) * rng.range(0.9, 1.1), h = lerp(2.2, 1.3, t);
    const c = new THREE.ConeGeometry(r, h, 10, 2, true); const p = c.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), yy = p.getY(i), z = p.getZ(i), w = Math.hypot(x, z); if (w > 0.01) { const n = 1 + 0.18 * noise2(x * 2 + k * 7 + seed, z * 2); const droop = (w / r) * (w / r) * -0.35; p.setXYZ(i, x * n, yy + droop, z * n); } }
    xform(c, [0, y + h * 0.5, 0], [0, rng.next() * TAU, 0]); c.computeVertexNormals();
    const pc = PAL.pine[k % 3]; paint(c, pc, 0.1, seed + k); bakeAO(c, { minY: y - 0.5, maxY: y + h, strength: 0.6 }); leaves.push(c);
  }
  return { trunk: barkUV(trunk), leaf: merge(leaves), crownR: 2.3, trunkR: 0.3, height: H, needles: true };
}
function birch(rng, q, seed = 1) {
  const H = rng.range(5.5, 7.5), lx = rng.range(-0.5, 0.5), lz = rng.range(-0.5, 0.5), parts = [];
  const trunk = tube([[0, -0.3, 0], [lx * 0.3, H * 0.4, lz * 0.3], [lx, H * 0.85, lz]], 0.17, 0.05, 7, 8); paint(trunk, 0xffffff, 0.03, seed); parts.push(trunk);
  const ends = [[lx, H * 0.95, lz]];
  for (let i = 0; i < 4; i++) { const a = rng.next() * TAU, t = rng.range(0.45, 0.8), sx = lx * t, sz = lz * t, sy = H * t, len = rng.range(1.0, 1.7); const ex = sx + Math.cos(a) * len, ez = sz + Math.sin(a) * len, ey = sy + rng.range(0.6, 1.3); const b = tube([[sx, sy, sz], [ex, ey, ez]], 0.06, 0.02, 5, 3); paint(b, 0xffffff, 0.03, seed + i); parts.push(b); ends.push([ex, ey, ez]); }
  const lumps = ends.map((e, i) => crown(rng, q, { cx: e[0], cy: e[1], cz: e[2], spread: 0.6, rMin: 0.8, rMax: 1.3, count: 2, palette: PAL.birch, seed: seed + i, squash: [1, 0.9, 1] }));
  return { trunk: merge(parts.map(g => boxUV(g, 0.7))), leaf: merge(lumps), crownR: 2.2, trunkR: 0.22, height: H + 1.5, bark: 'birchBark' };
}
function blossom(rng, q, seed = 1) {
  const H = rng.range(3.6, 4.8), lx = rng.range(-0.8, 0.8), lz = rng.range(-0.8, 0.8), parts = [];
  const trunk = tube([[0, -0.3, 0], [lx * 0.35, H * 0.35, lz * 0.2], [lx * 0.6, H * 0.7, lz * 0.8], [lx, H * 0.95, lz]], 0.3, 0.12, 8, 8); paint(trunk, 0xb8a090, 0.06, seed); parts.push(trunk);
  const ends = [];
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + rng.range(-0.3, 0.3), t = rng.range(0.55, 0.9), sx = lx * t, sz = lz * t, sy = H * t, len = rng.range(2.0, 3.2); const ex = sx + Math.cos(a) * len, ez = sz + Math.sin(a) * len, ey = sy + rng.range(0.2, 1.0); const b = tube([[sx, sy, sz], [(sx + ex) / 2, sy + 0.6, (sz + ez) / 2], [ex, ey, ez]], 0.12, 0.04, 6, 4); paint(b, 0xb09888, 0.06, seed + i); parts.push(b); ends.push([ex, ey, ez]); }
  const lumps = ends.map((e, i) => crown(rng, q, { cx: e[0], cy: e[1] + 0.5, cz: e[2], spread: 1.0, rMin: 1.1, rMax: 1.7, count: 3, palette: PAL.blossom, seed: seed + i, squash: [1.15, 0.7, 1.15] }));
  lumps.push(crown(rng, q, { cx: lx, cy: H + 0.6, cz: lz, spread: 1.2, rMin: 1.2, rMax: 1.8, count: 3, palette: PAL.blossom, seed, squash: [1.1, 0.7, 1.1] }));
  return { trunk: merge(parts.map(barkUV)), leaf: merge(lumps), crownR: 3.8, trunkR: 0.35, height: H + 2, leafTex: 'leafPink' };
}
function bare(rng, q, seed = 1, H = rng.range(5, 8)) {
  const parts = []; const grow = (x, y, z, dx, dy, dz, r, depth) => { const len = (depth + 1) * rng.range(0.55, 0.9); const ex = x + dx * len, ey = y + dy * len, ez = z + dz * len; parts.push(tube([[x, y, z], [(x + ex) / 2 + rng.range(-.15, .15), (y + ey) / 2, (z + ez) / 2 + rng.range(-.15, .15)], [ex, ey, ez]], r, r * 0.55, 6, 3));
    if (depth > 0) { const n = depth > 2 ? 2 : rng.int(2, 3); for (let i = 0; i < n; i++) { const a = rng.next() * TAU, sp = rng.range(0.4, 0.9); grow(ex, ey, ez, Math.cos(a) * sp, rng.range(0.5, 1), Math.sin(a) * sp, r * 0.62, depth - 1); } } };
  grow(0, -0.3, 0, rng.range(-0.1, 0.1), 1, rng.range(-0.1, 0.1), 0.26, 3); parts.forEach((g, i) => paint(g, 0xb8a79a, 0.08, seed + i));
  return { trunk: merge(parts.map(barkUV)), leaf: null, crownR: 2.5, trunkR: 0.28, height: H };
}
const BUILDERS = { oak: (r, q, s) => oak(r, q, 1, PAL.oak, s), great: (r, q, s) => oak(r, q, 2.1, PAL.great, s), pine, birch, blossom, bare };

/** Places instanced trees grouped into spatial chunks (so frustum culling works). Returns colliders + AO spots. */
export function plantTrees({ parent, textures, quality, placements, seed = 5, windAmp = 0.06, variants = 3 }) {
  const rng = new Rng(seed), geos = {}, mats = {}, buckets = new Map(), colliders = [], aoSpots = [], meshes = [];
  const barkMat = (name) => mats['b' + name] ??= new THREE.MeshStandardMaterial({ map: textures[name], vertexColors: true, roughness: 0.95 });
  const leafMat = (name, needles) => mats['l' + name + needles] ??= applyWind(new THREE.MeshStandardMaterial({ map: textures[name], vertexColors: true, roughness: 0.82, side: THREE.FrontSide }), { amp: windAmp * (needles ? 0.5 : 1), hScale: 0.18, freq: 1.1, key: 'leaf' + name });
  const trunkWind = (m) => m.userData.w ? m : (m.userData.w = 1, applyWind(m, { amp: 0.004, hScale: 0.12, key: 'trunk' }));
  for (const pl of placements) {
    const type = pl.type, key = type + ':' + (pl.variant ?? Math.floor(rng.next() * variants));
    geos[key] ??= BUILDERS[type](new Rng(seed * 131 + key.length * 17 + (pl.variant ?? 0) * 7919 + type.charCodeAt(0)), quality, seed + type.length * 3 + (pl.variant ?? 0));
    const cx = Math.floor(pl.x / 70), cz = Math.floor(pl.z / 70), bk = key + '@' + cx + ',' + cz;
    (buckets.get(bk) ?? buckets.set(bk, { key, list: [] }).get(bk)).list.push(pl);
  }
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), col = new THREE.Color();
  for (const { key, list } of buckets.values()) {
    const g = geos[key], type = key.split(':')[0];
    const tm = new THREE.InstancedMesh(g.trunk, trunkWind(barkMat(g.bark ?? 'bark')), list.length); tm.castShadow = true; tm.receiveShadow = true;
    const lm = g.leaf ? new THREE.InstancedMesh(g.leaf, leafMat(g.leafTex ?? 'leaf', g.needles), list.length) : null; if (lm) { lm.castShadow = true; lm.receiveShadow = true; }
    list.forEach((pl, i) => {
      const s = pl.scale ?? rng.range(0.85, 1.25); e4.set(rng.range(-0.05, 0.05), pl.rot ?? rng.next() * TAU, rng.range(-0.05, 0.05)); q4.setFromEuler(e4); p3.set(pl.x, pl.y, pl.z); s3.set(s, s * rng.range(0.95, 1.12), s); m4.compose(p3, q4, s3);
      tm.setMatrixAt(i, m4); if (lm) { lm.setMatrixAt(i, m4); const v = rng.range(0.85, 1.12); col.setRGB(v * (pl.tint?.[0] ?? 1), v * (pl.tint?.[1] ?? 1), v * (pl.tint?.[2] ?? 1)); lm.setColorAt(i, col); }
      colliders.push({ x: pl.x, z: pl.z, r: g.trunkR * s * 1.05, kind: 'tree' }); aoSpots.push({ x: pl.x, z: pl.z, r: g.crownR * s * 1.15, strength: type === 'bare' ? 0.08 : 0.3 });
    });
    tm.computeBoundingSphere(); parent.add(tm); meshes.push(tm); if (lm) { lm.computeBoundingSphere(); parent.add(lm); meshes.push(lm); }
  }
  return { colliders, aoSpots, meshes, geos };
}

// ----------------------------------------------------------------------------- grass
function tuftGeometry(rng, height = 0.7, blades = 4) {
  const parts = [];
  for (let b = 0; b < blades; b++) {
    const a = rng.next() * TAU, off = rng.range(0, 0.1), w = rng.range(0.035, 0.06), h = height * rng.range(0.65, 1.2), bend = rng.range(0.1, 0.42), segs = 3, pos = [], nor = [], col = [], uv = [], idx = [];
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, bx = dx * off, bz = dz * off;
    for (let i = 0; i <= segs; i++) { const t = i / segs, ww = w * (1 - t * t * 0.96), y = h * t, bo = bend * t * t * h;
      for (const s of [-1, 1]) { pos.push(bx + px * ww * s + dx * bo, y, bz + pz * ww * s + dz * bo); nor.push(dx * 0.4, 0.8, dz * 0.4); uv.push(s * 0.5 + 0.5, t); const k = 0.38 + 0.62 * t; col.push(0.55 * k + 0.2, 0.8 * k + 0.15, 0.36 * k + 0.05); } }
    for (let i = 0; i < segs; i++) { const a0 = i * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); parts.push(g);
  }
  return merge(parts);
}
/** Chunked, wind-animated, distance-faded grass. density(x,z) → 0..1. */
export function plantGrass({ parent, field, rng, quality, extent = 80, count = 30000, density = () => 1, colorA = 0xa8c870, colorB = 0xd2d878, height = 0.5, chunk = 28, fadeFar = 46 }) {
  const n = Math.round(count * quality.grass); if (n < 10) return { meshes: [] };
  const geo = tuftGeometry(rng, height), mat = applyWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), { amp: 0.22, hScale: 1 / height, freq: 1.7, fadeFar, key: 'grass' });
  const chunks = new Map(), cA = new THREE.Color(colorA), cB = new THREE.Color(colorB), col = new THREE.Color();
  let placed = 0, tries = 0;
  while (placed < n && tries++ < n * 4) {
    const x = (rng.next() * 2 - 1) * extent, z = (rng.next() * 2 - 1) * extent; if (x * x + z * z > extent * extent) continue;
    const d = density(x, z); if (d <= 0 || rng.next() > d) continue;
    const k = `${Math.floor(x / chunk)},${Math.floor(z / chunk)}`; (chunks.get(k) ?? chunks.set(k, []).get(k)).push([x, z]); placed++;
  }
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), meshes = [];
  for (const list of chunks.values()) {
    const im = new THREE.InstancedMesh(geo, mat, list.length); im.receiveShadow = true; im.castShadow = false;
    list.forEach(([x, z], i) => { q4.setFromAxisAngle(up, rng.next() * TAU); const s = rng.range(0.7, 1.5); s3.set(s, s * rng.range(0.8, 1.35), s); p3.set(x, field.height(x, z) - 0.04, z); m4.compose(p3, q4, s3); im.setMatrixAt(i, m4);
      const t = noise2(x * 0.05, z * 0.05) * 0.5 + 0.5; col.copy(cA).lerp(cB, clamp(t * 0.8 + rng.next() * 0.35, 0, 1)); const v = 0.8 + rng.next() * 0.3; im.setColorAt(i, col.multiplyScalar(v)); });
    im.computeBoundingSphere(); im.boundingSphere.radius += 2; parent.add(im); meshes.push(im);
  }
  return { meshes, count: placed };
}

// ----------------------------------------------------------------------------- flowers
function flowerGeos(kind, rng) {
  const stemH = kind === 'spike' ? 0.9 : kind === 'poppy' ? 0.7 : 0.5;
  const stem = tube([[0, 0, 0], [rng.range(-0.04, 0.04), stemH * 0.5, 0], [0, stemH, 0]], 0.012, 0.008, 4, 3); paint(stem, 0x6a9a4c, 0.1, 1);
  const leaf = new THREE.PlaneGeometry(0.1, 0.22, 1, 1); xform(leaf, [0.05, 0.14, 0], [0.6, 0, -0.5]); paint(leaf, 0x7aac56, 0.1, 2);
  const leaf2 = leaf.clone(); xform(leaf2, [0, 0, 0], [0, 2.4, 0]);
  const stemAll = merge([stem, leaf, leaf2]); const heads = [], centers = [];
  if (kind === 'daisy') { for (let i = 0; i < 10; i++) { const p = new THREE.PlaneGeometry(0.05, 0.13, 1, 1); p.translate(0, 0.075, 0); xform(p, [0, stemH, 0], [Math.PI / 2 - 0.35, (i / 10) * TAU, 0]); paint(p, 0xffffff, 0.03, i); heads.push(p); } const c = new THREE.SphereGeometry(0.035, 6, 4); c.scale(1, 0.6, 1); xform(c, [0, stemH + 0.02, 0]); paint(c, 0xf2c640, 0.05, 3); centers.push(c); }
  else if (kind === 'bell') { const c = new THREE.SphereGeometry(0.075, 8, 6, 0, TAU, Math.PI / 2, Math.PI / 2); c.scale(1, 1.3, 1); xform(c, [0, stemH, 0], [Math.PI, 0, 0.1]); paint(c, 0xffffff, 0.03, 4); heads.push(c); const s = new THREE.SphereGeometry(0.02, 5, 4); xform(s, [0, stemH - 0.06, 0]); paint(s, 0xf0e0a0, 0, 1); centers.push(s); }
  else if (kind === 'spike') { for (let i = 0; i < 7; i++) { const t = i / 6, s = new THREE.IcosahedronGeometry(0.055 * (1 - t * 0.55), 0); xform(s, [Math.sin(i * 2.4) * 0.025, stemH * 0.55 + t * stemH * 0.55, Math.cos(i * 2.4) * 0.025]); paint(s, 0xffffff, 0.05, i); heads.push(s); } const c = new THREE.SphereGeometry(0.01, 4, 3); xform(c, [0, stemH * 1.12, 0]); paint(c, 0xffffff, 0, 2); centers.push(c); }
  else { for (let i = 0; i < 5; i++) { const p = new THREE.SphereGeometry(0.07, 7, 5); p.scale(1, 0.35, 1); xform(p, [Math.cos(i * 1.256) * 0.07, stemH + 0.01, Math.sin(i * 1.256) * 0.07], [0.35 * Math.cos(i * 1.256), 0, 0.35 * Math.sin(i * 1.256)]); paint(p, 0xffffff, 0.04, i); heads.push(p); } const c = new THREE.SphereGeometry(0.035, 6, 4); xform(c, [0, stemH + 0.01, 0]); paint(c, 0x2a1d1a, 0, 1); centers.push(c); }
  return { stem: stemAll, head: merge(heads), center: merge(centers) };
}
/** patches: [{x,z,r,count,kind,colors:[hex..]}] — gaussian clusters look like real flower drifts. */
export function plantFlowers({ parent, field, rng, quality, patches, accept = () => true, wind = 0.18 }) {
  const kinds = {}, buckets = new Map();
  for (const p of patches) { const n = Math.round(p.count * quality.flowers); const cols = (p.colors ?? [0xffffff]).map(c => new THREE.Color(c));
    for (let i = 0; i < n; i++) { const a = rng.next() * TAU, d = Math.abs((rng.next() + rng.next() + rng.next()) / 1.5 - 1) * p.r, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; if (!accept(x, z)) continue;
      const key = p.kind; (buckets.get(key) ?? buckets.set(key, []).get(key)).push({ x, z, c: cols[Math.floor(rng.next() * cols.length)], s: p.scale ?? 1 }); } }
  const stemMat = applyWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), { amp: wind, hScale: 1.4, freq: 1.9, key: 'fs' });
  const headMat = applyWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), { amp: wind, hScale: 1.4, freq: 1.9, key: 'fh' });
  const cenMat = applyWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), { amp: wind, hScale: 1.4, freq: 1.9, key: 'fc' });
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), meshes = [];
  for (const [kind, list] of buckets) {
    const g = kinds[kind] ??= flowerGeos(kind, new Rng(7 + kind.length)), chunks = new Map();
    for (const f of list) { const k = `${Math.floor(f.x / 40)},${Math.floor(f.z / 40)}`; (chunks.get(k) ?? chunks.set(k, []).get(k)).push(f); }
    for (const cl of chunks.values()) { const mk = (geo, mat, tinted) => { const im = new THREE.InstancedMesh(geo, mat, cl.length); im.receiveShadow = true; return im; };
      const a = mk(g.stem, stemMat), b = mk(g.head, headMat), c = mk(g.center, cenMat);
      cl.forEach((f, i) => { q4.setFromAxisAngle(up, rng.next() * TAU); const s = f.s * rng.range(0.8, 1.5); s3.set(s, s * rng.range(0.9, 1.3), s); p3.set(f.x, field.height(f.x, f.z) - 0.02, f.z); m4.compose(p3, q4, s3); a.setMatrixAt(i, m4); b.setMatrixAt(i, m4); c.setMatrixAt(i, m4); b.setColorAt(i, f.c); });
      for (const im of [a, b, c]) { im.computeBoundingSphere(); im.boundingSphere.radius += 1; parent.add(im); meshes.push(im); } }
  }
  return { meshes };
}

// ----------------------------------------------------------------------------- bushes & rocks
export function plantBushes({ parent, textures, quality, rng, placements, palette = [0xa8cc80, 0x95bd70, 0xbad88a], berry = null, tex = 'leaf' }) {
  const variants = [0, 1, 2].map(v => { const r = new Rng(40 + v), parts = []; const n = r.int(4, 6); for (let i = 0; i < n; i++) { const g = lump(r.range(0.45, 0.8), quality.lumpDetail, 0.3, 1.6, v * 9 + i, [1, 0.8, 1]); xform(g, [r.range(-0.6, 0.6), r.range(0.25, 0.65), r.range(-0.6, 0.6)]); paint(g, palette[i % palette.length], 0.1, i + v); bakeAO(g, { minY: 0, maxY: 1.2, strength: 0.6 }); parts.push(g); } return boxUV(merge(parts), 1.4); });
  const mat = applyWind(new THREE.MeshStandardMaterial({ map: textures[tex], vertexColors: true, roughness: 0.85 }), { amp: 0.05, hScale: 1.2, freq: 1.4, key: 'bush' });
  const by = [[], [], []]; placements.forEach((p, i) => by[i % 3].push(p)); const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), meshes = [];
  by.forEach((list, v) => { if (!list.length) return; const im = new THREE.InstancedMesh(variants[v], mat, list.length); im.castShadow = true; im.receiveShadow = true;
    list.forEach((p, i) => { q4.setFromAxisAngle(up, rng.next() * TAU); const s = (p.scale ?? 1) * rng.range(0.8, 1.4); s3.set(s, s * rng.range(0.85, 1.2), s); p3.set(p.x, p.y - 0.05, p.z); m4.compose(p3, q4, s3); im.setMatrixAt(i, m4); const t = rng.range(0.85, 1.1); im.setColorAt(i, col.setRGB(t, t, t * rng.range(0.9, 1.05))); });
    im.computeBoundingSphere(); im.boundingSphere.radius += 1; parent.add(im); meshes.push(im); });
  return { meshes };
}
export function makeRockGeometries(rng, count = 5, { mossy = true } = {}) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const g = lump(1, 2, 0.42, 1.2, i * 5.3 + 2, [rng.range(1.0, 1.35), rng.range(0.55, 0.85), rng.range(0.85, 1.15)], 0.0);
    // sharpen: flat-ish faces for a chiselled look
    const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k); p.setXYZ(k, Math.round(x * 5) / 5 * 0.4 + x * 0.6, Math.max(y, -0.28), Math.round(z * 5) / 5 * 0.4 + z * 0.6); }
    g.computeVertexNormals(); const ng = g.index ? g.toNonIndexed() : g; ng.computeVertexNormals(); const pos = ng.attributes.position, nor = ng.attributes.normal, cols = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) { const up = nor.getY(k), moss = mossy ? smoothstep(0.55, 0.9, up) * (0.5 + 0.5 * noise2(pos.getX(k) * 2 + i, pos.getZ(k) * 2)) : 0; const v = 0.78 + 0.25 * (noise2(pos.getX(k) * 3, pos.getY(k) * 3 + i) * 0.5 + 0.5); cols[k * 3] = lerp(v, 0.45, moss); cols[k * 3 + 1] = lerp(v * 0.98, 0.62, moss); cols[k * 3 + 2] = lerp(v * 0.93, 0.3, moss); }
    ng.setAttribute('color', new THREE.BufferAttribute(cols, 3)); out.push(boxUV(ng, 0.35));
  }
  return out;
}
export function plantRocks({ parent, textures, rng, placements, variants = 5, tintColor = 0xffffff, mossy = true }) {
  const geos = makeRockGeometries(new Rng(11), variants, { mossy }), mat = new THREE.MeshStandardMaterial({ map: textures.rock, vertexColors: true, roughness: 0.93, color: tintColor });
  const by = geos.map(() => []); placements.forEach((p, i) => by[i % variants].push(p)); const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), col = new THREE.Color(), meshes = [], colliders = [];
  by.forEach((list, v) => { if (!list.length) return; const im = new THREE.InstancedMesh(geos[v], mat, list.length); im.castShadow = true; im.receiveShadow = true;
    list.forEach((p, i) => { const s = p.scale ?? 1, sy = p.sy ?? rng.range(0.8, 1.2); e4.set(rng.range(-0.15, 0.15), rng.next() * TAU, rng.range(-0.15, 0.15)); q4.setFromEuler(e4); s3.set(s * rng.range(0.9, 1.2), s * sy, s * rng.range(0.9, 1.2)); p3.set(p.x, p.y + (p.sink ?? 0.15) * s * -1 + 0.0, p.z); m4.compose(p3, q4, s3); im.setMatrixAt(i, m4); const t = rng.range(0.88, 1.08); im.setColorAt(i, col.setRGB(t, t, t)); if (p.collide !== false) colliders.push({ x: p.x, z: p.z, r: s * 0.95, kind: 'rock' }); });
    im.computeBoundingSphere(); parent.add(im); meshes.push(im); });
  return { meshes, colliders };
}
/** Cattails + lily pads at the water margin. */
export function plantWaterEdge({ parent, field, rng, quality, center = [0, 0], extent = 120, reeds = 300, pads = 60, padColor = 0x5f9a58 }) {
  const meshes = []; const L = field.cfg.waterLevel;
  const reedG = merge((() => { const out = []; for (let i = 0; i < 3; i++) { const t = tube([[0, 0, 0], [0.04 * (i - 1), 0.7, 0.03], [0.08 * (i - 1), 1.35 + i * 0.12, 0]], 0.014, 0.006, 4, 3); xform(t, [(i - 1) * 0.05, 0, i * 0.03]); paint(t, 0x6f9448, 0.1, i); out.push(t); const c = new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6); xform(c, [0.08 * (i - 1) + (i - 1) * 0.05, 1.3 + i * 0.12, i * 0.03]); paint(c, 0x5a3a24, 0.1, i); out.push(c); } return out; })());
  const reedPts = []; let tries = 0, n = Math.round(reeds * quality.flowers);
  while (reedPts.length < n && tries++ < n * 40) { const x = center[0] + (rng.next() * 2 - 1) * extent, z = center[1] + (rng.next() * 2 - 1) * extent; const d = field.cfg.waterLevel - field.height(x, z); if (d > -0.9 && d < 0.35 && field.slope(x, z) < 0.12) reedPts.push([x, z]); }
  const padPts = []; tries = 0; const np = Math.round(pads * quality.flowers);
  while (padPts.length < np && tries++ < np * 60) { const x = center[0] + (rng.next() * 2 - 1) * extent, z = center[1] + (rng.next() * 2 - 1) * extent; const d = field.cfg.waterLevel - field.height(x, z); if (d > 0.25 && d < 1.2) padPts.push([x, z]); }
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  if (reedPts.length) { const rm = new THREE.InstancedMesh(reedG, applyWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), { amp: 0.14, hScale: 0.8, freq: 1.5, key: 'reed' }), reedPts.length); reedPts.forEach(([x, z], i) => { q4.setFromAxisAngle(up, rng.next() * TAU); const s = rng.range(0.7, 1.4); s3.set(s, s * rng.range(0.8, 1.3), s); p3.set(x, field.height(x, z) - 0.05, z); m4.compose(p3, q4, s3); rm.setMatrixAt(i, m4); }); rm.computeBoundingSphere(); rm.castShadow = false; parent.add(rm); meshes.push(rm); }
  if (padPts.length) { const pg = new THREE.CircleGeometry(0.42, 14, 0.4, Math.PI * 1.85); pg.rotateX(-Math.PI / 2); const pm = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: padColor, roughness: 0.6, side: THREE.DoubleSide }), padPts.length);
    padPts.forEach(([x, z], i) => { q4.setFromAxisAngle(up, rng.next() * TAU); const s = rng.range(0.6, 1.5); s3.set(s, 1, s); p3.set(x, L + 0.025, z); m4.compose(p3, q4, s3); pm.setMatrixAt(i, m4); }); pm.computeBoundingSphere(); pm.receiveShadow = true; parent.add(pm); meshes.push(pm);
    // a few blossoms on the pads
    const fl = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 7, 5), new THREE.MeshStandardMaterial({ color: 0xffd6e8, roughness: 0.5, emissive: 0x442233, emissiveIntensity: 0.2 }), Math.ceil(padPts.length / 5)); for (let i = 0; i < fl.count; i++) { const [x, z] = padPts[i * 5]; m4.makeScale(1, 0.7, 1).setPosition(x + 0.05, L + 0.1, z); fl.setMatrixAt(i, m4); } fl.computeBoundingSphere(); parent.add(fl); meshes.push(fl); }
  return { meshes };
}
