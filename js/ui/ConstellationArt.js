import { SHAPES } from '../content/constellations.js';

/** Draws a constellation (stars + lines) onto a 2D canvas. `t` animates a gentle twinkle. */
export function drawConstellation(canvas, id, { t = 0, glow = 1 } = {}) {
  const sh = SHAPES[id]; if (!sh) return; const dpr = Math.min(2, window.devicePixelRatio || 1), w = canvas.clientWidth || 230, h = canvas.clientHeight || 150;
  if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; } const c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
  const P = sh.stars.map(([x, y, m], i) => [w / 2 + x * w * 0.38, h / 2 - y * h * 0.36, m]);
  c.strokeStyle = 'rgba(190,215,255,.55)'; c.lineWidth = 1.2; for (const [a, b] of sh.lines) { c.beginPath(); c.moveTo(P[a][0], P[a][1]); c.lineTo(P[b][0], P[b][1]); c.stroke(); }
  P.forEach(([x, y, m], i) => { const tw = 0.8 + 0.2 * Math.sin(t * 2 + i * 1.7), r = (2 + m * 3.2) * tw, g = c.createRadialGradient(x, y, 0, x, y, r * 4); const pair = sh.pair?.includes(i); g.addColorStop(0, pair ? 'rgba(255,225,160,.95)' : 'rgba(235,244,255,.95)'); g.addColorStop(0.3, pair ? 'rgba(255,205,120,.35)' : 'rgba(170,205,255,.3)'); g.addColorStop(1, 'rgba(170,205,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 4 * glow, 0, 6.283); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r * 0.7, 0, 6.283); c.fill(); });
}
