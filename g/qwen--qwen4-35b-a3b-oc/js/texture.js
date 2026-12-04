/* Procedural canvas textures — everything is generated at runtime,
   so the page works from file:// with no server and no assets. */
window.GTex = (function () {
  'use strict';

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h || w;
    return c;
  }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  /* Smooth organic blob through a wobbly ring of points. */
  function blob(ctx, x, y, r, squash, wobble) {
    const n = 10 + ((Math.random() * 5) | 0);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = r * (1 - wobble / 2 + Math.random() * wobble);
      pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * squash]);
    }
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    ctx.beginPath();
    const m0 = mid(pts[n - 1], pts[0]);
    ctx.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      const m = mid(p, q);
      ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
    }
    ctx.closePath();
  }

  /* Draw fn at 9 offsets so spots wrap seamlessly across tile edges. */
  function wrapped(ctx, size, fn) {
    for (let ox = -1; ox <= 1; ox++)
      for (let oy = -1; oy <= 1; oy++) {
        ctx.save();
        ctx.translate(ox * size, oy * size);
        fn();
        ctx.restore();
      }
  }

  /* Giraffe coat: cream base, mottling, chestnut spots.
     legTop  → spots confined to the top of the tile (thighs)
     legFade → spots fade out toward the bottom of the tile      */
  function coat(opts) {
    const o = Object.assign({
      size: 512,
      base: '#e0c99c',
      mottle: ['#d4bc8c', '#e8d6ae', '#cfb488', '#ddc898'],
      spots: ['#7c4022', '#6b3519', '#84462a', '#5f3118', '#794024'],
      spotCount: 14,
      spotR: [45, 90],
      squash: 0.85,
      wobble: 0.5,
      legTop: false,
      legFade: false,
      fadeTo: '#ead9b6'
    }, opts || {});

    const c = canvas(o.size), ctx = c.getContext('2d');
    ctx.fillStyle = o.base;
    ctx.fillRect(0, 0, o.size, o.size);

    for (let i = 0; i < 60; i++) {           // soft cream mottling
      ctx.globalAlpha = rand(0.05, 0.14);
      ctx.fillStyle = pick(o.mottle);
      blob(ctx, rand(0, o.size), rand(0, o.size), rand(30, 95), 1, 0.55);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (let i = 0; i < o.spotCount; i++) {  // the spots themselves
      let x = rand(0, o.size), y = rand(0, o.size);
      if (o.legTop) y = rand(-o.size * 0.1, o.size * 0.5);
      const r = rand(o.spotR[0], o.spotR[1]);
      const col = pick(o.spots);
      const alpha = o.legTop ? rand(0.5, 0.95) : rand(0.82, 1);
      wrapped(ctx, o.size, () => {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = col;
        blob(ctx, x, y, r, o.squash, o.wobble);
        ctx.fill();
      });
    }
    ctx.globalAlpha = 1;

    if (o.legFade) {
      const g = ctx.createLinearGradient(0, o.size * 0.4, 0, o.size);
      g.addColorStop(0, 'rgba(234,217,182,0)');
      g.addColorStop(1, 'rgba(234,217,182,0.97)');
      ctx.fillStyle = g;
      ctx.fillRect(0, o.size * 0.4 - 60, o.size, o.size);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  /* Dry savanna ground: tan/olive noise, speckles, patches. */
  function ground() {
    const size = 1024;
    const c = canvas(size), ctx = c.getContext('2d');
    const palette = ['#9c8d54', '#b4a568', '#8f8149', '#c0b075', '#7f7a44',
      '#a5975c', '#8a7c46', '#a3763f', '#8f6a38', '#6e6a3c'];
    ctx.fillStyle = '#a99a5e';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 90; i++) {
      ctx.globalAlpha = rand(0.12, 0.3);
      ctx.fillStyle = pick(palette);
      const px = rand(0, size), py = rand(0, size), pr = rand(70, 240);
      const ps = rand(0.5, 1);
      wrapped(ctx, size, () => {
        blob(ctx, px, py, pr, ps, 0.6);
        ctx.fill();
      });
    }
    for (let i = 0; i < 14000; i++) {
      ctx.globalAlpha = rand(0.15, 0.5);
      ctx.fillStyle = pick(palette);
      // keep clear of tile edges so repeated tiles don't show a seam
      ctx.fillRect(rand(3, size - 3), rand(3, size - 3), rand(1.5, 3.5), rand(1.5, 4));
    }
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  /* Vertical sky gradient (canvas top = zenith, middle = horizon). */
  function sky() {
    const c = canvas(4, 512), ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.00, '#4d84c4');
    g.addColorStop(0.22, '#7fabda');
    g.addColorStop(0.38, '#b3cbe2');
    g.addColorStop(0.48, '#dcd9c4');
    g.addColorStop(0.52, '#e6dabd');
    g.addColorStop(1.00, '#d9cba9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  return { coat, ground, sky };
})();