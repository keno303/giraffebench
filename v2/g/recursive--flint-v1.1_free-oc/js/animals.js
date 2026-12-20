// ---------- giraffe construction (all geometry generated in code) ----------

function P_box(w, h, d, x, y, z) { return { k: 'box', w: w, h: h, d: d, x: x, y: y, z: z }; }
function P_sphere(r, x, y, z) { return { k: 'sphere', r: r, x: x, y: y, z: z }; }

var GAIT_SPEED = 1.6;      // phase advance per second (leg stride cycle = 1/GAIT_SPEED s)
var LEG_A1 = 0.52;        // max forward angle of the upper leg segment
var LEG_A2 = 0.42;        // max backward angle of the lower leg segment

// angle of a leg segment for phase p in [0,1):
// the leg is planted (vertical) for p<0.5, then swings for p>=0.5
function legAngle(p, A) {
  if (p < 0.5) return 0;
  var u = (p - 0.5) * 2;
  return -A * Math.sin(Math.PI * u);
}
function dirFromAngle(a) {
  return v3(Math.sin(a), -Math.cos(a), 0.25 * Math.sin(a));
}
function legPointsFor(leg, p) {
  var H = leg.hip;
  var t1 = dirFromAngle(legAngle(p, LEG_A1));
  var t2 = dirFromAngle(legAngle(p, LEG_A2));
  var K = new THREE.Vector3().copy(H).addScaledVector(t1, leg.L1);
  var P = new THREE.Vector3().copy(K).addScaledVector(t2, leg.L2);
  return [H.clone(), K, P];
}

function buildGiraffe(cfg) {
  var root = new THREE.Object3D();
  var mat = cfg.mat;

  function addParts(list, target) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var mesh;
      if (p.k === 'box') mesh = new THREE.Mesh(geoBox(p.w, p.h, p.d), mat);
      else mesh = new THREE.Mesh(geoSphere(p.r, 20, 14), mat);
      mesh.position.set(p.x, p.y, p.z);
      target.add(mesh);
      out.push(mesh);
    }
    return out;
  }

  addParts(cfg.parts, root);

  // neck (articulated chain of joints)
  var neckChain = createChain(cfg.neck, cfg.neckRadii, mat, cfg.jointMat, cfg.jointRadius);
  root.add(neckChain.root);

  // legs
  var legs = [];
  for (var i = 0; i < cfg.legs.length; i++) {
    var l = cfg.legs[i];
    var chain = createChain([l.hip, l.hip, l.hip], [l.r1, l.r2], mat, cfg.jointMat, cfg.jointRadius);
    chain.setPoints([l.hip, l.hip, l.hip]);
    chain.update();
    root.add(chain.root);
    var leg = { chain: chain, hip: l.hip, L1: l.L1, L2: l.L2, r1: l.r1, r2: l.r2, off: l.off };
    legs.push(leg);
  }

  // head (group; its position/rotation are driven by the pose)
  var headG = new THREE.Object3D();
  root.add(headG);
  addParts(cfg.headParts, headG);

  return { root: root, neckChain: neckChain, legs: legs, headG: headG, cfg: cfg };
}

// ---------- adult (mother) ----------
var MOTHER_CFG = {
  mat: null, // set later
  hipY: 1.0,
  A1: LEG_A1, A2: LEG_A2,
  legs: [
    { hip: v3(0.05, 1.00, 0), L1: 0.60, L2: 0.40, r1: 0.105, r2: 0.080, off: 0.00 },
    { hip: v3(0.16, 1.00, 0), L1: 0.60, L2: 0.40, r1: 0.105, r2: 0.080, off: 0.50 },
    { hip: v3(-0.20, 1.00, 0), L1: 0.62, L2: 0.38, r1: 0.115, r2: 0.085, off: 0.00 },
    { hip: v3(-0.09, 1.00, 0), L1: 0.62, L2: 0.38, r1: 0.115, r2: 0.085, off: 0.50 }
  ],
  neck: [v3(0.45, 1.30, 0), v3(0.44, 1.55, 0), v3(0.37, 1.74, 0), v3(0.26, 1.86, 0)],
  neckRadii: [0.100, 0.090, 0.080],
  headPos: v3(0.26, 1.86, 0),
  parts: [
    P_box(0.55, 0.50, 0.42, 0.08, 1.18, 0),
    P_box(0.38, 0.44, 0.36, 0.30, 1.20, 0),
    P_box(0.50, 0.45, 0.40, -0.20, 1.15, 0),
    P_box(0.28, 0.32, 0.28, -0.46, 1.15, 0),
    P_box(0.22, 0.20, 0.20, 0.44, 1.32, 0),
    P_box(0.20, 0.26, 0.18, -0.54, 1.12, 0)
  ],
  headParts: [
    P_sphere(0.17, 0.06, -0.02, 0),
    P_sphere(0.12, 0.00, 0.10, 0),
    P_box(0.20, 0.12, 0.20, 0.50, -0.12, 0),
    P_sphere(0.07, -0.12, 0.10, 0.10),
    P_sphere(0.07, -0.12, 0.10, -0.10),
    P_sphere(0.045, 0.22, 0.00, 0.15),
    P_sphere(0.045, 0.22, 0.00, -0.15),
    P_sphere(0.05, 0.02, 0.18, 0.12),
    P_sphere(0.05, 0.02, 0.18, -0.12)
  ]
};

// ---------- calf (juvenile: own proportions, not a scaled copy) ----------
var CALF_CFG = {
  mat: null,
  hipY: 0.78,
  A1: LEG_A1, A2: LEG_A2,
  legs: [
    { hip: v3(0.04, 0.78, 0), L1: 0.45, L2: 0.33, r1: 0.070, r2: 0.060, off: 0.00 },
    { hip: v3(0.13, 0.78, 0), L1: 0.45, L2: 0.33, r1: 0.070, r2: 0.060, off: 0.50 },
    { hip: v3(-0.16, 0.78, 0), L1: 0.47, L2: 0.31, r1: 0.080, r2: 0.065, off: 0.00 },
    { hip: v3(-0.07, 0.78, 0), L1: 0.47, L2: 0.31, r1: 0.080, r2: 0.065, off: 0.50 }
  ],
  neck: [v3(0.40, 1.02, 0), v3(0.39, 1.20, 0), v3(0.33, 1.34, 0), v3(0.22, 1.42, 0)],
  neckRadii: [0.070, 0.065, 0.060],
  headPos: v3(0.22, 1.42, 0),
  parts: [
    P_box(0.42, 0.40, 0.34, 0.06, 1.02, 0),
    P_box(0.30, 0.36, 0.30, 0.22, 1.04, 0),
    P_box(0.40, 0.38, 0.32, -0.14, 0.98, 0),
    P_box(0.24, 0.28, 0.24, -0.36, 0.98, 0),
    P_box(0.18, 0.16, 0.16, 0.38, 1.14, 0),
    P_box(0.16, 0.22, 0.14, -0.48, 1.00, 0)
  ],
  headParts: [
    P_sphere(0.12, 0.05, -0.02, 0),
    P_sphere(0.09, 0.00, 0.07, 0),
    P_box(0.14, 0.10, 0.14, 0.40, -0.09, 0),
    P_sphere(0.055, -0.09, 0.07, 0.08),
    P_sphere(0.055, -0.09, 0.07, -0.08),
    P_sphere(0.035, 0.16, 0.00, 0.11),
    P_sphere(0.035, 0.16, 0.00, -0.11),
    P_sphere(0.04, 0.01, 0.13, 0.08),
    P_sphere(0.04, 0.01, 0.13, -0.08)
  ]
};
