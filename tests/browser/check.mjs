// The booth screen and the big screen side by side in a real Chrome, driven through the real pages.
//   1. npm run booth                                      (serves the build on http://127.0.0.1:4173)
//   2. a Chrome started with --remote-debugging-port=9333 and its own --user-data-dir
//   3. node tests/browser/check.mjs                       (APP=... and CDP=... change the two addresses)
// It works in two background tabs of its own and closes them. It clears the game's saved data on APP.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const APP = process.env.APP ?? 'http://127.0.0.1:4173', CDP = process.env.CDP ?? 'http://127.0.0.1:9333'
const DIST = fileURLToPath(new URL('../../dist', import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const connect = async (url) => {
  const ws = new WebSocket(url), waiting = new Map(), heard = new Map()
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
  let id = 0
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { waiting.get(d.id)?.(d); waiting.delete(d.id) } else for (const f of heard.get(d.method) ?? []) f(d.params) }
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, (d) => (d.error ? no(new Error(method + ': ' + d.error.message)) : ok(d.result))); ws.send(JSON.stringify({ id, method, params })) })
  return { send, on: (e, f) => heard.set(e, [...(heard.get(e) ?? []), f]), close: () => ws.close() }
}
const browser = await connect((await (await fetch(CDP + '/json/version')).json()).webSocketDebuggerUrl)
const newPage = async () => {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', background: true })
  const c = await connect(CDP.replace('http', 'ws') + '/devtools/page/' + targetId)
  await c.send('Page.enable'); await c.send('Runtime.enable')
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }) // a background tab would not animate
  // Never a sound on the machine that runs the check: without AudioContext the game stays silent (sound is tested in audio.test.ts).
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: 'delete window.AudioContext; delete window.webkitAudioContext' })
  const evaluate = async (src) => {
    const r = await c.send('Runtime.evaluate', { expression: `(async () => { ${src} })()`, awaitPromise: true, returnByValue: true, userGesture: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  return { ...c, evaluate, targetId }
}
const navigate = async (p, url, settle) => { let done = false; p.on('Page.loadEventFired', () => (done = true)); await p.send('Page.navigate', { url }); for (let i = 0; i < 100 && !done; i++) await sleep(50); await sleep(settle) }
const setViewport = (p, width, height, mobile = false) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
const closeTab = (p) => browser.send('Target.closeTarget', { targetId: p.targetId })
const errors = [], results = []
const ok = (n, v, extra = '') => { results.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, extra) }
const track = (p) => { p.on('Runtime.exceptionThrown', (e) => errors.push(e.exceptionDetails.exception?.description ?? e.exceptionDetails.text)); p.on('Runtime.consoleAPICalled', (e) => { if (e.type === 'error') errors.push(e.args.map((a) => a.value ?? a.description).join(' ')) }) }
const game = await newPage(), big = await newPage(); track(game); track(big)
const until = async (p, js, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await p.evaluate(`return ${js}`); if (v) return v; await sleep(50) } return null }
const aria = `(document.querySelector('.announce .sheet')?.getAttribute('aria-label') ?? '')`
const key = async (p, k, mod = 0) => { await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, modifiers: mod, text: k.length === 1 && !mod ? k : undefined }); await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, modifiers: mod }) }
const mouse = (p, type, x, y, b = 'left') => p.send('Input.dispatchMouseEvent', { type, x, y, button: b, buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
const click = async (p, sel) => { const r = await p.evaluate(`const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]`); await mouse(p, 'mousePressed', ...r); await mouse(p, 'mouseReleased', ...r) }
const day = await game.evaluate(`const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')`)
const roles = { entry: 'reaction', sniper: 'flick', anchor: 'tracking', clutch: 'decision', shotcaller: 'awareness' }
let n = 0
const entry = (callsign, role, score, extra = {}) => ({ id: 'x' + ++n, callsign, overall: 60, attrs: { reaction: 40, flick: 40, tracking: 40, decision: 40, awareness: 40, [roles[role]]: score }, archetype: role, at: Date.now(), day, sig: '', ...extra })
let list = []
const put = async () => { const sorted = [...list].sort((a, b) => b.overall - a.overall); await game.evaluate(`localStorage.setItem('scouted.board.v1', ${JSON.stringify(JSON.stringify({ v: 1, days: { [day]: sorted }, plays: { [day]: sorted.length }, allTime: sorted }))}); new BroadcastChannel('scouted').postMessage({ type: 'entry' }); return 1`) }
try {
  await setViewport(game, 1440, 810); await setViewport(big, 1920, 1080)
  await navigate(game, APP + '/index.html', 300); await game.evaluate(`localStorage.clear(); return 1`)
  await navigate(game, APP + '/index.html', 500); await navigate(big, APP + '/board.html', 800)
  
  ok('big screen: five open places', (await big.evaluate(`return document.querySelectorAll('.poster-slot.open').length`)) === 5)

  // signed, released, team, removed: through the board storage, as the game writes it
  list.push(entry('MIRA', 'sniper', 70)); await put()
  ok('signed: full-screen poster', /^SIGNED: MIRA, SNIPER, 60/.test(await until(big, aria)))
  await sleep(1800)
  await until(big, `!document.querySelector('.announce')`, 12000)
  list.push(entry('NOVA', 'sniper', 90)); await put()
  ok('released first', /^RELEASED: MIRA/.test(await until(big, aria)))
  await sleep(1500)
  ok('then replaced', await until(big, `${aria}.includes('SIGNED: NOVA, SNIPER, 60 of 100 points, takes the place of MIRA')`, 5000))
  await sleep(300)
  // staff removes NOVA while the poster is up, from the staff panel
  await key(game, 'S', 10); await sleep(300)
  await click(game, '[data-name="NOVA"]')
  const t0 = Date.now(); ok('removed by staff: the poster is gone at once', await until(big, `!document.querySelector('.announce')`, 2000), `${Date.now() - t0} ms`)
  await sleep(400)
  ok('MIRA is back in the place, without an announcement', await big.evaluate(`return !document.querySelector('.announce') && document.querySelector('[data-role="sniper"] .sheet').getAttribute('aria-label').includes('MIRA')`))
  ok('NOVA is blocked for the day', JSON.parse(await game.evaluate(`return localStorage.getItem('scouted.settings.v1')`)).blocked.names.includes('NOVA'))
  await click(game, '[data-act="close"]'); await sleep(200)
  ok('first screen shows the last signed player', (await until(game, `document.querySelector('.attract .sheet')?.getAttribute('aria-label')`)).startsWith('SIGNED: MIRA'))
  await click(game, '[data-act="start"]'); await sleep(200)
  for (const c of 'NOVA') await key(game, c); await key(game, 'Enter'); await sleep(200)
  ok('the removed name is refused', await game.evaluate(`return !!document.querySelector('.hint.refused')`))
  for (const c of 'SH1T') await key(game, c); await key(game, 'Enter'); await sleep(200)
  ok('an insult is refused', await game.evaluate(`return document.body.dataset.phase === 'callsign'`))

  list = [entry('MIRA', 'sniper', 70), entry('ARCLIGHT', 'entry', 80), entry('JUNO', 'anchor', 82), entry('K1TE', 'clutch', 77)]; await navigate(big, APP + '/board.html', 200); await put(); await navigate(big, APP + '/board.html', 800)
  ok('no old news after a restart of the big screen', await big.evaluate(`return !document.querySelector('.announce')`))
  list.push(entry('ZEPHYR', 'shotcaller', 88, { sig: undefined })); await put(); await sleep(300)
  ok('a fan with the pen in the hand: SIGNING NOW, no poster', await big.evaluate(`return !!document.querySelector('.now') && !document.querySelector('.announce')`))
  list.at(-1).sig = ''; await put()
  ok('fifth signing', await until(big, `${aria}.startsWith('SIGNED: ZEPHYR')`))
  ok('then the team photo', await until(big, `${aria}.startsWith("Today's five")`, 12000)); await sleep(1500)
  await until(big, `!document.querySelector('.announce')`, 16000)
  await navigate(game, APP + '/index.html', 500); await key(game, 'S', 10); await sleep(200); await click(game, '[data-act="call"]')
  await sleep(300); ok('the button says that the five are called', await game.evaluate(`return document.querySelector('[data-act="call"]').disabled`))
  ok('staff calls the five', await until(big, `${aria}.startsWith("Today's five")`, 3000)); await sleep(1200)

  // three taps in the corner, on the first screen
  await game.evaluate(`localStorage.clear(); return 1`); await navigate(game, APP + '/index.html', 500)
  for (let i = 0; i < 3; i++) { await mouse(game, 'mousePressed', 40, 40); await mouse(game, 'mouseReleased', 40, 40); await sleep(150) }
  ok('three corner taps open the staff panel', await game.evaluate(`return !!document.querySelector('.staff')`))
  await click(game, '[data-act="close"]'); await sleep(200); await mouse(game, 'mousePressed', 700, 300); await mouse(game, 'mouseReleased', 700, 300); await sleep(200)
  ok('a tap on the poster starts the game', await game.evaluate(`return document.body.dataset.phase === 'callsign'`))
  // recorded run
  await game.evaluate(`localStorage.clear(); return 1`); await navigate(game, APP + '/index.html', 500)
  const t1 = Date.now(); await click(game, '[data-act="watch"]'); await sleep(3000)
  ok('recorded run is marked', /RECORDED/.test(await game.evaluate(`return document.querySelector('.ribbon')?.textContent ?? ''`)))
  ok('recorded run signs', await until(game, `${aria}.startsWith('SIGNED: NOVA')`, 20000), `${Date.now() - t1} ms to the poster, ${await game.evaluate(`return ${aria}`)}`)
  await sleep(1600)
  ok('and returns to the first screen', await until(game, `!!document.querySelector('.attract') && !document.querySelector('.announce') && !document.querySelector('.ribbon')`, 9000), `${Date.now() - t1} ms in all`)
  ok('nothing was saved', !(await game.evaluate(`return localStorage.getItem('scouted.board.v1')`)))
  await click(game, '[data-act="watch"]'); await sleep(2500); await mouse(game, 'mousePressed', 700, 400); await mouse(game, 'mouseReleased', 700, 400); await sleep(300)
  ok('a tap stops the recorded run', await game.evaluate(`return !!document.querySelector('.attract') && !document.querySelector('.ribbon')`))
  await click(game, '[data-act="start"]'); await sleep(300); ok('and the game starts normally after it', await game.evaluate(`return document.body.dataset.phase === 'callsign'`))
  // staff removes the released fan: the new player is still announced, without that name
  await game.evaluate(`localStorage.clear(); return 1`); list = [entry('BADNAME', 'sniper', 70)]; await put(); await navigate(big, APP + '/board.html', 500)
  list.push(entry('NOVA', 'sniper', 90)); await put(); await until(big, `${aria}.startsWith('RELEASED: BADNAME')`)
  list = list.filter((e) => e.callsign !== 'BADNAME'); await put()
  ok('the released name is removed: NOVA is still announced', await until(big, `${aria}.startsWith('SIGNED: NOVA') && !${aria}.includes('BADNAME')`, 3000))
  await until(big, `!document.querySelector('.announce')`, 12000)
  // a whole run with a finger on a sideways phone: offer, short scribble, signature, rotation of the result
  await navigate(game, APP + '/index.html?soak=1', 300); await until(game, `window.__soak.done`, 20000); await sleep(200)
  await setViewport(game, 390, 844, true); await sleep(400); await setViewport(game, 844, 390, true); await sleep(400)
  ok('after a rotation the poster fits its place', await game.evaluate(`const s = document.querySelector('.poster-slot').getBoundingClientRect(), c = document.querySelector('.poster-slot canvas').getBoundingClientRect(); return innerWidth === 844 && s.height <= innerHeight && Math.abs(s.width - c.width) < 2 && Math.abs(s.height - c.height) < 2`))
  ok('and the buttons can be reached', await game.evaluate(`const b = document.querySelector('[data-act="next"]'); b.scrollIntoView(); const r = b.getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0`))
  await setViewport(game, 390, 844, true); await game.evaluate(`localStorage.clear(); return 1`); await navigate(game, APP + '/index.html', 500)
  await game.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  const tap = async (x, y) => { await game.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await game.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
  const at = (sel) => game.evaluate(`const r = document.querySelector('${sel}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`)
  await tap(...(await at('[data-act="watch"]'))); await until(game, `document.body.dataset.phase === 'drill'`); await tap(200, 300); await sleep(500)
  ok('touch: a tap stops the recorded run and does nothing else', await game.evaluate(`return !!document.querySelector('.attract') && !document.querySelector('.ribbon')`))
  const cta = await at('[data-act="start"]'); await tap(...cta); await sleep(80); await tap(...cta); await sleep(300)
  ok('touch: a double tap on GET SIGNED does not skip the name', await game.evaluate(`return document.body.dataset.phase === 'callsign'`))
  await game.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await setViewport(game, 1440, 810)

  // offline: the server is really stopped
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', webmanifest: 'application/manifest+json' }
  const server = createServer((q, r) => { const f = q.url.split('?')[0]; try { const b = readFileSync(DIST + (f === '/' ? '/index.html' : f)); r.setHeader('content-type', types[f.split('.').pop()] ?? 'text/html'); r.end(b) } catch { r.statusCode = 404; r.end() } })
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const OFF = `http://127.0.0.1:${server.address().port}`
  await navigate(game, OFF + '/index.html', 800); await game.evaluate(`await navigator.serviceWorker.ready; return 1`); await sleep(1000)
  server.closeAllConnections(); await new Promise((r) => server.close(r))
  await navigate(game, OFF + '/index.html?autoplay=0.85&name=NOVA&wait=300', 300)
  ok('server stopped: a full run ends in a signing', !(await fetch(OFF).catch(() => null)) && (await until(game, `${aria}.startsWith('SIGNED: NOVA')`, 80000)))
  await until(game, `!!document.querySelector('.results .card')`, 12000); await navigate(game, OFF + '/board.html', 800)
  ok('server stopped: the big screen shows the player', await game.evaluate(`return !!document.querySelector('.place .sheet')`))
  ok('no errors on either screen', errors.length === 0, JSON.stringify(errors).slice(0, 600))
} catch (e) { ok('script', false, e.stack) } finally { await closeTab(game); await closeTab(big); browser.close() }
console.log(`${results.filter(Boolean).length}/${results.length} checks`)
process.exit(results.every(Boolean) ? 0 : 1)
