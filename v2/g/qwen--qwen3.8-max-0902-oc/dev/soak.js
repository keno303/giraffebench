// Live playback soak test: run the loop uninterrupted for >20 s, watch for errors.
const puppeteer = require('puppeteer-core');
const path = require('path');
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new', args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 800 },
  });
  const p = await b.newPage();
  const errs = [];
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html'), { waitUntil: 'load' });
  await p.waitForFunction('window.__ready===true', { timeout: 20000 });
  await new Promise(r => setTimeout(r, 23000));
  const d = await p.evaluate(() => window.__diag());
  console.log('LIVE 23s diag:', JSON.stringify(d));
  console.log(errs.length ? ('ERRORS: ' + errs.join(' | ')) : 'NO ERRORS');
  await b.close();
})().catch(e => { console.log('FAIL:', e.message); process.exit(2); });
