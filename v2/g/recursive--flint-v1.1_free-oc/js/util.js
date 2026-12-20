// ---------- deterministic RNG ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- math helpers ----------
function mod(a, m) { return a - m * Math.floor(a / m); }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
function v3(x, y, z) { return new THREE.Vector3(x, y, z); }

// ---------- vector / quaternion helpers ----------
var UPV = new THREE.Vector3(0, 1, 0);
function quatFromDir(dir) {
  if (!dir || dir.lengthSq() < 1e-12) return new THREE.Quaternion();
  dir.normalize();
  return new THREE.Quaternion().setFromUnitVectors(UPV, dir);
}
function setTextureColorSpace(tex) {
  if (!tex) return;
  if (tex.colorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
  else if (tex.encoding !== undefined) tex.encoding = THREE.sRGBEncoding;
}
function setRendererColorSpace(r) {
  if (!r) return;
  if (r.outputColorSpace !== undefined) r.outputColorSpace = THREE.SRGBColorSpace;
  else if (r.outputEncoding !== undefined) r.outputEncoding = THREE.sRGBEncoding;
}

// ---------- geometry factories ----------
function geoBox(w, h, d) { return new THREE.BoxGeometry(w, h, d); }
function geoSphere(r, seg, ring) { return new THREE.SphereGeometry(r, seg || 20, ring || 14); }
function geoCylinder(r, h, seg) {
  var g = new THREE.CylinderGeometry(r, r, h, seg || 10);
  g.translate(0, h / 2, 0);
  return g;
}

// ---------- chain (articulated joint chain) ----------
// points: array of Vector3-like {x,y,z}; there are n-1 segments between consecutive points.
// segRadii: radius for each segment. Joint spheres are placed at each point.
function createChain(initialPoints, segRadii, matSeg, matJoint, jointRadius) {
  var n = initialPoints.length;
  var points = [];
  for (var i = 0; i < n; i++) points.push(v3(initialPoints[i].x, initialPoints[i].y, initialPoints[i].z));
  var root = new THREE.Object3D();
  var segNodes = [];
  var jointMeshes = [];
  for (var i = 0; i < n; i++) {
    var jm = new THREE.Mesh(geoSphere(jointRadius, 10, 8), matJoint);
    root.add(jm);
    jointMeshes.push(jm);
  }
  for (var i = 0; i < n - 1; i++) {
    var node = new THREE.Object3D();
    var mesh = new THREE.Mesh(geoCylinder(segRadii[i], 1, 8), matSeg);
    node.add(mesh);
    node.position.copy(points[i]);
    root.add(node);
    segNodes.push(node);
  }
  function update() {
    for (var i = 0; i < n; i++) jointMeshes[i].position.set(points[i].x, points[i].y, points[i].z);
    for (var i = 0; i < n - 1; i++) {
      var a = points[i];
      var b = points[i + 1];
      var d = new THREE.Vector3().subVectors(b, a);
      var len = d.length();
      if (len > 1e-6) {
        d.divideScalar(len);
        var node = segNodes[i];
        node.position.copy(a);
        node.quaternion.setFromUnitVectors(UPV, d);
        var g = geoCylinder(segRadii[i], len, 8);
        var mesh = node.children[0];
        mesh.geometry.dispose();
        mesh.geometry = g;
      }
    }
  }
  function setPoints(pts) {
    for (var i = 0; i < pts.length; i++) points[i].set(pts[i].x, pts[i].y, pts[i].z);
  }
  return { root: root, update: update, setPoints: setPoints, points: points };
}
