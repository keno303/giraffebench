(function(){
const de=document.documentElement.lang==='de';
var COUNT=de?[["Modell", "Modelle"], ["Lauf", "Läufe"], ["lauffähige Giraffe", "lauffähige Giraffen"]]:[["model","models"],["run","runs"],["working giraffe","working giraffes"]], CARDKEYS={date:1,p:1,mem:1};
var $=function(i){return document.getElementById(i)},g=$('g'),cards=[].slice.call(g.children);
if(g.dataset.edition==='2') COUNT[2]=de?['startbare Szene','startbare Szenen']:['runnable scene','runnable scenes'];
const parallel=$('parallel');
function setParallel(on){
  parallel.setAttribute('aria-pressed',String(on));
  g.classList.toggle('parallel',on);
}
setParallel(new URLSearchParams(location.hash.slice(1)).get('view')==='both');
parallel.onclick=()=>{
  setParallel(!g.classList.contains('parallel'));
  run();
  dalign();
};
var q=$('q'),fok=$('fok'),fhw=$('fhw'),fh=$('fh'),fa=$('fa'),fo=$('fo'),ft=$('ft'),s=$('s'),n=$('n'),none=$('none'),mb=$('mb'),mf=$('mf');
cards.forEach(function(c){c._runs=[].slice.call(c.querySelectorAll('.run'));c._btn=[].slice.call(c.querySelectorAll('.tabs button'));c._cur=c._runs.findIndex(function(r){return !r.hidden})});
function show(c,i){c._cur=i;c._runs.forEach(function(r,j){r.hidden=g.classList.contains('parallel')&&!document.body.classList.contains('comparing')
    ? !!c._btn[j]?.disabled : j!==i});c._btn.forEach(function(b,j){b.setAttribute('aria-pressed',j===i)})}
g.addEventListener('click',function(e){var b=e.target.closest('.tabs button');if(!b)return;var c=b.closest('.card');c._pick=+b.dataset.i;show(c,c._pick)});
// details stay open (or closed) for the whole card, whichever harness is shown
g.addEventListener('toggle',function(e){var d=e.target;if(!d.classList||!d.classList.contains('more'))return;[].forEach.call(d.closest('.card').querySelectorAll('details.more'),function(x){if(x.open!==d.open)x.open=d.open})},true);
function num(v){return v===''||v===undefined?null:parseFloat(v)}
function val(c,k){if(CARDKEYS[k])return k==='date'?c.dataset.date:num(c.dataset[k]);return num(c._runs[c._cur].dataset[k])}
var dall=$('dall');
// quick choice (2.0): the best open models that fit the reader's memory; a second click clears it
var quick=[].slice.call(document.querySelectorAll('.quick button'));
function quickOn(b){return fhw.value===b.dataset.hw&&fo.value==='1'&&s.value==='score:-1'}
quick.forEach(function(b){b.addEventListener('click',function(){
  if(quickOn(b)){$('reset').click();b.focus();return}
  q.value='';[fok,fh,fa,ft].forEach(function(f){f.value=''});fok.value='1';fo.value='1';fhw.value=b.dataset.hw;s.value='score:-1';
  cards.forEach(function(c){c._pick=undefined});run();setTimeout(dalign,0)})});
function run(){
  $('reset').hidden=![q,fok,fhw,fh,fa,fo,ft].some(el=>el.value)&&s.value==='date:-1';
  const extra=[fh,fa,fo,ft,fok,fhw].filter(el=>el.value).length+(s.value!=='date:-1');
  mb.textContent=mb.textContent.split(' (')[0]+(extra?' ('+extra+')':'');

  var words=q.value.toLowerCase().split(/\s+/).filter(Boolean),k=s.value.split(':'),key=k[0],dir=+k[1],cs=0,rs=0,ok=0,hw=fhw.value;
  cards.forEach(function(c){
    var d=c.dataset,cardHit=(!fa.value||d.arch===fa.value)&&(!hw||(hw==='cloud'?d.cloud==='1':hw==='local'?d.cloud==='0':(d.mem!==''&&+d.mem<=+hw)));
    var m=cardHit?c._runs.map(function(r,i){var x=r.dataset;return (!fok.value||x.ok===fok.value)&&(!fh.value||x.h===fh.value)&&(!fo.value||x.or===fo.value)&&(!ft.value||x.sent===ft.value)&&words.every(function(w){return x.s.indexOf(w)>-1})?i:-1}).filter(function(i){return i>-1}):[];
    c.hidden=!m.length;if(!m.length)return;
    c._btn.forEach((b,i)=>b.disabled=!m.includes(i));
    var pick=m.indexOf(c._pick)>-1?c._pick:m.slice().sort(function(a,b){var A=c._runs[a].dataset,B=c._runs[b].dataset;return (key==='score'?(num(B.score)||0)-(num(A.score)||0):0)||(B.ok-A.ok)||(a-b)})[0];
    show(c,pick);cs++;rs+=m.length;m.forEach(function(i){if(c._runs[i].dataset.ok==='1')ok++});
  });
  cards.slice().sort(function(a,b){var x=val(a,key),y=val(b,key);
    if(x===null&&y===null)return 0;if(x===null)return 1;if(y===null)return -1;
    return (x<y?-1:x>y?1:0)*dir||(val(b,'score')-val(a,'score'))}).forEach(function(c,i){if(g.children[i]!==c)g.insertBefore(c,g.children[i])});
  dsync();
  if(g.querySelector('details.more[open]'))requestAnimationFrame(dalign);
  n.textContent=[cs,rs,ok].map(function(v,i){return v+' '+COUNT[i][v===1?0:1]}).join(', ');none.hidden=cs>0;
  if(!cs)$('reset').hidden=true;
  dall.hidden=!cs;
  quick.forEach(function(b){b.setAttribute('aria-pressed',quickOn(b))});
  if($('quickn'))$('quickn').hidden=!quick.some(function(b){return b.dataset.hw!=='cloud'&&quickOn(b)});
  parallel.hidden=rs===cs;
  const paired=!parallel.hidden && parallel.getAttribute('aria-pressed')==='true';
  if(paired!==g.classList.contains('parallel')){
    g.classList.toggle('parallel',paired);
    cards.forEach(c=>{if(!c.hidden)show(c,c._cur)});
  }
  if (!cs && !none.querySelector('button')) {
    const clear=document.createElement('button');
    clear.className='retry';clear.textContent=de?'Alle Filter zurücksetzen':'Clear all filters';
    clear.onclick=()=>$('reset').click();none.append(' ',clear);
  }
  try{var p=new URLSearchParams();if(parallel.getAttribute('aria-pressed')==='true')p.set('view','both');if(q.value)p.set('q',q.value);[['ok',fok],['hw',fhw],['h',fh],['a',fa],['or',fo],['t',ft]].forEach(function(e){if(e[1].value)p.set(e[0],e[1].value)});if(s.value!=='date:-1')p.set('s',s.value);if(p.toString()||!/^#(run-|m-)/.test(location.hash))history.replaceState(null,'',p.toString()?'#'+p:location.pathname+location.search)}catch(e){}
}
function more(open){mf.hidden=!open;mb.setAttribute('aria-expanded',open)}
mb.addEventListener('click',function(){more(mf.hidden)});
var H0='';try{H0=decodeURIComponent(location.hash.slice(1))}catch(e){}
 try{var p=new URLSearchParams(location.hash.slice(1));q.value=p.get('q')||'';fok.value=p.get('ok')||'';fhw.value=p.get('hw')||'';fh.value=p.get('h')||'';fa.value=p.get('a')||'';fo.value=p.get('or')||'';ft.value=p.get('t')||'';if(fo.hidden)fo.value='';if(ft.hidden)ft.value='';if(p.get('s'))s.value=p.get('s');if(!s.value)s.value='date:-1';if(fh.value||fa.value||fo.value||ft.value)more(true)}catch(e){}
[q,fok,fhw,fh,fa,fo,ft,s].forEach(function(el){el.addEventListener(el===q?'input':'change',run)});run();
 // details: the cards of one row open and close together, so no card shows empty space next to an opened one
 g.addEventListener('toggle',function(e){var d=e.target;if(!d.classList||!d.classList.contains('more'))return;var c=d.closest('.card');if(!c||c.hidden)return;var top=c.offsetTop;
  [].forEach.call(g.querySelectorAll('.card'),function(k){if(k.hidden||k.offsetTop!==top)return;[].forEach.call(k.querySelectorAll('details.more'),function(x){if(x.open!==d.open)x.open=d.open})})},true);
 // one switch for the details of every card: opens all, or closes all once everything is open
 function dsync(){var ds=g.querySelectorAll('.card:not([hidden]) details.more'),all=ds.length&&[].every.call(ds,function(x){return x.open});dall.textContent=all?dall.dataset.close:dall.dataset.open;dall.setAttribute('aria-pressed',!!all)}
 dall.addEventListener('click',function(){var ds=g.querySelectorAll('details.more'),open=dall.getAttribute('aria-pressed')!=='true';[].forEach.call(ds,function(x){x.open=open});dsync()});
 // open details start at the same height in every card of a row (the notes above them differ in length); closed ones sit at the card bottom again
 function dalign(){unpin();var ds=[].filter.call(g.querySelectorAll('.card:not([hidden]) .run:not([hidden]) details.more'),function(d){return d.offsetParent});
  ds.forEach(function(d){d.style.marginTop=d.open?'0px':''});var rows={};
  ds.forEach(function(d){if(!d.open)return;var k=Math.round(d.closest('.run').getBoundingClientRect().top);(rows[k]=rows[k]||[]).push([d,d.getBoundingClientRect().top])});
  Object.keys(rows).forEach(function(k){var r=rows[k],t=Math.max.apply(null,r.map(function(x){return x[1]}));r.forEach(function(x){x[0].style.marginTop=(t-x[1])+'px'})})}
 // a click on "Details" keeps every summary and "Vergleichen" button of that row where it was: the open card grows downward only
 function rowOf(c){var t=Math.round(c.getBoundingClientRect().top);return cards.filter(function(x){return !x.hidden&&x.offsetParent&&Math.round(x.getBoundingClientRect().top)===t})}
 function pinRow(c){var ct;rowOf(c).forEach(function(x){if(x.classList.contains('pinned'))return;ct=x.getBoundingClientRect().top;
   x.querySelectorAll('.run:not([hidden]) details.more').forEach(function(d){var p=d.previousElementSibling,pb=p?p.getBoundingClientRect().bottom:d.parentElement.getBoundingClientRect().top;d.style.marginTop=Math.max(0,d.getBoundingClientRect().top-pb)+'px'});
   var b=x.querySelector(':scope>.pick');if(b)b.style.top=(b.getBoundingClientRect().top-ct-x.clientTop)+'px';x.classList.add('pinned')})}
 function unpin(row){(row||cards).forEach(function(x){if(!x.classList.contains('pinned'))return;x.classList.remove('pinned');var b=x.querySelector(':scope>.pick');if(b)b.style.top='';x.querySelectorAll('details.more').forEach(function(d){d.style.marginTop=''})})}
 g.addEventListener('click',function(e){var sm=e.target.closest('details.more>summary');if(!sm||document.body.classList.contains('comparing'))return;var d=sm.parentElement,c=d.closest('.card');d._user=1;
   if(!d.open)pinRow(c);else{var row=rowOf(c);requestAnimationFrame(function(){if(!row.some(function(x){return x.querySelector('details.more[open]')}))unpin(row)})}},true);
 g.addEventListener('toggle',function(e){var d=e.target;if(!d.matches('details.more'))return;var pc=d.closest('.card');if(d._user||(pc&&pc.classList.contains('pinned'))){d._user=0;clearTimeout(dall._s);dall._s=setTimeout(dsync,30);return}clearTimeout(dall._t);dall._t=setTimeout(function(){dsync();dalign()},30)},true);
 addEventListener('resize',function(){clearTimeout(dall._r);dall._r=setTimeout(dalign,150)});
 [q,fok,fhw,fh,fa,fo,ft,s].forEach(function(el){el.addEventListener('change',function(){setTimeout(dalign,0)})});
 g.addEventListener('click',function(e){if(e.target.closest('.tabs'))setTimeout(dalign,0)});
 // a link to a card (#m-…, e.g. from the duel ranking): the cards are sorted by script, so jump after the first sort
 (function(){var h=H0;
  if(h.startsWith('run-')){
    const target=$(h)||Array.from(g.querySelectorAll('.emb')).find(b=>b.dataset.run===h.slice(4))?.closest('.run');
    if(!target?.classList.contains('run'))return;
    const owner=target.closest('.card');
    owner._pick=owner._runs.indexOf(target);
    show(owner,owner._pick);
    h=owner.id;
  }
  if(!/^m-/.test(h))return;var c=$(h);if(!c)return;if(c.hidden){q.value='';[fok,fhw,fh,fa,fo,ft].forEach(function(f){f.value=''});run()}
  function go(){c.scrollIntoView({block:'start'})}go();c.classList.remove('flash');void c.offsetWidth;c.classList.add('flash');
  addEventListener('load',function(){if(Math.abs(c.getBoundingClientRect().top-c._t)>40)go()});c._t=c.getBoundingClientRect().top})();
[].forEach.call(document.querySelectorAll('.lang a'),function(a){a.addEventListener('click',function(){a.href=a.getAttribute('href').split('#')[0]+location.hash})});
// chart: tooltip and jump to card
[].forEach.call(document.querySelectorAll('.cw'),function(cw){cw.scrollLeft=cw.scrollWidth});
function tipOf(pt){return pt.closest('.cw').querySelector('.tip')}
function tipOn(pt){var cw=pt.closest('.cw'),tip=tipOf(pt),c=pt.querySelector('.dotm').getBoundingClientRect(),w=cw.getBoundingClientRect();tip.textContent=pt.dataset.t;tip.hidden=false;
  var x=c.left-w.left+cw.scrollLeft+c.width/2,y=c.top-w.top-8;tip.style.left=Math.max(4,Math.min(x-tip.offsetWidth/2,cw.scrollWidth-tip.offsetWidth-4))+'px';var top=y-tip.offsetHeight;if(top<4)top=c.bottom-w.top+8;tip.style.top=top+'px'}   /* no room above a top-row point: show the tip below it */
function jump(pt){var c=$(pt.dataset.id);if(!c)return;var i=pt.dataset.i;if(i!==undefined)c._pick=+i;
  run();if(c.hidden||(i!==undefined&&c._cur!==+i)){q.value='';[fok,fhw,fh,fa,fo,ft].forEach(function(f){f.value=''});run()}
  c.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'});c.classList.remove('flash');void c.offsetWidth;c.classList.add('flash')}
[].forEach.call(document.querySelectorAll('.pt'),function(pt){pt.addEventListener('mouseenter',function(){tipOn(pt)});pt.addEventListener('focus',function(){tipOn(pt)});
  pt.addEventListener('mouseleave',function(){tipOf(pt).hidden=true});pt.addEventListener('blur',function(){tipOf(pt).hidden=true});
  pt.addEventListener('click',function(){jump(pt)});pt.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();jump(pt)}})});
[].forEach.call(document.querySelectorAll('.step'),function(a){a.addEventListener('click',function(e){e.preventDefault();if(a.dataset.hw){q.value='';[fok,fh,fa,fo,ft].forEach(function(f){f.value=''});fhw.value=a.dataset.hw;s.value='score:-1';run();g.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'})}else jump(a)})});
$('reset').onclick=function(){
  q.value='';[fok,fhw,fh,fa,fo,ft,s].forEach(el=>el.selectedIndex=0);
  more(false);run();q.focus();
};
setupComparison({cards,show,run,dalign,dsync});
// viewer
var d=$('v'),f=$('vf'),t=$('vt'),o=$('vo');
g.addEventListener('click',function(e){var a=e.target.closest('.shot');if(!a||e.metaKey||e.ctrlKey||e.shiftKey||!d.showModal)return;e.preventDefault();t.textContent=f.title=a.dataset.title;o.href=a.getAttribute('href');f.src=a.getAttribute('href');d.showModal()});
$('vc').addEventListener('click',function(){d.close()});
// embed: the code for embed.html, with a live preview
var ed=$('em'),ex=$('emx'),ef=$('emf'),ey=$('emy'),en=$('emn'),SITE=location.protocol==='file:'?'https://giraffebench.net/'+(g.dataset.edition==='2'?'v2/':''):new URL('.',location.href).href,ELANG=document.documentElement.lang==='de'?'&lang=de':'';
g.addEventListener('click',function(e){var b=e.target.closest('.emb');if(!b||!ed.showModal)return;e.preventDefault();
  var q='embed.html?run='+encodeURIComponent(b.dataset.run)+ELANG,tt=('GiraffeBench: '+b.dataset.title).replace(/&/g,'&amp;').replace(/"/g,'&quot;');
  ex.value='<iframe src="'+SITE+q.replace('&','&amp;')+'" title="'+tt+'" style="display:block;width:100%;max-width:800px;aspect-ratio:16/9;margin:1.5em auto;border:0;border-radius:12px" loading="lazy" allow="fullscreen"></iframe>';
  en.textContent=b.dataset.title;ef.src=q;ey.textContent=ey.dataset.t||ey.textContent;ey.dataset.t=ey.textContent;ed.showModal();ex.focus();ex.select()});
ey.addEventListener('click',async function(){
  ex.select();
  try { await navigator.clipboard.writeText(ex.value); }
  catch {
    if(!document.execCommand('copy')){
      ey.textContent=de?'Markierten Code kopieren':'Copy the selected code';
      return;
    }
  }
  ey.textContent=de?'Kopiert':'Copied';
});
$('emc').addEventListener('click',function(){ed.close()});ed.addEventListener('close',function(){ef.src='about:blank'});d.addEventListener('close',function(){f.src='about:blank'});
})();
