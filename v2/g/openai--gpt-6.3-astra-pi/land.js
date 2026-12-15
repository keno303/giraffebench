const T = THREE,
  V = (...a) => new T.Vector3(...a),
  C = (c) => new T.Color(c),
  { sin, cos, PI, sqrt, abs, min, max, pow, atan2 } = Math,
  TAU = 2 * PI;
let seed = 82314;
function rand() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const between = (a, b) => a + (b - a) * rand(),
  clamp = (x, a = 0, b = 1) => min(b, max(a, x)),
  mix = (a, b, t) => a + (b - a) * t,
  smooth = (a, b, x) => {
    let u = clamp((x - a) / (b - a));
    return u * u * (3 - 2 * u);
  },
  mod = (x, n) => ((x % n) + n) % n;
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }),
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(36, 1, 0.06, 180);
document.body.appendChild(renderer.domElement);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
const mat = (color, opts) => new T.MeshStandardMaterial({ color, roughness: 0.88, ...opts });
function mesh(g, m, parent = scene, shadow = true) {
  let o = new T.Mesh(g, m);
  parent.add(o);
  o.receiveShadow = true;
  o.castShadow = shadow;
  return o;
}
function group(p = scene) {
  let o = new T.Group();
  p.add(o);
  return o;
}
const sun = new T.DirectionalLight(0xffdfad, 2.48);
sun.position.set(7, 10, -4);
scene.add(sun, sun.target);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -11, right: 11, bottom: -11, top: 11, near: 0.1, far: 34 });
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.00025;
sun.shadow.normalBias = 0.014;
scene.add(new T.HemisphereLight(0xfff7ec, 0xf1bb91, 1.67));
scene.fog = new T.FogExp2(0xf9d9ac, 0.019);
const sky = mesh(
  new T.SphereGeometry(140, 48, 28),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 v;
float hash(vec2 p){return fract(43758.54*sin(dot(p,vec2(37.2,73.7))));}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){vec3 d=normalize(v);float h=max(0.,d.y);float l=max(0.,dot(d,normalize(vec3(.7,.32,-.4))));vec3 col=mix(vec3(1.,.737,.45),vec3(.115,.407,.715),1.-exp(-h*7.8));vec2 u=d.xz/(h+.03)*vec2(2.,4.);float c=n(u)*.53+n(2.3*u)*.27+n(5.4*u)*.14+n(12.*u)*.06;col=mix(col,vec3(1.,.93,.82),smoothstep(.52,.83,c)*.68*smoothstep(.02,.2,h));gl_FragColor=vec4(col+vec3(1.,.68,.34)*(pow(l,8.)*.46+pow(l,260.)*.8),1.);
#include <colorspace_fragment>
}`,
  }),
  scene,
  false,
);
function bank(x, z) {
  return (
    Math.hypot(x - 5.28, z - 2.86) -
    4.76 +
    0.095 * sin(2 * z + x) +
    0.065 * sin(3 * x - 2 * z) +
    0.025 * sin(7 * z + 3 * x)
  );
}
function ground(x, z) {
  const b = bank(x, z),
    d = Math.hypot(x, z);
  return (
    0.16 * Math.tanh(b * 1.28) +
    smooth(0, 2, b) *
      (0.057 * sin(1.65 * x + z) * cos(z * 1.33) + 0.037 * cos(2.1 * z - x) + 0.011 * sin(6 * x + 3 * z)) +
    smooth(6, 20, d) *
      smooth(0, 4, b) *
      (0.48 + 0.43 * sin(0.54 * x + 0.18 * z) + 0.34 * cos(0.72 * z) + 0.19 * sin(x - z))
  );
}
function texture(size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  let t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const dirt = texture(1024, (ctx, n) => {
  ctx.fillStyle = "#d9b48a";
  ctx.fillRect(0, 0, n, n);
  for (let i = 0; i < 160000; i++) {
    let x = rand() * n,
      y = rand() * n,
      r = i < 2200 ? between(4, 39) : between(0.3, 2);
    ctx.fillStyle = rand() < 0.5 ? "#634324" : "#ffebc7";
    ctx.globalAlpha = between(0.03, r > 3 ? 0.109 : 0.52);
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.67, rand() * 3, 0, TAU);
    ctx.fill();
  }
});
dirt.repeat.set(17, 17);
const landGeo = new T.PlaneGeometry(86, 86, 256, 256);
landGeo.rotateX(-PI / 2);
let lp = landGeo.attributes.position,
  lc = [];
for (let i = 0; i < lp.count; i++) {
  let x = gridPos((i % 257) - 128),
    z = gridPos(Math.floor(i / 257) - 128),
    b = bank(x, z);
  lp.setXYZ(i, x, ground(x, z), z);
  let m = 0.5 + 0.25 * sin(x * 1.2 + z * 0.6) + 0.15 * sin(z * 3.3 + x) + 0.1 * sin(5 * x - 4 * z),
    col = C(0x7c6252)
      .lerp(C(0xffefd3), smooth(-0.15, 0.84, b))
      .lerp(C(0xa09751), smooth(1, 4, b) * smooth(0.34, 0.9, m) * smooth(2, 6, Math.hypot(x + 1, z + 1)));
  lc.push(col.r, col.g, col.b);
}
landGeo.setAttribute("color", new T.Float32BufferAttribute(lc, 3));
landGeo.computeVertexNormals();
const sand = mat(0xffffff, { map: dirt, vertexColors: true });
sand.onBeforeCompile = (s) => {
  s.fragmentShader = s.fragmentShader.replace(
    "#include <clipping_planes_fragment>",
    "#include <clipping_planes_fragment>\nif(cameraPosition.y<0. && (viewMatrix[1].xyz.x*vViewPosition.x+dot(viewMatrix[1].yz,vViewPosition.yz))>cameraPosition.y+.008)discard;",
  );
};
mesh(landGeo, sand, scene, false);
// Finer tessellation on the track. Sample the actual two triangles for hoof contacts.
function gridPos(i) {
  return i * 0.112 + Math.sign(i) * max(0, abs(i) - 80) ** 2 * 0.0125;
}
function floorY(x, z) {
  const a = 128 + x / 0.112,
    b = 128 + z / 0.112,
    i = Math.floor(a),
    j = Math.floor(b),
    u = a - i,
    v = b - j,
    k = i + 257 * j;
  return u + v < 1
    ? lp.getY(k) * (1 - u - v) + lp.getY(k + 1) * u + lp.getY(k + 257) * v
    : lp.getY(k + 258) * (u + v - 1) + lp.getY(k + 1) * (1 - v) + lp.getY(k + 257) * (1 - u);
}
// Layered escarpments
for (let j = 0; j < 3; j++) {
  let pts = [],
    ids = [],
    cols = [];
  for (let i = 0; i <= 360; i++) {
    let a = (i * TAU) / 360,
      r = 36 + j * 10,
      h =
        0.58 +
        j * 0.87 +
        (0.48 + 0.22 * sin(9 * a + j * 7) + 0.14 * cos(17 * a) + 0.1 * cos(32 * a + j) + 0.04 * rand()) *
          (3.5 + j * 2.48);
    for (let y of [-2, h]) {
      pts.push(r * cos(a), y, r * sin(a));
      let c = C(["#ab8775", "#807389", "#737790"][j]).lerp(C("#f3ce9b"), y < 0 ? 0.65 : 0.12);
      cols.push(c.r, c.g, c.b);
    }
    let k = i * 2;
    if (i) ids.push(k - 2, k - 1, k, k, k - 1, k + 1);
  }
  let g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
  g.setIndex(ids);
  mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }), scene, false);
}
// Batch stones, acacia branches and crowns
function batch(geo, material) {
  let data = [];
  return {
    add(p, s, c, q) {
      data.push([
        new T.Matrix4().compose(
          p,
          q || new T.Quaternion().setFromEuler(new T.Euler(rand() * 0.4, rand() * 6, rand() * 0.4)),
          s,
        ),
        c,
      ]);
    },
    finish(cast = true) {
      const o = new T.InstancedMesh(geo, material || mat(0xffffff, { flatShading: true }), data.length);
      data.forEach(([m, c], i) => {
        o.setMatrixAt(i, m);
        o.setColorAt(i, c);
      });
      o.castShadow = cast;
      o.receiveShadow = true;
      scene.add(o);
    },
  };
}
const leafMap = texture(128, (ctx, n) => {
  for (let i = 0; i < 1100; i++) {
    let x = rand() * n,
      y = rand() * n,
      h = between(110, 255);
    ctx.fillStyle = `rgb(${h},${h},${h})`;
    ctx.beginPath();
    ctx.ellipse(x, y, between(1.3, 5.7), between(1, 3.4), rand() * 3, 0, TAU);
    ctx.fill();
  }
});
const rocks = batch(new T.DodecahedronGeometry(1, 0)),
  leaves = batch(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshLambertMaterial({ color: 0xffffff, map: leafMap, alphaTest: 0.59, side: T.DoubleSide }),
  ),
  wood = batch(new T.CylinderGeometry(0.62, 1, 1, 7));
function trail(x, z) {
  return abs(Math.hypot(max(x, -3.35 - x, 0), z + 1.95) - 2.58) < 1.28;
}
for (let i = 0; i < 3100; i++) {
  let x = between(-11, 13),
    z = between(-11, 12);
  if (i < 1200) {
    let a = rand() * TAU,
      r = between(4.72, 5.45);
    x = 5.28 + cos(a) * r;
    z = 2.86 + sin(a) * r;
  }
  let r = 0.012 + 0.14 * pow(rand(), 6);
  if (trail(x, z) || (x < 2 && x > 0 && abs(z) < 1.7)) r *= 0.19;
  else if (rand() < 0.075) r *= 3;
  rocks.add(V(x, ground(x, z), z), V(r * 1.38, r * 0.7, r), C(0x604840).lerp(C(0xc99763), rand()));
}
function branch(a, b, r) {
  let d = b.clone().sub(a);
  wood.add(
    a.clone().lerp(b, 0.5),
    V(r, d.length() * 1.09, r),
    C(0x49392b),
    new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()),
  );
}
function tree(x, z, h) {
  let a = V(x, ground(x, z) - 0.1, z),
    b = a.clone().add(V(h * between(-0.13, 0.13), h * 0.4, 0));
  branch(a, b, h * 0.054);
  for (let i = 0; i < 9; i++) {
    let t = i * 2.4,
      r = between(0.18, 0.77),
      end = b.clone().add(V(r * cos(t), 0.62 - r * 0.41 + rand() * 0.1, r * sin(t)).multiplyScalar(h)),
      mid = b.clone().lerp(end, 0.53);
    mid.y -= h * (0.02 + 0.13 * abs(sin(t * 2)));
    mid.x += 0.097 * h * cos(t * 6);
    branch(b, mid, 0.029 * h);
    branch(mid, end, 0.018 * h);
    for (let j = 0; j < 9; j++) {
      let k = end.clone().add(V(between(-0.18, 0.18), rand() * 0.12, between(-0.19, 0.19)).multiplyScalar(h));
      branch(end.clone().lerp(mid, 0.47), k, h * 0.006);
      let s = h * between(0.115, 0.25);
      leaves.add(
        k,
        V(s, s * between(0.29, 0.52), s * 0.86),
        C(0x384416)
          .lerp(C(0xc5c952), rand() * 0.86)
          .multiplyScalar(0.75 + (2 * (k.y - end.y)) / h),
        new T.Quaternion().setFromAxisAngle(V(0, 1, 0), rand() * 6),
      );
    }
  }
}
for (let i = 0; i < 26; i++) {
  let a = i * 2.4,
    d = between(18, 36);
  tree(d * cos(a), d * sin(a), between(1.7, 4.6));
}
tree(-15, -10, 4.5);
tree(6, -16, 4.7);
tree(-16, 6, 3.6);
tree(5, 15, 3.9);
wood.finish();
leaves.finish(false);
rocks.finish();
let blades = [],
  colors = [];
function tuft(x, z, h, n) {
  let base = C(0x858135).lerp(C(0xe9ae51), rand()),
    top = base.clone().lerp(C(0xffe6a1), 0.53);
  for (let j = 0; j < n; j++) {
    let a = rand() * TAU,
      w = h * between(0.023, 0.068),
      dx = cos(a),
      dz = sin(a),
      u = x + h * between(-0.47, 0.47),
      v = z + h * between(-0.5, 0.5),
      y = ground(u, v) - 0.018,
      l = h * between(0.48, 1.3);
    blades.push(
      u - w * dz,
      y,
      v + w * dx,
      u + w * dz,
      y,
      v - w * dx,
      u + dx * l * 0.54 + 0.23 * l,
      y + l,
      v + dz * l * 0.59,
    );
    for (let k = 0; k < 2; k++) colors.push(base.r * 0.47, base.g * 0.47, base.b * 0.47);
    colors.push(top.r, top.g, top.b);
  }
}
for (let i = 0; i < 21700; i++) {
  let x = between(-23, 23),
    z = between(-23, 23),
    b = bank(x, z),
    m = sin(x * 1.5 + z) * cos(z * 1.7) + 0.46 * sin(z * 4 + x);
  if (b < 0.46 || trail(x, z) || (x > 0 && x < 2 && abs(z) < 1.9)) continue;
  if (b < 2 && rand() < 0.76) continue;
  if (m < -0.3 && rand() < 0.8) continue;
  tuft(x, z, between(0.085, 0.39) * (1 + m * 0.39), i % 3 ? 6 : 10);
}
let grass = new T.BufferGeometry();
grass.setAttribute("position", new T.Float32BufferAttribute(blades, 3));
grass.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
grass.computeVertexNormals();
mesh(grass, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), scene, false);
blades = colors = null;
