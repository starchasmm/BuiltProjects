import * as THREE from 'three';
import { Emitter, ListenerGroup } from '../utils/EventManager.js';
import { Renderer } from './Renderer.js';
import { AssetManager } from './AssetManager.js';
import { SceneManager } from './SceneManager.js';
import { InputManager } from '../systems/InputManager.js';
import { CollisionSystem } from '../systems/CollisionSystem.js';
import { PlayerController } from '../systems/PlayerController.js';
import { InteractionSystem } from '../systems/InteractionSystem.js';
import { DiscoverySystem } from '../systems/DiscoverySystem.js';
import { ProgressionSystem } from '../systems/ProgressionSystem.js';
import { SaveManager, SettingsStore } from '../systems/SaveManager.js';
import { AudioManager } from '../systems/AudioManager.js';
import { UIManager } from '../systems/UIManager.js';
import { WIND } from '../environment/Vegetation.js';
import { REALM_META } from '../content/story.js';
import { TOASTS } from '../content/dialogue.js';
import { clamp } from '../utils/MathUtils.js';
import { TelescopeView } from '../ui/TelescopeView.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const MODES = ['boot', 'title', 'play', 'ui', 'transition', 'scope'];

/** Orchestrates every system. The only place that knows about game *modes* and realm transitions. */
export class Game {
  constructor() {
    this.events = new Emitter(); this.settings = new SettingsStore(); this.save = new SaveManager(); this.mode = 'boot'; this.t = 0; this.dev = /[?&]dev=1/.test(location.search) || localStorage.getItem('etherea_dev') === '1';
    this.ui = new UIManager(this); this.L = new ListenerGroup(); this.fps = 60; this.orbit = { pos: new THREE.Vector3() }; this.telescope = null; this.lastDiag = null; this._autosave = 0;
  }
  async boot() {
    const ui = this.ui; ui.init(); const P = (a, b) => (p, m) => ui.setProgress(a + (b - a) * p, m);
    ui.setProgress(0.02, 'Starting the renderer…'); this.renderer = new Renderer(document.getElementById('viewport'), this.settings);
    this.renderer.onContextLost = () => ui.toast('The graphics context was lost. Trying to recover…', 6000); this.renderer.onContextRestored = () => this.reloadRealm().catch(e => this.fatal(e));
    this.assets = new AssetManager(this.events); this.assets.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy?.() ?? 4);
    await this.assets.generate(P(0.05, 0.4));
    this.input = new InputManager(this.renderer.canvas); this.collision = new CollisionSystem(); this.interaction = new InteractionSystem(this.events); this.discovery = new DiscoverySystem(this); this.progression = new ProgressionSystem(this);
    this.audio = new AudioManager(this.settings, this.events); this.player = new PlayerController(this.renderer.camera, this.input, this.collision, this.settings, this.events); this.scenes = new SceneManager(this); this.telescope = new TelescopeView(this);
    this._bindInput(); this.progression.recheckAll();
    ui.setProgress(0.42, 'Raising the Sanctuary…'); const realm = await this.scenes.load('sanctuary', { progress: P(0.42, 0.97) });
    this.renderer.camera.fov = 56; this.renderer.camera.updateProjectionMatrix(); this.mode = 'title'; ui.setRealm('sanctuary'); ui.showTitle();
    if (!/[?&]manual=1/.test(location.search)) this._startLoop(); window.__ethereaBoot.done = true; ui.setProgress(1, 'Ready'); ui.hideBoot(); this._exposeDev();
    this.L.add(document, 'visibilitychange', () => { if (document.hidden && !window.__ethereaTest?.noUnloadSave) this.save.save(); }); this.L.add(window, 'beforeunload', () => { if (!window.__ethereaTest?.noUnloadSave) this.save.save(); }); // __ethereaTest.noUnloadSave: test-only switch so tests can plant storage before reloading
  }
  get realm() { return this.scenes.current; }
  setMode(m) { if (!MODES.includes(m)) throw new Error('bad mode ' + m); this.mode = m; this.events.emit('mode', m); }
  fatal(err) { console.error('[fatal]', err); this.ui.fail(err); }

  // ---------- input wiring
  _bindInput() {
    const inp = this.input, ev = this.events;
    inp.on('keydown', (code, e) => {
      if (this.mode === 'boot' || this.mode === 'transition') return;
      if (code === 'Escape') { if (this.mode === 'play') this.pause(); else if (this.ui.isBlocking()) this.ui.back(); return; }
      if (this.mode === 'title') return;
      if (code === 'KeyM') { this.audio.start(); this.audio.toggle(); return; }
      if (code === 'KeyJ') { if (this.mode === 'play') this.ui.openJournal(); else if (this.ui.stack.includes('journal')) this.ui.close('journal'); return; }
      if (code === 'KeyH') { if (this.mode === 'play') this.ui.open('help'); else if (this.ui.stack.includes('help')) this.ui.close('help'); return; }
      if (code === 'KeyE' || code === 'Enter') { if (this.mode === 'play' && code === 'KeyE') this.interaction.interact(); else if (this.ui.cardOpen) this.ui.closeCard(); return; }
    });
    inp.on('lockchange', (locked, expected) => { this.ui.showClickToLook(false); if (!locked && this.mode === 'play' && !expected) this.pause(); });
    inp.on('lockerror', () => { if (this.mode === 'play') this.ui.showClickToLook(true); });
    inp.on('canvas-down', () => { if (this.mode !== 'play') return; if (!inp.locked) { inp.requestLock(); this.ui.showClickToLook(false); } else this.interaction.interact(); });
    ev.on('ui:blocking', b => { if (this.mode === 'play' && b) { this.setMode('ui'); inp.releaseLock(); this.interaction.enabled = false; } else if (this.mode === 'ui' && !b) { this.setMode('play'); this.interaction.enabled = true; this._relock(); } });
    ev.on('card:closed', () => { if (this.telescope?.active) return; });
    ev.on('realm:complete', id => { this.audio.chime(880); this.events.emit('journal:dirty'); });
  }
  _relock() { this.input.requestLock(); setTimeout(() => { if (this.mode === 'play' && !this.input.locked) this.ui.showClickToLook(true); }, 450); }
  pause() { if (this.mode !== 'play') return; this.ui.open('pause'); }
  resume() { this.ui.closeAll(); }
  unstick() { this.player.recover(); this.ui.toast(TOASTS.stuck); this.ui.closeAll(); }

  // ---------- flow
  async startNew() {
    if (this.save.hasProgress) { const ok = await this.ui.confirm({ title: 'Begin a new journey?', text: 'Your current journey will be replaced. This cannot be undone.', yes: 'Start over' }); if (!ok) return; }
    await this.audio.start(); this.save.reset(); this.progression.recheckAll(); await this.beginPlay('sanctuary');
  }
  async continueGame() { await this.audio.start(); const r = this.save.data.lastRealm; await this.beginPlay(REALM_META[r] ? r : 'sanctuary'); }
  async beginPlay(id) {
    if (this.mode === 'transition') return; this.setMode('transition'); this.ui.hideTitle(); await this.ui.fade(true, 600, '');
    try { if (this.scenes.id !== id) await this.scenes.load(id, { progress: (p, m) => this.ui.setFadeMsg(m) }); this._placePlayer(); }
    catch (e) { console.error(e); this.ui.toast('Could not enter that place: ' + e.message, 6000); await this.scenes.load('sanctuary').catch(err => this.fatal(err)); this._placePlayer(); id = 'sanctuary'; }
    this.save.visit(id); this.ui.closeAll(); this.ui.showHUD(true); this.ui.setRealm(id); this.realm.onEnter(); this.interaction.enabled = true; this.player.frozen = false;
    await this.ui.fade(false, 900); this.ui.showRealmTitle(id); this.setMode('play'); this._relock();
  }
  _placePlayer(from) { const r = this.realm, s = from && r.spawnFor ? r.spawnFor(from) : r.spawn; this.player.setRealm(r); this.player.teleport(s.x, s.z, s.yaw); }
  async enterRealm(id) {
    if (this.mode !== 'play') return; this.setMode('transition'); this.interaction.enabled = false; this.input.releaseLock(); this.audio.portal(); this.player.frozen = true; this.ui.setPrompt(null);
    const warp = () => { this.player.fovKick = 22; }; warp(); await this.ui.fade(true, 900, REALM_META[id]?.name ?? ''); this.player.fovKick = 0;
    try { await this.scenes.load(id, { progress: (p, m) => this.ui.setFadeMsg(m || REALM_META[id].name) }); this._placePlayer(); }
    catch (e) { console.error(e); this.ui.toast('Could not enter that place: ' + e.message, 6000); await this.scenes.load('sanctuary').catch(err => this.fatal(err)); this._placePlayer(); id = 'sanctuary'; }
    this.save.visit(id); this.ui.setRealm(id); this.realm.onEnter(); this.player.frozen = false; this.interaction.enabled = true; await wait(250); await this.ui.fade(false, 1100); this.ui.showRealmTitle(id); this.setMode('play'); this._relock();
  }
  async returnToSanctuary() {
    if (this.mode !== 'play' && this.mode !== 'ui') return; const from = this.scenes.id; this.ui.closeAll(); this.setMode('transition'); this.interaction.enabled = false; this.input.releaseLock(); this.audio.portal(); this.player.frozen = true; this.player.fovKick = 22;
    await this.ui.fade(true, 900, 'Sanctuary'); this.player.fovKick = 0;
    try { if (from !== 'sanctuary') await this.scenes.load('sanctuary', { progress: (p, m) => this.ui.setFadeMsg(m) }); this._placePlayer(from === 'sanctuary' ? undefined : from); } catch (e) { this.fatal(e); return; }
    this.save.visit('sanctuary'); this.ui.setRealm('sanctuary'); this.realm.onEnter(); this.player.frozen = false; this.interaction.enabled = true; await wait(250); await this.ui.fade(false, 1100); this.ui.showRealmTitle('sanctuary'); this.setMode('play'); this._relock();
  }
  async toMenu() {
    this.ui.closeAll(); this.setMode('transition'); this.input.releaseLock(); await this.ui.fade(true, 600); this.save.save();
    if (this.scenes.id !== 'sanctuary') await this.scenes.load('sanctuary', { progress: (p, m) => this.ui.setFadeMsg(m) }).catch(e => this.fatal(e));
    this.ui.showHUD(false); this.ui.setPrompt(null); this.setMode('title'); this.renderer.camera.fov = 56; this.renderer.camera.updateProjectionMatrix(); this.ui.showTitle(); await this.ui.fade(false, 800);
  }
  async resetProgress() {
    const ok = await this.ui.confirm({ title: 'Reset all progress?', text: 'Every discovery, completed realm and revealed portal will be erased. Settings are kept. This cannot be undone.', yes: 'Reset progress' }); if (!ok) return;
    this.save.reset(); this.ui.closeAll(); this.ui.toast('Progress reset.'); if (this.mode === 'title') { this.ui.showTitle(); this.realm?.refresh?.(true); } else { this.ui.updatePips(); await this.returnToSanctuary(); }
  }
  async applyQuality(name) { this.renderer.setQuality(name); if (this.realm && this.mode !== 'boot') { try { await this.reloadRealm(); } catch (e) { this.fatal(e); } } }
  async reloadRealm() { const id = this.scenes.id; if (!id) return; const p = this.player.pos.clone(), yaw = this.player.yaw; await this.scenes.load(id); this.player.setRealm(this.realm); if (this.mode === 'title') return; this.player.teleport(p.x, p.z, yaw); this.realm.onEnter(); }

  // ---------- loop
  _startLoop() { let last = performance.now(); const loop = (now) => { this._raf = requestAnimationFrame(loop); const dt = clamp((now - last) / 1000, 0, 0.05); last = now; this.fps += (1 / Math.max(dt, 1e-4) - this.fps) * 0.05; try { const realm = this.realm; if (!realm) return; /* between realms (loading) there is nothing to draw */ this.update(dt); this.renderer.render(realm.scene); } catch (e) { if (!this._loopErr) { this._loopErr = true; console.error('[loop]', e); this.ui.toast('A rendering error occurred. See the console.', 6000); setTimeout(() => (this._loopErr = false), 4000); } } }; this._raf = requestAnimationFrame(loop); }
  update(dt) {
    this.t += dt; WIND.uTime.value = this.t; const realm = this.realm; if (!realm) return; const cam = this.renderer.camera;
    if (this.mode === 'title') { const k = this.t * 0.03; cam.position.set(Math.sin(k) * 9 - 4, 5.2 + Math.sin(this.t * 0.13) * 0.5, 47 - this.t * 0.0 + Math.cos(k * 0.7) * 2); cam.lookAt(Math.sin(k * 0.8) * 5, 7.5, -14); this.orbit.pos.copy(cam.position); realm.update(dt, this.t, this.orbit); return; }
    this.player.update(dt, this.mode === 'play'); if (this.mode === 'play') this.interaction.update(cam, dt);
    realm.update(dt, this.t, this.player); this.save.data.playTime += dt; this._autosave += dt; if (this._autosave > 30) { this._autosave = 0; this.save.save(); }
    if (this.dev) this._devPanel();
  }
  // ---------- dev
  runDiagnostics() { const r = this.realm; if (!r) return null; const s = r.spawn; const res = this.interaction.diagnose(r, this.collision, s); this.lastDiag = res; if (res.issues.length) console.warn(`[diagnostics] ${r.id}: ${res.issues.length} issue(s)`, res.issues); else console.info(`[diagnostics] ${r.id}: all ${res.count} interactables OK`); return res; }
  _devPanel() { const el = document.getElementById('dev-panel'); el.hidden = false; const p = this.player.pos, d = this.lastDiag, i = this.renderer.gl.info.render; el.textContent = `fps ${this.fps.toFixed(0)}  calls ${i.calls}  tris ${i.triangles}\nrealm ${this.scenes.id}  mode ${this.mode}\npos ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}  grounded ${this.player.grounded}\ntarget ${this.interaction.target?.id ?? '-'}\ndiag ${d ? d.issues.length + ' issues / ' + d.count : 'n/a'}${d?.issues.length ? '\n' + d.issues.slice(0, 8).map(x => ' · ' + x.id + ': ' + x.problem).join('\n') : ''}`; }
  _exposeDev() { window.etherea = { game: this, step: (n = 1, dt = 1 / 30) => { if (!this.realm) return -1; for (let i = 0; i < n; i++) { this.update(dt); } this.renderer.render(this.realm.scene); return this.renderer.gl.info.render.triangles; }, diagnose: () => this.runDiagnostics(), teleport: (x, z) => this.player.teleport(x, z), save: this.save, interaction: this.interaction }; }
}
