import * as THREE from 'three';
import { Realm, tick } from './Realm.js';
import { TAU, Rng } from '../utils/MathUtils.js';
import { merge, boxUV, xform, tube } from '../utils/GeometryUtils.js';
import { box, cyl, put, archGeometry } from '../environment/EnvironmentAssets.js';
import { AssetManager } from '../core/AssetManager.js';
import { Sky, ParticleField } from '../environment/Atmosphere.js';
import { buildBackdrop } from '../environment/Terrain.js';
import { Lighting } from '../environment/Lighting.js';
import { SHAPES } from '../content/constellations.js';
import { BOOKS } from '../content/original.js';

const WALL_H = 10, NAVE_X = 14, Z_N = -35, Z_S = 37, ROT = { x: 0, z: -47, r: 12.5 }, POD_Y = 3.0;
const BOOK_COLORS = [0x7a2f2f, 0x2f4a6e, 0x35603f, 0x8a6a2f, 0x4f3a6a, 0x6a3a2a, 0x2a4a4a, 0x8a4a3a, 0x3a3a5a, 0x5a2f3f, 0x6f6a45, 0x20303f];

/** Astral Archives — a vast, quiet library: nave, colonnades, side wings, raised galleries and a star-painted rotunda. */
export class AstralArchives extends Realm {
  constructor(game) { super(game, 'archives'); this.walkHalf = 60; this.surface = 'stone'; this.shelves = []; this.chandeliers = []; this.spinners = []; this.rng = new Rng(404); }
  get spawn() { return { x: 0, z: 32, yaw: 0 }; }
  surfaceAt(x, z) { return this.onDeck(x, z) && this.heightAt(x, z) > 0.5 && Math.abs(x) > 14 ? 'wood' : 'stone'; }
  isWalkable(x, z) {
    const R = (x0, x1, z0, z1) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
    if (R(-NAVE_X, NAVE_X, Z_N - 0.5, Z_S - 0.6)) return true; if (R(NAVE_X, 33.4, -6.6, 13.6) || R(-33.4, -NAVE_X, -6.6, 13.6)) return true;
    return Math.hypot(x - ROT.x, z - ROT.z) < ROT.r - 0.5;
  }
  async build(progress) {
    const G = this.game, rng = this.rng; progress(0.05, 'Dusting the shelves…');
    this.sky = new Sky({ top: 0x2b3f7a, mid: 0xd9a070, horizon: 0xffd2a0, ground: 0x7a6a52, sunDir: [-0.78, 0.38, 0.35], sunColor: 0xffc880, cloud: 0.4, cloudColor: 0xffe0c0, cloudShade: 0x9a7a88, haze: 1.4 }); this.scene.add(this.sky.mesh);
    this.lighting = new Lighting(this.scene, { sunDir: [-0.78, 0.38, 0.35], sunColor: 0xffc27a, sunIntensity: 5.2, skyColor: 0xffe2c0, groundColor: 0x6a4a30, hemiIntensity: 0.28, fillIntensity: 0.0, envIntensity: 0.12, fog: 0x2a2018, fogDensity: 0.0042, shadowRange: 52, shadowDepth: 120, ambient: 0.32 }, this.q);
    const baked = this.sky.bake(G.renderer.gl, 64); this.disposer.add(baked); this.scene.environment = baked.env; this.skyCube = baked.cube;
    G.renderer.setLook({ exposure: 1.1, sat: 1.1, contrast: 1.1, lift: [1.04, 0.98, 1.02], gain: [1.1, 1.01, 0.88], vignette: 0.36, bloom: 0.3 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 40), new THREE.MeshStandardMaterial({ color: 0x5f6a45, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.6; ground.receiveShadow = true; ground.userData.noOcclude = true; this.add(ground);
    this.backdrop = buildBackdrop({ radius: 420, layers: 3, colors: [0x9a8aa0, 0x7e7292, 0x65608a], height: 150, snow: true, fogColor: 0xcaa890 }); this.root.add(this.backdrop); this.backdrop.position.y = -12;
    this.fresco = this.makeFresco(); this.starFloor = this.makeStarFloor(); await tick(); progress(0.18, 'Raising the nave…');
    this.buildShell(); await tick(); progress(0.4, 'Setting out the shelves…'); this.buildColumns(); this.buildGalleries(); this.buildRotunda(); this.buildWings();
    progress(0.55, 'Filling the shelves…'); this.placeShelves(); this.flushShelves(); await tick();
    progress(0.72, 'Arranging the reading desks…'); this.buildFurniture(); this.buildLighting(); this.buildDiscoveries();
    this.addGateway({ x: 0, z: Z_S - 0.2, yaw: Math.PI, color: 0xd6b77e, y: 0 });
    this.updaters.push((dt, t) => { for (const s of this.spinners) s.update(dt, t); this.backdrop.position.x = G.player.pos.x * 0.98; this.backdrop.position.z = G.player.pos.z * 0.98; });
    this.dust = new ParticleField({ count: Math.round(420 * this.q.particles), box: [44, 13, 74], size: 0.05, color: 0xffe2b0, drift: [0.6, 0.25, 0.6], speed: 0.12, opacity: 0.55, minY: 0.5, seed: 12 }); this.root.add(this.dust.points); this.fields.push(this.dust);
    this.glints = new ParticleField({ count: Math.round(120 * this.q.particles), box: [30, 9, 40], size: 0.09, color: 0xbcd4ff, color2: 0xffe6b0, drift: [1.4, 0.8, 1.4], speed: 0.18, flicker: 0.9, opacity: 0.9, minY: 3, seed: 3 }); this.root.add(this.glints.points); this.fields.push(this.glints);
    progress(1, 'Ready');
  }
  // ---------- textures
  makeFresco() {
    const t = AssetManager.canvasTexture(1024, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0f1840'); g.addColorStop(1, '#232a62'); c.fillStyle = g; c.fillRect(0, 0, w, h); const r = new Rng(5);
      for (let i = 0; i < 420; i++) { c.fillStyle = `rgba(255,${220 + r.range(0, 35)},${170 + r.range(0, 60)},${r.range(0.25, 0.9)})`; c.beginPath(); c.arc(r.range(0, w), r.range(0, h), r.range(0.6, 2.2), 0, TAU); c.fill(); }
      c.strokeStyle = 'rgba(214,183,126,.55)'; c.lineWidth = 2; for (let k = 1; k <= 3; k++) { c.beginPath(); c.arc(w * 0.5, h * 0.5, k * h * 0.15, 0, TAU); c.stroke(); }
      const ids = Object.keys(SHAPES); ids.forEach((id, i) => { const s = SHAPES[id], cx = ((i + 0.5) / ids.length) * w, cy = h * (0.3 + 0.4 * ((i % 2) ? 0.7 : 0.3)), sc = 70; c.strokeStyle = 'rgba(255,230,170,.75)'; c.lineWidth = 2; for (const [a, b] of s.lines) { c.beginPath(); c.moveTo(cx + s.stars[a][0] * sc, cy - s.stars[a][1] * sc); c.lineTo(cx + s.stars[b][0] * sc, cy - s.stars[b][1] * sc); c.stroke(); } for (const [x, y, m] of s.stars) { c.fillStyle = '#fff4d0'; c.beginPath(); c.arc(cx + x * sc, cy - y * sc, 2 + m * 3, 0, TAU); c.fill(); } });
    }, { repeat: false }); t.wrapS = t.wrapT = THREE.RepeatWrapping; this.disposer.add(t); return t;
  }
  makeStarFloor() { const t = AssetManager.canvasTexture(512, (c, w) => { c.fillStyle = '#d8cdb0'; c.fillRect(0, 0, w, w); c.translate(w / 2, w / 2); c.strokeStyle = '#3a4a5a'; c.lineWidth = 4; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(0, 0, 230 - k * 40, 0, TAU); c.stroke(); } c.fillStyle = '#b89a5a'; c.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r = i % 2 ? 70 : 200; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); c.strokeStyle = '#3a4a5a'; c.stroke(); }); this.disposer.add(t); return t; }
  // ---------- shell
  wall({ ax, az, bx, bz, h = WALL_H, t = 1.2, openings = [], mat = this.M.stone }) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz), rot = -Math.atan2(dz, dx), ux = dx / len, uz = dz / len; const ops = [...openings].sort((a, b) => a.s0 - b.s0); let cur = 0; const segs = [];
    const piece = (s0, s1, y0, y1, collide) => { if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return; const m = box(s1 - s0, y1 - y0, t, mat, 0.25); const mid = (s0 + s1) / 2; put(m, ax + ux * mid, (y0 + y1) / 2, az + uz * mid, rot); this.occluders.add(m); if (collide) segs.push([s0, s1]); };
    for (const o of ops) { piece(cur, o.s0, 0, h, true); piece(o.s0, o.s1, 0, o.y0, o.y0 > 0.5); piece(o.s0, o.s1, o.y1, h, false); cur = o.s1; } piece(cur, len, 0, h, true);
    const merged = []; for (const s of segs) { const l = merged[merged.length - 1]; if (l && Math.abs(l[1] - s[0]) < 0.01) l[1] = s[1]; else merged.push([...s]); }
    for (const [s0, s1] of merged) { const mid = (s0 + s1) / 2; this.game.collision.addBox({ cx: ax + ux * mid, cz: az + uz * mid, hx: (s1 - s0) / 2, hz: t / 2, rot, id: 'wall' }); }
  }
  windowAt(side, z, w = 2.6) { const M = this.M, x = side * (NAVE_X + 0.5); const y0 = 5.2, y1 = 9.6; const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; this.add(g);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, y1 - y0), M.glass); glass.position.set(0, (y0 + y1) / 2, 0); glass.userData.noOcclude = true; g.add(glass);
    for (const x2 of [-w / 6, w / 6]) g.add(put(box(0.05, y1 - y0, 0.12, M.brass), x2, (y0 + y1) / 2, 0, 0, false)); g.add(put(box(w, 0.05, 0.12, M.brass), 0, (y0 + y1) / 2 + 0.6, 0, 0, false));
    const arch = new THREE.Mesh(archGeometry(w / 2, w / 2 + 0.4, 1.3), M.stone); arch.position.set(0, y1, 0); g.add(arch); arch.castShadow = false; return { s0: 0, s1: 0 }; }
  buildShell() {
    const M = this.M, L = Z_S - Z_N; const floor = box(NAVE_X * 2 + 0.4, 0.3, L + 0.2, M.marble, 0.125); put(floor, 0, -0.15, (Z_N + Z_S) / 2, 0, false); this.add(floor);
    const wins = [-28, -20, -12, 17, 25, 33]; const gate = [{ s0: 0, s1: 0, y0: 0, y1: 0 }];
    for (const side of [-1, 1]) {
      const x = side * (NAVE_X + 0.6), ops = []; // wall runs along z from Z_N to Z_S; s measured from Z_N
      for (const z of wins) ops.push({ s0: z - 1.3 - Z_N, s1: z + 1.3 - Z_N, y0: 5.2, y1: 9.6 }); ops.push({ s0: -2 - Z_N, s1: 9 - Z_N, y0: 0, y1: 7 });
      this.wall({ ax: x, az: Z_N, bx: x, bz: Z_S, openings: ops }); for (const z of wins) this.windowAt(side, z);
      const lintel = new THREE.Mesh(archGeometry(5.5, 6.2, 1.5), M.stone); lintel.position.set(x, 7, 3.5); lintel.rotation.y = Math.PI / 2; this.add(lintel);
    }
    this.wall({ ax: -NAVE_X - 1.2, az: Z_N - 0.6, bx: NAVE_X + 1.2, bz: Z_N - 0.6, t: 1.2, openings: [{ s0: NAVE_X + 1.2 - 5.4, s1: NAVE_X + 1.2 + 5.4, y0: 0, y1: 9.2 }] });
    this.wall({ ax: -NAVE_X - 1.2, az: Z_S + 0.6, bx: NAVE_X + 1.2, bz: Z_S + 0.6, t: 1.2, openings: [{ s0: NAVE_X + 1.2 - 2.0, s1: NAVE_X + 1.2 + 2.0, y0: 0, y1: 4.6 }] });
    // vault: elliptical barrel with fresco, double-sided so it also casts shadows
    const R = NAVE_X + 1.2, seg = 36, pos = [], uv = [], idx = [], nor = [];
    for (let j = 0; j <= 1; j++) for (let i = 0; i <= seg; i++) { const a = Math.PI * i / seg, x = -Math.cos(a) * R, y = WALL_H + Math.sin(a) * 6.5; pos.push(x, y, j ? Z_S : Z_N); uv.push(i / seg, j * 3); nor.push(Math.cos(a) * 0.5, -Math.sin(a), 0); }
    for (let i = 0; i < seg; i++) { const a = i, b = i + seg + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const vg = new THREE.BufferGeometry(); vg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); vg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); vg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); vg.setIndex(idx);
    const vm = new THREE.MeshStandardMaterial({ map: this.fresco, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x151c40, emissiveMap: this.fresco, emissiveIntensity: 0.55 }); vm.shadowSide = THREE.DoubleSide; this.vault = new THREE.Mesh(vg, vm); this.vault.castShadow = true; this.vault.userData.noOcclude = true; this.add(this.vault);
    // ribs
    for (let z = Z_N + 4; z < Z_S; z += 8) { const rib = new THREE.Mesh(new THREE.TorusGeometry(R, 0.28, 6, 36, Math.PI), M.stone); rib.scale.set(1, 6.5 / R, 1); rib.position.set(0, WALL_H, z); rib.userData.noOcclude = true; this.add(rib); }
    // cornice along each wall
    for (const s of [-1, 1]) { const c = box(0.9, 0.5, L, M.stoneDark, 0.3); put(c, s * (NAVE_X - 0.2), WALL_H - 0.25, (Z_N + Z_S) / 2, 0, false); this.add(c); }
  }
  buildColumns() {
    const M = this.M; for (const s of [-1, 1]) for (let z = -28; z <= 28; z += 8) { const x = s * 8; const sh = cyl(0.55, 0.62, 9.2, 14, M.stone, 0.3); put(sh, x, 4.6, z); const b = cyl(0.85, 0.95, 0.5, 14, M.stoneDark, 0.3); put(b, x, 0.25, z); const cap = box(1.5, 0.5, 1.5, M.stoneDark, 0.3); put(cap, x, 9.4, z); this.add(sh, b, cap); this.game.collision.addCircle({ x, z, r: 0.9, kind: 'column' }); }
    for (const s of [-1, 1]) for (let z = -24; z <= 24; z += 8) { const a = new THREE.Mesh(archGeometry(3.0, 3.6, 1.2), M.stone); a.position.set(s * 8, 9.6, z); a.rotation.y = Math.PI / 2; a.userData.noOcclude = true; this.add(a); }
  }
  buildGalleries() {
    const M = this.M; for (const s of [-1, 1]) {
      const cx = s * 11.35, cz = -21, hz = 10; const slab = box(5.1, POD_Y, hz * 2, M.stoneDark, 0.3); put(slab, cx, POD_Y / 2, cz); this.add(slab); this.game.collision.addBox({ cx: s * 8.45, cz, hx: 0.1, hz, id: 'balustrade' }); this.addDeck({ cx, cz, hx: 2.55, hz, y: POD_Y });
      const flo = box(5.1, 0.05, hz * 2, M.parquet, 0.125); put(flo, cx, POD_Y + 0.02, cz, 0, false); this.add(flo);
      for (let z = cz - hz; z <= cz + hz; z += 2) { const p = cyl(0.07, 0.07, 1.0, 6, M.brass); put(p, s * 8.5, POD_Y + 0.5, z); this.add(p); } this.add(put(box(0.14, 0.1, hz * 2, M.wood), s * 8.5, POD_Y + 1.0, cz));
      // stairs: 14 risers running north from z=-5.4
      const n = 14, rise = POD_Y / n; for (let i = 1; i <= n; i++) { const zc = -5.4 - (i - 0.5) * 0.4, y = rise * i; this.addDeck({ cx, cz: zc, hx: 2.55, hz: 0.2, y }); const st = box(5.1, y, 0.4, M.stone, 0.3); put(st, cx, y / 2, zc); this.add(st); }
      this.game.collision.addBox({ cx: s * 8.5, cz: -8.2, hx: 0.08, hz: 2.9, id: 'stair-rail' });
    }
  }
  buildRotunda() {
    const M = this.M, { x, z, r } = ROT; const gap = 0.44; const wallG = new THREE.CylinderGeometry(r, r, WALL_H, 48, 1, true, gap, TAU - gap * 2); const wm = new THREE.Mesh(boxUV(wallG, 0.25), new THREE.MeshStandardMaterial({ map: this.tex.ashlar, roughness: 0.92, side: THREE.DoubleSide })); wm.position.set(x, WALL_H / 2, z); wm.castShadow = true; this.add(wm); this.occluders.add(wm.clone());
    const n = 18; for (let i = 0; i < n; i++) { const a = gap + (i + 0.5) / n * (TAU - gap * 2), px = x + Math.sin(a) * (r + 0.3), pz = z + Math.cos(a) * (r + 0.3); this.game.collision.addBox({ cx: px, cz: pz, hx: (TAU - gap * 2) * r / n / 2 + 0.1, hz: 0.5, rot: a, id: 'rot-wall' }); }
    const floor = cyl(r, r, 0.3, 48, new THREE.MeshStandardMaterial({ map: this.starFloor, roughness: 0.35 }), 0.04); floor.geometry = (g => { const c = new THREE.CylinderGeometry(r, r, 0.3, 48); const uv = c.attributes.uv, p = c.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / (r * 2) + 0.5, p.getZ(i) / (r * 2) + 0.5); return c; })(); floor.position.set(x, -0.15, z); floor.receiveShadow = true; this.add(floor);
    const domeG = new THREE.SphereGeometry(r + 0.4, 48, 20, 0, TAU, 0.2, Math.PI / 2 - 0.2); const dm = new THREE.Mesh(domeG, new THREE.MeshStandardMaterial({ map: this.fresco, roughness: 0.9, side: THREE.BackSide, emissive: 0x151c40, emissiveMap: this.fresco, emissiveIntensity: 0.6 })); dm.position.set(x, WALL_H, z); dm.scale.y = 0.75; dm.castShadow = true; dm.material.shadowSide = THREE.FrontSide; dm.userData.noOcclude = true; this.add(dm);
    for (const [i, ry] of [[0, 0.2], [1, 0.6], [2, 1.0], [3, 1.4], [4, 1.8], [5, 2.2]]) { const rib = new THREE.Mesh(new THREE.TorusGeometry(r + 0.3, 0.2, 6, 28, Math.PI / 2 - 0.15), M.stone); rib.rotation.set(0, ry * (TAU / 3.2), 0); rib.rotation.x = 0; rib.position.set(x, WALL_H, z); rib.scale.y = 0.75; rib.rotation.z = Math.PI / 2 * 0; rib.visible = false; this.add(rib); }
    // dais: three concentric steps (circular decks)
    [[7.4, 0.4], [6.3, 0.8], [5.2, 1.2]].forEach(([rad, y]) => { const c = cyl(rad, rad + 0.05, y, 40, M.stoneDark, 0.3); put(c, x, y / 2, z); this.add(c); this.addDeck({ cx: x, cz: z, r: rad, y }); });
    // armillary, spinning above the dais
    const ar = new THREE.Group(); ar.position.set(x, 4.3, z - 2.2); this.add(ar); const ped = cyl(0.2, 0.4, 1.9, 10, M.stone); ped.position.set(x, 1.2 + 0.95, z - 2.2); this.add(ped); this.game.collision.addCircle({ x, z: z - 2.2, r: 0.55 });
    for (let i = 0; i < 4; i++) { const rg = new THREE.Mesh(new THREE.TorusGeometry(1.0 + i * 0.22, 0.03, 8, 64), M.brass); rg.rotation.set(i * 0.8, i * 0.5, 0); ar.add(rg); rg.userData.s = 0.25 + i * 0.1; }
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), M.glow(0xffd58a, 1.5)); ar.add(core); const pl = new THREE.PointLight(0xffd58a, 9, 26, 1.6); ar.add(pl); this.spinners.push({ update: (dt, t) => { ar.children.forEach(c => { if (c.userData.s) { c.rotation.x += dt * c.userData.s; c.rotation.z += dt * c.userData.s * 0.6; } }); ar.position.y = 4.3 + Math.sin(t * 0.7) * 0.1; } });
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.3, bench = box(2.4, 0.4, 0.6, M.stoneDark, 0.3); put(bench, x + Math.sin(a) * 9.8, 0.2, z + Math.cos(a) * 9.8, a); this.add(bench); this.game.collision.addBox({ cx: x + Math.sin(a) * 9.8, cz: z + Math.cos(a) * 9.8, hx: 1.2, hz: 0.35, rot: a + Math.PI / 2 * 0 });  }
    const sh = this.shafts ?? this.addShafts(); sh.add({ from: [x, WALL_H + 5.6, z], to: [x + 0.8, 1.2, z + 0.5], width: 5, color: 0xffe0b0, intensity: 0.13, seed: 1 });
  }
  buildWings() {
    const M = this.M; for (const s of [-1, 1]) {
      const cx = s * 24, cz = 3.5; const floor = box(20.2, 0.3, 20.4, M.parquet, 0.125); put(floor, cx, -0.15, cz, 0, false); this.add(floor);
      this.wall({ ax: s * 14.2, az: -6.8, bx: s * 34.4, bz: -6.8, t: 1.2, openings: [] }); this.wall({ ax: s * 14.2, az: 13.8, bx: s * 34.4, bz: 13.8, t: 1.2, openings: [{ s0: 7, s1: 11, y0: 4.2, y1: 8.6 }] }); this.wall({ ax: s * 34.4, az: -6.8, bx: s * 34.4, bz: 13.8, t: 1.2, openings: [{ s0: 6, s1: 14, y0: 3.4, y1: 8.6 }] });
      const roof = box(21.4, 0.6, 21.8, M.stoneDark, 0.3); put(roof, cx, WALL_H + 0.3, cz); roof.material = M.stoneDark; this.add(roof); roof.userData.noOcclude = true;
      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(20.4, 20.8), new THREE.MeshStandardMaterial({ map: this.fresco, roughness: 0.9, emissive: 0x151c40, emissiveMap: this.fresco, emissiveIntensity: 0.5 })); ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, WALL_H - 0.02, cz); this.add(ceil);
    }
  }
  // ---------- shelves
  addShelf(x, z, rotY, y = 0, tall = 4.4) { this.shelves.push({ x, z, rotY, y, tall }); this.game.collision.addBox({ cx: x, cz: z, hx: 1.25, hz: 0.28, rot: rotY, id: 'shelf' }); }
  placeShelves() {
    for (const s of [-1, 1]) {
      const wx = s * (NAVE_X - 0.3), rot = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      for (let z = -8.5; z >= -12.5; z -= 2.5) this.addShelf(wx, z - 0.0, rot, 0); for (let z = 14.5; z <= 35; z += 2.5) { if (Math.abs(z - 24) < 0.1 && s < 0) continue; this.addShelf(wx, z, rot); }
      for (let z = -17; z <= -14; z += 2.5) this.addShelf(wx, z, rot, POD_Y); for (let z = -30; z <= -26; z += 2.5) if (!(s < 0 && z > -29)) this.addShelf(wx, z, rot, POD_Y);
      for (const z of [18, 26, 34]) { for (let k = 0; k < 2; k++) this.addShelf(s * (10.3 + k * 2.5), z, 0 + (k ? Math.PI : 0), 0), 0; }
    }
    for (const s of [-1, 1]) { const wx = s * 33.7, rot = s > 0 ? -Math.PI / 2 : Math.PI / 2; for (const z of [-4.5, -2, 0.5, 11.5]) this.addShelf(wx, z, rot); for (let k = 0; k < 4; k++) { const x = s * (17 + k * 2.6); this.addShelf(x, -6.2, 0, 0); this.addShelf(x, 13.2, Math.PI, 0); } }
    { const { x, z, r } = ROT, gap = 0.5; for (let a = gap + 0.1; a < TAU - gap - 0.1; a += 0.215) { const px = x + Math.sin(a) * (r - 0.4), pz = z + Math.cos(a) * (r - 0.4); this.shelves.push({ x: px, z: pz, rotY: a + Math.PI, y: 0, tall: 4.4 }); this.game.collision.addBox({ cx: px, cz: pz, hx: 1.0, hz: 0.3, rot: a + Math.PI, id: 'rot-shelf' }); } }
  }
  flushShelves() {
    const M = this.M, W = 2.4, D = 0.5, H = 4.4; const parts = []; const mk = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); parts.push(g); };
    mk(0.07, H, D, -W / 2, H / 2, 0); mk(0.07, H, D, W / 2, H / 2, 0); mk(W, H, 0.04, 0, H / 2, -D / 2 + 0.02); for (let i = 0; i <= 5; i++) mk(W, 0.05, D, 0, 0.05 + i * 0.86, 0); mk(W + 0.2, 0.16, D + 0.1, 0, H + 0.08, 0.02);
    const frame = boxUV(merge(parts.map(g => { if (!g.attributes.uv) return g; return g; })), 0.7); const frames = new THREE.InstancedMesh(frame, M.woodDark, this.shelves.length); frames.castShadow = true; frames.receiveShadow = true;
    const books = []; const rng = new Rng(88); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    this.shelves.forEach((sh, i) => { e.set(0, sh.rotY, 0); q.setFromEuler(e); m4.compose(p.set(sh.x, sh.y, sh.z), q, s); frames.setMatrixAt(i, m4);
      const fx = Math.sin(sh.rotY), fz = Math.cos(sh.rotY), rx = Math.cos(sh.rotY), rz = -Math.sin(sh.rotY);
      for (let row = 0; row < 5; row++) { let u = -W / 2 + 0.1; const baseY = 0.075 + row * 0.86; while (u < W / 2 - 0.12) { const w = rng.range(0.035, 0.085), h = rng.range(0.28, 0.72), d = rng.range(0.22, 0.34); if (rng.chance(0.07)) { u += rng.range(0.1, 0.3); continue; } const lean = rng.chance(0.04) ? rng.range(-0.3, 0.3) : 0;
        books.push({ x: sh.x + rx * (u + w / 2) + fx * 0.04, y: sh.y + baseY + h / 2, z: sh.z + rz * (u + w / 2) + fz * 0.04, ry: sh.rotY, w, h, d, c: rng.pick(BOOK_COLORS), lean }); u += w + 0.004; } } });
    frames.instanceMatrix.needsUpdate = true; frames.computeBoundingSphere(); this.add(frames);
    const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.75 }), books.length); bm.receiveShadow = true; const col = new THREE.Color();
    books.forEach((b, i) => { e.set(0, b.ry, b.lean); q.setFromEuler(e); m4.compose(p.set(b.x, b.y, b.z), q, s.set(b.w, b.h, b.d)); bm.setMatrixAt(i, m4); col.setHex(b.c).multiplyScalar(0.8 + rng.next() * 0.45); bm.setColorAt(i, col); }); bm.computeBoundingSphere(); this.add(bm); this.bookCount = books.length;
  }
  // ---------- furniture
  desk(x, z, rot, { lamp = true, chair = true, y = 0 } = {}) {
    const M = this.M, g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; this.add(g);
    g.add(put(box(2.1, 0.09, 1.05, M.wood, 0.6), 0, 0.8, 0)); for (const s of [-1, 1]) g.add(put(box(0.08, 0.78, 0.95, M.woodDark, 0.6), s * 0.95, 0.39, 0)); g.add(put(box(1.9, 0.5, 0.04, M.woodDark, 0.6), 0, 0.5, -0.45)); g.add(put(box(0.5, 0.45, 0.9, M.woodDark, 0.6), 0.6, 0.55, 0));
    if (chair) { const ch = new THREE.Group(); ch.position.set(-0.2, 0, 0.95); ch.rotation.y = Math.PI + (Math.sin(x * 3 + z) * 0.35); g.add(ch); ch.add(put(box(0.5, 0.06, 0.5, M.wood), 0, 0.5, 0)); ch.add(put(box(0.5, 0.55, 0.05, M.wood), 0, 0.8, -0.23)); for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) ch.add(put(box(0.05, 0.5, 0.05, M.woodDark), a, 0.25, b)); this.game.collision.addCircle({ x: x + Math.sin(rot) * 0 + 0, z: z + 0.95 * Math.cos(rot), r: 0.3 }); }
    if (lamp) { const base = cyl(0.1, 0.12, 0.04, 10, M.brass); base.position.set(-0.7, 0.87, -0.2); g.add(base); const st = cyl(0.015, 0.015, 0.34, 6, M.brass); st.position.set(-0.7, 1.03, -0.2); g.add(st); const sh = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2e6a46, emissive: 0xffc870, emissiveIntensity: 0.6, roughness: 0.4, side: THREE.DoubleSide })); sh.position.set(-0.7, 1.2, -0.2); sh.rotation.z = 0.15; g.add(sh); const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), M.glow(0xfff0c0, 3)); bulb.position.set(-0.7, 1.16, -0.2); g.add(bulb); }
    this.game.collision.addBox({ cx: x, cz: z, hx: 1.05, hz: 0.52, rot, id: 'desk' }); return g;
  }
  bookObject(color = 0x7a2f2f) {
    const g = new THREE.Group(), cov = new THREE.MeshStandardMaterial({ color, roughness: 0.55 }); const b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.24), cov); g.add(b); const pg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.225), this.M.paper); pg.position.set(0.01, 0, 0.002); g.add(pg); const rib = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.005, 0.3), new THREE.MeshStandardMaterial({ color: 0xd6b77e, roughness: 0.4 })); rib.position.set(0.05, 0.04, 0); g.add(rib); const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.24), new THREE.MeshBasicMaterial({ visible: false })); g.add(clasp); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
  }
  pageObject(seed) {
    const r = new Rng(seed * 11), sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0.2, 0.01); for (let i = 0; i < 6; i++) sh.lineTo(0.2 + r.range(-0.012, 0.012), 0.01 + (i + 1) * 0.04); sh.lineTo(0.18, 0.27); sh.lineTo(0.02, 0.265); sh.lineTo(-0.005, 0.15); sh.lineTo(0, 0);
    const tex = AssetManager.canvasTexture(128, (c, w) => { c.fillStyle = '#efe3c4'; c.fillRect(0, 0, w, w); c.strokeStyle = 'rgba(70,50,30,.5)'; c.lineWidth = 2; const rr = new Rng(seed); for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(14, 24 + i * 15); c.lineTo(14 + rr.range(50, 98), 24 + i * 15 + rr.range(-2, 2)); c.stroke(); } }); this.disposer.add(tex);
    const g = new THREE.ShapeGeometry(sh); const pos = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 0.2, pos.getY(i) / 0.27); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide })); m.castShadow = true; return m;
  }
  buildFurniture() {
    const M = this.M; this.desk(-11.2, 20, Math.PI / 2, {}); this.desk(11.2, 28, -Math.PI / 2, {}); this.desk(11.2, 20.5, -Math.PI / 2, { lamp: false }); this.desk(-11.2, 30, Math.PI / 2, { lamp: false });
    this.desk(22, 2, 0, {}); this.desk(27.5, 8, Math.PI, {}); this.desk(-22.5, 8, 0.2, {}); this.desk(-28, 0, -Math.PI / 2, {});
    this.deskUnoccupied = this.desk(-31.2, 9.4, Math.PI * 0.6, { chair: false, lamp: false });
    const cx = 0, cz = -44.6, y = 1.2; const lec = new THREE.Group(); lec.position.set(cx, y, cz); this.add(lec); lec.add(put(box(0.9, 1.0, 0.7, M.woodDark), 0, 0.5, 0)); const top = put(box(1.1, 0.07, 0.8, M.wood), 0, 1.06, 0); top.rotation.x = -0.28; lec.add(top); this.game.collision.addBox({ cx, cz, hx: 0.6, hz: 0.45 }); this.lecternTop = [cx, y + 1.15, cz + 0.02];
    for (let i = 0; i < 3; i++) { const t = box(1.6, 0.06, 0.9, M.wood), tx = (i - 1) * 3.6 - 0, tz = 4; this.add(put(t, 14.4 * 0 + (i ? (i === 1 ? -4 : 4) : 0), 0.8, 24.6 * 0 + 0, 0)); t.visible = false; }
    this.gallerySeat = [-13.0, POD_Y + 0.55, -26.5]; const seat = put(box(0.8, 0.4, 2.6, M.stoneDark, 0.4), -13.2, POD_Y + 0.2, -26.5); this.add(seat); const cush = put(box(0.7, 0.1, 2.4, new THREE.MeshStandardMaterial({ color: 0x6a2a3a, roughness: 1 }), 0.4), -13.2, POD_Y + 0.45, -26.5); this.add(cush); this.game.collision.addBox({ cx: -13.2, cz: -26.5, hx: 0.42, hz: 1.35 });
    const galTable = this.desk(11.6, -22.5, -Math.PI / 2, { y: POD_Y, chair: true });
    const rugG = new THREE.PlaneGeometry(8, 30); rugG.rotateX(-Math.PI / 2); const rug = new THREE.Mesh(rugG, new THREE.MeshStandardMaterial({ color: 0x5a2a36, roughness: 1 })); rug.position.set(0, 0.015, 3); rug.receiveShadow = true; this.add(rug); const rim = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 30.6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc8a85a, roughness: 1 })); rim.position.set(0, 0.012, 3); this.add(rim);
    // ladders
    for (const [x, z, rot] of [[-13.3, 29, Math.PI / 2], [13.3, 17, -Math.PI / 2]]) { const lad = new THREE.Group(); lad.position.set(x, 0, z); lad.rotation.y = rot; this.add(lad); for (const s of [-0.22, 0.22]) { const r2 = box(0.05, 4.2, 0.05, M.woodDark); r2.position.set(s, 2.1, 0.3); r2.rotation.x = -0.12; lad.add(r2); } for (let i = 0; i < 9; i++) lad.add(put(box(0.5, 0.04, 0.06, M.woodDark), 0, 0.4 + i * 0.42, 0.28 - i * 0.05)); }
  }
  buildLighting() {
    const M = this.M; const chand = (x, y, z, r) => { const g = new THREE.Group(); g.position.set(x, y, z); this.add(g); const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 8, 32), M.brass); ring.rotation.x = Math.PI / 2; g.add(ring); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; const c = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.22, 6), M.cloth); c.position.set(Math.cos(a) * r, 0.14, Math.sin(a) * r); g.add(c); const f = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), M.glow(0xffd890, 3)); f.position.set(Math.cos(a) * r, 0.3, Math.sin(a) * r); g.add(f); }
      const ch = cyl(0.015, 0.015, 7, 4, M.iron); ch.position.y = 3.5; g.add(ch); const pl = new THREE.PointLight(0xffc880, 22, 28, 1.7); pl.position.y = 0.6; g.add(pl); this.chandeliers.push(g); };
    chand(0, 6.2, 18, 1.6); chand(0, 6.2, -12, 1.6);
    const mob = new THREE.Group(); mob.position.set(0, 6.8, 3); this.add(mob); const orbs = []; for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.16 + (i % 3) * 0.06, 14, 10), i === 0 ? M.glow(0xffd58a, 1.3) : new THREE.MeshStandardMaterial({ color: [0xb0c8e8, 0xe8b898, 0xc8e0b0, 0xd8b0e0, 0xe8d8a0][i % 5], metalness: 0.4, roughness: 0.35 })); orbs.push(m); mob.add(m); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8 + i * 0.7, 0.008, 4, 64), M.brass); ring.rotation.x = Math.PI / 2; ring.visible = i > 0; mob.add(ring); }
    this.spinners.push({ update: (dt, t) => { orbs.forEach((m, i) => { if (!i) return; const a = t * (0.5 / (i + 1)) + i * 1.3; m.position.set(Math.cos(a) * (0.8 + i * 0.7), 0, Math.sin(a) * (0.8 + i * 0.7)); }); } });
    // window shafts: sunlight pouring from the west windows across the nave
    const sh = this.shafts ?? this.addShafts(); const sd = this.lighting.dir; for (const z of [-28, -20, -12, 17, 25, 33]) { const from = [-NAVE_X - 0.3, 9.2, z], k = 9.2 / sd.y; sh.add({ from, to: [from[0] + sd.x * k, 0, from[2] + sd.z * k], width: 2.6, color: 0xffd9a0, intensity: 0.15, seed: z }); }
    const lampLights = [[-11.0, 1.9, 20], [11.0, 1.9, 28], [22, 1.9, 2], [-22.5, 1.9, 8]]; if (this.q.shadows) lampLights.forEach(([x, y, z]) => { const l = new THREE.PointLight(0xffc27a, 5, 10, 1.8); l.position.set(x, y, z); this.add(l); });
  }
  // ---------- discoveries
  buildDiscoveries() {
    const G = this.game, M = this.M, save = this.save;
    const put3 = (obj, x, y, z, ry = 0, rx = 0, rz = 0) => { obj.position.set(x, y, z); obj.rotation.set(rx, ry, rz); this.add(obj); return obj; };
    const book = (id, x, y, z, ry, color, o = {}) => { const b = this.bookObject(color); put3(b, x, y, z, ry, 0, 0); this.addDiscovery(id, { pos: new THREE.Vector3(x, y + 0.18, z), range: o.range ?? 3.0, halo: 0xffe2a0, haloSize: 0.9 }); return b; };
    // books
    book('book-beginnings', 11.0, 0.86, 28.2, 0.4, 0x7a2f2f); book('book-oddities', -22.4, 0.86, 8.6, 1.2, 0x2f4a6e); book('book-genuine', this.lecternTop[0], this.lecternTop[1] + 0.02, this.lecternTop[2], 0, 0x35603f).rotation.x = -0.28;
    book('book-thought', 11.5, POD_Y + 0.86, -22.2, 2.2, 0x4f3a6a); book('book-chapter', this.gallerySeat[0] - 0.05, this.gallerySeat[1] + 0.07, this.gallerySeat[2], 0.3, 0x8a6a2f);
    // pages
    const page = (id, n, x, y, z, ry, rx, rz, o = {}) => { const p = this.pageObject(n); put3(p, x, y, z, ry, rx, rz); this.addDiscovery(id, { pos: new THREE.Vector3(x + 0.08, y + 0.1, z), range: o.range ?? 3.0, halo: 0xfff0c8, haloSize: 0.8, ...o.extra }); return p; };
    page('page-1', 1, -13.58, 1.6, 24.6, Math.PI / 2, 0, 0.06, {}); // tucked between books at hand height
    const st = { x: 11.1, y: 0.2143 * 7 + 0.02, z: -5.4 - 6.5 * 0.4 }; page('page-2', 2, st.x, st.y + 0.01, st.z, 0.7, -Math.PI / 2, 0, {}); // on a stair
    page('page-3', 3, 6.3, 0.02, 8.4, 0.5, -Math.PI / 2, 0, {}); // on the floor by a column
    page('page-4', 4, -33.0, 0.02, 11.4, 2.1, -Math.PI / 2, 0, {}); // behind the wing shelves
    page('page-5', 5, 8.62, POD_Y + 1.1 + 0.05, -17.0, 1.2, -Math.PI / 2, 0, {}); // on the gallery balustrade
    page('page-6', 6, -6.5, 0.42, -43.6, 0.3, -Math.PI / 2, 0, {}); // on the rotunda's lowest dais step
    // the unoccupied desk
    const dk = this.deskUnoccupied; const dust = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), new THREE.MeshStandardMaterial({ color: 0xbfb6a0, transparent: true, opacity: 0.25, roughness: 1 })); dust.rotation.x = -Math.PI / 2; dust.position.set(0, 0.85, 0); dk.add(dust);
    const q = dk.getWorldPosition(new THREE.Vector3()); this.addDiscovery('optional-desk', { pos: new THREE.Vector3(q.x, 1.05, q.z), range: 3.2, halo: 0xd8d0b8, haloSize: 0.8 });
    // a hint of the unoccupied chair, pulled out
    const chair = new THREE.Group(); chair.position.set(-30.1, 0, 11.1); chair.rotation.y = 0.9; this.add(chair); chair.add(put(box(0.5, 0.06, 0.5, M.wood), 0, 0.5, 0)); chair.add(put(box(0.5, 0.55, 0.05, M.wood), 0, 0.8, -0.23)); for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) chair.add(put(box(0.05, 0.5, 0.05, M.woodDark), a, 0.25, b)); this.game.collision.addCircle({ x: -30.1, z: 11.1, r: 0.32 });
  }
}
