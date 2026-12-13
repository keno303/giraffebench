'use strict';
// Distant trees are cutouts made at startup. Draw the skeleton as tapered,
// uneven pen strokes; clusters of sunlit leaves follow the outermost twigs.
function treeMap(seed, bush = false) {
  const r = randomSeed(seed),
    canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 1024;
  const g = canvas.getContext('2d');
  g.translate(768, 1024);
  g.scale(0.742, 0.92);
  g.lineJoin = g.lineCap = 'round';
  const sprays = [];
  function bough(x, y, X, Y, w, W, rough) {
    let l = Math.hypot(X - x, Y - y),
      count = max(3, Math.floor(l / 18)),
      oldW = w;
    let prevX = x,
      prevY = y,
      curve = (r() - 0.5) * rough,
      curve2 = (r() - 0.5) * rough;
    for (let i = 1; i <= count; i++) {
      let t = i / count,
        dx = sin(PI * t) * curve + sin(2 * PI * t) * curve2 * 0.56;
      let bend = dx + (i < count ? (r() - 0.5) * rough * 0.21 : 0);
      let p = x + (X - x) * t + (Y - y) * bend,
        q = y + (Y - y) * t - (X - x) * bend;
      let thick = (w + (W - w) * t) * (0.93 + r() * 0.14);
      g.strokeStyle = '#241d18';
      g.lineWidth = (thick + oldW) * 0.51;
      g.beginPath();
      g.moveTo(prevX, prevY);
      g.lineTo(p, q);
      g.stroke();
      g.strokeStyle = r() < 0.25 ? '#47311f' : '#39281b';
      g.lineWidth = thick * 0.23;
      g.beginPath();
      g.moveTo(prevX - 0.26 * oldW, prevY);
      g.lineTo(p - 0.29 * thick, q);
      g.stroke();
      prevX = p;
      prevY = q;
      oldW = thick;
    }
  }
  function twigs(x, y, scale, depth, lean) {
    if (!depth) {
      if (r() > 0.14) sprays.push([x, y, (18 + r() * 66) * (bush ? 1.55 : 1)]);
      return;
    }
    const n = 2 + (r() < 0.64);
    for (let i = 0; i < n; i++) {
      let a = lean + 0.88 * (i / (n - 1) - 0.5) + (r() - 0.5) * 1.18;
      let l = scale * (0.56 + r() * 0.72),
        X = x + sin(a) * l,
        Y = y - cos(a) * l * 0.72;
      bough(x, y, X, Y, scale * 0.081, scale * 0.036, 0.145);
      twigs(X, Y, scale * 0.676, depth - 1, a * 0.74);
    }
  }
  const slant = (r() - 0.5) * 170,
    split = bush ? -64 : -225 - r() * 181;
  bough(0, 17, slant, split, bush ? 40 : 68, 42, 0.061);
  const width = bush ? 510 : 445 + r() * 104;
  let low = 135 * r();
  for (let i = 0; i < 5; i++) {
    let d = i * 0.5 - 1,
      x = slant + width * d * (0.41 + 0.18 * r()),
      y = split - 104 - r() * 149 + abs(d) * 67;
    bough(slant, split, x, y, 33 - 9 * abs(d), 16, 0.1);
    let n = 2 + (r() < 0.65);
    for (let j = 0; j < n; j++) {
      let X = width * (d + 0.34 * (j / (n - 1) - 0.5)) + (r() - 0.5) * 76;
      let Y = -733 + X * X * 0.00052 + r() * low + (abs(d) > 0.85 && r() > 0.44 ? 110 : 0);
      if (bush) Y += r() * 169;
      let xx = x + (X - x) * (0.46 + r() * 0.32),
        yy = y + (Y - y) * (0.24 + r() * 0.34);
      bough(x, y, xx, yy, 18, 11, 0.12);
      bough(xx, yy, X, Y, 10, 6, 0.14);
      twigs(X, Y, 94, 3, (r() - 0.5) * 1.16);
      twigs(xx, yy, 76, 3, d * 0.81);
      if (r() < 0.58) twigs(x, y, 92, 2, d * 1.12);
    }
  }
  sprays.sort((a, b) => b[1] - a[1]);
  for (let [x, y, w] of sprays) {
    const gold = r() > 0.77;
    for (let j = 0; j < 18; j++) {
      let t = TAU * r(),
        l = sqrt(r()),
        cx = x + w * cos(t) * l,
        cy = y + 0.43 * w * sin(t) * l,
        rad = 3 + r() * w * 0.31;
      g.fillStyle = gold ? '#59501d' : r() > 0.46 ? '#353915' : '#212510';
      g.beginPath();
      g.ellipse(cx, cy, rad, rad * 0.69, 0, 0, TAU);
      g.fill();
      for (let k = 0; k < 18; k++) {
        let a = TAU * r(),
          dd = rad * (0.71 + r() * 0.9),
          u = cos(a) * dd,
          v = sin(a) * dd * 0.84;
        g.fillStyle =
          v < -rad * 0.4 && r() > 0.37
            ? gold
              ? '#ac8b38'
              : '#73702c'
            : r() < 0.55
              ? '#414216'
              : '#1d2410';
        g.fillRect(cx + u, cy + v, r() * 6 + 2, r() * 4 + 2);
      }
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}
function forest(scene) {
  const rand = randomSeed(691),
    trees = [],
    maps = [treeMap(7), treeMap(44), treeMap(80), treeMap(152, true)];
  const base = new T.PlaneGeometry(1, 1);
  const materials = maps.map(
    (map) =>
      new T.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        alphaTest: 0.04,
        side: T.DoubleSide,
      })
  );
  for (let m of materials) {
    m.forceSinglePass = true;
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `diffuseColor.a*=smoothstep(4.,10.,vFogDepth)*(1.-smoothstep(39.,62.,vFogDepth));\n #include <alphatest_fragment>`
      );
    };
  }
  function plant(x, z, h, id, width = 1.65, span = 124) {
    let m = mesh(scene, base, materials[id]);
    m.receiveShadow = m.castShadow = false;
    m.position.set(x, h * 0.49, z);
    m.scale.set(h * width * 1.22, h * 1.075, 1);
    trees.push({ m, x, span });
  }
  plant(-13.45, -14.3, 6.27, 2, 1.94);
  plant(4.16, -15.76, 4.7, 0, 1.88);
  plant(6.9, -18, 2.68, 1, 1.86);
  for (let s of [-1, 1]) {
    for (let i = 0; i < 17; i++) {
      let x = rand() * 118 - 59;
      if (s < 0 && abs(x + 4) < 22) continue;
      plant(x, s * (13 + rand() * 19), 2.6 + rand() * 4.3, i % 3, 1.46 + rand() * 0.62);
    }
    for (let i = 0; i < 46; i++)
      plant(
        rand() * 120 - 60,
        s * (30 + rand() * 23),
        1.65 + rand() ** 2 * 3.4,
        i % 3,
        1.62 + rand() * 0.61
      );
    for (let i = 0; i < 165; i++) {
      let z = 21 + rand() * 28;
      plant(rand() * 124 - 62, s * z, 0.54 + rand() ** 2 * 2.05, 3, 1.6 + rand() * 2.9);
    }
  }
  return (x, cam) => {
    const forward = cam.getWorldDirection(V());
    let angle = Math.atan2(-forward.x, -forward.z);
    for (const a of trees) {
      a.m.position.x = a.x - x + Math.round((x - a.x) / a.span) * a.span;
      a.m.rotation.y = angle;
    }
  };
}
