// Entry point. Everything is imported dynamically so a failed import produces a readable error instead of an endless loading screen.
const fail = e => window.__ethereaFail?.(e);
(async () => {
  try {
    document.getElementById('boot-status').textContent = 'Loading the engine…';
    const { Game } = await import('./core/Game.js');
    const game = new Game(); window.__etherea = game;
    await game.boot();
  } catch (e) { console.error('[boot] failed', e); fail(e); }
})();
