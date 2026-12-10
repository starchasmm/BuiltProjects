import * as THREE from 'three';
import { clamp, damp, lerp } from '../utils/MathUtils.js';

/** First-person controller: smooth accel, collision slide, terrain/stair following, jump, safe-position recovery. */
export class PlayerController {
  constructor(camera, input, collision, settings, events) {
    this.camera = camera; this.input = input; this.collision = collision; this.settings = settings; this.events = events;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.vy = 0; this.grounded = true; this.radius = 0.4; this.eyeHeight = 1.68;
    this.walkSpeed = 4.3; this.runSpeed = 7.4; this.accel = 11; this.decel = 9; this.gravity = 19; this.jumpSpeed = 6.0; this.maxStep = 0.62;
    this.camY = 0; this.bob = 0; this.bobAmp = 0; this.fov = settings.get('fov'); this.fovKick = 0; this.sprintLatched = false;
    this.lastSafe = new THREE.Vector3(); this.safeTimer = 0; this.stepDist = 0; this.moving = 0; this.realm = null; this.frozen = false;
    this._wish = new THREE.Vector3(); this._fwd = new THREE.Vector3(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
  }
  setRealm(realm) { this.realm = realm; this.collision.setRealm(realm); }
  teleport(x, z, yaw = this.yaw) {
    const safe = this.collision.nearestFree(x, z, this.radius) ?? [x, z]; this.pos.set(safe[0], this.realm.heightAt(safe[0], safe[1]), safe[1]);
    this.vel.set(0, 0, 0); this.vy = 0; this.grounded = true; this.yaw = yaw; this.pitch = 0; this.camY = this.pos.y + this.eyeHeight; this.lastSafe.copy(this.pos); this._apply();
  }
  recover() { const p = this.collision.nearestFree(this.pos.x, this.pos.z, this.radius) ?? [this.lastSafe.x, this.lastSafe.z]; this.pos.set(p[0], this.realm.heightAt(p[0], p[1]), p[1]); this.vy = 0; this.vel.set(0, 0, 0); this.grounded = true; this.camY = this.pos.y + this.eyeHeight; }
  get eye() { return this.camera.position; }
  forward(out = this._fwd) { return this.camera.getWorldDirection(out); }

  update(dt, active) {
    const s = this.settings, input = this.input;
    // look
    const [dx, dy] = input.consumeLook();
    if (active && !this.frozen) { const k = 0.0022 * s.get('sensitivity'); this.yaw -= dx * k; this.pitch = clamp(this.pitch - dy * k * (s.get('invertY') ? -1 : 1), -1.45, 1.45); }
    let wishLen = 0, sprint = false;
    if (active && !this.frozen) {
      const f = input.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']), r = input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']);
      const w = this._wish.set(r, 0, -f); wishLen = w.length(); if (wishLen > 0) w.divideScalar(wishLen).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw);
      const shift = input.down('ShiftLeft', 'ShiftRight'); if (s.get('toggleSprint')) { if (shift && !this._shiftHeld) this.sprintLatched = !this.sprintLatched; this._shiftHeld = shift; sprint = this.sprintLatched && wishLen > 0; if (wishLen === 0) this.sprintLatched = false; } else sprint = shift && wishLen > 0;
    } else this._wish.set(0, 0, 0);
    const speed = sprint ? this.runSpeed : this.walkSpeed;
    // smooth acceleration / deceleration on the horizontal plane (diagonals already normalised)
    const tx = this._wish.x * speed, tz = this._wish.z * speed, rate = wishLen > 0 ? this.accel : this.decel;
    this.vel.x = damp(this.vel.x, tx, rate, dt); this.vel.z = damp(this.vel.z, tz, rate, dt); if (wishLen === 0 && Math.abs(this.vel.x) + Math.abs(this.vel.z) < 0.02) { this.vel.x = this.vel.z = 0; }
    const sp = Math.hypot(this.vel.x, this.vel.z), dist = sp * dt;
    if (dist > 0) { const n = Math.max(1, Math.ceil(dist / 0.18)), sx = this.vel.x * dt / n, sz = this.vel.z * dt / n; for (let i = 0; i < n; i++) this._moveStep(sx, sz); }
    // vertical
    if (active && !this.frozen && input.down('Space') && this.grounded) { this.vy = this.jumpSpeed; this.grounded = false; this.events?.emit('player:jump'); }
    const ground = this.realm.heightAt(this.pos.x, this.pos.z);
    if (!this.grounded || this.vy > 0) { this.vy -= this.gravity * dt; this.pos.y += this.vy * dt; if (this.pos.y <= ground) { this.pos.y = ground; if (this.vy < -3) this.events?.emit('player:land', -this.vy); this.vy = 0; this.grounded = true; } else this.grounded = false; }
    else { if (this.pos.y - ground > 0.7) { this.grounded = false; } else this.pos.y = ground; }
    // footsteps
    if (this.grounded && sp > 0.5) { this.stepDist += dist; const stride = sprint ? 2.6 : 1.9; if (this.stepDist > stride) { this.stepDist = 0; this.events?.emit('player:step', sprint, this.realm.surfaceAt?.(this.pos.x, this.pos.z) ?? 'grass'); } }
    // safety net
    if (!Number.isFinite(this.pos.x + this.pos.y + this.pos.z) || this.pos.y < ground - 6) this.recover();
    this.safeTimer += dt; if (this.safeTimer > 0.4 && this.grounded && this.collision.isWalkable(this.pos.x, this.pos.z, this.radius + 0.1)) { this.lastSafe.copy(this.pos); this.safeTimer = 0; }
    if (!this.collision.isWalkable(this.pos.x, this.pos.z, this.radius * 0.5)) { this.pos.x = this.lastSafe.x; this.pos.z = this.lastSafe.z; this.pos.y = this.realm.heightAt(this.pos.x, this.pos.z); this.vel.set(0, 0, 0); }
    // camera
    this.moving = damp(this.moving, sp > 0.3 && this.grounded ? 1 : 0, 8, dt);
    const bobOn = s.get('headBob') && !s.get('reduceMotion'); this.bob += sp * dt * (sprint ? 1.9 : 2.2) * 1.15; this.bobAmp = bobOn ? this.moving * (sprint ? 0.045 : 0.03) : 0;
    const target = this.pos.y + this.eyeHeight; this.camY = this.grounded ? damp(this.camY, target, 22, dt) : target; if (Math.abs(this.camY - target) > 1.2) this.camY = target;
    const baseFov = s.get('fov'), fovT = baseFov + (sprint && !s.get('reduceMotion') ? 4 : 0) + this.fovKick; this.fov = damp(this.fov, fovT, 6, dt); if (Math.abs(this.camera.fov - this.fov) > 0.01) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }
    this._apply();
  }
  _apply() {
    this.camera.position.set(this.pos.x, this.camY + Math.sin(this.bob) * this.bobAmp, this.pos.z);
    this.camera.quaternion.setFromEuler(this._e.set(this.pitch, this.yaw, Math.cos(this.bob * 0.5) * this.bobAmp * 0.18, 'YXZ'));
  }
  _moveStep(sx, sz) {
    const p = this.pos, realm = this.realm; let nx = p.x + sx, nz = p.z + sz;
    const h0 = realm.heightAt(p.x, p.z); const ok = (x, z) => realm.isWalkable(x, z) && (!this.grounded || realm.heightAt(x, z) - h0 <= this.maxStep);
    // axis-separated for natural sliding along terrain limits
    if (ok(nx, p.z)) p.x = nx; if (ok(p.x, nz)) p.z = nz;
    this.collision.resolve(p, this.radius);
    if (!realm.isWalkable(p.x, p.z)) { p.x -= sx; p.z -= sz; }
  }
}
