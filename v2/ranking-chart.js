// Cost against points, drawn from the same live ranking rows as the table below it.
// valueChart(rows, facts, gallery): facts maps a folder to [time, cost label, cost in USD or null]; rows=null hides the chart.
window.valueChart = (() => {
  const de = document.documentElement.lang === 'de';
  const box = document.getElementById('value'), plot = box?.querySelector('.vplot'), tip = box?.querySelector('.tip');
  const NS = 'http://www.w3.org/2000/svg';
  let points = [], active = null, touched = null;

  const make = (name, attrs, parent, text) => {
    const node = document.createElementNS(NS, name);
    for (const key in attrs) node.setAttribute(key, attrs[key]);
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  };
  const money = v => {
    const s = v < 1 ? v.toFixed(2) : String(v);
    return de ? s.replace('.', ',') + ' $' : '$' + s;
  };

  function mark(p) {
    active?.dot.classList.remove('on');
    active = p;
    tip.hidden = !p;
    if (!p) return;
    p.dot.classList.add('on');
    const rank = p.prov && p.best !== p.worst ? p.best + '–' + p.worst : p.rank;
    const name = document.createElement('b');
    name.textContent = p.name + ' · ' + (p.h === 'pi' ? 'pi' : 'OpenCode');
    tip.replaceChildren(name, (de ? 'Platz ' : 'Rank ') + rank + (p.prov ? (de ? ' (vorläufig)' : ' (provisional)') : '') +
      ' · ' + p.elo + (de ? ' Punkte · ' : ' points · ') + p.label);
    const w = plot.clientWidth;
    tip.style.left = Math.max(0, Math.min(p.x - tip.offsetWidth / 2, w - tip.offsetWidth)) + 'px';
    const above = p.y - tip.offsetHeight - 12;
    tip.style.top = (above < 0 ? p.y + 14 : above) + 'px';
  }

  function draw() {
    const W = plot.clientWidth;
    if (!W || !points.length) return;
    mark(null);
    plot.querySelector('svg')?.remove();
    const small = W < 600, H = small ? 320 : 420, L = 44, R = 14, T = 26, B = 46;
    const costs = points.map(p => p.cost), elos = points.map(p => p.elo);
    const lo = Math.floor(Math.log10(Math.min(...costs))), hi = Math.ceil(Math.log10(Math.max(...costs)));
    const bottom = Math.min(0, Math.min(...elos) - 60), top = Math.ceil((Math.max(...elos) + 50) / 500) * 500;
    const X = c => L + (Math.log10(c) - lo) / (hi - lo) * (W - L - R);
    const Y = e => T + (top - e) / (top - bottom) * (H - T - B);
    const svg = make('svg', {width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': box.querySelector('h3').textContent}, plot);
    for (let e = Math.ceil(bottom / 500) * 500 || 0; e <= top; e += 500) {
      make('line', {class: 'vgrid', x1: L, x2: W - R, y1: Y(e), y2: Y(e)}, svg);
      make('text', {class: 'vax', x: L - 8, y: Y(e) + 4, 'text-anchor': 'end'}, svg, e);
    }
    for (let d = lo; d <= hi; d++)
      make('text', {class: 'vax', x: X(10 ** d), y: H - B + 20, 'text-anchor': d === hi ? 'end' : 'middle'}, svg, money(10 ** d));
    make('text', {class: 'vax', x: 0, y: 12}, svg, de ? 'Punkte' : 'Points');
    make('text', {class: 'vax', x: W - R, y: H - 6, 'text-anchor': 'end'}, svg, de ? 'API-Kosten pro Lauf (logarithmisch)' : 'API cost per run (log scale)');

    points.forEach(p => { p.x = X(p.cost); p.y = Y(p.elo); });
    // The front: going up in cost, every run that beats all cheaper ones.
    let best = -Infinity;
    const front = [...points].sort((a, b) => a.cost - b.cost || b.elo - a.elo).filter(p => p.elo > best && (best = p.elo, true));
    make('path', {class: 'vfront', d: front.map((p, i) => i ? `H${p.x}V${p.y}` : `M${p.x} ${p.y}`).join('') + `H${W - R}`}, svg);
    points.filter(p => !front.includes(p)).forEach(p => { p.dot = make('circle', {class: 'vdot', cx: p.x, cy: p.y, r: 4.5}, svg); });
    front.forEach(p => {
      const a = make('a', {href: p.href, 'aria-label': `${p.name}, ${p.h === 'pi' ? 'pi' : 'OpenCode'}, ${p.elo} ${de ? 'Punkte' : 'points'}, ${p.label}`}, svg);
      p.dot = make('circle', {class: 'vdot best', cx: p.x, cy: p.y, r: 6}, a);
      a.addEventListener('focus', () => mark(p));
      a.addEventListener('blur', () => mark(null));
    });
    // Nothing can lie up and to the left of the front, so its names go there. One name per model, best run first.
    const named = new Set(), boxes = [];
    [...front].reverse().forEach(p => {
      if (named.has(p.name)) return;
      const t = make('text', {class: 'vname', x: p.x - 9, y: p.y - 9, 'text-anchor': 'end'}, svg, p.name);
      let b = t.getBBox();
      if (b.x < L) { t.setAttribute('text-anchor', 'start'); t.setAttribute('x', Math.max(L + 4, p.x - 6)); t.setAttribute('y', p.y - 12); b = t.getBBox(); }
      if (b.x + b.width > W) { t.setAttribute('x', Math.max(L + 4, W - b.width)); b = t.getBBox(); }
      const hit = boxes.some(o => b.x < o.x + o.width + 4 && o.x < b.x + b.width + 4 && b.y < o.y + o.height && o.y < b.y + b.height) ||
        points.some(q => q !== p && q.x > b.x - 6 && q.x < b.x + b.width + 6 && q.y > b.y - 5 && q.y < b.y + b.height + 5);
      if (hit) { t.remove(); return; }
      named.add(p.name); boxes.push(b);
    });
  }

  function nearest(event) {
    const r = plot.getBoundingClientRect(), x = event.clientX - r.left, y = event.clientY - r.top;
    let found = null, min = 24;
    points.forEach(p => { const d = Math.hypot(p.x - x, p.y - y); if (d < min) { min = d; found = p; } });
    return found;
  }
  if (plot) {
    plot.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const p = nearest(e); if (p !== active) mark(p); plot.style.cursor = p ? 'pointer' : ''; });
    plot.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') mark(null); });
    plot.addEventListener('click', e => {
      if (!e.detail) return;   // Enter on a focused point follows its link
      const p = nearest(e);
      e.preventDefault();
      // On touch screens the first tap names the run, the second opens its card.
      if (e.pointerType === 'touch' && p !== touched) { touched = p; mark(p); return; }
      if (p) location.href = p.href;
    });
    let width = 0;
    new ResizeObserver(() => { if (plot.clientWidth !== width) { width = plot.clientWidth; draw(); } }).observe(plot);
  }
  return (rows, facts, gallery) => {
    if (!plot) return;
    points = (rows || []).filter(x => facts[x.folder]?.[2] > 0).map(x => ({...x, cost: facts[x.folder][2], label: facts[x.folder][1],
      href: gallery + '#run-' + encodeURIComponent(x.folder)}));
    box.hidden = points.length < 2;
    touched = null;
    draw();
  };
})();
