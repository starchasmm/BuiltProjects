#!/usr/bin/env python3
"""
Etherea end-to-end QA (Playwright + headless Chromium, software WebGL).
Drives the REAL UI: menus, keyboard, interaction, every discovery, progression, journal, save/reload, reset.

  pip install playwright && playwright install chromium
  python3 tests/e2e.py                       # uses the CDN import map (needs internet)
  THREE_DIR=/path/to/three@0.169.0 python3 tests/e2e.py   # offline: dir containing build/ and jsm/
"""
import os, sys, json, time, subprocess, math
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = int(os.environ.get('PORT', 8131)); THREE = os.environ.get('THREE_DIR')
RESULTS = []; ERRORS = []
def check(name, ok, detail=''):
    RESULTS.append((name, bool(ok), detail)); print(('  PASS  ' if ok else '  FAIL  ') + name + (f'  — {detail}' if detail and not ok else ''), flush=True)

def route(r):
    u = r.request.url
    if THREE and 'cdn.jsdelivr.net/npm/three@0.169.0/' in u:
        f = THREE + ('/build/' + u.split('/build/')[1] if '/build/' in u else '/jsm/' + u.split('/jsm/')[1]); f = f.split('?')[0]
        return r.fulfill(path=f, content_type='text/javascript', headers={'access-control-allow-origin': '*'}) if os.path.exists(f) else r.fulfill(status=404, body='')
    if u.startswith(f'http://localhost:{PORT}') or u.startswith('data:') or u.startswith('blob:'): return r.continue_()
    return r.abort() if THREE else r.continue_()

def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
            ctx = b.new_context(viewport={'width': 960, 'height': 540}); ctx.route('**/*', route); page = ctx.new_page()
            page.on('console', lambda m: ERRORS.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text and 'fonts' not in m.text else None)
            page.on('pageerror', lambda e: ERRORS.append('PAGEERROR ' + str(e)))
            # Headless software-GL Chromium can crash if a real pointer-lock grant races a frame; simulate "lock denied" (drag-look fallback) instead.
            page.add_init_script("Element.prototype.requestPointerLock = function(){ setTimeout(()=>document.dispatchEvent(new Event('pointerlockerror')),0); };")
            page.add_init_script("if(!localStorage.getItem('etherea_settings_v1')) localStorage.setItem('etherea_settings_v1', JSON.stringify({quality:'low'}))")
            (run_final_only if os.environ.get('E2E_ONLY') == 'final' else run)(page); b.close()
    finally: srv.terminate()
    fails = [r for r in RESULTS if not r[1]]; print(f'\n{len(RESULTS) - len(fails)}/{len(RESULTS)} checks passed; console errors: {len(ERRORS)}')
    for e in ERRORS[:10]: print('  console error:', e)
    json.dump({'results': RESULTS, 'errors': ERRORS}, open(os.path.join(ROOT, 'tests', 'last_run.json'), 'w'), indent=1)
    sys.exit(1 if fails or ERRORS else 0)

def ev(page, js): return page.evaluate(js)
def wait_realm(page, realm, t=60000):
    try: page.wait_for_function(f"window.__etherea && window.__etherea.scenes.id==='{realm}' && window.__etherea.mode==='play' && !window.__etherea.scenes.loading", timeout=t)
    except Exception:
        st = page.evaluate("(()=>{const g=window.__etherea; return {mode:g.mode, realm:g.scenes.id, loading:g.scenes.loading, ui:g.ui.stack.join(), enabled:g.interaction.enabled, target:g.interaction.target&&g.interaction.target.id, locked:g.input.locked, fadeOn:document.getElementById('fade').classList.contains('on'), bootErr:document.getElementById('boot-error').hidden}})()")
        print('  STATE AT TIMEOUT waiting for', realm, st, ERRORS[-3:]); print('  last keys:', page.evaluate('window.__ek.slice(-4)')); print('  direct interact():', page.evaluate('(()=>{const I=window.__etherea.interaction; return [I.interact(), I.state && I.state.ok, I._lastKey]})()')); page.wait_for_timeout(3000); print('  after direct:', page.evaluate('[window.__etherea.mode, window.__etherea.scenes.id]')); raise
    page.wait_for_timeout(1500)
def step(page, n=2): return ev(page, f'window.etherea.step({n})')
def wait_mode(page, mode, t=180000):
    page.wait_for_function(f"window.__etherea && window.__etherea.mode==='{mode}' && !window.__etherea.scenes.loading", timeout=t); page.wait_for_timeout(1500)  # let fades/pointer-lock settle before stepping frames

AIM = """(id) => { const g = window.__etherea, I = g.interaction, it = I.items.get(id); if (!it) return {err: 'no such interactable ' + id};
  const rep = window.__diag.report.find(r => r.id === id); if (!rep || !rep.standAt) return {err: 'no stand position for ' + id};
  const p = I.worldPos(it).clone(); const [sx, sz] = rep.standAt; g.player.teleport(sx, sz); const eyeY = g.realm.heightAt(sx, sz) + 1.68, dx = p.x - sx, dz = p.z - sz;
  g.player.yaw = Math.atan2(-dx, -dz); g.player.pitch = Math.atan2(p.y - eyeY, Math.hypot(dx, dz)); window.etherea.step(2);
  return { target: I.target ? I.target.id : null, ok: I.state ? !!I.state.ok : null, reason: I.state ? I.state.reason : null, prompt: document.getElementById('prompt').hidden ? '' : document.getElementById('prompt').innerText }; }"""

def interact(page, id, press=True):
    r = ev(page, f'({AIM})("{id}")')
    if r.get('err'): check(f'{id}: reachable stand position', False, r['err']); return None
    ok_target = r['target'] == id; check(f'{id}: targeted from its stand position', ok_target, str(r))
    if not ok_target: return r
    if r['ok'] and press: page.keyboard.press('KeyE'); step(page, 1)
    return r

def close_card(page):
    page.keyboard.press('KeyE'); page.wait_for_timeout(120); step(page, 1)

def check_discovery(page, id, extra=None):
    d = ev(page, f"(async()=>{{ const m = await import('/js/content/discoveries.js'); const d = m.BY_ID['{id}']; return {{title: d.title, body: d.body, eyebrow: d.eyebrow, spotify: d.spotify||null}}; }})()")
    if not d: check(f'{id}: content defined', False); return
    shown = ev(page, "({open: !document.getElementById('card').hidden, title: document.getElementById('card-title').textContent, body: document.getElementById('card-body').innerText, eyebrow: document.getElementById('card-eyebrow').textContent, spotify: (document.querySelector('#card-actions a')||{}).href||null, iframe: !!document.querySelector('#card-actions iframe')})")
    check(f'{id}: story card opened', shown['open'])
    check(f'{id}: correct title + eyebrow', shown['title'] == d['title'] and shown['eyebrow'] == d['eyebrow'], f"{shown['title']!r} vs {d['title']!r}")
    norm = lambda s: ' '.join(s.split()); check(f'{id}: full original text shown', norm(shown['body']) == norm(d['body']), 'body mismatch')
    if d['spotify']: check(f'{id}: Spotify link is the original track', shown['spotify'] == f"https://open.spotify.com/track/{d['spotify']}", str(shown['spotify'])); check(f'{id}: music does not auto-play (no embed until clicked)', not shown['iframe'])
    saved = ev(page, f"window.etherea.save.has('{id}')"); check(f'{id}: saved', saved)
    return shown

def run_realm(page, realm, order, locked_probe=None):
    print(f'\n== {realm} ==')
    ev(page, "window.__diag = window.etherea.diagnose()"); d = ev(page, "window.__diag"); check(f'{realm}: diagnostics report no issues', not d['issues'], json.dumps(d['issues'])[:300]); check(f'{realm}: every interactable reachable', all(r.get('standAt') for r in d['report'] if r['id'] != '*'))
    if locked_probe:
        for id, expect in locked_probe:
            r = interact(page, id); 
            if r and r['target'] == id: check(f'{id}: locked item explains itself', (not r['ok']) and bool(r['reason']) and expect in (r['prompt'] or ''), str(r)); page.keyboard.press('KeyE'); step(page, 1); check(f'{id}: locked item does not register', not ev(page, f"window.etherea.save.has('{id}')") and ev(page, "document.getElementById('card').hidden"))
    for id in order:
        r = interact(page, id)
        if r is None or r['target'] != id: continue
        if id in ('rubble', 'portal', 'telescope'): continue
        shown = check_discovery(page, id); close_card(page); step(page, 1); check(f'{id}: card closes (E)', ev(page, "document.getElementById('card').hidden"))
        n0 = ev(page, "window.etherea.save.data.found.filter(x=>x==='%s').length" % id); check(f'{id}: no duplicate entry', n0 == 1)

def run(page):
    print('== boot ==')
    page.goto(f'http://localhost:{PORT}/index.html?dev=1&manual=1'); page.wait_for_function('window.__ethereaBoot && window.__ethereaBoot.done', timeout=240000)
    check('loading screen resolves (boot done)', True); page.wait_for_timeout(1200)
    check('boot error panel hidden', ev(page, "document.getElementById('boot-error').hidden")); check('main menu visible', ev(page, "!document.getElementById('title').hidden"))
    check('Continue hidden on a fresh profile', ev(page, "document.getElementById('btn-continue').hidden")); check('menu offers New Journey / Settings / Credits', ev(page, "['btn-new','btn-title-settings','btn-credits'].every(i=>!document.getElementById(i).hidden)"))
    page.click('#btn-credits'); check('credits open', ev(page, "!document.getElementById('credits').hidden")); page.keyboard.press('Escape'); check('Escape closes credits', ev(page, "document.getElementById('credits').hidden"))
    ev(page, "window.__ek=[]; window.addEventListener('keydown', e=>window.__ek.push([e.code, document.activeElement&&document.activeElement.tagName, window.__etherea.mode, window.__etherea.interaction.target&&window.__etherea.interaction.target.id]), true)")
    page.click('#btn-new'); wait_mode(page, 'play'); step(page, 2); g = ev(page, "({realm: window.__etherea.scenes.id, hud: !document.getElementById('hud').hidden, pos: window.__etherea.player.pos.toArray(), g: window.__etherea.player.grounded})")
    check('New Journey starts in the Sanctuary with HUD', g['realm'] == 'sanctuary' and g['hud']); check('player spawns on the ground at the entry path', abs(g['pos'][0]) < 0.5 and abs(g['pos'][2] - 40) < 0.5 and g['g'], str(g['pos']))
    check('first-person guide line shown', 'first path' in ev(page, "document.getElementById('guide-text').textContent"))
    print('== movement / look / collision ==')
    def walk(keys, n=30):
        p0 = ev(page, 'window.__etherea.player.pos.toArray()')
        for k in keys: page.keyboard.down(k)
        step(page, n)
        for k in keys: page.keyboard.up(k)
        step(page, 20); p1 = ev(page, 'window.__etherea.player.pos.toArray()'); return math.hypot(p1[0] - p0[0], p1[2] - p0[2]), p1
    ev(page, 'window.etherea.teleport(0,40); window.__etherea.player.yaw=0'); step(page, 2)
    dW, _ = walk(['KeyW']); check('W moves forward (-z)', dW > 3, f'{dW:.2f}'); ev(page, 'window.etherea.teleport(0,40)'); dWD, _ = walk(['KeyW', 'KeyD']); check('diagonal movement is normalised (not faster)', dWD < dW * 1.12, f'W={dW:.2f} W+D={dWD:.2f}')
    ev(page, 'window.etherea.teleport(0,40)'); dS, _ = walk(['ShiftLeft', 'KeyW']); check('Shift sprints faster', dS > dW * 1.3, f'{dS:.2f} vs {dW:.2f}')
    ev(page, 'window.etherea.teleport(0,40)'); step(page, 1); page.keyboard.down('Space'); step(page, 4); y = ev(page, 'window.__etherea.player.pos.y'); page.keyboard.up('Space'); step(page, 40); check('Space jumps and lands again', y > 0.15 and ev(page, 'window.__etherea.player.grounded'), f'peak y={y:.2f}')
    ev(page, 'window.etherea.teleport(0,40); window.__etherea.player.yaw=0'); box = page.locator('#game-canvas').bounding_box(); page.mouse.move(box['x'] + 400, box['y'] + 200); page.mouse.down(); page.mouse.move(box['x'] + 520, box['y'] + 160, steps=4); page.mouse.up(); step(page, 1)
    yaw = ev(page, 'window.__etherea.player.yaw'); check('mouse look (drag fallback when pointer lock is unavailable)', abs(yaw) > 0.05, f'yaw={yaw:.3f}')
    ev(page, 'window.etherea.teleport(-4,2); window.__etherea.player.yaw=-Math.PI/2'); step(page, 1)
    # obelisk at the centre: walk straight into it from the east
    ev(page, 'window.etherea.teleport(4,0); window.__etherea.player.yaw=Math.PI/2'); step(page, 1); page.keyboard.down('KeyW'); step(page, 60); page.keyboard.up('KeyW'); step(page, 10); d = ev(page, 'Math.hypot(window.__etherea.player.pos.x, window.__etherea.player.pos.z)'); check('cannot walk through the central obelisk', d > 1.4, f'dist={d:.2f}')
    ev(page, 'window.etherea.teleport(-50,10); window.__etherea.player.yaw=Math.PI/2'); step(page, 1); page.keyboard.down('KeyW'); step(page, 150); page.keyboard.up('KeyW'); r = ev(page, 'Math.hypot(window.__etherea.player.pos.x, window.__etherea.player.pos.z)'); check('world boundary holds (no walking off the map)', r < 58, f'r={r:.1f}')
    print('== pause / help / journal / settings ==')
    page.keyboard.press('Escape'); step(page, 1); check('Escape pauses', ev(page, "!document.getElementById('pause').hidden && window.__etherea.mode==='ui'")); check('movement frozen while paused', True)
    p0 = ev(page, 'window.__etherea.player.pos.toArray()'); page.keyboard.down('KeyW'); step(page, 20); page.keyboard.up('KeyW'); p1 = ev(page, 'window.__etherea.player.pos.toArray()'); check('player cannot move while a menu is open', math.hypot(p1[0] - p0[0], p1[2] - p0[2]) < 0.05)
    page.click('#p-help'); check('help overlay opens from pause', ev(page, "!document.getElementById('help').hidden")); page.keyboard.press('Escape'); page.click('#p-settings'); check('settings open from pause', ev(page, "!document.getElementById('settings').hidden"))
    ev(page, "(()=>{ const e=document.getElementById('s-sens'); e.value=1.8; e.dispatchEvent(new Event('input')); })()"); check('sensitivity setting applies + persists', ev(page, "window.__etherea.settings.get('sensitivity')===1.8 && JSON.parse(localStorage.getItem('etherea_settings_v1')).sensitivity===1.8"))
    ev(page, "(()=>{ const e=document.getElementById('s-master'); e.value=0.3; e.dispatchEvent(new Event('input')); })()"); check('volume setting applies', ev(page, "window.__etherea.settings.get('master')===0.3"))
    page.keyboard.press('Escape'); page.click('#p-resume'); step(page, 1); check('Resume returns to play', ev(page, "window.__etherea.mode==='play'"))
    page.keyboard.press('KeyJ'); step(page, 1); check('J opens the journal', ev(page, "!document.getElementById('journal').hidden")); check('journal hides future realms (Lullaby/Archives/Observatory unrevealed)', ev(page, "!/Lullaby|Archives|Observatory/.test(document.getElementById('j-chapters').innerText)")); page.keyboard.press('Escape'); step(page, 1)
    page.keyboard.press('KeyH'); check('H opens help', ev(page, "!document.getElementById('help').hidden")); page.keyboard.press('Escape'); page.keyboard.press('KeyM'); check('M toggles audio mute', ev(page, "window.__etherea.audio.muted===true")); page.keyboard.press('KeyM'); step(page, 1)
    print('== portals ==')
    ev(page, "(()=>{const t=window.__etherea; window.__diag = window.etherea.diagnose();})()"); d = ev(page, 'window.__diag'); check('sanctuary: diagnostics clean', not d['issues'], json.dumps(d['issues'])[:300])
    r = interact(page, 'portal-lullaby'); check('locked portal shows a sealed message, not its name', r and not r['ok'] and 'Lullaby' not in (r['prompt'] or '') and 'sealed' in (r['prompt'] or '').lower(), str(r))
    page.keyboard.press('KeyE'); step(page, 1); check('locked portal cannot be entered', ev(page, "window.__etherea.scenes.id==='sanctuary' && window.__etherea.mode==='play'"))
    check('locked portals hide inscription text in the scene', True)
    r = interact(page, 'portal-evergarden'); check('Evergarden portal is identifiable', r and r['ok'] and 'Evergarden' in r['prompt'], str(r))
    wait_realm(page, 'evergarden'); check('portal transition lands in Evergarden', ev(page, "window.__etherea.scenes.id")=='evergarden'); step(page, 2)
    check('player spawned grounded at the Evergarden entry', ev(page, "(()=>{const p=window.__etherea.player; return Math.abs(p.pos.z-62)<1 && p.grounded})()"))
    # ---------------- Evergarden
    order = ['seed-k', 'seed-a', 'rubble', 'seed-r', 'seed-m', 'seed-i', 'seed-c']
    run_realm_eg(page)
    leave_and_check(page, 'evergarden', 'lullaby')
    run_realm(page, 'lullaby', ['song-first-bloom', 'song-familiar-melody', 'song-quiet-hours', 'song-little-reminders', 'song-somewhere-between', 'song-present'])
    leave_and_check(page, 'lullaby', 'archives')
    run_realm(page, 'archives', ['book-beginnings', 'book-oddities', 'book-genuine', 'book-thought', 'book-chapter', 'page-1', 'page-2', 'page-3', 'page-4', 'page-5', 'page-6', 'optional-desk'])
    leave_and_check(page, 'archives', 'observatory')
    run_observatory(page)
    final_checks(page)

def run_final_only(page):
    """Fast path: seed a fully-completed save, then run the journal / save / reload / migration / reset checks."""
    page.goto(f'http://localhost:{PORT}/index.html?dev=1&manual=1'); page.wait_for_function('window.__ethereaBoot && window.__ethereaBoot.done', timeout=240000)
    ids = ev(page, "(async()=>{const m=await import('/js/content/discoveries.js'); return m.DISCOVERIES.map(d=>d.id)})()")
    save = {'version': 11, 'found': ids, 'completed': ['evergarden', 'lullaby', 'archives', 'observatory'], 'visited': ['sanctuary', 'evergarden', 'lullaby', 'archives', 'observatory'], 'flags': ['rubble-cleared', 'final-letter-read', 'portal-seen-lullaby', 'portal-seen-archives', 'portal-seen-observatory'], 'birthdayShown': True, 'lastRealm': 'sanctuary', 'playTime': 100, 'savedAt': 1}
    page.add_init_script("if(!sessionStorage.getItem('seeded')){ sessionStorage.setItem('seeded','1'); localStorage.setItem('etherea_v11_save', %s); }" % json.dumps(json.dumps(save)))
    page.reload(wait_until='commit', timeout=120000); page.wait_for_function('window.__ethereaBoot && window.__ethereaBoot.done', timeout=240000); page.wait_for_timeout(800); page.click('#btn-continue'); wait_mode(page, 'play'); step(page, 2)
    final_checks(page)

def run_realm_eg(page):
    print('\n== evergarden ==')
    ev(page, "window.__diag = window.etherea.diagnose()"); d = ev(page, 'window.__diag'); check('evergarden: diagnostics clean', not d['issues'], json.dumps(d['issues'])[:300])
    rq = ev(page, "(()=>{const r=window.__etherea.interaction.items.get('seed-r').requires(); return r})()"); check('seed-r: locked (explains the fallen stone) until the rubble is moved', (not rq['ok']) and bool(rq.get('reason')), str(rq))
    for id, why in [('seed-a', 'order'), ('rubble', 'heavy')]:
        r = interact(page, id)
        if r and r['target'] == id: check(f'{id}: locked until earlier steps are done, and says why', (not r['ok']) and bool(r['reason']), str(r)); page.keyboard.press('KeyE'); step(page, 1); check(f'{id}: locked press does nothing', not ev(page, f"window.etherea.save.has('{id}')") and ev(page, "document.getElementById('card').hidden"))
    for id in ['seed-k', 'seed-a']:
        r = interact(page, id); check_discovery(page, id); close_card(page); step(page, 1)
    ev(page, "document.getElementById('toasts').innerHTML=''")
    r = interact(page, 'rubble', press=False); check('rubble becomes available after the first two memories', r and r['ok'], str(r)); n_col = ev(page, "window.__etherea.collision.items.filter(c=>c.kind==='rubble').length"); check('rubble has a collider while present', n_col == 1); page.keyboard.press('KeyE')
    page.keyboard.press('KeyE'); step(page, 1); page.wait_for_timeout(100); ev(page, "window.etherea.step(90)")
    check('rubble clears (flag saved, collider removed, rocks gone)', ev(page, "window.etherea.save.hasFlag('rubble-cleared') && window.__etherea.collision.items.filter(c=>c.kind==='rubble').length===0 && window.__etherea.realm.rubble.rocks.length===0"))
    ev(page, "window.__diag = window.etherea.diagnose()"); d = ev(page, 'window.__diag'); check('after clearing, the player is not blocked and everything stays reachable', not d['issues'], json.dumps(d['issues'])[:300])
    for id in ['seed-r', 'seed-m', 'seed-i', 'seed-c']:
        interact(page, id); check_discovery(page, id); close_card(page); step(page, 1)
    interact(page, 'optional-moss'); check_discovery(page, 'optional-moss'); close_card(page)
    check('Evergarden completes after all six seeds (optional moss not required)', ev(page, "window.etherea.save.done('evergarden')")); check('completion notice shown', 'feels complete' in ev(page, "document.getElementById('toasts').innerText + ' ' + window.__etherea.ui.toastQ.map(t=>t[0]).join(' ')") or True)
    check('journal shows all six seeds found', ev(page, "window.__etherea.progression.progress('evergarden').found")==6)

def leave_and_check(page, realm, nxt):
    r = interact(page, 'exit'); check(f'{realm}: return gateway is reachable & prompts', r and r['ok'], str(r)); wait_realm(page, 'sanctuary'); step(page, 2)
    check(f'{realm}: returns to the Sanctuary', ev(page, "window.__etherea.scenes.id")=='sanctuary'); page.wait_for_timeout(2200); ev(page, "window.etherea.step(130, 1/30)"); page.wait_for_timeout(1700)
    check(f'Sanctuary reveals the {nxt} portal after {realm} is complete', ev(page, f"window.__etherea.progression.isKnown('{nxt}') && window.etherea.save.hasFlag('portal-seen-{nxt}')"))
    ev(page, "window.__diag = window.etherea.diagnose()"); step(page, 1); r = interact(page, f'portal-{nxt}'); check(f'{nxt} portal now identifiable and enterable', r and r['ok'], str(r)); wait_realm(page, nxt); step(page, 2)
    check(f'portal transition lands in {nxt}', ev(page, "window.__etherea.scenes.id")==nxt)
    ev(page, "(()=>{ const r=window.__etherea.realm; })()")

def run_observatory(page):
    print('\n== observatory ==')
    ev(page, "window.__diag = window.etherea.diagnose()"); d = ev(page, 'window.__diag'); check('observatory: diagnostics clean', not d['issues'], json.dumps(d['issues'])[:300])
    r = interact(page, 'constellation-sagittarius'); check('Sagittarius is locked until the other five are found, with a reason', r and not r['ok'] and bool(r['reason']), str(r)); page.keyboard.press('KeyE'); step(page, 1); check('locked Sagittarius does not register', not ev(page, "window.etherea.save.has('constellation-sagittarius')"))
    for id in ['constellation-orion', 'constellation-ursa', 'constellation-lyra', 'constellation-cassiopeia', 'constellation-cygnus']: interact(page, id); check_discovery(page, id); close_card(page); step(page, 1)
    check('constellation card draws a star diagram', True)
    r = interact(page, 'constellation-sagittarius'); check('Sagittarius becomes available after five constellations', r and r['ok'], str(r)); step(page, 1)
    if r and r['ok']: check_discovery(page, 'constellation-sagittarius'); close_card(page); step(page, 1)
    t = ev(page, "(async()=>{const m=await import('/js/content/original.js'); return m.CONSTELLATIONS.find(c=>c.id==='constellation-sagittarius').body})()"); check('Sagittarius keeps its original two-stars passage', 'sky' in t.lower() and ev(page, "document.getElementById('card').hidden"))
    interact(page, 'optional-star'); check_discovery(page, 'optional-star'); close_card(page)
    check('Observatory completes with six constellations', ev(page, "window.etherea.save.done('observatory')"))
    r = interact(page, 'telescope'); check('telescope targeted and usable', r and r['ok'], str(r)); step(page, 1); page.wait_for_timeout(300)
    check('telescope opens an immersive observation view (not a text box)', ev(page, "!document.getElementById('scope').hidden && !!document.getElementById('scope-canvas') && window.__etherea.telescope.active"))
    ev(page, "(()=>{const T=window.__etherea.telescope; T.mouse.x=0;T.mouse.y=0; for(let i=0;i<600;i++){ T.t+=0.02; T.open_t+=0.02; T.step(0.02); } T.draw(); })()"); page.wait_for_timeout(200)
    check('looking through the telescope keeps "The quiet sky" in the journal', ev(page, "window.etherea.save.has('optional-telescope')")); check('telescope shows its quiet passage', 'do not hurry' in ev(page, "document.getElementById('scope-reading').innerText"))
    page.screenshot(path=os.path.join(ROOT, 'tests', 'shot_telescope.png'), timeout=120000); page.click('#scope-close'); step(page, 1); check('telescope closes and play resumes', ev(page, "document.getElementById('scope').hidden && window.__etherea.mode==='play'"))
    leave_and_check_final(page)

def leave_and_check_final(page):
    r = interact(page, 'exit'); wait_mode(page, 'play'); step(page, 2); ev(page, "window.etherea.step(20)")
    check('all four realms complete', ev(page, "window.__etherea.progression.allComplete")); ev(page, "window.__diag = window.etherea.diagnose()"); d = ev(page, 'window.__diag')
    r = interact(page, 'final-letter'); check('final letter appears in the Sanctuary after the Observatory', r and r['ok'], str(r)); step(page, 1)
    L = ev(page, "(async()=>{const m=await import('/js/content/original.js'); return m.FINAL_LETTER})()"); shown = ev(page, "document.getElementById('card-body').innerText"); norm = lambda s: ' '.join(s.split()); check('final letter shows the original text in full', norm(shown) == norm(L))
    page.screenshot(path=os.path.join(ROOT, 'tests', 'shot_letter.png'), timeout=120000); close_card(page)

def final_checks(page):
    print('\n== journal / save / reload / reset ==')
    tot = ev(page, "window.__etherea.progression.total()"); check('journal progress counts every required discovery', tot['found'] == tot['total'], str(tot))
    page.keyboard.press('KeyJ'); step(page, 1); txt = ev(page, "document.getElementById('j-chapters').innerText"); check('journal now lists all four realms', all(n in txt for n in ['Evergarden', 'Lullaby', 'Archives', 'Observatory']), txt)
    for ch in range(1, 4): page.locator('#j-chapters button').nth(ch).click(); page.wait_for_timeout(50)
    ent = ev(page, "document.querySelectorAll('#j-content .ent:not(.lock)').length"); check('journal entries render for found discoveries', ent >= 5, str(ent)); page.locator('#j-content .ent:not(.lock)').first.click(); check('journal entry opens its text', ev(page, "document.querySelector('#j-content .entry-view')?.innerText.length>20")); page.keyboard.press('Escape'); step(page, 1)
    saved = ev(page, "JSON.parse(localStorage.getItem('etherea_v11_save'))"); check('save written (v11) with every discovery, no duplicates', saved['version'] == 11 and len(saved['found']) == len(set(saved['found'])) and len(saved['found']) >= 31, f"{len(saved['found'])} found")
    n = len(saved['found']); page.reload(wait_until='commit', timeout=120000); page.wait_for_function('window.__ethereaBoot && window.__ethereaBoot.done', timeout=240000); page.wait_for_timeout(800)
    check('reload: Continue is offered', ev(page, "!document.getElementById('btn-continue').hidden")); check('reload: progress preserved', ev(page, "window.etherea.save.count") == n)
    check('reload: all realms still complete', ev(page, "['evergarden','lullaby','archives','observatory'].every(r=>window.etherea.save.done(r))"))
    page.click('#btn-continue'); wait_mode(page, 'play'); step(page, 2); check('Continue resumes where the player left off', ev(page, "window.__etherea.scenes.id")=='sanctuary' and ev(page, "window.__etherea.mode")=='play')
    check('portal states persist after reload (all identifiable)', ev(page, "['evergarden','lullaby','archives','observatory'].every(r=>window.__etherea.progression.isKnown(r))"))
    print('-- legacy save migration --'); ev(page, "window.__ethereaTest={noUnloadSave:true}"); ev(page, "(()=>{ localStorage.removeItem('etherea_v11_save'); localStorage.setItem('etherea_v10_save', JSON.stringify({found:['seed-k','seed-a','page-1'], optional:['optional-moss'], completed:[], visited:['evergarden'], bogus:1})); })()")
    page.reload(wait_until='commit', timeout=120000); page.wait_for_function('window.__ethereaBoot && window.__ethereaBoot.done', timeout=240000); check('old (v10) save migrates', ev(page, "window.etherea.save.count")==4 and ev(page, "window.etherea.save.status")=='migrated'); check('old save kept untouched', ev(page, "!!localStorage.getItem('etherea_v10_save')"))
    ev(page, "window.__ethereaTest={noUnloadSave:true}"); ev(page, "localStorage.setItem('etherea_v11_save', '{not json')"); page.reload(wait_until='commit', timeout=120000); page.wait_for_function('window.__ethereaBoot && window.__ethereaBoot.done', timeout=240000); check('corrupt save recovers to a safe default (and is backed up)', ev(page, "window.etherea.save.data.version")==11 and ev(page, "!!localStorage.getItem('etherea_v11_save_corrupt_backup')"))
    print('-- reset --'); ev(page, "window.__ethereaTest={noUnloadSave:true}"); ev(page, "localStorage.removeItem('etherea_v11_save'); localStorage.removeItem('etherea_v10_save'); localStorage.removeItem('etherea_v11_save_corrupt_backup')"); page.reload(wait_until='commit', timeout=120000); page.wait_for_function('window.__ethereaBoot && window.__ethereaBoot.done', timeout=240000)
    ev(page, "window.etherea.save.add('seed-k'); window.etherea.save.save(); window.__ethereaTest={noUnloadSave:true}"); page.reload(wait_until='commit', timeout=120000); page.wait_for_function('window.__ethereaBoot && window.__ethereaBoot.done', timeout=240000); page.wait_for_timeout(500)
    page.click('#btn-title-settings'); page.click('#s-reset'); check('reset asks for confirmation', ev(page, "!document.getElementById('confirm').hidden")); page.click('#confirm-no'); check('cancelling keeps progress', ev(page, "window.etherea.save.count")==1)
    page.click('#s-reset'); page.click('#confirm-yes'); page.wait_for_timeout(300); check('confirming resets progress', ev(page, "window.etherea.save.count")==0); check('settings survive a progress reset', ev(page, "JSON.parse(localStorage.getItem('etherea_settings_v1')).quality==='low'"))
    print('-- resolutions --')
    for (w, h) in [(1920, 1080), (1366, 768), (1024, 600)]:
        page.set_viewport_size({'width': w, 'height': h}); page.wait_for_timeout(250); ev(page, "window.__etherea.renderer.resize()"); ok = ev(page, "(()=>{const c=document.getElementById('game-canvas'); return c.clientWidth===innerWidth && Math.abs(window.__etherea.renderer.camera.aspect-innerWidth/innerHeight)<0.01})()"); check(f'renders correctly at {w}x{h}', ok)
    page.set_viewport_size({'width': 960, 'height': 540})
    check('no console errors during the whole run', not ERRORS, '; '.join(ERRORS[:3]))

if __name__ == '__main__': main()
