/**
 * Centralised, fully procedural audio (Web Audio). No audio files are required; unavailable audio degrades silently.
 * Buses: master → [ambient, music, sfx]. One ambience at a time; previous ambiences are faded and fully disconnected.
 */
export class AudioManager {
  constructor(settings, events) {
    this.settings = settings; this.events = events; this.ctx = null; this.unavailable = false; this.muted = false; this.current = null; this.realmId = null; this.pending = null; this.stepT = 0; this.noiseBuf = null;
    settings.on('change', (k) => { if (['master', 'ambient', 'music'].includes(k)) this._applyVolumes(); });
    events.on('player:step', (sprint, surface) => this.step(sprint, surface)); events.on('player:land', v => this.land(v));
  }
  /** Must be called from a user gesture (button click / key). Safe to call repeatedly. */
  async start() {
    if (this.ctx || this.unavailable) { await this.ctx?.resume?.(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) throw new Error('Web Audio unsupported'); const c = this.ctx = new AC(); await c.resume?.();
      this.master = c.createGain(); this.ambient = c.createGain(); this.music = c.createGain(); this.sfx = c.createGain(); this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -16; this.comp.ratio.value = 3;
      this.ambient.connect(this.master); this.music.connect(this.master); this.sfx.connect(this.master); this.master.connect(this.comp); this.comp.connect(c.destination); this._applyVolumes(true);
      const len = c.sampleRate * 3, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; l = (l + 0.02 * w) / 1.02; d[i] = (w * 0.5 + l * 6) * 0.6; } this.noiseBuf = b;
      if (this.pending) { const p = this.pending; this.pending = null; this.setRealm(p); }
    } catch (e) { console.warn('[audio] unavailable:', e); this.unavailable = true; this.ctx = null; }
  }
  _applyVolumes(instant) { if (!this.ctx) return; const t = this.ctx.currentTime, s = this.settings, set = (g, v) => (instant ? (g.gain.value = v) : g.gain.setTargetAtTime(v, t, 0.08)); set(this.master, this.muted ? 0 : s.get('master')); set(this.ambient, s.get('ambient')); set(this.music, s.get('music')); set(this.sfx, 0.9); }
  toggle() { this.muted = !this.muted; this._applyVolumes(); const b = document.getElementById('btn-sound'); if (b) b.textContent = this.muted ? 'Sound off' : 'Sound on'; this.events.emit('audio:muted', this.muted); return this.muted; }
  // ---------- helpers
  _noise(loop = true) { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = loop; s.loopStart = Math.random() * 1.5; return s; }
  _env(g, t, a, peak, d) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  tone(freq, { type = 'sine', a = 0.01, d = 0.8, peak = 0.2, bus = this.sfx, glide = 0, delay = 0, detune = 0 } = {}) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (glide) o.frequency.exponentialRampToValueAtTime(freq * glide, t + a + d * 0.6); o.detune.value = detune; this._env(g, t, a, peak, d); o.connect(g).connect(bus); o.start(t); o.stop(t + a + d + 0.05); o.onended = () => { o.disconnect(); g.disconnect(); };
  }
  // ---------- sfx
  ui(kind = 'click') { if (!this.ctx) return; if (kind === 'open') { this.tone(520, { d: 0.35, peak: 0.07 }); this.tone(780, { d: 0.5, peak: 0.05, delay: 0.05 }); } else this.tone(620, { d: 0.12, peak: 0.05 }); }
  discovery(kind) { if (!this.ctx) return; const base = { seed: 392, song: 523, book: 330, page: 440, constellation: 587, optional: 659 }[kind] ?? 440; [1, 1.25, 1.5, 2].forEach((m, i) => this.tone(base * m, { d: 1.6, peak: 0.09, delay: i * 0.11, type: i % 2 ? 'triangle' : 'sine' })); }
  chime(f = 660) { this.tone(f, { d: 1.2, peak: 0.08 }); this.tone(f * 2.01, { d: 0.8, peak: 0.03 }); }
  portal() { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; for (const f of [110, 165, 220, 330]) this.tone(f, { a: 0.5, d: 1.8, peak: 0.07, type: 'sine', glide: 2 }); const n = this._noise(false), bp = c.createBiquadFilter(), g = c.createGain(); bp.type = 'bandpass'; bp.Q.value = 0.8; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(3500, t + 1.2); this._env(g, t, 0.4, 0.2, 1.1); n.connect(bp).connect(g).connect(this.sfx); n.start(t); n.stop(t + 2); }
  portalReveal() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, { d: 2.2, peak: 0.07, delay: i * 0.18 })); }
  step(sprint, surface = 'grass') {
    if (!this.ctx || this.muted) return; const c = this.ctx, t = c.currentTime, n = this._noise(false), f = c.createBiquadFilter(), g = c.createGain(); const P = { grass: [900, 0.9, 0.1], stone: [2300, 1.6, 0.07], wood: [520, 3, 0.09], dirt: [700, 0.8, 0.09] }[surface] ?? [900, 0.9, 0.1];
    f.type = 'bandpass'; f.frequency.value = P[0] * (0.85 + Math.random() * 0.3); f.Q.value = P[1]; this._env(g, t, 0.006, (sprint ? 0.2 : 0.13) * (surface === 'grass' ? 0.8 : 1), P[2]); n.connect(f).connect(g).connect(this.sfx); n.start(t, Math.random() * 2); n.stop(t + 0.2); n.onended = () => { n.disconnect(); f.disconnect(); g.disconnect(); };
  }
  land(v) { this.step(true, this.realmId === 'archives' ? 'stone' : 'grass'); }
  // ---------- ambience
  setRealm(id) {
    this.realmId = id; if (!this.ctx) { this.pending = id; return; } const c = this.ctx, old = this.current; if (old) this._fadeOut(old);
    const bus = c.createGain(); bus.gain.value = 0; bus.connect(this.ambient); const cur = { id, bus, nodes: [], timers: [] }; this.current = cur;
    try { (this['_amb_' + id] ?? this._amb_sanctuary).call(this, cur); } catch (e) { console.warn('[audio] ambience failed', e); }
    bus.gain.setTargetAtTime(1, c.currentTime + 0.2, 1.2);
  }
  _fadeOut(a) { const c = this.ctx; a.bus.gain.setTargetAtTime(0, c.currentTime, 0.5); a.timers.forEach(clearTimeout); a.timers = []; setTimeout(() => { for (const n of a.nodes) { try { n.stop?.(); } catch { /* already stopped */ } try { n.disconnect(); } catch { /* ignore */ } } try { a.bus.disconnect(); } catch { /* ignore */ } a.nodes = []; }, 2600); }
  stopAmbience() { if (this.current) { this._fadeOut(this.current); this.current = null; } }
  _wind(a, { freq = 500, level = 0.25, rate = 0.07, q = 0.5 } = {}) { const c = this.ctx, n = this._noise(), f = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(); f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = level; lfo.frequency.value = rate; lg.gain.value = level * 0.55; lfo.connect(lg).connect(g.gain); n.connect(f).connect(g).connect(a.bus); n.start(); lfo.start(); a.nodes.push(n, lfo, f, g, lg); }
  _hiss(a, { freq = 3500, level = 0.04, rate = 0.13, type = 'highpass' } = {}) { const c = this.ctx, n = this._noise(), f = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(); f.type = type; f.frequency.value = freq; g.gain.value = level; lfo.frequency.value = rate; lg.gain.value = level * 0.7; lfo.connect(lg).connect(g.gain); n.connect(f).connect(g).connect(a.bus); n.start(); lfo.start(); a.nodes.push(n, lfo, f, g, lg); }
  _water(a, level = 0.12) { const c = this.ctx, n = this._noise(), f = c.createBiquadFilter(), f2 = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(); f.type = 'bandpass'; f.frequency.value = 850; f.Q.value = 0.6; f2.type = 'highpass'; f2.frequency.value = 300; g.gain.value = level; lfo.frequency.value = 0.5; lg.gain.value = level * 0.4; lfo.connect(lg).connect(g.gain); n.connect(f).connect(f2).connect(g).connect(a.bus); n.start(); lfo.start(); a.nodes.push(n, lfo, f, f2, g, lg); }
  _birds(a, { gap = [2, 7], vol = 0.05, base = 2400 } = {}) { const next = () => { const tm = setTimeout(() => { if (this.current !== a) return; const n = 1 + Math.floor(Math.random() * 4), f0 = base * (0.8 + Math.random() * 0.8); for (let i = 0; i < n; i++) { const dl = i * (0.12 + Math.random() * 0.06); this.tone(f0 * (1 + 0.12 * (i % 2)), { type: 'sine', a: 0.01, d: 0.09, peak: vol, glide: 1.35, delay: dl, bus: a.bus }); } next(); }, (gap[0] + Math.random() * (gap[1] - gap[0])) * 1000); a.timers.push(tm); }; next(); }
  _pad(a, freqs, level = 0.03, wob = 0.05) { const c = this.ctx; for (const [i, f] of freqs.entries()) { const o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); o.type = 'sine'; o.frequency.value = f; o.detune.value = (i - 1) * 4; g.gain.value = level; l.frequency.value = wob + i * 0.013; lg.gain.value = level * 0.6; l.connect(lg).connect(g.gain); o.connect(g).connect(a.bus); o.start(); l.start(); a.nodes.push(o, g, l, lg); } }
  _amb_sanctuary(a) { this._wind(a, { freq: 520, level: 0.16 }); this._hiss(a, { freq: 4200, level: 0.012 }); this._water(a, 0.03); this._birds(a, { gap: [2.5, 8], vol: 0.04 }); this._pad(a, [130.8, 196, 261.6], 0.012); }
  _amb_evergarden(a) { this._wind(a, { freq: 650, level: 0.18, rate: 0.09 }); this._hiss(a, { freq: 3800, level: 0.028, rate: 0.17 }); this._water(a, 0.075); this._birds(a, { gap: [1.2, 5], vol: 0.055 }); this._birds(a, { gap: [4, 11], vol: 0.04, base: 3300 }); }
  _amb_lullaby(a) { this._wind(a, { freq: 420, level: 0.1, rate: 0.06 }); this._hiss(a, { freq: 5200, level: 0.01 }); this._water(a, 0.035); this._birds(a, { gap: [4, 12], vol: 0.03, base: 2800 }); this._pad(a, [174.6, 220, 261.6, 329.6], 0.014, 0.03);
    const P = [523.25, 587.33, 659.25, 783.99, 880], seq = [0, 2, 4, 2, 3, 1, 2, 0]; let i = 0; const play = () => { const tm = setTimeout(() => { if (this.current !== a) return; const f = P[seq[i++ % seq.length]] * (Math.random() < 0.15 ? 2 : 1); this.tone(f, { type: 'sine', a: 0.004, d: 2.4, peak: 0.07, bus: this.music }); this.tone(f * 2.76, { type: 'sine', a: 0.002, d: 0.5, peak: 0.012, bus: this.music }); play(); }, 900 + Math.random() * 1500); a.timers.push(tm); }; play(); }
  _amb_archives(a) { this._wind(a, { freq: 160, level: 0.07, rate: 0.04 }); this._pad(a, [55, 82.4, 110, 164.8], 0.03, 0.025);
    const page = () => { const tm = setTimeout(() => { if (this.current !== a) return; const c = this.ctx, t = c.currentTime, n = this._noise(false), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.frequency.value = 3800; f.Q.value = 0.7; this._env(g, t, 0.03, 0.05, 0.35); n.connect(f).connect(g).connect(a.bus); n.start(t, Math.random() * 2); n.stop(t + 0.5); page(); }, 5000 + Math.random() * 9000); a.timers.push(tm); }; page();
    const tick = () => { const tm = setTimeout(() => { if (this.current !== a) return; this.tone(1800, { d: 0.03, peak: 0.012, type: 'square', bus: a.bus }); tick(); }, 2000); a.timers.push(tm); }; tick(); }
  _amb_observatory(a) { this._wind(a, { freq: 300, level: 0.14, rate: 0.05 }); this._hiss(a, { freq: 700, level: 0.012, type: 'bandpass' }); this._pad(a, [98, 146.8, 196, 293.7], 0.026, 0.022);
    const glint = () => { const tm = setTimeout(() => { if (this.current !== a) return; const f = [1568, 1760, 2093, 2349][Math.floor(Math.random() * 4)]; this.tone(f, { d: 3, peak: 0.022, bus: a.bus }); glint(); }, 3500 + Math.random() * 7000); a.timers.push(tm); }; glint();
    const crick = this.ctx.createOscillator(), cg = this.ctx.createGain(), am = this.ctx.createOscillator(), ag = this.ctx.createGain(); crick.frequency.value = 4300; cg.gain.value = 0.0; am.frequency.value = 14; ag.gain.value = 0.004; am.connect(ag).connect(cg.gain); crick.connect(cg).connect(a.bus); crick.start(); am.start(); a.nodes.push(crick, cg, am, ag); }
  dispose() { this.stopAmbience(); this.ctx?.close?.(); }
}
