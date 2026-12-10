import * as THREE from 'three';
import { fbm2, ridged2, smoothstep, lerp, clamp, noise2 } from '../utils/MathUtils.js';

/** A densely sampled polyline with fast distance queries (used for paths and streams). */
export class Polyline {
  constructor(points, { smooth = true, step = 1.2 } = {}) {
    let pts = points.map(p => new THREE.Vector2(p[0], p[1]));
    if (smooth && pts.length > 2) { const c = new THREE.SplineCurve(pts); const n = Math.max(8, Math.ceil(c.getLength() / step)); pts = c.getSpacedPoints(n); }
    this.pts = pts; this.minX = Infinity; this.maxX = -Infinity; this.minZ = Infinity; this.maxZ = -Infinity;
    for (const p of pts) { this.minX = Math.min(this.minX, p.x); this.maxX = Math.max(this.maxX, p.x); this.minZ = Math.min(this.minZ, p.y); this.maxZ = Math.max(this.maxZ, p.y); }
  }
  /** Distance from (x,z) to the line; also returns nearest param via out.t (0..1). */
  distance(x, z, out) {
    let best = Infinity, bt = 0; const P = this.pts, n = P.length - 1;
    for (let i = 0; i < n; i++) {
      const ax = P[i].x, az = P[i].y, bx = P[i + 1].x, bz = P[i + 1].y, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + dx * t - x, pz = az + dz * t - z, d = px * px + pz * pz;
      if (d < best) { best = d; bt = (i + t) / n; }
    }
    if (out) out.t = bt; return Math.sqrt(best);
  }
  pointAt(t) { const f = clamp(t, 0, 1) * (this.pts.length - 1), i = Math.min(this.pts.length - 2, Math.floor(f)), k = f - i; return [lerp(this.pts[i].x, this.pts[i + 1].x, k), lerp(this.pts[i].y, this.pts[i + 1].y, k)]; }
  get length() { let l = 0; for (let i = 0; i < this.pts.length - 1; i++) l += this.pts[i].distanceTo(this.pts[i + 1]); return l; }
}

/**
 * Analytic heightfield. Everything that needs "the ground" (mesh, plants, player, interactables, water depth)
 * queries this one function, so nothing can disagree about where the ground is.
 */
export class TerrainField {
  constructor(cfg) {
    this.cfg = Object.assign({ seed: 1, size: 360, base: () => 0, paths: [], pathWidth: 3, cobblePaths: [], cobbleWidth: 2.6, waterLevel: -10, waters: [], flats: [], bowl: { r0: 90, r1: 150, h: 40 }, bank: 5, pits: [] }, cfg);
    this.paths = this.cfg.paths.map(p => (p instanceof Polyline ? p : new Polyline(p)));
    this.cobbles = this.cfg.cobblePaths.map(p => (p instanceof Polyline ? p : new Polyline(p)));
    this.waters = this.cfg.waters.map(w => w.pts ? { ...w, line: new Polyline(w.pts) } : w);
    this._o = {}; this._floor = this.cfg.waters.length ? (this.cfg.groundFloor ?? this.cfg.waterLevel + 0.45) : null;
  }
  pathMask(x, z) { let m = 0; const w = this.cfg.pathWidth; for (const p of this.paths) { if (x < p.minX - w * 2 || x > p.maxX + w * 2 || z < p.minZ - w * 2 || z > p.maxZ + w * 2) continue; const d = p.distance(x, z); m = Math.max(m, 1 - smoothstep(w * 0.45, w * 0.5 + 1.1, d)); } return m; }
  cobbleMask(x, z) { let m = 0; const w = this.cfg.cobbleWidth; for (const p of this.cobbles) { if (x < p.minX - w * 2 || x > p.maxX + w * 2 || z < p.minZ - w * 2 || z > p.maxZ + w * 2) continue; const d = p.distance(x, z); m = Math.max(m, 1 - smoothstep(w * 0.5, w * 0.5 + .5, d)); } return m; }
  /** Signed distance to nearest water edge (negative = inside water body). */
  waterSdf(x, z) {
    let best = 1e9;
    for (const w of this.waters) {
      let d;
      if (w.line) d = w.line.distance(x, z) - w.width * 0.5 * (1 + 0.25 * noise2(x * 0.15, z * 0.15));
      else { const dx = x - w.x, dz = z - w.z, a = Math.atan2(dz, dx); const r = w.r * (1 + 0.18 * noise2(Math.cos(a) * 1.7 + w.x, Math.sin(a) * 1.7 + w.z)); d = Math.hypot(dx / (w.sx || 1), dz / (w.sz || 1)) - r; }
      if (d < best) best = d;
    }
    return best;
  }
  height(x, z) {
    const c = this.cfg; let h = c.base(x, z);
    if (this._floor !== null) { const tt = h - this._floor; h = this._floor + Math.log(1 + Math.exp(tt * 2.2)) / 2.2 * 0.92; } // soft floor: land never dips below the water table by accident
    for (const f of c.flats) { const d = Math.hypot(x - f.x, z - f.z); const t = 1 - smoothstep(f.r, f.r + f.blend, d); if (t > 0) h = lerp(h, f.h, t); }
    if (c.waters.length) {
      const d = this.waterSdf(x, z);
      if (d < c.bank) { const t = 1 - smoothstep(0, c.bank, d); h = lerp(h, c.waterLevel + 0.32 + 0.12 * noise2(x * 0.3, z * 0.3), t * 0.92); }
      if (d < 0) { const k = smoothstep(0, -(c.waterDepthRamp ?? 3), d); h = Math.min(h, c.waterLevel + 0.15 - (c.waterDepth ?? 1.4) * k); }
    }
    if (c.pits) for (const p of c.pits) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r) h -= p.depth * (1 - smoothstep(0, p.r, d)) ** 1.5; }
    const pm = this.pathMask(x, z); if (pm > 0) h -= 0.05 * pm;
    const r = Math.hypot(x, z), b = c.bowl;
    if (r > b.r0) { const t = smoothstep(b.r0, b.r1, r); h += (t ** 1.4) * b.h * (0.65 + 0.7 * ridged2(x * 0.02, z * 0.02, 3)); }
    return h;
  }
  normal(x, z, out = new THREE.Vector3(), e = 0.35) { const hL = this.height(x - e, z), hR = this.height(x + e, z), hD = this.height(x, z - e), hU = this.height(x, z + e); return out.set(hL - hR, 2 * e, hD - hU).normalize(); }
  slope(x, z) { const n = this.normal(x, z, this._n ??= new THREE.Vector3(), 0.5); return 1 - n.y; }
  depthAt(x, z) { return Math.max(0, this.cfg.waterLevel - this.height(x, z)); }
}

const NEUTRAL = new THREE.Color(0.92, 0.9, 0.86);
/** Terrain mesh: splat-blended grass / dirt / cobble / rock with baked AO tint. */
export function buildTerrainMesh(field, textures, { segments = 300, palette = {}, aoSpots = [], size = field.cfg.size, quality = {} } = {}) {
  const pal = Object.assign({ grassA: 0x6f9a3c, grassB: 0x97ac4a, dry: 0xb3aa56, deep: 0x3f6e32, dirt: 0xb9a07a, rock: 0xcfc6b8, wet: 0x5d6b3f }, palette);
  const cA = new THREE.Color(pal.grassA), cB = new THREE.Color(pal.grassB), cD = new THREE.Color(pal.dry), cDeep = new THREE.Color(pal.deep), cWet = new THREE.Color(pal.wet);
  const geo = new THREE.PlaneGeometry(size, size, segments, segments); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, n = p.count, col = new Float32Array(n * 3), spl = new Float32Array(n * 4), tmp = new THREE.Color(), nrm = new THREE.Vector3();
  const L = field.cfg.waterLevel;
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), z = p.getZ(i), h = field.height(x, z); p.setY(i, h);
    field.normal(x, z, nrm, 0.6); const slope = 1 - nrm.y, pm = field.pathMask(x, z), cm = field.cobbleMask(x, z);
    const patch = fbm2(x * 0.021 + 5, z * 0.021, 3) * 0.5 + 0.5, fine = fbm2(x * 0.11, z * 0.11, 2) * 0.5 + 0.5;
    tmp.copy(cA).lerp(cB, smoothstep(0.25, 0.8, patch)); tmp.lerp(cD, smoothstep(0.55, 0.95, fbm2(x * 0.012 - 9, z * 0.012 + 3, 2) * 0.5 + 0.5) * 0.7);
    tmp.lerp(cDeep, smoothstep(0.55, 0.9, fine) * 0.35);
    const wet = field.cfg.waters.length ? 1 - smoothstep(0, 4.5, field.waterSdf(x, z)) : 0; if (wet > 0) tmp.lerp(cWet, wet * 0.6);
    let rockW = smoothstep(0.26, 0.5, slope + (noise2(x * 0.3, z * 0.3) * 0.05)); const dirtW = clamp(pm * 0.95 + wet * 0.25 + smoothstep(.62, .9, fine) * 0.04, 0, 1) * (1 - rockW);
    const cobW = clamp(cm, 0, 1) * (1 - rockW); let grassW = clamp(1 - rockW - dirtW - cobW, 0, 1);
    if (h < L - 0.1) { tmp.set(0x5c5642); rockW *= 0.5; }
    tmp.lerp(NEUTRAL, clamp(cobW * 0.95 + dirtW * 0.7 + rockW * 0.6, 0, 1));
    let ao = 1; for (const s of aoSpots) { const d = Math.hypot(x - s.x, z - s.z); if (d < s.r) ao *= 1 - (s.strength ?? 0.28) * (1 - d / s.r) ** 1.4; }
    ao *= 1 - 0.18 * smoothstep(0.1, 0.4, slope);
    if (pm > 0.2) tmp.lerp(new THREE.Color(pal.dirt), pm * 0.45);
    if (rockW > 0.3) tmp.lerp(new THREE.Color(pal.rock), rockW * 0.5);
    col[i * 3] = tmp.r * ao; col[i * 3 + 1] = tmp.g * ao; col[i * 3 + 2] = tmp.b * ao;
    const s = grassW + dirtW + cobW + rockW || 1; spl[i * 4] = grassW / s; spl[i * 4 + 1] = dirtW / s; spl[i * 4 + 2] = cobW / s; spl[i * 4 + 3] = rockW / s;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('splat', new THREE.BufferAttribute(spl, 4)); geo.deleteAttribute('uv'); geo.computeVertexNormals();
  // replace coarse mesh normals with analytic ones for crisper lighting
  const nn = geo.attributes.normal; for (let i = 0; i < n; i++) { field.normal(p.getX(i), p.getZ(i), nrm, 0.5); nn.setXYZ(i, nrm.x, nrm.y, nrm.z); }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGrass = { value: textures.grass }; sh.uniforms.uDirt = { value: textures.dirt }; sh.uniforms.uCobble = { value: textures.cobble }; sh.uniforms.uRock = { value: textures.rock };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 splat; varying vec4 vSplat; varying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vWP = position; vWN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSplat; varying vec3 vWP; varying vec3 vWN; uniform sampler2D uGrass; uniform sampler2D uDirt; uniform sampler2D uCobble; uniform sampler2D uRock;')
      .replace('#include <map_fragment>', `
        vec2 w = vWP.xz;
        vec3 g = texture2D(uGrass, w*0.16).rgb*0.5 + texture2D(uGrass, w*0.037+vec2(.31,.17)).rgb*0.5;
        vec3 d = texture2D(uDirt, w*0.2).rgb*0.6 + texture2D(uDirt, w*0.045).rgb*0.4;
        vec3 c = texture2D(uCobble, w*0.28).rgb;
        vec3 an = pow(abs(normalize(vWN)), vec3(4.0)); an /= (an.x+an.y+an.z);
        vec3 r = texture2D(uRock, vWP.zy*0.11).rgb*an.x + texture2D(uRock, w*0.11).rgb*an.y + texture2D(uRock, vWP.xy*0.11).rgb*an.z;
        diffuseColor.rgb *= (g*vSplat.x + d*vSplat.y + c*vSplat.z + r*vSplat.w) * 1.15;`);
  };
  mat.userData.noShare = true;
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.castShadow = !!quality.terrainShadows; mesh.name = 'terrain'; mesh.frustumCulled = false; mesh.userData.noOcclude = true;
  return mesh;
}

/** Layered distant ridges so the horizon has scale. Rings sit outside the playable bowl. */
export function buildBackdrop({ radius = 520, layers = 3, colors = [0x8fa6ad, 0x7b94a0, 0x677f90], height = 140, seed = 3, snow = true, fogColor = 0xbcd0d4 } = {}) {
  const group = new THREE.Group(); group.name = 'backdrop';
  for (let l = 0; l < layers; l++) {
    const r0 = radius + l * 140, seg = 220, rows = 6, pos = [], col = [], idx = []; const c = new THREE.Color(colors[l % colors.length]); const fog = new THREE.Color(fogColor);
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, rr = r0 + j * 60 + (j > 0 ? 40 : -40); const nx = Math.cos(a) * 2.2 + l * 9 + seed, nz = Math.sin(a) * 2.2 + l * 4;
      const ridge = Math.pow(ridged2(nx, nz, 4), 1.7), big = 0.45 + 0.55 * (fbm2(nx * 0.5, nz * 0.5, 2) * 0.5 + 0.5);
      let h = ridge * height * big * (1 + l * 0.18) * (1 - j / (rows + 1) * 0.9) - 10 + (j === 0 ? -60 : 0);
      pos.push(Math.cos(a) * rr, h, Math.sin(a) * rr);
      const shade = 0.75 + 0.25 * smoothstep(0, height * 0.9, h), k = new THREE.Color().copy(c).multiplyScalar(shade);
      const snowK = snow ? smoothstep(height * 0.62, height * 0.82, h) : 0; k.lerp(new THREE.Color(0xf1f4f2), snowK * 0.85); k.lerp(fog, 0.18 * l);
      col.push(k.r, k.g, k.b);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false, side: THREE.DoubleSide })); m.frustumCulled = false; m.userData.noOcclude = true; group.add(m);
  }
  return group;
}
