import { ALL_IDS } from '../content/discoveries.js';
import { ORDER } from '../content/story.js';
import { Emitter } from '../utils/EventManager.js';

export const SAVE_KEY = 'etherea_v11_save';
const LEGACY_KEYS = ['etherea_v10_save', 'etherea_v9_save', 'etherea_full_v1'];
export const SAVE_VERSION = 11;
const REALM_IDS = new Set(['sanctuary', ...ORDER]);
const KNOWN_FLAGS = new Set(['rubble-cleared', 'final-letter-read', 'portal-seen-evergarden', 'portal-seen-lullaby', 'portal-seen-archives', 'portal-seen-observatory', 'intro-seen']);

const fresh = () => ({ version: SAVE_VERSION, found: [], completed: [], visited: ['sanctuary'], flags: [], birthdayShown: false, lastRealm: 'sanctuary', playTime: 0, savedAt: 0 });
const strs = a => Array.isArray(a) ? [...new Set(a.filter(v => typeof v === 'string' && v.length > 0 && v.length < 120))] : [];

/** Validate + normalise any save-shaped object (current or legacy) into the current schema. Never throws. */
export function normalizeSave(raw) {
  const d = fresh(); if (!raw || typeof raw !== 'object') return d;
  const ids = [...strs(raw.found), ...strs(raw.optional), ...strs(raw.discovered), ...strs(raw.discoveries)];
  d.found = [...new Set(ids)].filter(id => ALL_IDS.has(id));
  d.completed = strs(raw.completed).filter(id => ORDER.includes(id));
  d.visited = [...new Set(['sanctuary', ...strs(raw.visited).filter(id => REALM_IDS.has(id))])];
  d.flags = strs(raw.flags).filter(f => KNOWN_FLAGS.has(f));
  d.birthdayShown = !!raw.birthdayShown;
  d.lastRealm = REALM_IDS.has(raw.lastRealm) ? raw.lastRealm : 'sanctuary';
  d.playTime = Number.isFinite(raw.playTime) ? Math.max(0, raw.playTime) : 0;
  d.savedAt = Number.isFinite(raw.savedAt) ? raw.savedAt : 0;
  return d;
}

/** Progress persistence with versioned keys, legacy migration and corruption recovery. Legacy saves are never deleted. */
export class SaveManager extends Emitter {
  constructor(storage = globalThis.localStorage) {
    super(); this.storage = storage; this.status = 'new'; this.error = null; this.data = fresh(); this.load();
  }
  _read(key) { try { const t = this.storage.getItem(key); return t ? JSON.parse(t) : null; } catch (e) { this.error = e; console.warn(`[save] could not read ${key}`, e); return undefined; } }
  load() {
    const cur = this._read(SAVE_KEY);
    if (cur && typeof cur === 'object') { this.data = normalizeSave(cur); this.status = 'loaded'; return; }
    if (cur === undefined) { // corrupted: keep a copy for recovery before we ever overwrite it
      try { const bad = this.storage.getItem(SAVE_KEY); if (bad) this.storage.setItem(SAVE_KEY + '_corrupt_backup', bad); } catch { /* ignore */ }
      this.status = 'recovered';
    }
    for (const key of LEGACY_KEYS) { const old = this._read(key); if (old && typeof old === 'object') { const migrated = normalizeSave(old); if (migrated.found.length || migrated.completed.length) { this.data = migrated; this.status = 'migrated'; this.migratedFrom = key; this.save(); return; } } }
    if (this.status !== 'recovered') this.status = 'new';
  }
  get hasProgress() { return this.data.found.length > 0 || this.data.completed.length > 0 || this.data.flags.length > 0; }
  save() { this.data.savedAt = Date.now(); this.data.version = SAVE_VERSION; try { this.storage.setItem(SAVE_KEY, JSON.stringify(this.data)); this.error = null; this.emit('saved', this.data.savedAt); return true; } catch (e) { this.error = e; console.warn('[save] failed', e); this.emit('error', e); return false; } }
  reset() { this.data = fresh(); this.status = 'new'; try { this.storage.removeItem(SAVE_KEY); } catch { /* ignore */ } this.save(); this.emit('reset'); }
  has(id) { return this.data.found.includes(id); }
  add(id) { if (!ALL_IDS.has(id)) { console.error('[save] unknown discovery id', id); return false; } if (this.has(id)) return false; this.data.found.push(id); this.save(); return true; }
  flag(id) { if (!this.data.flags.includes(id)) { this.data.flags.push(id); this.save(); return true; } return false; }
  hasFlag(id) { return this.data.flags.includes(id); }
  complete(id) { if (!this.data.completed.includes(id)) { this.data.completed.push(id); this.save(); return true; } return false; }
  done(id) { return this.data.completed.includes(id); }
  visit(id) { if (!this.data.visited.includes(id)) { this.data.visited.push(id); } this.data.lastRealm = id; this.save(); }
  get count() { return this.data.found.length; }
}

const SETTINGS_KEY = 'etherea_settings_v1';
export const DEFAULT_SETTINGS = { sensitivity: 1, master: 0.8, ambient: 0.8, music: 0.7, quality: 'medium', fullscreen: false, invertY: false, headBob: true, reduceMotion: false, textScale: 1, highContrast: false, toggleSprint: false, fov: 74 };
export class SettingsStore extends Emitter {
  constructor(storage = globalThis.localStorage) {
    super(); this.storage = storage; let s = {}; try { s = JSON.parse(storage.getItem(SETTINGS_KEY) || '{}') || {}; } catch { s = {}; }
    this.v = { ...DEFAULT_SETTINGS }; for (const k of Object.keys(DEFAULT_SETTINGS)) if (typeof s[k] === typeof DEFAULT_SETTINGS[k]) this.v[k] = s[k];
    if (!['low', 'medium', 'high', 'ultra'].includes(this.v.quality)) this.v.quality = 'medium';
    for (const k of ['master', 'ambient', 'music']) this.v[k] = Math.min(1, Math.max(0, this.v[k])); this.v.sensitivity = Math.min(3, Math.max(0.2, this.v.sensitivity)); this.v.fov = Math.min(100, Math.max(60, this.v.fov)); this.v.textScale = Math.min(1.4, Math.max(0.9, this.v.textScale));
  }
  get(k) { return this.v[k]; }
  set(k, val) { if (!(k in DEFAULT_SETTINGS)) return; this.v[k] = val; try { this.storage.setItem(SETTINGS_KEY, JSON.stringify(this.v)); } catch { /* ignore */ } this.emit('change', k, val); }
}
