// Giraffe skeleton, animal builders and the scene timeline (all code-generated).
(function () {
'use strict';

var T = 20;
var clock = new THREE.Clock();
function now() { return clock.getElapsedTime() % T; }

var ENV = { waterTop: 0.3 };
var DIP_TARGET = 0.3; // local height of the head while drinking (just above the water)

// ---------------- utils ----------------
function v3(x, y, z) { return new THREE.Vector3(x, y, z); }
function smoothstep(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
function lerp(a, b, t) { return a + (b - a) * t; }

// ---------------- timeline ----------------
var PATH = [
  { t: 0.0, p: v3(-7.0, -4.0) },
  { t: 4.0, p: v3(8.0, 0.0, 10.0) },
  { t: 8.0, p: v3(8.0, 0.0, 10.0) },
  { t: 13.0, p: v3(-7.0, -4.0) },
  { t: 16.0, p: v3(-7.0, -4.0) }
];

function pathPos(t) {
  for (var i = 0; i < PATH.length - 1; i++) {
    if (t >= PATH[i].t && t <= PATH[i + 1].t) {
      var u = (t - PATH[i].t) / (PATH[i + 1].t - PATH[i].t);
      var e = smoothstep(u);
      return v3(PATH[i].p.x + (PATH[i + 1].p.x - PATH[i].p.x) * e,
                0,
                PATH[i].p.z + (PATH[i + 1].p.z - PATH[i].p.z) * e);
    }
  }
  return PATH[PATH.length - 1].p.clone();
}

function walkEnv(t) {
  return (t > 0.5 && t < 8.0) || (t > 9.0 && t < 12.5);
}

function neckDip(t) {
  var d = 0;
  if (t > 4.2 && t < 7.0) d = smoothstep((t - 4.2) / 1.4);
  if (t > 7.4 && t < 9.0) d = 1 - smoothstep((t - 7.4) / 1.6);
  return d;
}

function gaitPhase(t) {
  var p = (t * 0.9) % (Math.PI * 2);
  if (PARAMS.current === PARAMS.calf && t > 1.2 && t < 2.8) p += Math.PI; // calf stumble: legs go out of sync
  return p;
}

function legFootPos(t, sx, sz, idx, P) {
  if (!P) P = PARAMS.current;
  var env = walkEnv(t) ? 1 : 0;
  var phase = gaitPhase(t);
  var fx = sx * P.legX + env * 0.26 * Math.sin(phase + idx * 1.7);
  var fz = sz * P.legZ + env * 0.22 * Math.cos(phase + idx * 1.7);
  return v3(fx, 0, fz);
}

// ---------------- parameters (adult vs calf proportions) ----------------
var PARAMS = {
  adult: {
    hipY: 0.95, chestY: 1.35, withersY: 1.78,
    neck: [{ x: 0.06, y: 2.02, z: 0.00 }, { x: -0.04, y: 2.28, z: -0.10 }, { x: 0.02, y: 2.52, z: -0.18 }],
    head: { y: 2.66, z: -0.24 },
    legX: 1.15, legZ: 0.85,
    r: { hipChest: 0.22, chestWithers: 0.25, neck: 0.12, legUpper: 0.10, legLower: 0.075, hoof: 0.15, bodyS: 0.55, headS: 0.24, muzzle: 0.22 }
  },
  calf: {
    hipY: 0.62, chestY: 0.95, withersY: 1.32,
    neck: [{ x: 0.04, y: 1.06, z: 0.00 }, { x: -0.02, y: 1.30, z: -0.08 }],
    head: { y: 1.56, z: -0.14 },
    legX: 0.92, legZ: 0.60,
    r: { hipChest: 0.17, chestWithers: 0.19, neck: 0.08, legUpper: 0.075, legLower: 0.055, hoof: 0.11, bodyS: 0.40, headS: 0.17, muzzle: 0.15 }
  }
};
PARAMS.current = PARAMS.adult;

// ---------------- keyframe evaluation (rotations) ----------------
var HEAD_ROT = [
  { t: 0.0, v: [0, 0, 0] },
  { t: 4.2, v: [0, 0, 0] },
  { t: 5.0, v: [-1.15, 0.1, 0] },
  { t: 6.8, v: [-1.15, 0.1, 0] },
  { t: 7.6, v: [-0.25, 0, 0] },
  { t: 8.6, v: [0.6, 0.1, 0] },
  { t: 9.6, v: [0.6, 0.1, 0] },
  { t: 10.6, v: [0, 0, 0] }
];

function evalChannel(keys, t) {
  if (t <= keys[0].t) return keys[0].v.slice();
  for (var i = 0; i < keys.length - 1; i++) {
    if (t >= keys[i].t && t <= keys[i + 1].t) {
      var u = (t - keys[i].t) / (keys[i + 1].t - keys[i].t);
      var e = smoothstep(u);
      var out = [];
      for (var j = 0; j < keys[i].v.length; j++) {
        out.push(keys[i].v[j] + (keys[i + 1].v[j] - keys[i].v[j]) * e);
      }
      return out;
    }
  }
  return keys[keys.length - 1].v.slice();
}

function eulerFromArray(a) {
  return new THREE.Euler(a[0], a[1], a[2], 'XYZ');
}

// ---------------- skeleton spec ----------------

function quatFromDir(dir) {
  var up = v3(0, 1, 0);
  return new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
}

function buildSpec(kind) {
  var P = PARAMS[kind];
  PARAMS.current = P;
  var J = {};
  function add(name, posFn) { J[name] = { name: name, pos: posFn }; }

  // body joints
  add('hip', function () { return v3(0, P.hipY, 0); });
  add('chest', function () { return v3(0, P.chestY, 0); });
  add('withers', function () { return v3(0, P.withersY, 0); });

  // neck joints (they dip towards the water while drinking)
  P.neck.forEach(function (n, i) {
    (function (n, i) {
      add('n' + (i + 1), function (t) {
        var d = neckDip(t);
        return v3(n.x, lerp(n.y, DIP_TARGET, d), n.z);
      });
    })(n, i);
  });
  add('head', function (t) {
    var d = neckDip(t);
    return v3(0, lerp(P.head.y, DIP_TARGET, d), P.head.z);
  });

  // leg joints
  var legDefs = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  legDefs.forEach(function (s, idx) {
    (function (s, idx) {
      var sx = s[0], sz = s[1];
      var hipName = 'leg' + idx + 'hip';
      var footName = 'leg' + idx + 'foot';
      var kneeName = 'leg' + idx + 'knee';
      add(hipName, function () { return v3(sx * P.legX, P.hipY, sz * P.legZ); });
      add(footName, function (t) { return legFootPos(t, sx, sz, idx, P); });
      add(kneeName, function (t) {
        var hip = J[hipName].pos(t);
        var foot = J[footName].pos(t);
        var d = v3().subVectors(foot, hip);
        var len = Math.sqrt(d.lengthSq()) || 1;
        var k = v3().addVectors(hip, d.clone().multiplyScalar(0.6));
        k.x += (-d.z / len) * 0.16;
        k.z += (d.x / len) * 0.16;
        return k;
      });
    })(s, idx);
  });

  // chains: each chain is a list of joint names; radii per link
  var chains = [
    { names: ['hip', 'chest', 'withers'], radii: [P.r.hipChest, P.r.chestWithers] },
    { names: ['withers'].concat(P.neck.map(function (n, i) { return 'n' + (i + 1); }), ['head']), radii: [P.r.neck].concat(new Array(P.neck.length).fill(P.r.neck)) }
  ];
  legDefs.forEach(function (s, idx) {
    chains.push({ names: ['leg' + idx + 'hip', 'leg' + idx + 'knee', 'leg' + idx + 'foot'], radii: [P.r.legUpper, P.r.legLower] });
  });

  return { J: J, chains: chains };
}

// ---------------- joint transforms ----------------
function jointTransforms(spec, t) {
  var pos = {}, quat = {};
  for (var n in spec.J) pos[n] = spec.J[n].pos(t);
  // automatic orientation: every joint (except the last of its chain)
  // has its local +Y pointing towards the next joint in the chain
  spec.chains.forEach(function (ch) {
    for (var i = 0; i < ch.names.length - 1; i++) {
      var a = pos[ch.names[i]];
      var b = pos[ch.names[i + 1]];
      quat[ch.names[i]] = quatFromDir(v3().subVectors(b, a));
    }
  });
  for (var n in spec.J) if (!quat[n]) quat[n] = new THREE.Quaternion();
  // head orientation is driven by keyframes (standing / drinking / lifting)
  var headEuler = eulerFromArray(evalChannel(HEAD_ROT, t));
  quat['head'] = new THREE.Quaternion().setFromEuler(headEuler);
  return { pos: pos, quat: quat };
}

// ---------------- animal builder ----------------
function buildAnimal(kind) {
  var spec = buildSpec(kind);
  var P = PARAMS[kind];
  var A = {};
  A.kind = kind;
  A.spec = spec;
  A.root = new THREE.Group();
  A.jointGroups = {};
  A.parts = [];

  // materials (each animal gets its own coat pattern)
  var coatTex = window.__makeCoatTexture({
    base: kind === 'adult' ? [0.58, 0.36, 0.15] : [0.72, 0.58, 0.42],
    dark: kind === 'adult' ? [0.28, 0.16, 0.07] : [0.45, 0.32, 0.22],
    light: [0.78, 0.62, 0.47],
    big: kind === 'adult' ? 24 : 16,
    spots: kind === 'adult' ? 80 : 50,
    speckle: 300,
    seed: kind === 'adult' ? 5 : 9
  });
  var mat = new THREE.MeshStandardMaterial({ map: coatTex, roughness: 0.8, metalness: 0.02 });
  var matEye = new THREE.MeshBasicMaterial({ color: 0x101010 });
  var matDark = new THREE.MeshStandardMaterial({ color: 0x241a10, roughness: 0.9 });
  var matHoof = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.6 });

  // joint groups
  for (var n in spec.J) {
    var g = new THREE.Group();
    g.name = n;
    A.root.add(g);
    A.jointGroups[n] = g;
  }

  // tubes for the chain links
  spec.chains.forEach(function (ch) {
    for (var i = 0; i < ch.names.length - 1; i++) {
      var mesh = new THREE.Mesh(new THREE.CylinderGeometry(ch.radii[i], ch.radii[i], 1, 8), mat);
      mesh.geometry.translate(0, 0.5, 0);
      A.parts.push({ type: 'tube', mesh: mesh, from: ch.names[i], to: ch.names[i + 1] });
    }
  });

  // body spheres at chest and withers
  function addAtSphere(joint, size) {
    var mesh = new THREE.Mesh(new THREE.SphereGeometry(1), mat);
    mesh.scale.set(size, size, size);
    A.parts.push({ type: 'at', mesh: mesh, joint: joint });
  }
  addAtSphere('chest', P.r.bodyS);
  addAtSphere('withers', P.r.bodyS * 0.9);

  // helper for parts placed relative to a joint
  function addRel(mesh, joint, offset, quat) {
    A.parts.push({ type: 'rel', mesh: mesh, joint: joint, offset: offset, quat: quat || new THREE.Quaternion() });
  }

  // head: core, muzzle, eyes, ossicones
  var headCore = new THREE.Mesh(new THREE.SphereGeometry(1), mat);
  headCore.scale.set(P.r.headS, P.r.headS * 1.15, P.r.headS);
  addRel(headCore, 'head', v3(0, 0, 0), new THREE.Quaternion());

  var muzzle = new THREE.Mesh(new THREE.BoxGeometry(P.r.muzzle, P.r.muzzle * 0.5, P.r.muzzle * 1.6), mat);
  var muzzleQuat = quatFromDir(v3(1, 0, 0));
  addRel(muzzle, 'head', v3(P.r.muzzle * 0.85, -P.r.muzzle * 0.45, 0), muzzleQuat);

  [[-0.20, 0.02, -0.12], [0.20, 0.02, -0.12]].forEach(function (off) {
    var e = new THREE.Mesh(new THREE.SphereGeometry(0.06), matEye);
    addRel(e, 'head', v3(off[0], off[1], off[2]), new THREE.Quaternion());
  });

  // ossicones (two small cones on top of the head)
  [[0, 0.30, -0.12], [0, 0.30, 0.12]].forEach(function (off) {
    var o = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 6), matDark);
    addRel(o, 'head', v3(off[0], off[1], off[2]), new THREE.Quaternion());
  });

  // hooves at the leg feet
  var legDefs = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  legDefs.forEach(function (s, idx) {
    (function (s, idx) {
      var footName = 'leg' + idx + 'foot';
      var h = P.r.hoof;
      var hoof = new THREE.Mesh(new THREE.BoxGeometry(h * 0.9, h * 0.7, h * 1.5), matHoof);
      addRel(hoof, footName, v3(0, 0, 0), new THREE.Quaternion());
    })(s, idx);
  });

  // all part meshes are positioned in the animal root's local frame
  for (var i = 0; i < A.parts.length; i++) {
    A.parts[i].mesh.parent = A.root;
  }

  // update
  A.update = function (t) {
    var tr = jointTransforms(spec, t);
    var pos = tr.pos;
    var quat = tr.quat;
    for (var n in pos) {
      A.jointGroups[n].position.copy(pos[n]);
      A.jointGroups[n].quaternion.copy(quat[n]);
    }
    for (var i = 0; i < A.parts.length; i++) {
      var p = A.parts[i];
      if (p.type === 'tube') {
        var a = pos[p.from];
        var b = pos[p.to];
        p.mesh.position.copy(v3().addVectors(a, b).multiplyScalar(0.5));
        p.mesh.scale.set(1, b.distanceTo(a), 1);
        p.mesh.quaternion.copy(quatFromDir(v3().subVectors(b, a)));
      } else if (p.type === 'at') {
        p.mesh.position.copy(pos[p.joint]);
        p.mesh.quaternion.copy(quat[p.joint]);
      } else if (p.type === 'rel') {
        var o = p.offset.clone().applyQuaternion(quat[p.joint]);
        p.mesh.position.copy(pos[p.joint]).add(o);
        p.mesh.quaternion.copy(p.quat);
      }
    }
  };
  return A;
}

// ---------------- placement ----------------
function calfPitch(t) {
  if (t <= 1.2 || t >= 2.6) return 0;
  if (t < 1.5) return -0.55 * smoothstep((t - 1.2) / 0.3);
  if (t > 2.2) return -0.55 * smoothstep((2.6 - t) / 0.4);
  return -0.55;
}

function groundYAt(x, z) {
  if (typeof window.__terrainHeight === 'function') {
    var h = window.__terrainHeight(x, z);
    if (isFinite(h)) return h;
  }
  return 0;
}

function placeAnimal(A, t) {
  var p = pathPos(t);
  var x = p.x;
  var z = p.z;
  var y = groundYAt(x, z);
  if (A.kind === 'calf') {
    var off = v3(-0.9, 0, -1.1);
    if (t > 1.2 && t < 2.8) {
      var u = (t - 1.2) / 1.6;
      off = v3(-0.9 - 1.1 * Math.sin(Math.PI * u), 0, -1.1 + 0.7 * Math.cos(Math.PI * u));
    }
    x += off.x; z += off.z;
  }
  A.root.position.set(x, y, z);

  // facing: local +x of the root points along the travel direction
  var b = pathPos(Math.min(t + 0.5, T - 0.001));
  var d = v3(b.x - x, 0, b.z - z);
  if (d.lengthSq() < 1e-6) d.set(1, 0, 0);
  var f = d.clone().normalize();
  var fq = new THREE.Quaternion().setFromUnitVectors(v3(1, 0, 0), f);
  var pitch = (A.kind === 'calf') ? calfPitch(t) : 0;
  if (pitch !== 0) {
    var pq = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, 0, 'XYZ'));
    fq = pq.clone().multiply(fq);
  }
  A.root.quaternion.copy(fq);
}

function buildAnimals() {
  var mother = buildAnimal('adult');
  var calf = buildAnimal('calf');
  return { mother: mother, calf: calf };
}

// ---------------- exposure ----------------
window.Giraffes = {
  now: now,
  setWaterPos: function (x, z) {
    PATH[1].p = v3(x, 0, z);
    PATH[2].p = v3(x, 0, z);
  },
  pathPos: pathPos,
  buildAnimal: buildAnimal,
  buildAnimals: buildAnimals,
  placeAnimal: placeAnimal,
  ENV: ENV,
  T: T
};

})();
