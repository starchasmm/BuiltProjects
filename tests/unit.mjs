// Node unit tests (no browser): save validation/migration/recovery + content integrity.
//   node tests/unit.mjs
import { SaveManager, normalizeSave, SAVE_KEY } from '../js/systems/SaveManager.js';
import { DISCOVERIES, ALL_IDS, requiredFor } from '../js/content/discoveries.js';
import * as O from '../js/content/original.js';
import fs from 'node:fs';
let pass = 0, fail = 0; const t = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (ok ? '' : '  — ' + d)); };
class Mem { constructor(o = {}) { this.m = { ...o }; } getItem(k) { return k in this.m ? this.m[k] : null; } setItem(k, v) { this.m[k] = String(v); } removeItem(k) { delete this.m[k]; } }
// content
t('original.js untouched (hash recorded in tests/original.sha256)', (() => { try { const crypto = require_crypto(); return crypto === fs.readFileSync(new URL('./original.sha256', import.meta.url), 'utf8').trim(); } catch (e) { return false; } })());
function require_crypto() { return globalThis.__h ??= (await_free()); }
function await_free() { const c = process.getBuiltinModule('node:crypto'); return c.createHash('sha256').update(fs.readFileSync(new URL('../js/content/original.js', import.meta.url))).digest('hex'); }
t('6 seeds, 6 songs, 5 books, 6 pages, 6 constellations', O.SEEDS.length === 6 && O.SONGS.length === 6 && O.BOOKS.length === 5 && O.PAGES.length === 6 && O.CONSTELLATIONS.length === 6);
t('seeds spell K-A-R-M-I-C', O.SEEDS.map(s => s.letter).join('') === 'KARMIC');
t('every song keeps its original Spotify id', DISCOVERIES.filter(d => d.kind === 'song').every((d, i) => d.spotify === O.SONGS[i].spotify && d.spotify));
t('discovery ids unique', ALL_IDS.size === DISCOVERIES.length);
t('every discovery has body text', DISCOVERIES.every(d => d.body && d.body.length > 10));
t('required counts: 6 / 6 / 11 / 6', requiredFor('evergarden').length === 6 && requiredFor('lullaby').length === 6 && requiredFor('archives').length === 11 && requiredFor('observatory').length === 6);
// save
let s = new SaveManager(new Mem()); t('fresh save is empty', s.status === 'new' && !s.hasProgress);
t('add is idempotent (no duplicates)', s.add('seed-k') && !s.add('seed-k') && s.data.found.length === 1);
t('unknown ids rejected', !s.add('seed-zzz') && s.data.found.length === 1);
t('persisted as v11', JSON.parse(s.storage.getItem(SAVE_KEY)).version === 11);
const mem = new Mem({ etherea_v10_save: JSON.stringify({ found: ['seed-k', 'page-1', 'nope'], optional: ['optional-moss'], completed: ['evergarden', 'ghost'], visited: ['evergarden'], bogus: 5 }) });
s = new SaveManager(mem); t('v10 migrates (valid ids only)', s.status === 'migrated' && s.data.found.length === 3 && s.data.completed.length === 1);
t('legacy save is kept, never deleted', !!mem.getItem('etherea_v10_save'));
s = new SaveManager(new Mem({ [SAVE_KEY]: '{oops' })); t('corrupt save recovers to defaults', s.status === 'recovered' && s.data.found.length === 0);
t('corrupt save is backed up before overwrite', s.storage.getItem(SAVE_KEY + '_corrupt_backup') === '{oops');
t('normalize survives garbage', normalizeSave(42).found.length === 0 && normalizeSave({ found: 'x', completed: null }).completed.length === 0);
s = new SaveManager(new Mem()); s.add('seed-a'); s.complete('evergarden'); s.reset(); t('reset clears progress', !s.hasProgress);
console.log(`\n${pass}/${pass + fail} unit checks passed`); process.exit(fail ? 1 : 0);
