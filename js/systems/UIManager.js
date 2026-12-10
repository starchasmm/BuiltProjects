import { JOURNAL_CHAPTERS } from '../content/journal.js';
import { REALM_META, CREDITS, GUIDE, ORDER } from '../content/story.js';
import { requiredFor } from '../content/discoveries.js';
import { drawConstellation } from '../ui/ConstellationArt.js';
import { SHAPES } from '../content/constellations.js';
import { ListenerGroup } from '../utils/EventManager.js';

const $ = id => document.getElementById(id);
const ACCENT = { sanctuary: '#f0c978', evergarden: '#8dbb87', lullaby: '#b49bd7', archives: '#d6b77e', observatory: '#83b8d9' };

/** All DOM-based interface: boot, title, HUD, prompts, toasts, story cards, journal, pause, settings, confirm. */
export class UIManager {
  constructor(game) { this.game = game; this.stack = []; this.toastQ = []; this.notices = []; this.L = new ListenerGroup(); this.cardOpen = null; this.journalSel = null; this._toastTimer = null; this.confirmResolve = null; }
  get s() { return this.game.settings; }
  init() {
    const g = this.game, L = this.L, on = (id, fn) => L.add($(id), 'click', fn);
    on('btn-new', () => g.startNew()); on('btn-continue', () => g.continueGame()); on('btn-title-settings', () => this.open('settings')); on('btn-credits', () => this.open('credits'));
    on('btn-journal', () => this.openJournal()); on('btn-sound', () => g.audio.toggle()); on('btn-help', () => this.open('help'));
    on('p-resume', () => g.resume()); on('p-journal', () => this.openJournal()); on('p-settings', () => this.open('settings')); on('p-help', () => this.open('help')); on('p-unstick', () => g.unstick()); on('p-sanctuary', () => g.returnToSanctuary()); on('p-menu', () => g.toMenu());
    on('s-close', () => this.close('settings')); on('s-reset', () => g.resetProgress()); on('card-close', () => this.closeCard()); on('scope-close', () => g.telescope?.close());
    document.querySelectorAll('.overlay .close').forEach(b => L.add(b, 'click', () => this.back()));
    L.add($('click-to-look'), 'click', () => g.input.requestLock()); L.add($('confirm-no'), 'click', () => this._confirm(false)); L.add($('confirm-yes'), 'click', () => this._confirm(true));
    $('credits-body').innerHTML = CREDITS.map(([h, p]) => `<h3>${h}</h3><p>${p}</p>`).join('');
    this._initSettings(); this.applyAccessibility();
    g.events.on('discovery:found', () => { this.updatePips(); if (!$('journal').hidden) this.renderJournal(); this._flash(); });
    g.events.on('interaction:target', (it, st) => this.setPrompt(it, st)); g.events.on('interaction:locked', (it, reason) => reason && this.toast(reason, 3200));
    g.save.on('saved', () => this._saveChip()); window.addEventListener('resize', () => this.game.renderer?.resize());
  }
  // ---------- boot
  setProgress(p, msg) { if (window.__ethereaBoot) window.__ethereaBoot.t = Date.now(); $('boot-fill').style.width = Math.max(4, Math.round(p * 100)) + '%'; if (msg) $('boot-status').textContent = msg; }
  hideBoot() { const b = $('boot'); b.classList.add('gone'); setTimeout(() => (b.hidden = true), 900); }
  fail(err) { window.__ethereaFail?.(err); }
  // ---------- title / HUD
  showTitle() { const has = this.game.save.hasProgress; $('btn-continue').hidden = !has; $('title').hidden = false; $('hud').hidden = true; $('title-note').textContent = has ? `${this.game.save.count} discoveries kept` : ''; $('btn-continue').classList.toggle('primary', has); $('btn-new').classList.toggle('primary', !has); }
  hideTitle() { $('title').hidden = true; }
  showHUD(on) { $('hud').hidden = !on; }
  setRealm(id) { const m = REALM_META[id]; document.documentElement.style.setProperty('--accent', ACCENT[id] ?? '#b8d19a'); this.realmId = id; this.updatePips(); this.updateGuide(); }
  showRealmTitle(id) { const m = REALM_META[id], el = $('realm-banner'); $('realm-name').textContent = m.name; $('realm-sub').textContent = m.subtitle; el.classList.remove('quiet'); clearTimeout(this._bannerT); this._bannerT = setTimeout(() => el.classList.add('quiet'), 5200); }
  updateGuide() { const done = ORDER.some(r => this.game.save.done(r)); $('guide-text').textContent = this.realmId === 'sanctuary' && !done ? GUIDE.sanctuary : GUIDE.default; }
  updatePips() { const el = $('hud-pips'), r = this.realmId; if (!ORDER.includes(r)) { el.innerHTML = ''; return; } const req = requiredFor(r); el.innerHTML = req.map(d => `<b class="${this.game.save.has(d.id) ? 'on' : ''}"></b>`).join(''); el.title = `${req.filter(d => this.game.save.has(d.id)).length} of ${req.length} found`; }
  setPrompt(it, st) {
    const el = $('prompt'), cross = $('crosshair'); if (!it || !st) { el.hidden = true; cross.classList.remove('active'); return; }
    const label = typeof it.label === 'function' ? it.label() : it.label; el.hidden = false; el.classList.toggle('locked', !st.ok); cross.classList.toggle('active', !!st.ok);
    $('prompt-label').textContent = label; $('prompt-verb').textContent = st.ok ? (it.done?.() ? 'Read again' : it.prompt) : ''; $('prompt-reason').textContent = st.ok ? '' : (st.reason || '');
    el.querySelector('.key').textContent = st.ok ? 'E' : '·'; if (!st.ok && !st.reason) el.hidden = true;
  }
  toast(text, ms = 2800) { this.toastQ.push([text, ms]); if (!this._toastBusy) this._nextToast(); }
  _nextToast() { const n = this.toastQ.shift(); if (!n) { this._toastBusy = false; return; } this._toastBusy = true; const el = document.createElement('div'); el.className = 'toast'; el.textContent = n[0]; $('toasts').appendChild(el); setTimeout(() => el.classList.add('out'), n[1]); setTimeout(() => { el.remove(); this._nextToast(); }, n[1] + 450); }
  queueNotice(text) { this.notices.push(text); if (!this.cardOpen && !this.isBlocking()) this.flushNotices(); }
  flushNotices() { while (this.notices.length) this.toast(this.notices.shift(), 4200); }
  _flash() { const d = document.createElement('div'); d.className = 'discovery-flash'; $('hud').appendChild(d); setTimeout(() => d.remove(), 1200); }
  _saveChip() { const c = $('save-chip'); c.classList.add('show'); clearTimeout(this._sc); this._sc = setTimeout(() => c.classList.remove('show'), 1400); const p = $('p-save'); if (p) p.textContent = 'Progress saved'; }
  showClickToLook(on) { $('click-to-look').hidden = !on; }
  // ---------- fade
  fade(on, ms = 700, msg = '') { const f = $('fade'); f.style.transitionDuration = (this.s.get('reduceMotion') ? 120 : ms) + 'ms'; $('fade-msg').textContent = msg; f.classList.toggle('on', on); return new Promise(r => setTimeout(r, (this.s.get('reduceMotion') ? 120 : ms) + 30)); }
  setFadeMsg(m) { $('fade-msg').textContent = m; }
  // ---------- overlay stack
  isBlocking() { return this.stack.length > 0; }
  open(id) { if (this.stack.includes(id)) return; const wasEmpty = !this.stack.length; this.stack.push(id); $(id).hidden = false; if (id === 'pause') $('p-save').textContent = this.game.save.savedAt ? 'Progress is saved automatically' : ''; if (wasEmpty) this.game.events.emit('ui:blocking', true); this._focus(id); }
  close(id) { const i = this.stack.indexOf(id); if (i < 0) return; this.stack.splice(i, 1); $(id).hidden = true; if (id === 'journal') this.journalSel = null; if (!this.stack.length) { this.game.events.emit('ui:blocking', false); this.flushNotices(); } }
  closeAll() { [...this.stack].forEach(id => this.close(id)); }
  /** Escape / back: closes the top overlay. Returns true if something closed. */
  back() { const top = this.stack[this.stack.length - 1]; if (!top) return false; if (top === 'confirm') { this._confirm(false); return true; } if (top === 'card') { this.closeCard(); return true; } if (top === 'scope') { this.game.telescope?.close(); return true; } if (top === 'pause') { this.game.resume(); return true; } this.close(top); return true; }
  _focus(id) { setTimeout(() => { const b = $(id).querySelector('button.primary, button'); b?.focus({ preventScroll: true }); }, 30); }
  confirm({ title, text, yes = 'Confirm' }) { $('confirm-title').textContent = title; $('confirm-text').textContent = text; $('confirm-yes').textContent = yes; this.open('confirm'); return new Promise(r => (this.confirmResolve = r)); }
  _confirm(v) { this.close('confirm'); const r = this.confirmResolve; this.confirmResolve = null; r?.(v); }
  // ---------- story card
  showCard(d, { isNew = false } = {}) { this._buildCard(d, isNew); this.cardOpen = d.id; this.open('card'); $('card-close').focus(); this.game.audio.ui('open'); }
  showLetter(c) { this.game.save.flag('final-letter-read'); this.game.save.data.birthdayShown = true; this.game.save.save(); this._buildCard({ ...c, kind: 'letter', id: 'final-letter' }, false); this.cardOpen = 'final-letter'; $('card').querySelector('.story').classList.add('letter'); this.open('card'); $('card-close').textContent = 'Close'; }
  _buildCard(d, isNew) {
    const st = $('card').querySelector('.story'); st.classList.remove('letter'); $('card-eyebrow').textContent = d.eyebrow; $('card-title').textContent = d.title;
    const body = $('card-body'); body.innerHTML = ''; const paras = String(d.body).split('\n\n'); for (const p of paras) { const e = document.createElement('p'); e.textContent = p; body.appendChild(e); }
    const art = $('card-art'); art.innerHTML = ''; clearInterval(this._artT); if (SHAPES[d.id]) { const cv = document.createElement('canvas'); art.appendChild(cv); let t = 0; const draw = () => drawConstellation(cv, d.id, { t: (t += 0.05) }); draw(); this._artT = setInterval(draw, 60); }
    const act = $('card-actions'); act.innerHTML = ''; if (d.spotify) {
      const a = document.createElement('a'); a.className = 'btn'; a.textContent = 'Open in Spotify'; a.href = `https://open.spotify.com/track/${d.spotify}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; act.appendChild(a);
      const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'Listen here'; b.onclick = () => { b.remove(); const f = document.createElement('iframe'); f.src = `https://open.spotify.com/embed/track/${d.spotify}?utm_source=generator`; f.allow = 'encrypted-media; clipboard-write'; f.loading = 'lazy'; f.title = d.track; act.appendChild(f); }; act.appendChild(b); }
    $('card-note').textContent = d.kind === 'letter' ? '' : (isNew ? 'Added to your journal.' : 'Already kept in your journal.'); $('card-close').textContent = d.kind === 'letter' ? 'Close' : 'Keep this';
  }
  closeCard() { if (!this.cardOpen) return; clearInterval(this._artT); this.cardOpen = null; this.close('card'); this.game.events.emit('card:closed'); }
  // ---------- journal
  openJournal() { if (!this.stack.includes('journal')) { this.open('journal'); } this.journalSel ??= { ch: 'evergarden', entry: null }; this.renderJournal(); this.game.audio.ui('open'); }
  renderJournal() {
    const g = this.game, prog = g.progression, tot = prog.total(); $('j-total').textContent = `${tot.found} of ${tot.total} discoveries`;
    const sel = this.journalSel ??= { ch: 'evergarden', entry: null }, nav = $('j-chapters'); nav.innerHTML = '';
    for (const ch of JOURNAL_CHAPTERS) { const known = prog.isKnown(ch.id) || g.save.data.visited.includes(ch.id), p = prog.progress(ch.id); const d = document.createElement('div'); d.className = 'ch' + (known ? '' : ' locked'); const b = document.createElement('button'); b.className = sel.ch === ch.id ? 'sel' : ''; b.disabled = !known;
      b.innerHTML = `<span>${known ? ch.name : '? ? ?'}</span><span class="n">${known ? (p.done ? '<span class="tick">✓</span>' : `${p.found}/${p.total}`) : ''}</span>`; b.onclick = () => { sel.ch = ch.id; sel.entry = null; this.renderJournal(); }; d.appendChild(b); nav.appendChild(d); }
    const ch = JOURNAL_CHAPTERS.find(c => c.id === sel.ch), c = $('j-content'); c.innerHTML = '';
    if (sel.entry) { const e = ch.categories.flatMap(x => x.items).find(i => i.id === sel.entry); if (e && g.save.has(e.id)) { const back = document.createElement('button'); back.className = 'back'; back.textContent = '← Back'; back.onclick = () => { sel.entry = null; this.renderJournal(); }; c.appendChild(back); const art = e.id in SHAPES ? '<canvas style="width:210px;height:130px;background:#142036;border-radius:10px"></canvas>' : ''; c.insertAdjacentHTML('beforeend', `<h4>${e.eyebrow}</h4><h3></h3>${art}<div class="entry-view"></div>`); c.querySelector('h3').textContent = e.title; c.querySelector('.entry-view').textContent = e.body; const cv = c.querySelector('canvas'); if (cv) drawConstellation(cv, e.id); if (e.spotify) { const a = document.createElement('a'); a.className = 'btn'; a.style.cssText = 'display:inline-block;margin-top:1rem;color:#1f1a10;text-decoration:none'; a.textContent = 'Open in Spotify'; a.href = `https://open.spotify.com/track/${e.spotify}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; c.appendChild(a); } return; } }
    const p = prog.progress(ch.id); c.insertAdjacentHTML('beforeend', `<h3>${ch.name}</h3><p class="sub">${ch.subtitle}</p><div class="bar"><i style="width:${p.total ? (p.found / p.total) * 100 : 0}%"></i></div>`);
    if (prog.isComplete(ch.id)) c.insertAdjacentHTML('beforeend', '<p class="sub">This realm feels complete.</p>');
    for (const cat of ch.categories) { const h = document.createElement('h4'); h.textContent = cat.name; c.appendChild(h);
      for (const it of cat.items) { const found = g.save.has(it.id), b = document.createElement('button'); b.className = 'ent' + (found ? '' : ' lock'); if (found) { b.innerHTML = `<span></span><small></small>`; b.firstChild.textContent = it.journalTitle; b.querySelector('small').textContent = it.eyebrow; b.onclick = () => { sel.entry = it.id; this.renderJournal(); }; } else { b.disabled = true; b.textContent = it.kind === 'optional' ? 'Something small, easy to miss' : 'Not yet found'; } c.appendChild(b); } }
  }
  // ---------- settings
  _initSettings() {
    const s = this.s, g = this.game, L = this.L, map = [['s-sens', 'sensitivity'], ['s-fov', 'fov'], ['s-master', 'master'], ['s-ambient', 'ambient'], ['s-music', 'music']];
    for (const [id, key] of map) { const el = $(id), out = el.parentElement.querySelector('output'); el.value = s.get(key); const upd = () => (out.textContent = key === 'fov' ? Math.round(el.value) + '°' : Math.round(el.value * (key === 'sensitivity' ? 100 : 100)) + '%'); upd(); L.add(el, 'input', () => { s.set(key, parseFloat(el.value)); upd(); }); }
    $('s-quality').value = s.get('quality'); L.add($('s-quality'), 'change', e => { s.set('quality', e.target.value); g.applyQuality(e.target.value); });
    const chk = (id, key, fn) => { const el = $(id); el.checked = !!s.get(key); L.add(el, 'change', () => { s.set(key, el.checked); fn?.(el.checked); }); };
    chk('s-fullscreen', 'fullscreen', on => { if (on) document.documentElement.requestFullscreen?.().catch(() => { $('s-fullscreen').checked = false; s.set('fullscreen', false); this.toast('Fullscreen was blocked by the browser.'); }); else if (document.fullscreenElement) document.exitFullscreen?.(); });
    L.add(document, 'fullscreenchange', () => { const on = !!document.fullscreenElement; $('s-fullscreen').checked = on; s.set('fullscreen', on); });
    chk('s-invert', 'invertY'); chk('s-bob', 'headBob'); chk('s-reduce', 'reduceMotion', () => this.applyAccessibility()); chk('s-contrast', 'highContrast', () => this.applyAccessibility()); chk('s-toggle-sprint', 'toggleSprint');
    $('s-text').value = String(s.get('textScale')); L.add($('s-text'), 'change', e => { s.set('textScale', parseFloat(e.target.value)); this.applyAccessibility(); });
  }
  applyAccessibility() { const r = document.documentElement; r.classList.toggle('hc', !!this.s.get('highContrast')); r.classList.toggle('reduce-motion', !!this.s.get('reduceMotion')); r.style.setProperty('--ui-scale', this.s.get('textScale')); }
  syncSettingsUI() { const s = this.s; $('s-quality').value = s.get('quality'); }
}
