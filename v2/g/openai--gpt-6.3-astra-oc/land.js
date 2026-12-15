const T = THREE,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  C = (c) => new T.Color(c),
  { sin, cos, sqrt, abs, exp, PI, floor, min, max, pow } = Math,
  tau = PI * 2,
  clamp = (x) => min(1, max(0, x)),
  smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x)),
  mix = (a, b, t) => a + (b - a) * t;
let seed = 5352;
function rand() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
function hash(i, j) {
  let h = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
function noise(x, z) {
  let i = floor(x),
    j = floor(z),
    a = smooth(x - i),
    b = smooth(z - j);
  return mix(mix(hash(i, j), hash(i + 1, j), a), mix(hash(i, j + 1), hash(i + 1, j + 1), a), b);
}
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(35, 1, 0.06, 240),
  renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
document.body.appendChild(renderer.domElement);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
scene.fog = new T.FogExp2(0xffdfb5, 0.029);
function mesh(g, m, p = scene) {
  let o = new T.Mesh(g, m);
  o.castShadow = o.receiveShadow = true;
  p.add(o);
  return o;
}
const mat = (color, opts = {}) => new T.MeshStandardMaterial({ color, roughness: 0.91, ...opts });
scene.add(new T.HemisphereLight(0xe3edff, 0xffc091, 1.26));
const rim = new T.DirectionalLight(0xffcf80, 1.72);
rim.position.set(3, 3, -6);
scene.add(rim);
const sun = new T.DirectionalLight(0xffe2b4, 2.85);
sun.position.set(-7, 9, 4);
sun.castShadow = true;
scene.add(sun);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 0.2, far: 32 });
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.00018;
sun.shadow.normalBias = 0.014;
const sky = mesh(
  new T.SphereGeometry(170, 48, 32),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 dir;
float h(vec2 p){return fract(sin(dot(p,vec2(41.31,289.1)))*43758.54);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){vec3 d=normalize(dir);float y=max(.001,d.y);vec3 c=mix(vec3(1.24,.79,.43),vec3(.18,.49,.73),smoothstep(-.09,.48,pow(y,.71)));vec2 p=d.xz/(y+.03)*vec2(.65,1.7);float a=n(p)*.53+n(p*2.2)*.28+n(p*5.)*.14+n(p*11.)*.07;c=mix(c,vec3(1.25,1.01,.8),smoothstep(.51,.78,a)*smoothstep(.01,.16,y)*.78);c+=vec3(1.,.62,.29)*pow(max(0.,dot(d,normalize(vec3(-.78,.24,-.58)))),8.)*.6;gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`,
  }),
);
sky.castShadow = false;
function shore(x, z) {
  return (
    Math.hypot((x - 4.36) / 3.52, (z - 2.25) / 3.84) -
    1 +
    0.085 * (noise(x * 1.6, z * 1.6) - 0.5) +
    0.035 * sin(5 * z + x) +
    0.046 * sin(x * 3 - z) +
    0.102 * smooth(-z * 4)
  );
}
function ground(x, z) {
  let d = shore(x, z),
    f = smooth((Math.hypot(x + 1, z + 1) - 5) / 9);
  // A shallow inlet between the dry hoof ledges.
  let inlet = 0.132 * exp(-((x - 1.84) ** 2 / 0.12 + (z * z) / 0.052));
  return (
    min(0.22, d * 1.15) -
    inlet +
    smooth(d * 4) *
      (0.115 * (noise(x * 0.9, z * 0.9) - 0.5) +
        0.038 * (noise(x * 3, z * 3) - 0.5) +
        0.07 * sin(x + z * 0.55)) +
    f * (1.6 * noise(x * 0.2, z * 0.2) + 0.3 * noise(x, z))
  );
}
function geometry(pos, col, idx) {
  let g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  if (idx) g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
let surface;
function terrain() {
  let p = [],
    c = [],
    ix = [],
    N = 294;
  function coord(i) {
    let t = ((i - N / 2) / N) * 2;
    return 9 * t + 58 * t ** 9;
  }
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      let x = coord(i),
        z = coord(j),
        d = shore(x, z),
        y = ground(x, z),
        k = p.length / 3;
      p.push(x, y, z);
      let v = noise(x * 1.3, z * 1.3) * 0.6 + noise(x * 5, z * 5) * 0.22 + rand() * 0.18;
      let color = C(0x79503b)
        .lerp(C(0xd8ad76), smooth(d * 5) * (0.44 + v * 0.56))
        .lerp(C(0x948138), smooth(d - 0.2) * noise(x * 0.49, z * 0.49) * 0.65)
        .multiplyScalar(0.66 + v * 0.57);
      c.push(...color.toArray());
      if (i * j) ix.push(k - N - 2, k - 1, k, k - N - 2, k, k - N - 1);
    }
  // Barycentric height on the actual terrain triangles, including the irregular grid spacing.
  let axis = Array.from({ length: N + 1 }, (_, i) => coord(i));
  function cell(q) {
    let l = 0,
      r = N;
    while (r - l > 1) {
      let mid = (r + l) >> 1;
      if (axis[mid] > q) r = mid;
      else l = mid;
    }
    return l + (q - axis[l]) / (axis[r] - axis[l]);
  }
  surface = (x, z) => {
    let a = cell(x),
      b = cell(z),
      i = floor(a),
      j = floor(b),
      u = a - i,
      v = b - j,
      k = (j * (N + 1) + i) * 3 + 1;
    return (
      p[k] * (1 - max(u, v)) +
      p[k + 3] * max(0, u - v) +
      p[k + 3 * (N + 1)] * max(0, v - u) +
      p[k + 3 * (N + 2)] * min(u, v)
    );
  };
  let data = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < data.length; i += 4) {
    let b = 167 + rand() * 88;
    data.set([b, b, b, 255], i);
  }
  let map = new T.DataTexture(data, 256, 256);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipMapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  let g = geometry(p, c, ix);
  g.setAttribute(
    'uv',
    new T.Float32BufferAttribute(
      p.filter((_, i) => i % 3 != 1).map((x) => x * 0.43),
      2,
    ),
  );
  mesh(g, mat('white', { vertexColors: true, map })).castShadow = false;
}
terrain();
// Low, eroded escarpments around the horizon
for (let j = 0; j < 3; j++) {
  let p = [],
    c = [],
    ix = [],
    r = 31 + 10 * j;
  for (let i = 0; i <= 420; i++) {
    let a = (tau * i) / 420,
      x = r * cos(a),
      z = r * sin(a),
      h = 1.45 + j * 1.5 + pow(noise(x * 0.072, z * 0.072), 1.5) * 4 + noise(x * 0.32, z * 0.32) * 0.58;
    for (let b = 0; b < 4; b++) {
      let f = [0.72, 0.9, 0.97, 1][b],
        k = p.length / 3;
      p.push(x * f, [-1, h * 0.57, h * 0.94, h][b], z * f);
      c.push(
        ...C([0x605358, 0x584568, 0x535579][j])
          .multiplyScalar(0.7 + 0.25 * rand())
          .toArray(),
      );
      if (i * b) ix.push(k - 5, k - 4, k, k - 5, k, k - 1);
    }
  }
  let o = mesh(geometry(p, c, ix), new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }));
  o.castShadow = false;
}
// Batch the stones, acacias and grass for the whole landscape.
let positions = [],
  colors = [];
function tri(a, b, c, col, bottom = col) {
  positions.push(...a.toArray(), ...b.toArray(), ...c.toArray());
  colors.push(...bottom.toArray(), ...bottom.toArray(), ...col.toArray());
}
const ico = [0, 1, 2].map((i) => new T.IcosahedronGeometry(1, i).attributes.position);
function lump(center, w, h, d, col, detail = 0, rough = 0.2) {
  let geo = ico[detail],
    a = [];
  for (let i = 0; i < geo.count; i++) {
    let v = V().fromBufferAttribute(geo, i);
    v.multiplyScalar(1 + rough * (noise(v.x * 4 + center.x, v.z * 4 + v.y * 3) - 0.5));
    v.multiply(V(w, h, d)).add(center);
    a.push(v);
    if (a.length === 3) {
      tri(...a, col.clone().multiplyScalar(0.83 + 0.27 * rand()));
      a = [];
    }
  }
}
function batch(shadow = true) {
  let o = mesh(
    geometry(positions, colors),
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  o.castShadow = shadow;
  positions = [];
  colors = [];
  return o;
}
function limb(a, b, w, r) {
  let axis = b.clone().sub(a).normalize(),
    u = V(0, 0, 1).cross(axis).normalize(),
    v = axis.clone().cross(u),
    pt = (i, s, p) =>
      p
        .clone()
        .addScaledVector(u, s * cos(i))
        .addScaledVector(v, s * sin(i));
  for (let i = 0; i < 6; i++) {
    let t = (i * PI) / 3,
      k = t + PI / 3,
      col = C(0x493123);
    tri(pt(t, w, a), pt(k, w, a), pt(k, r, b), col);
    tri(pt(t, w, a), pt(k, r, b), pt(t, r, b), col);
  }
}
const leaves = document.createElement('canvas');
leaves.width = 256;
leaves.height = 128;
let ctx = leaves.getContext('2d');
for (let i = 0; i < 360; i++) {
  let a = rand() * tau,
    r = sqrt(rand()),
    x = 126 + cos(a) * 105 * r,
    y = 64 + sin(a) * 43 * r;
  for (let j = 0; j < 44; j++) {
    let v = 50 + rand() * 120 + (120 - y) * 0.81;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.ellipse(
      x + rand() * 34 - 17,
      y + rand() * 23 - 11,
      0.28 + rand() * 1.4,
      0.32 + rand() * 0.48,
      rand() * PI,
      0,
      tau,
    );
    ctx.fill();
  }
}
let leafMap = new T.CanvasTexture(leaves),
  lp = [],
  lc = [],
  lu = [],
  li = [];
function canopy(p, s) {
  let a = rand() * PI,
    w = s * (0.69 + rand() * 0.57),
    h = s * (0.45 + rand() * 0.29),
    col = C(0x313d14).lerp(C(0x989831), rand() * 0.69);
  for (let j = 0; j < 3; j++) {
    let k = lp.length / 3;
    a += PI / 3;
    for (let [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      lp.push(
        p.x + u * w * cos(a) + v * h * sin(a) * 0.55,
        p.y + v * h,
        p.z + u * w * sin(a) - v * h * cos(a) * 0.55,
      );
      lu.push((u + 1) / 2, (v + 1) / 2);
      lc.push(
        ...col
          .clone()
          .multiplyScalar(v > 0 ? 1.56 : 0.49)
          .toArray(),
      );
    }
    li.push(k, k + 1, k + 2, k + 2, k + 3, k);
  }
}
function acacia(x, z, s) {
  let root = V(x, ground(x, z) - 0.28, z),
    fork = root.clone().add(V(0.18 * s, s * 1.65, 0));
  limb(root, fork, s * 0.216, s * 0.125);
  for (let i = 0; i < 8; i++) {
    let a = i * 2.4,
      l = (i / 8 + 0.42) * s * 1.84,
      b = fork.clone().add(V(l * cos(a), s * (2.32 - i * 0.124 + rand() * 0.45), l * sin(a))),
      k = fork
        .clone()
        .lerp(b, 0.56)
        .add(V(0, -0.4 * s, 0));
    limb(fork, k, s * 0.095, s * 0.058);
    limb(k, b, s * 0.06, s * 0.02);
    for (let j = 0; j < 5; j++) {
      let end = b.clone().add(V(s * (rand() - 0.5) * 1.9, rand() * 0.42 * s, s * (rand() - 0.5) * 1.9));
      limb(k, end, s * 0.028, s * 0.01);
      canopy(end, s);
    }
  }
}
for (let args of [
  [-10, -6, 1.16],
  [7, -9, 1.3],
  [12, 3, 1.45],
  [-12, 6, 1.1],
  [-1, 13, 1.4],
  [-1, -17, 0.61],
])
  acacia(...args);
for (let i = 0; i < 22; i++) {
  let a = i * 2.4,
    r = 17 + rand() * 10;
  acacia(r * cos(a), r * sin(a), 0.38 + rand() * 0.77);
}
const branches = batch(),
  treeCutoff = { value: 5 };
let leafGeo = geometry(lp, lc, li);
leafGeo.setAttribute('uv', new T.Float32BufferAttribute(lu, 2));
let crowns = mesh(
  leafGeo,
  new T.MeshLambertMaterial({ map: leafMap, vertexColors: true, side: T.DoubleSide, alphaTest: 0.32 }),
);
// Cull foreground branches as the orbit passes through a tree.
for (let o of [branches, crowns])
  o.material.onBeforeCompile = (s) => {
    s.uniforms.treeCutoff = treeCutoff;
    s.fragmentShader =
      'uniform float treeCutoff;\n' +
      s.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif(vViewPosition.z<treeCutoff) discard;',
      );
  };
for (let i = 0; i < 2500; i++) {
  let x = rand() * 23 - 11,
    z = rand() * 18 - 9,
    d = shore(x, z);
  if (d < -0.07) continue;
  let s = 0.012 + rand() ** 5 * (Math.hypot(x + 1, z + 1) > 5.8 ? 0.38 : 0.054);
  lump(
    V(x, ground(x, z), z),
    s,
    s * (0.38 + rand() * 0.54),
    s * 0.83,
    C(0x584436).lerp(C(0xb39773), rand()),
    s > 0.15 ? 1 : 0,
    0.45,
  );
}
batch();
for (let i = 0; i < 36000; i++) {
  let x = rand() * 45 - 22,
    z = rand() * 39 - 20,
    d = shore(x, z),
    r = Math.hypot(x + 1, z + 1);
  if (d < 0.035 || rand() > noise(x * 0.6, z * 0.6) * 1.55 || (r < 5.45 && rand() < 0.88)) continue;
  let h = (0.14 + 0.39 * rand()) * (r < 5.45 ? 0.34 : 1),
    col = C(0x9b852f).lerp(C(0xffda83), rand()),
    base = C(0x725224);
  if (d < 0.17) {
    h *= 1.5;
    col = C(0x8c9738);
  }
  for (let j = 0; j < 8; j++) {
    let a = rand() * tau,
      w = 0.012 + rand() * 0.021,
      l = rand() * h * 0.88,
      b = V(x + cos(a) * 0.065, ground(x, z) - 0.055, z + sin(a) * 0.065);
    tri(
      b,
      b.clone().add(V(w, 0, w * sin(a * 4))),
      b.clone().add(V(cos(a) * l, h * (0.51 + rand() * 0.7), sin(a) * l)),
      col,
      base,
    );
  }
}
batch(false);
// Fan-shaped sedges and water-darkened stones on the outer bank.
for (let i = 0; i < 140; i++) {
  let a = rand() * tau,
    r = 1 + rand() * 0.13,
    x = 4.36 + 3.52 * cos(a) * r,
    z = 2.25 + 3.84 * sin(a) * r,
    y = surface(x, z);
  if (y < -0.04 || (x < 3.52 && z < 2.42)) continue;
  if (rand() < 0.51) {
    let w = 0.065 + rand() * 0.25;
    lump(V(x, y, z), w, w * 0.58, w * 0.8, C(0x4b3e32).lerp(C(0xb39779), rand()), 1, 0.34);
    continue;
  }
  for (let j = 0; j < 29; j++) {
    let angle = j * 2.4,
      dir = V(cos(angle), 0, sin(angle)),
      h = 0.16 + rand() * 0.48,
      lean = 0.08 + rand() * 0.32,
      origin = V(x, y - 0.044, z).addScaledVector(dir, rand() * 0.058),
      edge = V(-dir.z, 0, dir.x).multiplyScalar(0.009 + rand() * 0.01),
      b = origin
        .clone()
        .add(V(0, h * 0.73, 0))
        .addScaledVector(dir, lean * 0.28),
      end = origin
        .clone()
        .addScaledVector(dir, lean)
        .add(V(0, h, 0)),
      green = C(0x60611b).lerp(C(0xc2b13c), rand());
    tri(origin.clone().sub(edge), origin.clone().add(edge), b.clone().sub(edge), green, C(0x493716));
    tri(b.clone().sub(edge), b.clone().add(edge), origin.clone().add(edge), C(0x493716), green);
    tri(b.clone().sub(edge), b.clone().add(edge), end, C(0xf8cf67), green);
  }
}
batch();
