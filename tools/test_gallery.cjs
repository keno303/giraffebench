// From the repository root, with Playwright and its Chromium browser available.
// Browser flows use real pages and stub only model scenes and external HTTP requests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch();
try{
const p=await b.newPage();p.setDefaultTimeout(4500);
// v1.html sends German browsers to v1-de.html unless a language was picked before.
await p.addInitScript(()=>{try{localStorage.setItem('lang','en')}catch{}});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route(/^https?:/,r=>r.abort());
await p.route('**/g/**',r=>r.fulfill({body:'scene'}));
const base='file://'+process.cwd()+'/';
for(const [dir,lang,w] of [['v2/','de',1300],['','de',1300],['v2/','index',390],['','index',390],['v2/','de',320],['v2/','de',820]]){
 // The 1.0 galleries live in v1*.html; index.html and de.html only forward to 2.0.
 const url=base+(dir?dir+lang:lang==='de'?'v1-de':'v1')+'.html',id=(dir?'v2':'v1')+w;
 await p.setViewportSize({width:w,height:930});await p.goto(url);
 await p.locator('.intro summary').focus();
 await p.keyboard.press('Enter');
 assert(await p.locator('.intro .prompt').isVisible());
 const expected=dir ? require('node:fs').readFileSync('v2/prompt.txt','utf8').trim()
   : "Build a realistic, walking giraffe in Three.js. It must run by opening index.html directly, with no server or build step. Aim for 2 hours; you'll be stopped at 3.";
 // Capture the clipboard payload without changing the user's clipboard.
 await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{
   writeText:async text=>{window.copiedText=text}
 }}));
 await p.click('#copy');
 assert.equal(await p.evaluate(()=>window.copiedText),expected);
 assert.equal(await p.textContent('#copy'),lang==='de'?'Kopiert':'Copied');
 await p.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw Error('denied')}});
 await p.click('#copy');
 assert.equal(await p.evaluate(()=>getSelection().getRangeAt(0).toString()),expected);
 await p.locator('.intro summary').focus();
 await p.keyboard.press('Enter');
 await p.fill('#q','xyz-123456-missing');
 await p.click('#none button');
 assert.equal(await p.inputValue('#q'),'');
 const cards=p.locator('#g .card:visible'),c=cards.first(),runs=c.locator('.run:visible');
 assert.equal(await runs.count(),1);
 await c.locator('.tabs button').last().click();
 assert.equal(await runs.getAttribute('data-h'),'oc');
 await runs.locator('.shot img').evaluate(img=>img.decode());
 await p.click('#parallel');assert.equal(await runs.count(),2);
 await runs.last().locator('.more>summary').click();await p.waitForTimeout(100);
 assert.equal(await c.locator('.more[open]').count(),2);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),w);
 const emb=runs.last().locator('.emb'),key=await emb.getAttribute('data-run');
 await emb.click();await p.frameLocator('#emf').locator('.play').waitFor();
 assert((await p.inputValue('#emx')).includes('giraffebench.net/'+dir+'embed.html?run='+key));
 assert.equal(await p.frameLocator('#emf').locator('iframe').count(),0);
 await p.frameLocator('#emf').locator('.play').click();
 assert.equal(await p.frameLocator('#emf').locator('iframe').getAttribute('src'),'g/'+key+'/index.html');
 await p.click('#emc');
 await runs.last().locator('.more>summary').click();
 await p.click('#mb');await p.selectOption('#fh','pi');assert.equal(await runs.count(),1);
 assert.equal(await runs.getAttribute('data-h'),'pi');
 await p.click('#reset');assert.equal(await runs.count(),2);
 await c.locator('.pick').click();await cards.nth(1).locator('.pick').click();await p.click('#compare');
 assert.equal(await runs.count(),1);await p.click('#compare');assert.equal(await runs.count(),2);
 await p.click('#clearSelection');await p.click('#parallel');assert.equal(await runs.getAttribute('data-h'),'oc');
 await runs.locator('.shot').click();assert.equal(await p.getAttribute('#vf','src'),'g/'+key+'/index.html');await p.click('#vc');
 await p.goto(url+'#run-'+key);await p.reload();
 assert.equal(await runs.getAttribute('data-h'),'oc');
 assert.equal(new URL(p.url()).hash,'#run-'+key);
 assert.equal(await p.locator('.checklist').count(),0);
 console.log(id,lang,'OK');
}
for(const dir of ['','v2/']){
 await p.goto(base+dir+'duell.html#rangliste');
 assert.equal(await p.locator('.sections [aria-current]').textContent(),'Rangliste');
 assert((await p.locator('.edition').getAttribute('href')).endsWith('#rangliste'));
 if(!dir){
   await p.locator('#durd .retry').click();
   await p.locator('#durd .retry').waitFor();
 }
 await p.click('.lang a[hreflang=en]');
 assert.equal(new URL(p.url()).hash,'#ranking');
}
assert.deepEqual(errors,[]);
console.log('Ranking navigation and retry OK');
}finally{await b.close()}})()
