// focused probe: frame-by-frame walker state for a giraffe leg around a time window
// usage: node test/probe.mjs <file url> <who: mother|calf> <leg> <tStart> <tEnd> <step>
import { createRequire } from 'module';
import { spawn } from 'child_process';
const require = createRequire(import.meta.url);
const WebSocket = require('/opt/homebrew/lib/node_modules/ws');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const url = process.argv[2];
const who = process.argv[3] || 'calf';
const leg = +(process.argv[4] || 3);
const t0 = +(process.argv[5] || 15.0);
const t1 = +(process.argv[6] || 15.6);
const step = +(process.argv[7] || 1 / 60);

const proc = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
  '--user-data-dir=/tmp/cdp-prof-probe', '--remote-debugging-port=9334',
  '--window-size=800,600', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  try { const l = await (await fetch('http://127.0.0.1:9334/json')).json(); target = l.find(t => t.type === 'page'); } catch (e) {}
  if (!target) await sleep(300);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pending = new Map();
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise(res => { const i = id++; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable');
await send('Page.navigate', { url });
for (let i = 0; i < 40; i++) { await sleep(400); const r = await send('Runtime.evaluate', { expression: '!!window.__app' }); if (r.result.value) break; }
await send('Runtime.evaluate', { expression: 'window.__app.setPaused(true)' });
const expr = `
(() => {
  const A = window.__app;
  A.reset();
  const DT = ${step};
  const rows = [];
  const g = A.girls.${who};
  const n = Math.round((${t1}) / DT);
  for (let i = 0; i < n; i++) {
    A.tick(DT);
    const t = A.diag.t;
    if (t >= ${t0} - 1e-6) {
      const w = g.walker.legs[${leg}] || {};
      const fw = g.footWorld[${leg}] || null;
      const fs = g.feetState ? g.feetState[${leg}] : null;
      const P2 = v => (v && typeof v.x === 'number') ? (v.x.toFixed(2) + ',' + v.z.toFixed(2)) : '-';
      rows.push([t.toFixed(3), (w.phase || 0).toFixed(3), fs ? (fs.stance ? 'S' : 'W') + (fs.override ? 'O' : '') : '?',
        P2(fw), P2(w.anchor), P2(w.newAnchor), P2(w.plantFrom), w.swinging ? 'sw' : '--'].join(' | '));
    }
  }
  return rows.join('\\n');
})()
`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
if (r.exceptionDetails) console.log('EXC:', JSON.stringify(r.exceptionDetails).slice(0, 2500));
console.log('t | phase | st | foot | anchor | newAnchor | plantFrom | swing');
console.log(r.result.value);
ws.close(); proc.kill(); process.exit(0);