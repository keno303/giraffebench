// evaluate an arbitrary expression in the page and print the result
// usage: node test/eval.mjs <file url> "<expr>"
import { createRequire } from 'module';
import { spawn } from 'child_process';
const require = createRequire(import.meta.url);
const WebSocket = require('/opt/homebrew/lib/node_modules/ws');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const url = process.argv[2];
const expr = process.argv[3] || '1+1';
const proc = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
  '--user-data-dir=/tmp/cdp-prof-eval', '--remote-debugging-port=9335',
  '--window-size=800,600', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  try { const l = await (await fetch('http://127.0.0.1:9335/json')).json(); target = l.find(t => t.type === 'page'); } catch (e) {}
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
await send('Runtime.evaluate', { expression: 'window.__app.setPaused(true); window.__app.seekTo(3.5);' });
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
if (r.exceptionDetails) console.log('EXC:', JSON.stringify(r.exceptionDetails).slice(0, 2000));
console.log(JSON.stringify(r.result.value, null, 1));
if (process.argv[4]) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const { writeFileSync } = await import('fs');
  writeFileSync(process.argv[4], Buffer.from(shot.data, 'base64'));
  console.log('shot:', process.argv[4]);
}
ws.close(); proc.kill(); process.exit(0);