import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise2, fbm2 } from './MathUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
export function xform(geo, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  _e.set(rot[0], rot[1], rot[2]); _q.setFromEuler(_e); _m.compose(_p.set(pos[0], pos[1], pos[2]), _q, _s.set(scale[0], scale[1], scale[2]));
  geo.applyMatrix4(_m); return geo;
}
/** Give a geometry a flat vertex colour (and ensure uv/normal exist) so many can be merged. */
export function paint(geo, color, jitter = 0, seed = 0) {
  const n = geo.attributes.position.count; const c = new Float32Array(n * 3);
  const col = new THREE.Color(color);
  for (let i = 0; i < n; i++) { const j = jitter ? (noise2(i * 0.37 + seed, seed * 1.3) * jitter) : 0; c[i * 3] = col.r * (1 + j); c[i * 3 + 1] = col.g * (1 + j); c[i * 3 + 2] = col.b * (1 + j); }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!geo.attributes.normal) geo.computeVertexNormals();
  return geo;
}
export function merge(list) {
  const clean = list.map(g => { const x = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) x.deleteAttribute(k); return x; });
  const out = mergeGeometries(clean, false); if (!out) throw new Error('mergeGeometries failed (attribute mismatch)'); return out;
}
/** Per-triangle box-projected UVs (world-scale) so stone/wood textures keep texel density. */
export function boxUV(geo, scale = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo; const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i);
    const nx = (p.getY(i + 1) - ay) * (p.getZ(i + 2) - az) - (p.getZ(i + 1) - az) * (p.getY(i + 2) - ay);
    const ny = (p.getZ(i + 1) - az) * (p.getX(i + 2) - ax) - (p.getX(i + 1) - ax) * (p.getZ(i + 2) - az);
    const nz = (p.getX(i + 1) - ax) * (p.getY(i + 2) - ay) - (p.getY(i + 1) - ay) * (p.getX(i + 2) - ax);
    const X = Math.abs(nx), Y = Math.abs(ny), Z = Math.abs(nz);
    for (let k = 0; k < 3; k++) { const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k);
      let u, v; if (Y >= X && Y >= Z) { u = x; v = z; } else if (X >= Z) { u = z; v = y; } else { u = x; v = y; }
      uv[(i + k) * 2] = u * scale; uv[(i + k) * 2 + 1] = v * scale; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
/** Organic lump: displaced sphere with soft up-biased normals (reads as rounded foliage / rocks). */
export function lump(radius = 1, detail = 2, amp = 0.25, freq = 1.6, seed = 0, squash = [1, 1, 1], upBias = 0.35) {
  const g = new THREE.IcosahedronGeometry(1, detail); const p = g.attributes.position; const v = new THREE.Vector3();
  const pos = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3), nor = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const d = 1 + amp * fbm2(v.x * freq + seed, v.y * freq + v.z * freq * 0.7 + seed * 1.7, 3);
    pos.setXYZ(i, v.x * d * radius * squash[0], v.y * d * radius * squash[1], v.z * d * radius * squash[2]);
    nor.setXYZ(i, v.x, v.y * (1 + upBias) + upBias * 0.5, v.z);
  }
  g.setAttribute('position', pos); g.setAttribute('normal', nor);
  for (let i = 0; i < nor.count; i++) { v.set(nor.getX(i), nor.getY(i), nor.getZ(i)).normalize(); nor.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
/** Tapered, optionally curved tube (trunks, branches, vines). pts: array of [x,y,z], radii: [r0,r1]. */
export function tube(pts, r0, r1, radial = 7, segs = 8) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  const pos = [], nor = [], uv = [], idx = []; const frames = curve.computeFrenetFrames(segs, false);
  for (let i = 0; i <= segs; i++) { const t = i / segs, c = curve.getPointAt(t), r = r0 + (r1 - r0) * t;
    for (let j = 0; j <= radial; j++) { const a = (j / radial) * Math.PI * 2, s = Math.sin(a), co = Math.cos(a);
      const nx = co * frames.normals[i].x + s * frames.binormals[i].x, ny = co * frames.normals[i].y + s * frames.binormals[i].y, nz = co * frames.normals[i].z + s * frames.binormals[i].z;
      pos.push(c.x + nx * r, c.y + ny * r, c.z + nz * r); nor.push(nx, ny, nz); uv.push(j / radial, t * curve.getLength() * 0.5); } }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j, b = a + radial + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
/** Darken vertices toward the bottom / interior — cheap baked ambient occlusion. */
export function bakeAO(geo, { minY = 0, maxY = 1, strength = 0.5, center = null, radius = 1 } = {}) {
  const c = geo.attributes.color, p = geo.attributes.position; if (!c) return geo;
  for (let i = 0; i < c.count; i++) { let k = (p.getY(i) - minY) / Math.max(1e-4, maxY - minY); k = Math.min(1, Math.max(0, k));
    let ao = 1 - strength * (1 - k);
    if (center) { const d = Math.hypot(p.getX(i) - center[0], p.getZ(i) - center[2]) / radius; ao *= 1 - 0.25 * (1 - Math.min(1, d)); }
    c.setXYZ(i, c.getX(i) * ao, c.getY(i) * ao, c.getZ(i) * ao); }
  return geo;
}
export function tint(geo, mulFn) {
  const c = geo.attributes.color, p = geo.attributes.position;
  for (let i = 0; i < c.count; i++) { const m = mulFn(p.getX(i), p.getY(i), p.getZ(i), i); c.setXYZ(i, c.getX(i) * m[0], c.getY(i) * m[1], c.getZ(i) * m[2]); }
  return geo;
}
export { THREE };
