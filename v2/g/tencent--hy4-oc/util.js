/* Procedural helpers: math, terrain, lofted geometry, canvas textures.
   Everything in this project is generated in code; no external assets. */
'use strict';

var U = {};

U.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
U.lerp = function (a, b, t) { return a + (b - a) * t; };
U.smooth = function (t) { t = U.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
U.smoother = function (t) { t = U.clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
U.mix = U.lerp;

/* deterministic pseudo random generator */
U.rng = function (seed) {
  var s = seed >>> 0;
  return function () {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
};

U.hash2 = function (x, y) {
  var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
};
U.noise2 = function (x, y) {
  var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  var a = U.hash2(ix, iy), b = U.hash2(ix + 1, iy), c = U.hash2(ix, iy + 1), d = U.hash2(ix + 1, iy + 1);
  return U.lerp(U.lerp(a, b, fx), U.lerp(c, d, fx), fy);
};

U.pnoise2 = function (x, y, period) {
  var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  var w = function (a, b) { return U.hash2(((a % period) + period) % period, ((b % period) + period) % period); };
  var a = w(ix, iy), b = w(ix + 1, iy), c = w(ix, iy + 1), d = w(ix + 1, iy + 1);
  return U.lerp(U.lerp(a, b, fx), U.lerp(c, d, fx), fy);
};

/* ---------------------------------------------------------------- terrain */
U.WATER_Y = 0.0;
U.BASIN_X = 7.0;
U.BASIN_Z = 5.0;

U.basinD = function (x, z) {
  var dx = x / U.BASIN_X, dz = z / U.BASIN_Z;
  return Math.sqrt(dx * dx + dz * dz);
};

U.terrainHeight = function (x, z) {
  var base = 0.34
    + 0.085 * Math.sin(0.46 * x + 0.7) * Math.cos(0.52 * z - 0.3)
    + 0.055 * Math.sin(0.87 * z + 0.33 * x)
    + 0.030 * Math.sin(1.63 * x - 1.07 * z)
    + 0.022 * (U.noise2(x * 0.55 + 20, z * 0.55 + 20) - 0.5);
  var d2 = (x / U.BASIN_X) * (x / U.BASIN_X) + (z / U.BASIN_Z) * (z / U.BASIN_Z);
  var bowl = 0;
  if (d2 < 1) { var k = 1 - d2; bowl = 1.95 * k * k; }
  /* gentle bank irregularity */
  var ang = Math.atan2(z / U.BASIN_Z, x / U.BASIN_X);
  bowl *= 1 + 0.055 * Math.sin(3 * ang + 0.6) + 0.035 * Math.sin(5 * ang - 1.1);
  return base - bowl;
};

/* ------------------------------------------------------------ lofted mesh */
/* points: [[x,y,z],...]; radii: [[ra,rb],...]; axis defines cross-section plane
   'y': x=ra*cos, z=rb*sin   'x': y=ra*cos, z=rb*sin   'z': x=ra*cos, y=rb*sin */
U.loft = function (points, radii, axis, seg, shade) {
  seg = seg || 16;
  var n = points.length, pos = [], uv = [], idx = [], col = [];
  var i, j, a, p, r, ca, sa;
  for (i = 0; i < n; i++) {
    p = points[i]; r = radii[i];
    for (j = 0; j <= seg; j++) {
      a = (j / seg) * Math.PI * 2;
      ca = Math.cos(a); sa = Math.sin(a);
      var px = p[0], py = p[1], pz = p[2];
      if (axis === 'y') { px += r[0] * ca; pz += r[1] * sa; }
      else if (axis === 'x') { py += r[0] * ca; pz += r[1] * sa; }
      else { px += r[0] * ca; py += r[1] * sa; }
      pos.push(px, py, pz);
      uv.push(j / seg, i / (n - 1));
      /* subtle ventral lightening / dorsal darkening, based on cross-section angle */
      var s = shade === 0 ? 0 : (shade || 0.10);
      var v = 1 - s * ca * 0.5 - (ca < -0.2 ? 0 : 0.04);
      col.push(v, v * 0.995, v * 0.97);
    }
  }
  for (i = 0; i < n - 1; i++) {
    for (j = 0; j < seg; j++) {
      var A = i * (seg + 1) + j, B = A + seg + 1;
      if (axis === 'y') idx.push(A, B, A + 1, A + 1, B, B + 1);
      else idx.push(A, A + 1, B, A + 1, B + 1, B);
    }
  }
  var g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

U.makeCanvas = function (w, h) {
  var c = document.createElement('canvas'); c.width = w; c.height = h;
  return c;
};

/* ------------------------------------------------- procedural coat texture */
/* Draws a tileable giraffe coat: base hair color + irregular polygon patches.
   Mother: big dark angular patches.  Calf: smaller, lighter, rounder spots. */
U.coatTexture = function (opt) {
  var W = 1024, H = 1024, rnd = U.rng(opt.seed);
  var cv = U.makeCanvas(W, H), c = cv.getContext('2d');
  c.fillStyle = opt.base; c.fillRect(0, 0, W, H);

  /* fine hair / hide grain */
  var img = c.getImageData(0, 0, W, H), d = img.data;
  var br = [parseInt(opt.base.substr(1, 2), 16), parseInt(opt.base.substr(3, 2), 16), parseInt(opt.base.substr(5, 2), 16)];
  for (var y = 0; y < H; y += 1) {
    for (var x = 0; x < W; x += 1) {
      var k = (y * W + x) * 4;
      var n = (U.hash2(x * 0.73, y * 0.73) - 0.5) * 17
            + (U.noise2(x * 0.035, y * 0.035) - 0.5) * 20
            + (rnd() - 0.5) * 9;
      d[k] = U.clamp(br[0] + n, 0, 255);
      d[k + 1] = U.clamp(br[1] + n * 0.92, 0, 255);
      d[k + 2] = U.clamp(br[2] + n * 0.8, 0, 255);
      d[k + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);

  var patch = function (cx, cy, rr, col, edge, round) {
    var verts = round ? 11 : 8, pts = [], j, ang, rad;
    for (j = 0; j < verts; j++) {
      ang = (j / verts) * Math.PI * 2 + rnd() * 0.22;
      rad = rr * (round ? (0.84 + rnd() * 0.30) : (0.68 + rnd() * 0.62));
      pts.push([cx + Math.cos(ang) * rad * (round ? 1 : 1.16), cy + Math.sin(ang) * rad * (round ? 1 : 0.92)]);
    }
    c.beginPath();
    if (round) {
      c.moveTo((pts[0][0] + pts[verts - 1][0]) / 2, (pts[0][1] + pts[verts - 1][1]) / 2);
      for (j = 0; j < verts; j++) {
        var q = pts[j], nx = pts[(j + 1) % verts];
        c.quadraticCurveTo(q[0], q[1], (q[0] + nx[0]) / 2, (q[1] + nx[1]) / 2);
      }
      c.closePath();
    } else {
      c.moveTo(pts[0][0], pts[0][1]);
      for (j = 1; j < verts; j++) c.lineTo(pts[j][0], pts[j][1]);
      c.closePath();
    }
    c.fillStyle = col; c.fill();
    c.lineWidth = 2.5; c.strokeStyle = edge; c.stroke();
    /* soft inner shading */
    c.save(); c.clip();
    var gr = c.createRadialGradient(cx - rr * 0.25, cy - rr * 0.3, rr * 0.05, cx, cy, rr * 1.3);
    gr.addColorStop(0, 'rgba(255,225,170,0.10)');
    gr.addColorStop(1, 'rgba(35,15,5,0.13)');
    c.fillStyle = gr; c.fillRect(cx - rr * 1.5, cy - rr * 1.5, rr * 3, rr * 3);
    c.restore();
  };

  var count = opt.count, i;
  for (i = 0; i < count; i++) {
    var cx = rnd() * W, cy = rnd() * H;
    var rr = opt.size * (0.62 + rnd() * 0.85);
    var shade = Math.floor(rnd() * opt.patches.length);
    var col = opt.patches[shade];
    for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++)
      patch(cx + ox * W, cy + oy * H, rr, col, opt.edge, opt.round);
  }
  /* small satellite spots and freckles */
  for (i = 0; i < count * 1.7; i++) {
    var sx = rnd() * W, sy = rnd() * H, sr = opt.size * (0.10 + rnd() * 0.20);
    for (var ox2 = -1; ox2 <= 1; ox2++) for (var oy2 = -1; oy2 <= 1; oy2++) {
      c.beginPath(); c.arc(sx + ox2 * W, sy + oy2 * H, sr, 0, 6.283);
      c.fillStyle = opt.patches[Math.floor(rnd() * opt.patches.length)];
      c.globalAlpha = 0.85; c.fill(); c.globalAlpha = 1;
    }
  }
  var tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
};

/* ------------------------------------------------------- ground texture */
U.groundTexture = function () {
  var W = 512, H = 512, rnd = U.rng(7717), cv = U.makeCanvas(W, H), c = cv.getContext('2d');
  c.fillStyle = '#b9a978'; c.fillRect(0, 0, W, H);
  var img = c.getImageData(0, 0, W, H), d = img.data;
  for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
    var k = (y * W + x) * 4;
    var n = (U.pnoise2(x * 0.03125, y * 0.03125, 16) - 0.5) * 26 + (U.hash2(x, y) - 0.5) * 30;
    var gr = (U.pnoise2(x * 0.0117, y * 0.0117, 6) - 0.5) * 18;
    d[k] = U.clamp(178 + n + gr, 0, 255);
    d[k + 1] = U.clamp(160 + n * 0.95 + gr, 0, 255);
    d[k + 2] = U.clamp(112 + n * 0.75 + gr * 0.7, 0, 255);
    d[k + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  /* dry grass blades / pebbles / cracks */
  for (var i = 0; i < 2600; i++) {
    var px = rnd() * W, py = rnd() * H, l = 2 + rnd() * 7, a = rnd() * 6.283;
    c.strokeStyle = rnd() < 0.5 ? 'rgba(126,120,68,0.55)' : 'rgba(216,196,132,0.65)';
    c.lineWidth = 0.6 + rnd();
    c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); c.stroke();
  }
  for (i = 0; i < 420; i++) {
    c.fillStyle = 'rgba(96,86,68,' + (0.15 + rnd() * 0.3) + ')';
    c.beginPath(); c.ellipse(rnd() * W, rnd() * H, 1 + rnd() * 3, 0.8 + rnd() * 2, rnd() * 3, 0, 6.283); c.fill();
  }
  var t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 9);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

/* --------------------------------------------------------- misc geometry */
U.ball = function (rx, ry, rz, mat, w, h) {
  var g = new THREE.SphereGeometry(1, w || 16, h || 12);
  /* coat materials use vertexColors; supply a neutral white attribute so
     spherical parts do not render black */
  var n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (var i = 0; i < n * 3; i++) col[i] = 1;
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  var m = new THREE.Mesh(g, mat); m.scale.set(rx, ry, rz);
  return m;
};

U.coneTuft = function (len, rad, mat, seg) {
  var pts = [], rs = [], i, n = 6;
  for (i = 0; i < n; i++) {
    var t = i / (n - 1);
    pts.push([0, -len * t, 0]);
    rs.push([rad * (1 - t * 0.92) * (0.9 + 0.15 * Math.sin(t * 8)), rad * (1 - t * 0.92)]);
  }
  return new THREE.Mesh(U.loft(pts, rs, 'y', seg || 8, 0), mat);
};

/* deterministic keyframe interpolation with smooth ease between keys */
U.key = function (keys, t) {
  /* keys: [[time,value],...] */
  if (t <= keys[0][0]) return keys[0][1];
  var n = keys.length;
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  var i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  var a = keys[i], b = keys[i + 1];
  return U.lerp(a[1], b[1], U.smooth((t - a[0]) / (b[0] - a[0])));
};

/* Catmull-Rom closed position path from waypoints */
U.closedSpline = function (pts, samples) {
  var n = pts.length, out = [], i, k;
  var cr = function (p0, p1, p2, p3, u) {
    var u2 = u * u, u3 = u2 * u;
    return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
  };
  for (i = 0; i < n; i++) for (k = 0; k < samples; k++) {
    var u = k / samples;
    var p0 = new THREE.Vector2(pts[(i - 1 + n) % n][0], pts[(i - 1 + n) % n][1]);
    var p1 = new THREE.Vector2(pts[i][0], pts[i][1]);
    var p2 = new THREE.Vector2(pts[(i + 1) % n][0], pts[(i + 1) % n][1]);
    var p3 = new THREE.Vector2(pts[(i + 2) % n][0], pts[(i + 2) % n][1]);
    out.push(new THREE.Vector2(cr(p0.x, p1.x, p2.x, p3.x, u), cr(p0.y, p1.y, p2.y, p3.y, u)));
  }
  return out;
};
