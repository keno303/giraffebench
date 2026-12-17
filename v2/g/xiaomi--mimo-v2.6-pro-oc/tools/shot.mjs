/* headless screenshot helper for visual testing (not part of the scene)
   usage: node tools/shot.mjs "<url>" <out.png> [width] [height] [minFrames]
   drives Google Chrome via the DevTools protocol (no extra deps). */
import { spawn } from 'child_process';
import fs from 'fs';

const url = process.argv[2];
const out = process.argv[3];
const W = process.argv[4] || '1280';
const H = process.argv[5] || '820';
const minFrames = parseInt(process.argv[6] || '2', 10);

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TMP = '/private/var/folders/46/swg4ryd57qqgc68y4qf7hw_40000gp/T/opencode/girtest';
const port = 9400 + Math.floor(Math.random() * 400);
const profile = `${TMP}/cdp-${port}`;

const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--disable-dev-shm-usage',
  '--disable-gpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
  '--hide-scrollbars', '--mute-audio', '--force-device-scale-factor=1',
  '--user-data-dir=' + profile,
  '--window-size=' + W + ',' + H,
  '--remote-debugging-port=' + port,
  url
], { stdio: 'ignore' });

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function getTarget() {
  for (let i = 0; i < 200; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await r.json();
      const page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (e) { /* not up yet */ }
    await sleep(300);
  }
  throw new Error('no devtools target');
}

const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let id = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
};
function send(method, params) {
  return new Promise((res) => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
}
async function evalJs(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  return r.result && r.result.result ? r.result.result.value : null;
}

await send('Runtime.enable', {});
await send('Page.enable', {});

/* wait until the scene has rendered enough frames */
let frames = 0;
for (let i = 0; i < 240; i++) {
  frames = (await evalJs('window.G3 ? (G3.frames || 0) : -1')) ?? -1;
  if (frames >= minFrames) break;
  await sleep(400);
}
const errors = await evalJs('window.__errs ? window.__errs.join(" | ") : ""');
const info = await evalJs('window.G3 && G3.dbg ? JSON.stringify(G3.dbg) : document.title');

const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
if (!shot.result || !shot.result.data) {
  console.error('capture failed', JSON.stringify(shot).slice(0, 300));
  process.exit(1);
}
fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log('wrote', out, 'frames=' + frames, errors ? 'ERRORS=' + errors : '', info ? 'title=' + info : '');
ws.close();
try { chrome.kill('SIGKILL'); } catch (e) { }
process.exit(0);
