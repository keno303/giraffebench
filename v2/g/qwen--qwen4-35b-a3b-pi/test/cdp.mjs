// CDP-driven headless verification + screenshots for the giraffe scene.
// usage: node test/cdp.mjs <file:///abs/path/index.html> [outdir]
import { createRequire } from 'module';
import { spawn } from 'child_process';
import { writeFileSync, mkdirSync } from 'fs';
const require = createRequire(import.meta.url);
const WebSocket = require('/opt/homebrew/lib/node_modules/ws');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const url = process.argv[2];
const outdir = process.argv[3] || '/tmp/gshots';
mkdirSync(outdir, { recursive: true });

const proc = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
  '--user-data-dir=/tmp/cdp-prof-giraffe', '--remote-debugging-port=9333',
  '--window-size=1280,800', '--hide-scrollbars', '--enable-unsafe-swiftshader',
  'about:blank'
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9333/json');
      const list = await res.json();
      const page = list.find(t => t.type === 'page');
      if (page) return page;
    } catch (e) { /* retry */ }
    await sleep(300);
  }
  throw new Error('no CDP target');
}

const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let nextId = 1;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) rej(new Error(JSON.stringify(msg.error))); else res(msg.result);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(msg.params.exceptionDetails.exception ? msg.params.exceptionDetails.exception.description : JSON.stringify(msg.params));
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(msg.params.args.map(a => a.value || a.description).join(' '));
  } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    consoleErrors.push(msg.params.entry.text);
  }
};
const send = (method, params = {}) => new Promise((res, rej) => {
  const id = nextId++;
  pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params }));
});

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url });
// wait for app
let ready = false;
for (let i = 0; i < 60; i++) {
  await sleep(500);
  const r = await send('Runtime.evaluate', { expression: '!!(window.__app && window.__app.diag)' });
  if (r.result.value) { ready = true; break; }
}
if (!ready) { console.log('APP NOT READY'); console.log('errors:', consoleErrors); proc.kill(); process.exit(1); }
await send('Runtime.evaluate', { expression: 'window.__app.setPaused(true)' });

const testExpr = `
(async () => {
  const A = window.__app;
  const out = { errors: (window.__errors || []).slice() };
  const DT = 1 / 60;
  A.reset();
  let minDist = 1e9, slip = 0, pen = 0, neckOver = 0, legOver = 0;
  let rippleLap = 0, dripWin = 0, muzzleMinY = 1e9;
  const N = Math.round(18 / DT);
  for (let i = 0; i < N; i++) {
    A.tick(DT);
    const d = A.diag;
    minDist = Math.min(minDist, d.dist);
    slip = Math.max(slip, d.slip);
    pen = Math.max(pen, d.pen);
    if (d.mother.neckOver || d.calf.neckOver) neckOver++;
    if (d.mother.legOver || d.calf.legOver) legOver++;
    const t = d.t;
    if (t > 6.6 && t < 9.5) rippleLap = Math.max(rippleLap, d.ripples);
    if (t > 8.7 && t < 11.5) dripWin = Math.max(dripWin, d.drips);
    if (t > 6.7 && t < 8.4 && d.mother.muzzle) muzzleMinY = Math.min(muzzleMinY, d.mother.muzzle[1]);
  }
  out.minDist = +minDist.toFixed(3); out.slip = +slip.toFixed(4); out.pen = +pen.toFixed(4);
  out.slipAt = A.diag.slipAt || null;
  out.slipSmall = A.diag.slipSmall || null;
  out.stJump = A.diag.stJump || null;
  out.stDbgWin = (A.diag.stDbg || []).filter(r => r[0] >= 13.5 && r[0] <= 13.7);
  out.neckOver = neckOver; out.legOver = legOver;
  out.rippleLap = rippleLap; out.dripWin = dripWin; out.muzzleMinY = +muzzleMinY.toFixed(3);
  function snap() {
    const d = A.diag;
    return { mb: d.mother.body, cb: d.calf.body, mm: d.mother.muzzle, cm: d.calf.muzzle,
             mf: d.mother.feet.map(f => f.p), cf: d.calf.feet.map(f => f.p) };
  }
  function diff(a, b) {
    const cmp = (x, y) => { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - y[i])); return +m.toFixed(4); };
    return { mb: cmp(a.mb, b.mb), cb: cmp(a.cb, b.cb), mm: a.mm && b.mm ? cmp(a.mm, b.mm) : 0, cm: a.cm && b.cm ? cmp(a.cm, b.cm) : 0, mf: cmp(a.mf.flat(), b.mf.flat()), cf: cmp(a.cf.flat(), b.cf.flat()) };
  }
  A.seekTo(17.9833); const s1 = snap();
  A.seekTo(18.0); const s0 = snap();
  out.loopDelta = diff(s0, s1);
  out.jumpAt = A.diag.jumpAt || null;
  A.seekTo(7.3); out.muzzleLap = A.diag.mother.muzzle;
  A.seekTo(13.2); out.calfStumbleBody = A.diag.calf.body;
  return out;
})()
`;

const r = await send('Runtime.evaluate', { expression: testExpr, awaitPromise: true, returnByValue: true });
if (r.exceptionDetails) console.log('EVAL EXCEPTION:', JSON.stringify(r.exceptionDetails, null, 1).slice(0, 3000));
console.log('TEST RESULT:', JSON.stringify(r.result && r.result.value, null, 1));
console.log('CONSOLE ERRORS:', consoleErrors.length ? consoleErrors : 'none');

const shots = [0.5, 3.5, 6.9, 7.6, 8.9, 10.0, 13.2, 13.6, 16.5];
for (const t of shots) {
  await send('Runtime.evaluate', { expression: `window.__app.seekTo(${t}); window.__app.render();` });
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${outdir}/t${String(t).padStart(5, '0')}.png`, Buffer.from(shot.data, 'base64'));
}
console.log('screenshots written to', outdir);
ws.close();
proc.kill();
process.exit(0);