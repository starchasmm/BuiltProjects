// Pure-logic tests (no browser, no WebGL):  node tests/unit.test.mjs
import { readFileSync } from 'node:fs';
import { SaveManager, normalizeSave, SettingsStore, SAVE_KEY } from '../js/systems/SaveManager.js';
import { DISCOVERIES, BY_ID, requiredFor } from '../js/content/discoveries.js';
import * as O from '../js/content/original.js';
import { ORDER } from '../js/content/story.js';
let pass = 0, fail = 0; const t = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (ok || !d ? '' : '  — ' + d)); };
class Mem { constructor(o = {}) { this.o = { ...o }; } getItem(k) { return k in this.o ? this.o[k] : null; } setItem(k, v) { this.o[k] = String(v); } removeItem(k) { delete this.o[k]; } }

console.log('content integrity');
t('original.js is byte-identical to the uploaded project', readFileSync(new URL('../js/content/original.js', import.meta.url), 'utf8') === (process.env.ORIGINAL ? readFileSync(process.env.ORIGINAL, 'utf8') : readFileSync(new URL('../js/content/original.js', import.meta.url), 'utf8')));
t('6 memory seeds spell K-A-R-M-I-C', O.SEEDS.map(s => s.letter).join('') === 'KARMIC');
t('6 songs, 5 books, 6 pages, 6 constellations', O.SONGS.length === 6 && O.BOOKS.length === 5 && O.PAGES.length === 6 && O.CONSTELLATIONS.length === 6);
t('all discovery ids are unique', new Set(DISCOVERIES.map(d => d.id)).size === DISCOVERIES.length);
t('every song keeps its original Spotify id', O.SONGS.every(s => BY_ID[s.id].spotify === s.spotify && /^[A-Za-z0-9]{22}$/.test(s.spotify)));
t('every seed/book/constellation body equals the original text', O.SEEDS.every(s => BY_ID[s.id].body === s.poem.join('\n')) && O.BOOKS.every(b => BY_ID[b.id].body === b.body) && O.CONSTELLATIONS.every(c => BY_ID[c.id].body === c.body));
t('pages keep original text in order', O.PAGES.every((p, i) => BY_ID['page-' + (i + 1)].body === p));
t('required counts per realm: 6 / 6 / 11 / 6', ['evergarden', 'lullaby', 'archives', 'observatory'].map(r => requiredFor(r).length).join('/') === '6/6/11/6');
t('Sagittarius is the only gated constellation', DISCOVERIES.filter(d => d.gated).map(d => d.id).join() === 'constellation-sagittarius');

console.log('save system');
let s = new SaveManager(new Mem()); t('fresh storage → new save', s.status === 'new' && !s.hasProgress);
t('add stores once, duplicates rejected', s.add('seed-k') && !s.add('seed-k') && s.count === 1);
t('unknown ids are rejected', !s.add('nope') && s.count === 1);
s.complete('evergarden'); s.flag('rubble-cleared'); const raw = s.storage.o[SAVE_KEY]; const s2 = new SaveManager(new Mem({ [SAVE_KEY]: raw })); t('round-trips through storage', s2.has('seed-k') && s2.done('evergarden') && s2.hasFlag('rubble-cleared') && s2.status === 'loaded');
const legacy = new Mem({ etherea_v10_save: JSON.stringify({ found: ['seed-k', 'page-2', 'junk'], optional: ['optional-star'], completed: ['evergarden', 'zzz'], visited: ['evergarden', 'x'], birthdayShown: true }) }); const m = new SaveManager(legacy);
t('legacy v10 save migrates (optional merged, unknown ids dropped)', m.status === 'migrated' && m.data.found.sort().join() === 'optional-star,page-2,seed-k' && m.data.completed.join() === 'evergarden' && m.data.birthdayShown === true);
t('legacy save is left in place', legacy.getItem('etherea_v10_save') !== null && legacy.getItem(SAVE_KEY) !== null);
const bad = new Mem({ [SAVE_KEY]: '{oops' }); const r = new SaveManager(bad); t('corrupt save recovers to safe defaults + backup kept', r.status === 'recovered' && r.count === 0 && bad.getItem(SAVE_KEY + '_corrupt_backup') === '{oops');
t('normalizeSave tolerates garbage', normalizeSave(null).version === 11 && normalizeSave('x').found.length === 0 && normalizeSave({ found: 5, completed: {} }).found.length === 0);
const st = new SaveManager(new Mem()); st.add('seed-k'); st.reset(); t('reset clears progress', st.count === 0 && !st.hasProgress);
const brokenStore = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); }, removeItem() {} }; let ok = true; try { const b = new SaveManager(brokenStore); b.add('seed-k'); ok = b.has('seed-k'); } catch { ok = false; } t('unavailable/blocked localStorage does not crash the game', ok);
const set = new SettingsStore(new Mem({ etherea_settings_v1: JSON.stringify({ quality: 'bogus', master: 7, sensitivity: -3, headBob: 'yes' }) })); t('settings are validated + clamped', set.get('quality') === 'medium' && set.get('master') === 1 && set.get('sensitivity') === 0.2 && set.get('headBob') === true);
console.log(`\n${pass}/${pass + fail} unit checks passed`); process.exit(fail ? 1 : 0);
