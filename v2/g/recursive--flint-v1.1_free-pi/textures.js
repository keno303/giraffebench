// Procedural texture generation (all textures are created in code via canvas).
(function () {
  'use strict';

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hex(c) {
    return 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';
  }

  // Giraffe coat: base colour + a set of irregular dark/light patches.
  function makeCoatTexture(opts) {
    var size = opts.size || 512;
    var canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    var ctx = canvas.getContext('2d');
    var rnd = mulberry32(opts.seed || 1);

    // base coat
    ctx.fillStyle = hex(opts.base);
    ctx.fillRect(0, 0, size, size);

    // large soft tonal patches
    var nBig = opts.big || 26;
    for (var i = 0; i < nBig; i++) {
      var x = rnd() * size, y = rnd() * size;
      var w = 24 + rnd() * (size * 0.22), h = 24 + rnd() * (size * 0.22);
      ctx.save();
      ctx.translate(x, y); ctx.rotate(rnd() * Math.PI);
      var g = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(w, h) * 0.7);
      g.addColorStop(0, hex(opts.dark));
      g.addColorStop(1, hex(opts.base));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // irregular spots (giraffe pattern)
    var nSpot = opts.spots || 90;
    for (var j = 0; j < nSpot; j++) {
      var sx = rnd() * size, sy = rnd() * size;
      var sw = 6 + rnd() * (size * 0.09), sh = 6 + rnd() * (size * 0.09);
      ctx.save();
      ctx.translate(sx, sy); ctx.rotate(rnd() * Math.PI);
      ctx.globalAlpha = 0.25 + rnd() * 0.45;
      ctx.fillStyle = hex(opts.dark);
      ctx.beginPath(); ctx.ellipse(0, 0, sw, sh, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // lighter speckle
    for (var k = 0; k < (opts.speckle || 400); k++) {
      ctx.globalAlpha = 0.05 + rnd() * 0.15;
      ctx.fillStyle = hex(opts.light);
      ctx.fillRect(rnd() * size, rnd() * size, 1.5, 1.5);
    }

    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeGradientTexture(opts) {
    var size = opts.size || 256;
    var canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    var ctx = canvas.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, opts.top || '#1a4a6b');
    g.addColorStop(1, opts.bottom || '#2e7d9e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    var rnd = mulberry32(opts.seed || 7);
    for (var i = 0; i < (opts.n || 900); i++) {
      ctx.globalAlpha = 0.04 + rnd() * 0.12;
      ctx.fillStyle = rnd() > 0.5 ? '#ffffff' : '#0a2a44';
      ctx.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeRippleTexture() {
    var size = 128;
    var canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    var ctx = canvas.getContext('2d');
    var g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.72, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0.95)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  window.__makeCoatTexture = makeCoatTexture;
  window.__makeGradientTexture = makeGradientTexture;
  window.__makeRippleTexture = makeRippleTexture;
})();
