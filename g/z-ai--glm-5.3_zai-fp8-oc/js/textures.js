/* textures.js — procedural CanvasTextures (no external files, no CORS, works from file://) */
'use strict';
const Tex = (() => {

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function toTexture(c, srgb) {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.encoding = THREE.sRGBEncoding;
    return t;
  }

  /* Reticulated coat: chestnut patches with buff "netting" lines.
     Also produces a matching bump map in the same loop (identical geometry). */
  function giraffeCoat() {
    const S = 1024, coat = canvas(S, S), bump = canvas(S, S);
    const g = coat.getContext('2d'), b = bump.getContext('2d');
    g.fillStyle = '#e2ca96'; g.fillRect(0, 0, S, S);        // buff netting
    b.fillStyle = '#6a6a6a'; b.fillRect(0, 0, S, S);        // lines: recessed

    const cols = 4, rows = 4, cw = S / cols, ch = S / rows;
    const rnd = mulberry(1971);
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const cx = i * cw + cw / 2, cy = j * ch + ch / 2;
        // jittered rounded polygon patch, inset from the cell edge -> leaves netting
        const k = 7, pts = [];
        for (let a = 0; a < k; a++) {
          const ang = (a / k) * Math.PI * 2 + rnd() * 0.35;
          const rr = Math.min(cw, ch) * (0.34 + rnd() * 0.14);
          pts.push([cx + Math.cos(ang) * rr * 1.12, cy + Math.sin(ang) * rr * 0.92]);
        }
        const path = roundedPath(g, pts, 22);
        // per-patch colour variation (rich chestnut range)
        const hue = 18 + rnd() * 12, sat = 46 + rnd() * 16, li = 21 + rnd() * 8;
        g.fillStyle = `hsl(${hue},${sat}%,${li}%)`;
        g.fill(path);
        g.save(); g.clip();
        const gr = g.createLinearGradient(cx - cw, cy - ch, cx + cw, cy + ch);
        gr.addColorStop(0, 'rgba(255,235,200,0.10)');
        gr.addColorStop(1, 'rgba(40,20,0,0.14)');
        g.fillStyle = gr; g.fillRect(0, 0, S, S);
        g.restore();
        b.fillStyle = '#d8d8d8';
        b.fill(path);
      }
    }
    return { map: toTexture(coat, true), bump: toTexture(bump, false) };
  }

  function roundedPath(ctx, pts, r) {
    const p = new Path2D();
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
      const m1 = [p0[0] + (p1[0] - p0[0]) * 0.5, p0[1] + (p1[1] - p0[1]) * 0.5];
      const m2 = [p1[0] + (p2[0] - p1[0]) * 0.5, p1[1] + (p2[1] - p1[1]) * 0.5];
      if (i === 0) p.moveTo(m1[0], m1[1]);
      p.quadraticCurveTo(p1[0], p1[1], m2[0], m2[1]);
    }
    p.closePath();
    return p;
  }

  /* Savanna ground: dry grass with noise strokes */
  function ground() {
    const S = 512, c = canvas(S, S), g = c.getContext('2d');
    const rnd = mulberry(42);
    g.fillStyle = '#b3a066'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) {
      const x = rnd() * S, y = rnd() * S, l = 1 + rnd() * 5;
      const t = rnd();
      g.strokeStyle = t < .55 ? `rgba(${110+rnd()*40|0},${115+rnd()*40|0},${55+rnd()*30|0},.35)`
                  : t < .8 ? `rgba(${140+rnd()*40|0},${120+rnd()*30|0},${70+rnd()*20|0},.3)`
                  : `rgba(${90+rnd()*20|0},${80+rnd()*20|0},${50+rnd()*15|0},.28)`;
      g.lineWidth = rnd() < .8 ? 1 : 2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 2 - 1, y - l); g.stroke();
    }
    for (let i = 0; i < 350; i++) {  // pebbles / dirt speckles
      g.fillStyle = `rgba(${70+rnd()*60|0},${55+rnd()*45|0},${35+rnd()*30|0},${.12+rnd()*.22})`;
      const x = rnd() * S, y = rnd() * S, r = 1 + rnd() * 2.6;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    const t = toTexture(c, true);
    t.repeat.set(48, 48);
    return t;
  }

  /* Worn dirt ring where the giraffe walks (transparent overlay) */
  function dirtRing() {
    const S = 256, c = canvas(S, S), g = c.getContext('2d');
    const rnd = mulberry(7);
    const gr = g.createRadialGradient(S/2, S/2, S*0.30, S/2, S/2, S*0.52);
    gr.addColorStop(0, 'rgba(160,132,88,0)');
    gr.addColorStop(0.5, 'rgba(150,120,80,0.85)');
    gr.addColorStop(1, 'rgba(160,132,88,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i++) {  // punch holes -> patchy wear
      g.fillStyle = 'rgba(0,0,0,' + (0.25 + rnd() * 0.5) + ')';
      g.beginPath();
      g.arc(rnd() * S, rnd() * S, 2 + rnd() * 9, 0, 7);
      g.fill();
    }
    const t = toTexture(c, true);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  /* Sky gradient for the dome */
  function sky() {
    const c = canvas(64, 512), g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0.00, '#4d8fd0');
    gr.addColorStop(0.45, '#8ec1e6');
    gr.addColorStop(0.75, '#d9e9f2');
    gr.addColorStop(1.00, '#f2ead4');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 512);
    const t = toTexture(c, true);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  /* Grass tuft sprite with alpha (drawn as cross-planes) */
  function tuft() {
    const S = 128, c = canvas(S, S), g = c.getContext('2d');
    const rnd = mulberry(99);
    for (let i = 0; i < 26; i++) {
      const x0 = 14 + rnd() * 100, sway = (rnd() - .5) * 46;
      const h = 55 + rnd() * 62, w = 2.4 + rnd() * 2.4;
      const green = 70 + rnd() * 60;
      g.strokeStyle = `rgba(${90 + rnd()*50|0},${green|0},${35 + rnd()*20|0},${0.75 + rnd()*0.25})`;
      g.lineWidth = w; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x0, S);
      g.quadraticCurveTo(x0 + sway * .3, S - h * .55, x0 + sway, S - h);
      g.stroke();
    }
    const t = toTexture(c, true);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  /* Soft radial dust puff (sprite) */
  function dust() {
    const S = 64, c = canvas(S, S), g = c.getContext('2d');
    const gr = g.createRadialGradient(S/2, S/2, 1, S/2, S/2, S/2);
    gr.addColorStop(0, 'rgba(190,166,120,0.85)');
    gr.addColorStop(0.6, 'rgba(190,166,120,0.25)');
    gr.addColorStop(1, 'rgba(190,166,120,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    const t = toTexture(c, true);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  /* Deterministic PRNG so the scene is identical each run */
  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  return { giraffeCoat, ground, dirtRing, sky, tuft, dust, mulberry };
})();
