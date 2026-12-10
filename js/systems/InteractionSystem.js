import * as THREE from 'three';
import { smoothstep, lerp } from '../utils/MathUtils.js';

/**
 * ONE interaction pipeline for every interactable in every realm.
 *  - world-space anchors (parent transforms honoured), 3D distance, forgiving view cone
 *  - occlusion by registered occluder meshes + terrain march, ignoring the item's own geometry
 *  - best-target selection with hysteresis (no flicker between neighbours)
 *  - locked items explain themselves instead of failing silently
 */
export class InteractionSystem {
  constructor(events) {
    this.events = events; this.items = new Map(); this.occluders = []; this.target = null; this.state = null; this.field = null; this.enabled = true;
    this.ray = new THREE.Raycaster(); this.ray.near = 0.05; this._a = new THREE.Vector3(); this._d = new THREE.Vector3(); this._t = null; this.time = 0;
  }
  clear() { this.items.clear(); this.occluders = []; this.field = null; this.target = null; this.state = null; this._emit(null, null); }
  setTerrain(field) { this.field = field; }
  addOccluder(obj) { this.occluders.push(obj); }
  /**
   * @param {object} d {id,label,kind,anchor:Object3D|Vector3|fn,offset,range,cone,vRange,prompt,onInteract,requires,visible,priority,ignore:Object3D[],halo}
   */
  register(d) {
    const clean = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined));
    const it = Object.assign({ range: 3.0, cone: 0.25, vRange: 2.6, priority: 0, kind: 'generic', prompt: 'Investigate', requires: () => ({ ok: true }), visible: () => true, offset: null, occlusion: true, ignore: [], halo: null, done: () => false }, clean);
    it._pos = new THREE.Vector3(); this.items.set(it.id, it); return it;
  }
  has(id) { return this.items.has(id); }
  unregister(id) { const it = this.items.get(id); if (it?.halo) { it.halo.removeFromParent(); it.halo.material?.dispose(); } this.items.delete(id); if (this.target?.id === id) this.target = null; }
  worldPos(it, out = it._pos) {
    const a = it.anchor; if (typeof a === 'function') out.copy(a()); else if (a?.isObject3D) { a.updateWorldMatrix(true, false); a.getWorldPosition(out); } else if (a?.isVector3) out.copy(a); else out.set(NaN, NaN, NaN);
    if (it.offset) out.add(it.offset); return out;
  }
  _occluded(it, eye, p, dist) {
    if (!it.occlusion) return false;
    const f = this.field; if (f) { const n = Math.max(3, Math.ceil(dist / 0.7)); for (let i = 1; i < n; i++) { const t = i / n, x = lerp(eye.x, p.x, t), z = lerp(eye.z, p.z, t), y = lerp(eye.y, p.y, t); if (f.height(x, z) > y + 0.08 && t < 0.92) return true; } }
    if (!this.occluders.length) return false;
    this._d.copy(p).sub(eye).normalize(); this.ray.set(eye, this._d); this.ray.far = Math.max(0.01, dist - 0.3);
    const hits = this.ray.intersectObjects(this.occluders, true);
    for (const h of hits) { if (h.object.userData.noOcclude || h.object.userData.ownerId === it.id) continue; let own = false; for (const ig of it.ignore) { let o = h.object; while (o) { if (o === ig) { own = true; break; } o = o.parent; } if (own) break; } if (!own) return true; }
    return false;
  }
  /** Called each frame while exploring. */
  update(camera, dt) {
    this.time += dt; const eye = camera.getWorldPosition(this._a), fwd = camera.getWorldDirection(this._t ??= new THREE.Vector3());
    let cands = [];
    for (const it of this.items.values()) {
      if (it.halo) this._halo(it, eye, dt);
      if (!this.enabled || !it.visible()) continue; const p = this.worldPos(it); if (!Number.isFinite(p.x + p.y + p.z)) continue;
      const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, dist = Math.hypot(dx, dy, dz); if (dist > it.range) continue; if (Math.abs(dy) > it.vRange && Math.hypot(dx, dz) > 0.8) continue;
      const cos = dist > 1e-3 ? (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist : 1;
      const need = lerp(it.cone, -0.35, smoothstep(2.0, 0.7, dist)); if (cos < need) continue;
      cands.push({ it, dist, cos, score: dist * 0.55 + (1 - cos) * 5 - it.priority });
    }
    cands.sort((a, b) => a.score - b.score); let best = null;
    for (const c of cands.slice(0, 4)) { if (this._occluded(c.it, eye, c.it._pos, c.dist)) continue; if (!best) best = c; else if (this.target && c.it === this.target && c.score < best.score * 1.18) best = c; }
    if (best && this.target && best.it !== this.target) { const cur = cands.find(c => c.it === this.target); if (cur && cur.score < best.score * 1.15 && !this._occluded(cur.it, eye, cur.it._pos, cur.dist)) best = cur; }
    const it = best?.it ?? null; let st = null;
    if (it) { const r = it.requires(); st = r.ok ? { ok: true } : { ok: false, reason: r.reason ?? '', hidden: !!r.hidden }; if (st.hidden) { st = null; this.target = null; this._emit(null, null); return; } }
    this.target = it; this._emit(it, st);
  }
  _emit(it, st) { const key = it ? it.id + (st?.ok ? ':ok' : ':lock:' + (st?.reason ?? '')) + ':' + (it.done() ? 'd' : 'n') : ''; if (key === this._lastKey) return; this._lastKey = key; this.state = st; this.events.emit('interaction:target', it, st); }
  _halo(it, eye, dt) {
    const h = it.halo, p = this.worldPos(it), d = eye.distanceTo(p), vis = it.visible() && !it.done(); const near = 1 - smoothstep(4, 16, d);
    const want = !vis ? 0 : this.target === it ? 0.85 : 0.14 * near + 0.08 * near * (0.5 + 0.5 * Math.sin(this.time * 2 + p.x));
    h.material.opacity = lerp(h.material.opacity, want, 1 - Math.exp(-6 * dt)); h.visible = h.material.opacity > 0.01;
  }
  interact() {
    const it = this.target, st = this.state; if (!it || !this.enabled) return false;
    if (!st?.ok) { this.events.emit('interaction:locked', it, st?.reason || ''); return false; }
    if (typeof it.onInteract !== 'function') { console.error('[interaction] missing callback for', it.id); return false; }
    try { it.onInteract(it); } catch (e) { console.error(`[interaction] "${it.id}" failed`, e); this.events.emit('error', e); return false; }
    this._lastKey = null; return true;
  }
  /**
   * Development check: callbacks, valid/buried positions, duplicate ids, and physical reachability using a flood-fill
   * of the actual walkable space (honours colliders) plus a line-of-sight test from the best standing spot.
   */
  diagnose(realm, collision, spawn) {
    const issues = [], report = [], seen = new Set(); const reach = collision.reachable(spawn.x, spawn.z, { half: realm.walkHalf ?? 130, step: 0.6 }); if (!reach) issues.push({ id: '*', problem: 'spawn has no walkable space' });
    for (const it of this.items.values()) {
      const row = { id: it.id, kind: it.kind, ok: true, notes: [] }; const bad = n => { row.ok = false; row.notes.push(n); issues.push({ id: it.id, problem: n }); };
      if (seen.has(it.id)) bad('duplicate id'); seen.add(it.id);
      if (typeof it.onInteract !== 'function') bad('missing onInteract callback');
      const p = this.worldPos(it, new THREE.Vector3());
      if (!Number.isFinite(p.x + p.y + p.z)) { bad('invalid position'); report.push(row); continue; }
      const g = realm.heightAt(p.x, p.z); row.pos = [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)];
      if (p.y < g - 0.05 && !it.allowBuried) bad(`anchor is underground (y ${p.y.toFixed(2)} < ground ${g.toFixed(2)})`);
      if (p.y > g + 6 && !it.allowHigh) bad('anchor floats high above ground');
      if (it.range < 1.2 || it.range > 8) bad(`unreasonable range ${it.range}`);
      if (reach) {
        let found = null, bestD = Infinity; const R = it.range * 0.92;
        for (let a = 0; a < 48 && !found; a++) for (const rr of [R * 0.45, R * 0.7, R * 0.92]) { const ang = a / 48 * Math.PI * 2, x = p.x + Math.cos(ang) * rr, z = p.z + Math.sin(ang) * rr; if (!reach.has(x, z) || !collision.isWalkable(x, z, 0.4)) continue;
          const eye = new THREE.Vector3(x, realm.heightAt(x, z) + 1.68, z), d = eye.distanceTo(p); if (d > it.range || Math.abs(eye.y - p.y) > it.vRange) continue; if (d < bestD && !this._occluded(it, eye, p, d)) { bestD = d; found = [x, z]; } }
        if (!found) bad('not reachable: no walkable standing spot with line of sight within range'); else row.standAt = found.map(v => +v.toFixed(1));
      }
      report.push(row);
    }
    return { issues, report, count: report.length };
  }
}
