import * as THREE from 'three';
import { Rng } from '../utils/MathUtils.js';
import { disposeObject, Disposer } from '../utils/DisposalUtils.js';
import { TerrainField, buildTerrainMesh, buildBackdrop } from '../environment/Terrain.js';
import { Sky, ParticleField, LightShafts } from '../environment/Atmosphere.js';
import { Lighting } from '../environment/Lighting.js';
import { WaterSurface } from '../environment/Water.js';
import { makeMaterials, haloSprite, box, put, archGeometry, portalSurface } from '../environment/EnvironmentAssets.js';
import { BY_ID } from '../content/discoveries.js';
import { PROMPTS } from '../content/dialogue.js';

export const tick = () => new Promise(r => setTimeout(r, 0));

/** Base class every realm extends. Owns its scene, collision/interaction registrations and cleanup. */
export class Realm {
  constructor(game, id) {
    this.game = game; this.id = id; this.scene = new THREE.Scene(); this.root = new THREE.Group(); this.root.name = id; this.scene.add(this.root);
    this.updaters = []; this.disposer = new Disposer(); this.field = null; this.sky = null; this.lighting = null; this.water = null; this.shafts = null; this.fields = [];
    this.cx = 0; this.cz = 0; this.walkRadius = 60; this.walkHalf = 130; this.maxSlope = 0.32; this.maxStep = 0.62; this.ids = []; this.interactables = new Map();
    this.q = game.renderer.quality; this.tex = game.assets.tex; this.M = makeMaterials(this.tex); this.rng = new Rng(id.length * 1013 + 7); this.surface = 'grass'; this.look = {}; this.ambience = id;
    this.decks = [];
    this.occluders = new THREE.Group(); this.occluders.name = 'occluders'; this.root.add(this.occluders);
  }
  get save() { return this.game.save; }
  get spawn() { return { x: 0, z: 0, yaw: 0 }; }
  async build(progress) { throw new Error('build() not implemented for ' + this.id); }
  /** Walkable raised surfaces (bridges, wooden floors, platforms) layered over the terrain. */
  addDeck({ cx, cz, hx, hz, r, rot = 0, y }) { const d = { cx, cz, hx, hz, r, y, co: Math.cos(rot), si: Math.sin(rot) }; this.decks.push(d); return d; }
  /** Highest deck containing (x,z), or null. Supports rectangles (hx,hz,rot) and circles (r). */
  onDeck(x, z) { let best = null; for (const d of this.decks) { const dx = x - d.cx, dz = z - d.cz; let inside; if (d.r) inside = dx * dx + dz * dz <= d.r * d.r; else { const lx = dx * d.co - dz * d.si, lz = dx * d.si + dz * d.co; inside = Math.abs(lx) <= d.hx && Math.abs(lz) <= d.hz; } if (inside && (!best || d.y > best.y)) best = d; } return best; }
  heightAt(x, z) { let h = this.field ? this.field.height(x, z) : 0; if (this.decks.length) { const d = this.onDeck(x, z); if (d && d.y > h) h = d.y; } return h; }
  surfaceAt() { return this.surface; }
  isWalkable(x, z) {
    if (this.decks.length && this.onDeck(x, z)) return true;
    if (Math.hypot(x - this.cx, z - this.cz) > this.walkRadius) return false; const f = this.field; if (!f) return true;
    if (f.depthAt(x, z) > 0.7) return false; return f.slope(x, z) < this.maxSlope;
  }
  add(o, occluder = false) { (occluder ? this.occluders : this.root).add(o); return o; }
  /** Mark mesh as something that can block line-of-sight to discoveries. */
  occlude(o) { this.occluders.add(o); return o; }

  // ---------- outdoor scaffolding
  setupSky(skyCfg, lightCfg) {
    this.sky = new Sky(skyCfg); this.scene.add(this.sky.mesh);
    this.lighting = new Lighting(this.scene, Object.assign({ sunDir: skyCfg.sunDir, sunColor: skyCfg.sunColor }, lightCfg), this.q);
    const baked = this.sky.bake(this.game.renderer.gl, 128); this.disposer.add(baked); this.skyCube = baked.cube; this.scene.environment = baked.env; this.scene.background = null;
    this.scene.fog.color.set(lightCfg.fog ?? skyCfg.horizon);
  }
  setupTerrain(fieldCfg, { palette, aoSpots = [], backdrop = {} } = {}) {
    this.field = fieldCfg instanceof TerrainField ? fieldCfg : new TerrainField(fieldCfg); this.terrain = buildTerrainMesh(this.field, this.tex, { segments: this.q.terrainSeg, palette, aoSpots, size: this.field.cfg.size, quality: this.q });
    this.root.add(this.terrain); if (backdrop !== false) { this.backdrop = buildBackdrop(Object.assign({ fogColor: this.scene.fog.color.getHex() }, backdrop)); this.root.add(this.backdrop); this.updaters.push((dt, t, p) => this.backdrop.position.set(p.x * 0.97, 0, p.z * 0.97)); }
    this.game.interaction.setTerrain(this.field);
  }
  setupWater(cfg = {}) {
    this.water = new WaterSurface(Object.assign({ field: this.field, textures: this.tex, skyCube: this.skyCube, sunDir: this.sky.sunDir, sunColor: this.sky.cfg.sunColor, extent: this.field.cfg.size * 0.42 }, cfg));
    if (this.water.hasWater) this.root.add(this.water.mesh); this.disposer.add(this.water); return this.water;
  }
  addParticles(cfg) { const p = new ParticleField(Object.assign({ texture: this.tex.dot }, cfg, { count: Math.round((cfg.count ?? 200) * this.q.particles) })); this.root.add(p.points); this.fields.push(p); this.disposer.add(() => p.material.dispose()); return p; }
  addShafts() { this.shafts = new LightShafts(); this.root.add(this.shafts.group); return this.shafts; }

  // ---------- interaction helpers
  makeHalo(color = 0xfff0b8, size = 1.1) { return haloSprite(this.tex, color, size); }
  addInteractable(def) { const it = this.game.interaction.register(def); this.ids.push(def.id); this.interactables.set(def.id, it); if (it.halo) { it.halo.userData.noOcclude = true; this.root.add(it.halo); } return it; }
  /**
   * Register a story discovery through the shared pipeline.
   * pos: Vector3|[x,y,z] world anchor (placed ON the object, e.g. its top surface).
   */
  addDiscovery(id, { pos, anchor, range = 3.0, requires, extra, halo = 0xfff0b8, haloSize = 1.0, ignore = [], prompt, cone, priority = 0, visible, onFound, vRange, occlusion }) {
    const d = BY_ID[id]; if (!d) throw new Error('addDiscovery: unknown discovery ' + id);
    const a = anchor ?? (Array.isArray(pos) ? new THREE.Vector3(...pos) : pos); const hs = halo ? this.makeHalo(halo, haloSize) : null; if (hs && a.isVector3) hs.position.copy(a);
    const it = this.addInteractable({ id, label: d.title, kind: d.kind, anchor: hs ?? a, range, requires, prompt: prompt ?? PROMPTS[d.kind] ?? 'Examine', done: () => this.game.save.has(id), halo: hs, ignore, cone, priority, visible, vRange, occlusion, onInteract: () => { const r = this.game.discovery.discover(id); if (r?.isNew) onFound?.(); } });
    return it;
  }
  /** Stone arch back to the Sanctuary. Faces +z of (yaw). */
  addGateway({ x, z, yaw = 0, color = 0xf0c978, y = this.heightAt(x, z), id = 'exit' }) {
    const M = this.M, g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; const W = 1.5, H = 3.1, d = 0.9;
    g.add(put(box(5.2, 0.3, 2.2, M.stoneDark), 0, 0.1, 0.2));
    for (const s of [-1, 1]) { const px = s * (W + 0.35); g.add(put(box(0.7, H, d, M.stone), px, 0.25 + H / 2, 0)); g.add(put(box(0.95, 0.4, 1.2, M.stoneDark), px, 0.45, 0)); this.game.collision.addBox({ cx: x + Math.cos(yaw) * px, cz: z - Math.sin(yaw) * px, hx: 0.5, hz: 0.6, rot: yaw, id }); }
    const arch = new THREE.Mesh(archGeometry(W, W + 0.7, d), M.stone); arch.position.set(0, 0.25 + H - 0.15, 0); arch.castShadow = arch.receiveShadow = true; g.add(arch);
    const surf = portalSurface(W * 2, H + W - 0.15, color); surf.position.set(0, 0.25, 0); surf.material.uniforms.uReveal.value = 1; g.add(surf); this.add(g);
    const light = new THREE.PointLight(color, 8, 12, 1.6); light.position.set(0, 2.2, 1.2); g.add(light);
    this.game.collision.addBox({ cx: x, cz: z, hx: W, hz: 0.35, rot: yaw, id });
    this.updaters.push((dt, t) => { surf.material.uniforms.uTime.value = t; });
    const anchor = new THREE.Object3D(); anchor.position.set(0, 1.3, 0.9); g.add(anchor); g.userData.ownerId = id;
    this.addInteractable({ id, kind: 'exit', label: 'Return to the Sanctuary', anchor, range: 4.4, cone: 0.05, vRange: 4, prompt: 'Step through', ignore: [g], onInteract: () => this.game.returnToSanctuary() });
    return g;
  }
  addCollisions(list) { for (const c of list) c.w !== undefined ? this.game.collision.addBox(c) : this.game.collision.addCircle(c); }
  /** Standard placement test: on land, gentle slope, off paths, away from water. */
  placeable(x, z, { slope = 0.2, path = 0.05, water = 1.6, cobble = 0.05 } = {}) {
    const f = this.field; if (f.slope(x, z) > slope) return false; if (f.pathMask(x, z) > path || f.cobbleMask(x, z) > cobble) return false; if (f.cfg.waters.length && f.waterSdf(x, z) < water) return false; return true;
  }
  // ---------- lifecycle
  update(dt, t, player) {
    const cam = this.game.renderer.camera.position;
    this.sky?.update(dt, cam); this.water?.update(dt); this.shafts?.update(dt); this.lighting?.update(player.pos);
    for (const f of this.fields) f.update(dt, cam, this.game.renderer.height);
    for (const fn of this.updaters) fn(dt, t, player);
  }
  onEnter() {}
  onExit() {}
  dispose() {
    for (const id of this.ids) this.game.interaction.unregister(id); this.ids.length = 0;
    this.disposer.disposeAll(); disposeObject(this.root); this.scene.clear(); for (const m of Object.values(this.M)) if (m?.dispose && m.map?.userData?.shared === false) m.map.dispose();
  }
}
