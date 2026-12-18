// Headless smoke test: opens index.html via file://, captures errors + screenshots.
const puppeteer = require('puppeteer-core');
const path = require('path');

const shots = process.argv.slice(2).filter(a => !a.startsWith('--'));
const wantShots = shots.length ? shots : [];

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--no-sandbox', '--window-size=1280,800'],
    defaultViewport: { width: 1280, height: 800 },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('requestfailed', r => errors.push('REQFAIL: ' + r.url()));

  const file = path.resolve(__dirname, '..', 'index.html');
  await page.goto('file://' + file, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction('window.__ready === true', { timeout: 20000 });

  // wait ~2s for three.js first frames
  await new Promise(r => setTimeout(r, 2000));

  for (const s of wantShots) {
    const t = parseFloat(s);
    await page.evaluate(tt => { window.__setClock(tt); }, t);
    await page.evaluate(() => { window.__tick && window.__tick(); });
    const d = await page.evaluate(() => window.__diag && window.__diag());
    console.log(`SHOT ${s}:`, JSON.stringify(d));
    await page.screenshot({ path: path.resolve(__dirname, `shot_${s.replace('.', '_')}.png`) });
  }

  const info = await page.evaluate(() => window.__diag && window.__diag());
  // orbit interaction test: drag + wheel must move the camera
  const cam0 = await page.evaluate(() => window.__cam());
  await page.mouse.move(640, 400);
  await page.mouse.down();
  await page.mouse.move(840, 330, { steps: 10 });
  await page.mouse.up();
  await page.mouse.wheel({ deltaY: -240 });
  await new Promise(r => setTimeout(r, 600));
  const cam1 = await page.evaluate(() => window.__cam());
  console.log('ORBIT:', JSON.stringify({ before: cam0, after: cam1, moved: cam0.some((v, i) => Math.abs(v - cam1[i]) > 0.2) }));
  const dbg = await page.evaluate(() => window.__dbg && window.__dbg());
  const scan = await page.evaluate(() => window.__scan && window.__scan());
  const fps1 = await page.evaluate(() => window.__fps && window.__fps());
  await new Promise(r => setTimeout(r, 3000));
  const fps2 = await page.evaluate(() => window.__fps && window.__fps());
  const fps = { fps: +(((fps2.frames - fps1.frames) / (fps2.secs - fps1.secs))).toFixed(1) };
  const pix = await page.evaluate(() => window.__pix && window.__pix());
  console.log('SCAN:', JSON.stringify(scan));
  console.log('SLIPLOG:', JSON.stringify({ M: dbg && dbg.slipLogM, C: dbg && dbg.slipLogC }));
  console.log('FPS:', JSON.stringify(fps));
  console.log('DIAG:', JSON.stringify(info, null, 1));
  console.log('PIX:', JSON.stringify(pix));
  if (errors.length) { console.log('ERRORS:'); errors.forEach(e => console.log(' ', e)); }
  else console.log('NO ERRORS');
  await browser.close();
})().catch(e => { console.error('HARNESS FAIL:', e.message); process.exit(2); });
