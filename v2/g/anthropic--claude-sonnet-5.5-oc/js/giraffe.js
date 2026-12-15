(function (G) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4;
  const AX = new V3(1, 0, 0), AY = new V3(0, 1, 0), AZ = new V3(0, 0, 1);
  const deg = Math.PI / 180;

  // =====================================================================================
  // Procedural coat (3D Voronoi network of patches, evaluated in rest-pose model space)
  // =====================================================================================
  G.makeCoat = function (c) {
    const uni = {
      uScale: { value: c.scale }, uWarp: { value: c.warp }, uLine: { value: c.line }, uSoft: { value: c.soft },
      uSeed: { value: new V3(c.seed * 1.7, c.seed * 3.1, c.seed * 0.7) }, uJit: { value: c.jitter },
      uColA: { value: G.lin(c.colA[0], c.colA[1], c.colA[2]) }, uColB: { value: G.lin(c.colB[0], c.colB[1], c.colB[2]) },
      uLineCol: { value: G.lin(c.lineCol[0], c.lineCol[1], c.lineCol[2]) }, uPale: { value: G.lin(c.pale[0], c.pale[1], c.pale[2]) },
      uHead: { value: G.lin(c.head[0], c.head[1], c.head[2]) }, uMuzzle: { value: G.lin(c.muzzle[0], c.muzzle[1], c.muzzle[2]) },
      uHoof: { value: G.lin(0.10, 0.08, 0.07) },
      uBaseY: { value: c.baseY }, uFadeLo: { value: c.fadeLo }, uFadeHi: { value: c.fadeHi },
      uFade: { value: 1 }, uHeadLen: { value: c.headLen }
    };
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0, envMapIntensity: 0.7 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = `attribute vec3 aPat; attribute vec3 aNrm; attribute float aPart;
        varying vec3 vPat; varying vec3 vNrm0; varying float vPart;\n` + sh.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>\n vPat = aPat; vNrm0 = aNrm; vPart = aPart;`);
      sh.fragmentShader = `
        uniform float uScale, uWarp, uLine, uSoft, uJit, uBaseY, uFadeLo, uFadeHi, uFade, uHeadLen;
        uniform vec3 uSeed, uColA, uColB, uLineCol, uPale, uHead, uMuzzle, uHoof;
        varying vec3 vPat; varying vec3 vNrm0; varying float vPart;
        vec3 h33(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453123); }
        float h31(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
        float vn(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
          return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x), mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x), f.y),
                     mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x), mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x), f.y), f.z); }
        vec3 voro(vec3 x){
          vec3 p = floor(x), f = fract(x); float d1 = 9., d2 = 9.; vec3 id = vec3(0.);
          for (int k=-1;k<=1;k++) for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
            vec3 b = vec3(float(i),float(j),float(k));
            vec3 r = b - f + (0.5 + (h33(p + b + uSeed) - 0.5) * uJit);
            float d = dot(r,r);
            if (d < d1){ d2 = d1; d1 = d; id = p + b; } else if (d < d2){ d2 = d; }
          }
          return vec3(sqrt(d1), sqrt(d2), h31(id + uSeed));
        }
        vec3 coatColor(){
          if (vPart > 2.5) return uHoof * (0.8 + 0.5*vn(vPat*60.));
          if (vPart > 0.5) {
            // head / ossicones (head-local coordinates, z along the skull)
            float z = vPat.z / uHeadLen;
            vec3 base = uHead * (0.85 + 0.3*vn(vPat*38.));
            float m = smoothstep(0.62, 0.86, z);
            vec3 c = mix(base, uMuzzle * (0.9+0.2*vn(vPat*50.)), m);
            float chin = (1.0 - smoothstep(-0.10, -0.02, vPat.y)) * smoothstep(0.15, 0.4, z);
            c = mix(c, uPale*0.8, chin*0.55);
            if (vPart > 1.5) c = uHead * 0.55;
            return c;
          }
          vec3 p = vPat * uScale;
          p += uWarp * (vec3(vn(p*0.8+3.1), vn(p*0.8+7.7), vn(p*0.8+1.3)) - 0.5);
          vec3 v = voro(p);
          float edge = v.y - v.x;
          float inside = smoothstep(uLine, uLine + uSoft, edge);
          vec3 pcol = mix(uColA, uColB, v.z);
          pcol *= 0.80 + 0.30 * vn(vPat*20.) + 0.22 * smoothstep(0.0, 0.7, edge);
          vec3 lineC = uLineCol * (0.88 + 0.24 * vn(vPat*34.));
          vec3 col = mix(lineC, pcol, inside);
          float hag = vPat.y + uBaseY;
          float fadeL = smoothstep(uFadeLo, uFadeHi, hag);
          vec3 low = mix(uPale, mix(uPale, pcol, 0.5), inside * 0.55) * (0.85 + 0.3*vn(vPat*30.));
          col = mix(low, col, fadeL);
          float bel = 1.0 - smoothstep(-0.75, -0.2, vNrm0.y);
          col = mix(col, uPale * 0.95, bel * 0.9 * smoothstep(1.0, 1.4, hag));
          return col;
        }\n` + sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if (uFade < 0.999) { float dn = vn(vPat*13.0 + 3.0)*0.65 + vn(vPat*41.0)*0.35; float sw = (vPart > 0.5 && vPart < 2.5) ? 0.9 : clamp((vPat.y + uBaseY)/4.6, 0.0, 1.0); float pr = dn*0.82 + sw*0.18; if (pr > uFade*1.3 - 0.15) discard; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb = coatColor();`);
    };
    mat.userData.uni = uni;
    return mat;
  };

  // bake rest-pose model-space coordinates into a mesh geometry (coat pattern sampling coordinates)
  const _v = new V3(), _n = new V3(), _nm = new THREE.Matrix3();
  function bakeCoat(mesh, space, part) {
    const geo = mesh.geometry;
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const rel = new M4().copy(space.matrixWorld).invert().multiply(mesh.matrixWorld);
    if (mesh.isSkinnedMesh) rel.identity();
    _nm.getNormalMatrix(rel);
    const a = new Float32Array(pos.count * 3), b = new Float32Array(pos.count * 3), c = new Float32Array(pos.count).fill(part);
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(rel);
      a[i * 3] = _v.x; a[i * 3 + 1] = _v.y; a[i * 3 + 2] = _v.z;
      _n.fromBufferAttribute(nor, i).applyMatrix3(_nm).normalize();
      b[i * 3] = _n.x; b[i * 3 + 1] = _n.y; b[i * 3 + 2] = _n.z;
    }
    geo.setAttribute('aPat', new THREE.BufferAttribute(a, 3));
    geo.setAttribute('aNrm', new THREE.BufferAttribute(b, 3));
    geo.setAttribute('aPart', new THREE.BufferAttribute(c, 1));
  }

  // =====================================================================================
  // Anatomical parameter sets. The calf is NOT a scaled adult: different body proportions.
  // Frame: origin between shoulder & hip joints, +Z forward, +Y up, +X left.
  // =====================================================================================
  const ADULT = {
    id: 'adult', Lb: 1.45, jx: 0.265,
    torso: [
      { p: [0, 0.27, -0.97], rx: 0.15, ry: 0.19 }, { p: [0, 0.20, -0.76], rx: 0.27, ry: 0.36 }, { p: [0, 0.16, -0.40], rx: 0.285, ry: 0.42 },
      { p: [0, 0.15, 0.00], rx: 0.295, ry: 0.48 }, { p: [0, 0.20, 0.40], rx: 0.295, ry: 0.52 }, { p: [0, 0.27, 0.72], rx: 0.265, ry: 0.55 },
      { p: [0, 0.30, 0.98], rx: 0.21, ry: 0.45 }, { p: [0, 0.30, 1.10], rx: 0.15, ry: 0.33 }
    ],
    front: { L1: 0.95, L2: 0.93, foot: 0.21, rUp: [0.125, 0.082], rCan: [0.056, 0.047], rKnee: 0.075, rFet: 0.06 },
    hind: { a: 0.50, b: 0.55, c: 0.62, foot: 0.21, rUp: [0.17, 0.10], rShin: [0.10, 0.066], rCan: [0.058, 0.047], rKnee: 0.068, rFet: 0.06 },
    hoofScale: 1.0, hoofW: 0.045, hoofL: 0.115,
    neck: {
      base: [0, 0.50, 0.60],
      len: [0.28, 0.28, 0.27, 0.27, 0.27, 0.26, 0.26],
      ang: [68, 66, 63, 60, 56, 52, 48],
      rx: [0.215, 0.195, 0.175, 0.155, 0.135, 0.118, 0.103, 0.096],
      ry: [0.31, 0.275, 0.243, 0.212, 0.183, 0.156, 0.133, 0.118],
      weights: [0.45, 0.22, 0.12, 0.08, 0.05, 0.05, 0.03], headK: -0.5, mane: 0.075
    },
    headAng: -14,
    head: {
      keys: [
        { p: [0, 0.00, 0.00], rx: 0.105, ry: 0.125 }, { p: [0, 0.01, 0.12], rx: 0.118, ry: 0.135 }, { p: [0, 0.00, 0.26], rx: 0.100, ry: 0.115 },
        { p: [0, -0.03, 0.40], rx: 0.078, ry: 0.092 }, { p: [0, -0.05, 0.52], rx: 0.069, ry: 0.078 }, { p: [0, -0.062, 0.62], rx: 0.067, ry: 0.066 }
      ],
      jaw: [
        { p: [0, -0.075, 0.12], rx: 0.058, ry: 0.052 }, { p: [0, -0.098, 0.26], rx: 0.058, ry: 0.046 }, { p: [0, -0.104, 0.42], rx: 0.052, ry: 0.040 },
        { p: [0, -0.098, 0.54], rx: 0.052, ry: 0.037 }, { p: [0, -0.092, 0.60], rx: 0.050, ry: 0.035 }
      ],
      jawPivot: [0, -0.07, 0.10], len: 0.69, mouth: [0, -0.085, 0.64],
      eye: { r: 0.036, pos: [0.103, 0.04, 0.16] }, ear: { len: 0.115, w: 0.042, pos: [0.085, 0.108, 0.035] },
      ossi: { len: 0.20, r: 0.030, tuft: 0.040, pos: [0.052, 0.112, 0.07], sep: 0.0 }, medianHorn: 0.032
    },
    tail: { n: 7, seg: 0.135, r: 0.034, tuft: 0.30, root: [0, 0.33, -1.0] },
    shoulderBlob: [0.22, 0.30, 0.34], hipBlob: [0.21, 0.28, 0.34]
  };

  const CALF = {
    id: 'calf', Lb: 0.92, jx: 0.175,
    torso: [
      { p: [0, 0.20, -0.62], rx: 0.10, ry: 0.145 }, { p: [0, 0.15, -0.48], rx: 0.17, ry: 0.245 }, { p: [0, 0.12, -0.24], rx: 0.185, ry: 0.285 },
      { p: [0, 0.11, 0.00], rx: 0.19, ry: 0.32 }, { p: [0, 0.15, 0.26], rx: 0.19, ry: 0.345 }, { p: [0, 0.19, 0.46], rx: 0.17, ry: 0.36 },
      { p: [0, 0.20, 0.63], rx: 0.135, ry: 0.30 }, { p: [0, 0.19, 0.73], rx: 0.095, ry: 0.22 }
    ],
    front: { L1: 0.56, L2: 0.55, foot: 0.145, rUp: [0.075, 0.048], rCan: [0.036, 0.031], rKnee: 0.046, rFet: 0.04 },
    hind: { a: 0.33, b: 0.34, c: 0.40, foot: 0.145, rUp: [0.10, 0.062], rShin: [0.062, 0.042], rCan: [0.037, 0.031], rKnee: 0.043, rFet: 0.04 },
    hoofScale: 0.68, hoofW: 0.032, hoofL: 0.082,
    neck: {
      base: [0, 0.34, 0.40],
      len: [0.125, 0.125, 0.122, 0.12, 0.118, 0.115, 0.112],
      ang: [64, 62, 60, 57, 54, 51, 48],
      rx: [0.12, 0.108, 0.097, 0.087, 0.078, 0.07, 0.064, 0.061],
      ry: [0.165, 0.147, 0.131, 0.116, 0.102, 0.09, 0.08, 0.074],
      weights: [0.40, 0.22, 0.14, 0.09, 0.06, 0.05, 0.04], headK: -0.45, mane: 0.05
    },
    headAng: -22,
    head: {
      keys: [
        { p: [0, 0.00, 0.00], rx: 0.080, ry: 0.098 }, { p: [0, 0.015, 0.09], rx: 0.092, ry: 0.108 }, { p: [0, 0.005, 0.19], rx: 0.082, ry: 0.094 },
        { p: [0, -0.02, 0.29], rx: 0.064, ry: 0.076 }, { p: [0, -0.037, 0.37], rx: 0.058, ry: 0.065 }, { p: [0, -0.048, 0.43], rx: 0.056, ry: 0.056 }
      ],
      jaw: [
        { p: [0, -0.06, 0.09], rx: 0.048, ry: 0.044 }, { p: [0, -0.078, 0.19], rx: 0.048, ry: 0.039 }, { p: [0, -0.082, 0.30], rx: 0.044, ry: 0.034 },
        { p: [0, -0.078, 0.38], rx: 0.043, ry: 0.031 }, { p: [0, -0.074, 0.42], rx: 0.042, ry: 0.029 }
      ],
      jawPivot: [0, -0.055, 0.07], len: 0.485, mouth: [0, -0.068, 0.45],
      eye: { r: 0.034, pos: [0.083, 0.036, 0.115] }, ear: { len: 0.115, w: 0.05, pos: [0.066, 0.088, 0.025] },
      ossi: { len: 0.085, r: 0.024, tuft: 0.034, pos: [0.044, 0.095, 0.05], sep: 0.0 }, medianHorn: 0.0
    },
    tail: { n: 7, seg: 0.085, r: 0.022, tuft: 0.20, root: [0, 0.23, -0.64] },
    shoulderBlob: [0.14, 0.2, 0.22], hipBlob: [0.13, 0.19, 0.22]
  };

  const COAT_ADULT = {
    scale: 3.3, warp: 0.55, line: 0.06, soft: 0.07, seed: 3.0, jitter: 0.92,
    colA: [0.46, 0.23, 0.10], colB: [0.30, 0.14, 0.065], lineCol: [0.86, 0.74, 0.53], pale: [0.80, 0.68, 0.50],
    head: [0.28, 0.16, 0.09], muzzle: [0.34, 0.27, 0.23], fadeLo: 0.45, fadeHi: 1.15
  };
  const COAT_CALF = {
    scale: 4.6, warp: 0.85, line: 0.085, soft: 0.10, seed: 11.0, jitter: 0.75,
    colA: [0.66, 0.38, 0.16], colB: [0.52, 0.27, 0.10], lineCol: [0.92, 0.84, 0.66], pale: [0.84, 0.73, 0.55],
    head: [0.44, 0.27, 0.14], muzzle: [0.46, 0.36, 0.30], fadeLo: 0.30, fadeHi: 0.75
  };

  // =====================================================================================
  // helpers
  // =====================================================================================
  function twoBone(J, F, l1, l2, pole, out) {
    const d0 = new V3().subVectors(F, J);
    let d = d0.length();
    const u = d0.clone().divideScalar(Math.max(d, 1e-5));
    const maxD = (l1 + l2) * 0.998, minD = Math.abs(l1 - l2) + 0.02;
    d = G.clamp(d, minD, maxD);
    const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const pp = pole.clone().addScaledVector(u, -pole.dot(u));
    if (pp.lengthSq() < 1e-6) pp.set(0, 0, 1);
    pp.normalize();
    return (out || new V3()).copy(J).addScaledVector(u, l1 * cosA).addScaledVector(pp, l1 * sinA);
  }

  const basisQ = (function () {
    const m = new M4(), y = new V3(), x = new V3();
    return function (z, lat, out) {
      const zz = z.clone().normalize();
      x.copy(lat).addScaledVector(zz, -lat.dot(zz)).normalize();
      y.crossVectors(zz, x);
      m.makeBasis(x, y, zz);
      return out.setFromRotationMatrix(m);
    };
  })();

  function segGeo(r0, r1, len, rb0) {
    // tapered capsule along +Z with front/back radius slightly larger than lateral radius
    const k = 0.5;
    const l = G.loft([{ p: [0, 0, 0], rx: r0 * 0.9, ry: r0 }, { p: [0, 0, len * 0.5], rx: (r0 + r1) * 0.5 * 0.9, ry: (r0 + r1) * 0.5 * 1.02 }, { p: [0, 0, len], rx: r1 * 0.9, ry: r1 }],
      { radial: 14, perSeg: 3, capN: 3, capScale: 0.9 });
    return l.geometry;
  }

  // =====================================================================================
  // Giraffe rig
  // =====================================================================================
  class Giraffe {
    constructor(P, coatCfg) {
      this.P = P;
      this.root = new THREE.Group();
      this.root.name = P.id;
      const root = this.root;
      // standing reference
      const fr = P.front, hd = P.hind;
      this.frontReach = (fr.L1 + fr.L2) * 0.985;
      this.hindReach = hd.a * 0.97 + (hd.b + hd.c) * 0.985;
      const standF = this.frontReach * 0.995 + fr.foot, standH = this.hindReach * 0.985 + hd.foot;
      coatCfg = Object.assign({}, coatCfg, { baseY: (standF + standH) / 2, headLen: P.head.len });
      this.coatMat = G.makeCoat(coatCfg);
      this.uFade = this.coatMat.userData.uni.uFade;
      const hairCol = G.lin(0.12, 0.075, 0.05);
      this.hairMat = new THREE.MeshStandardMaterial({ color: hairCol, roughness: 0.95, side: THREE.DoubleSide });
      this.darkMat = new THREE.MeshStandardMaterial({ color: G.lin(0.07, 0.05, 0.045), roughness: 0.6 });
      this.eyeMat = new THREE.MeshPhysicalMaterial({ color: G.lin(0.05, 0.03, 0.02), roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5 });
      const fadeU = this.uFade;
      const dissolve = (m) => {
        m.onBeforeCompile = (sh) => {
          sh.uniforms.uFade = fadeU;
          sh.fragmentShader = 'uniform float uFade;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
            if (uFade < 0.999) { float hh = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); if (hh > uFade * uFade * 1.05) discard; }`);
        };
        return m;
      };
      dissolve(this.hairMat); dissolve(this.darkMat); dissolve(this.eyeMat);
      this.dissolve = dissolve;
      this.coatMeshes = [];   // {mesh, space, part}
      const addCoat = (geo, parent, part, space) => {
        const m = new THREE.Mesh(geo, this.coatMat);
        m.castShadow = true; m.receiveShadow = true;
        parent.add(m);
        this.coatMeshes.push({ mesh: m, space: space || root, part });
        return m;
      };
      this.addCoat = addCoat;

      // ---- torso & blobs
      const torso = G.loft(P.torso, { radial: 24, perSeg: 6, capN: 5 });
      addCoat(torso.geometry, root, 0);

      // ---- neck (skinned) -------------------------------------------------------
      const N = P.neck;
      const nb = 7;
      this.bones = [];
      const angs = N.ang.map(a => a * deg);
      const joints = [new V3(N.base[0], N.base[1], N.base[2])];
      for (let i = 0; i < nb; i++) {
        const j = joints[i].clone();
        j.y += Math.sin(angs[i]) * N.len[i]; j.z += Math.cos(angs[i]) * N.len[i];
        joints.push(j);
      }
      this.neckJoints = joints;
      const boneList = [];
      let parent = root;
      this.restAngles = angs.concat([P.headAng * deg]);
      for (let i = 0; i <= nb; i++) {
        const b = new THREE.Bone();
        b.name = 'neck' + i;
        if (i === 0) b.position.copy(joints[0]); else b.position.set(0, 0, N.len[i - 1]);
        const prev = i === 0 ? 0 : this.restAngles[i - 1];
        b.quaternion.setFromAxisAngle(AX, -(this.restAngles[i] - prev));
        parent.add(b); boneList.push(b); parent = b;
      }
      this.neckBones = boneList;
      this.restQ = boneList.map(b => b.quaternion.clone());
      const neckKeys = joints.map((j, i) => ({ p: [j.x, j.y, j.z], rx: N.rx[i], ry: N.ry[i] }));
      // start slightly below the base so the lower cap hides inside the torso
      const neckLoft = G.loft(neckKeys, { radial: 18, perSeg: 6, capN: 4, noCapEnd: false });
      const ng = neckLoft.geometry;
      const nv = ng.attributes.position.count, rad1 = neckLoft.radial + 1;
      const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
      neckLoft.rings.forEach((r, ri) => {
        let f = r.t;
        f = f * f * (3 - 2 * f);
        for (let j = 0; j < rad1; j++) {
          const k = (ri * rad1 + j) * 4;
          si[k] = r.seg; si[k + 1] = Math.min(nb, r.seg + 1);
          sw[k] = 1 - f; sw[k + 1] = f;
        }
      });
      ng.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      ng.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      this.neckRings = neckLoft.rings;
      const neckMesh = new THREE.SkinnedMesh(ng, this.coatMat);
      neckMesh.castShadow = neckMesh.receiveShadow = true; neckMesh.frustumCulled = false;
      root.add(neckMesh);
      this.neckMesh = neckMesh;
      this.coatMeshes.push({ mesh: neckMesh, space: root, part: 0 });

      // mane (skinned strip with triangular cross-section)
      {
        const rr = neckLoft.rings.filter(r => !r.cap);
        const rnd = G.rng(5);
        const pos = [], idx = [], si2 = [], sw2 = [];
        rr.forEach((r, i) => {
          const h = N.mane * (0.6 + rnd() * 0.8) * (1 - 0.35 * (i / rr.length));
          const bx = r.ry * 0.96;
          const bp = new V3(r.p[0], r.p[1], r.p[2]).addScaledVector(r.Y, bx);
          const tip = bp.clone().addScaledVector(r.Y, h).addScaledVector(r.T, -h * 0.25);
          const w = 0.016 + 0.01 * (1 - i / rr.length);
          const l = bp.clone().addScaledVector(r.X, -w), rg = bp.clone().addScaledVector(r.X, w);
          [l, rg, tip].forEach(v => pos.push(v.x, v.y, v.z));
          let f = r.t; f = f * f * (3 - 2 * f);
          for (let k = 0; k < 3; k++) { si2.push(r.seg, Math.min(nb, r.seg + 1), 0, 0); sw2.push(1 - f, f, 0, 0); }
        });
        for (let i = 0; i < rr.length - 1; i++) {
          const a = i * 3, b = (i + 1) * 3;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
          idx.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
          idx.push(a + 2, b + 2, a, a, b + 2, b);
        }
        const mg = new THREE.BufferGeometry();
        mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        mg.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si2, 4));
        mg.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw2, 4));
        mg.setIndex(idx); mg.computeVertexNormals();
        this.maneMesh = new THREE.SkinnedMesh(mg, this.hairMat);
        this.maneMesh.frustumCulled = false; this.maneMesh.castShadow = true;
        root.add(this.maneMesh);
      }

      // ---- head ---------------------------------------------------------------
      const head = this.neckBones[nb];
      this.head = head;
      const H = P.head;
      const skull = G.loft(H.keys, { radial: 20, perSeg: 5, capN: 5 });
      this.skullMesh = addCoat(skull.geometry, head, 1, head);
      this.jawPivot = new THREE.Group();
      this.jawPivot.position.set(H.jawPivot[0], H.jawPivot[1], H.jawPivot[2]);
      head.add(this.jawPivot);
      const jaw = G.loft(H.jaw.map(k => ({ p: [k.p[0], k.p[1] - H.jawPivot[1], k.p[2] - H.jawPivot[2]], rx: k.rx, ry: k.ry })), { radial: 14, perSeg: 4, capN: 4 });
      this.jawMesh = addCoat(jaw.geometry, this.jawPivot, 1, head);
      this.jawQ0 = this.jawPivot.quaternion.clone();
      // eyes
      this.eyes = [];
      [1, -1].forEach(s => {
        const e = new THREE.Mesh(new THREE.SphereGeometry(H.eye.r, 20, 14), this.eyeMat);
        e.position.set(s * H.eye.pos[0], H.eye.pos[1], H.eye.pos[2]);
        e.castShadow = false;
        head.add(e);
        const lid = new THREE.Mesh(new THREE.TorusGeometry(H.eye.r * 1.02, H.eye.r * 0.2, 8, 20), this.hairMat);
        lid.position.copy(e.position); lid.position.x += s * H.eye.r * 0.18;
        lid.rotation.y = s * Math.PI / 2 * 0.85; lid.rotation.x = 0.0;
        head.add(lid);
        // lashes: small dark tapered strands along the upper lid
        for (let k = 0; k < 7; k++) {
          const a = Math.PI * (0.1 + 0.8 * k / 6);
          const ls = new THREE.Mesh(new THREE.ConeGeometry(H.eye.r * 0.05, H.eye.r * 0.75, 4), this.hairMat);
          const dir = new V3(0.35 * s, Math.sin(a), -Math.cos(a) * 1.0).normalize();
          ls.position.copy(e.position).addScaledVector(dir, H.eye.r * 1.02);
          ls.quaternion.setFromUnitVectors(AY, dir);
          head.add(ls);
        }
        this.eyes.push(e);
      });
      // nostrils
      [1, -1].forEach(s => {
        const n = new THREE.Mesh(G.ellipsoid(0.014 * (H.len / 0.69) + 0.004, 0.009, 0.012, 8, 6), this.darkMat);
        const k = H.keys[H.keys.length - 1];
        n.position.set(s * k.rx * 0.42, k.p[1] + k.ry * 0.12, k.p[2] + k.rx * 0.92);
        head.add(n);
      });
      // ears
      this.ears = [];
      [1, -1].forEach(s => {
        const pv = new THREE.Group();
        pv.position.set(s * H.ear.pos[0], H.ear.pos[1], H.ear.pos[2]);
        pv.rotation.set(-0.35, 0, -s * 1.0, 'YXZ');
        const eg = G.ellipsoid(0.013, H.ear.len, H.ear.w, 12, 10);
        eg.translate(0, H.ear.len * 0.85, 0);
        const inner = new THREE.Mesh(G.ellipsoid(0.004, H.ear.len * 0.8, H.ear.w * 0.7, 10, 8), this.dissolve(new THREE.MeshStandardMaterial({ color: G.lin(0.62, 0.45, 0.38), roughness: 0.8 })));
        inner.position.set(s * 0.008, H.ear.len * 0.85, 0);
        pv.add(inner);
        addCoat(eg, pv, 1, head);
        head.add(pv);
        pv.userData.base = pv.rotation.clone();
        pv.userData.s = s;
        this.ears.push(pv);
      });
      // ossicones
      [1, -1].forEach(s => {
        const g = new THREE.Group();
        g.position.set(s * H.ossi.pos[0], H.ossi.pos[1], H.ossi.pos[2]);
        g.rotation.set(-0.18, 0, -s * 0.14);
        const ol = H.ossi.len;
        const o = G.loft([{ p: [0, 0, 0], rx: H.ossi.r * 1.1, ry: H.ossi.r * 1.1 }, { p: [0, 0, ol], rx: H.ossi.r * 0.78, ry: H.ossi.r * 0.78 }], { radial: 10, perSeg: 3, capN: 2 });
        const og = o.geometry;
        og.rotateX(-Math.PI / 2);
        addCoat(og, g, 2, head);
        const tuft = new THREE.Mesh(G.ellipsoid(H.ossi.tuft * 0.8, H.ossi.tuft * 1.15, H.ossi.tuft * 0.8, 10, 8), this.hairMat);
        tuft.position.set(0, ol + H.ossi.tuft * 0.5, 0);
        g.add(tuft);
        head.add(g);
      });
      if (H.medianHorn > 0) {
        const mh = addCoat(G.ellipsoid(H.medianHorn, H.medianHorn * 0.9, H.medianHorn, 10, 8), head, 2, head);
        mh.position.set(0, 0.105, 0.21);
      }

      // ---- tail -----------------------------------------------------------------
      const T = P.tail;
      this.tailBones = [];
      let tp = root;
      for (let i = 0; i < T.n; i++) {
        const b = new THREE.Group();
        if (i === 0) b.position.set(T.root[0], T.root[1], T.root[2]); else b.position.set(0, 0, T.seg);
        const prevA = i === 0 ? 0 : (i === 1 ? 115 : 96) * deg;
        const a = (i === 0 ? 115 : 96) * deg;
        b.quaternion.setFromAxisAngle(AX, a - (i === 0 ? 0 : (i === 1 ? 115 : 96) * deg));
        const r0 = T.r * (1 - i / (T.n + 1) * 0.6), r1 = T.r * (1 - (i + 1) / (T.n + 1) * 0.6);
        const sg = G.loft([{ p: [0, 0, 0], rx: r0, ry: r0 }, { p: [0, 0, T.seg], rx: r1, ry: r1 }], { radial: 8, perSeg: 2, capN: 2 });
        const m = addCoat(sg.geometry, b, 0, root);
        tp.add(b); this.tailBones.push(b); tp = b;
      }
      this.tailRest = this.tailBones.map(b => b.quaternion.clone());
      const tuft = new THREE.Mesh(G.ellipsoid(T.r * 1.9, T.tuft * 0.5, T.r * 1.9, 10, 8), this.hairMat);
      tuft.geometry.translate(0, 0, 0);
      tuft.geometry.rotateX(Math.PI / 2);
      tuft.position.set(0, 0, T.seg + T.tuft * 0.42);
      tuft.castShadow = true;
      this.tailBones[T.n - 1].add(tuft);

      // ---- legs -----------------------------------------------------------------
      this.legs = [];
      const hs = P.hoofScale;
      this.footOff = new V3(0, 0, 0);
      const mkFoot = (fetY) => {
        const g = new THREE.Group();
        // pastern
        const pL = G.loft([{ p: [0, fetY, -0.03 * hs], rx: 0.052 * hs, ry: 0.055 * hs }, { p: [0, 0.085 * hs, 0.052 * hs], rx: 0.05 * hs, ry: 0.05 * hs }], { radial: 10, perSeg: 2, capN: 2 });
        // hoof halves
        const hoofs = [];
        [-1, 1].forEach(sx => {
          const sg = new THREE.SphereGeometry(1, 14, 10);
          const p = sg.attributes.position;
          for (let i = 0; i < p.count; i++) {
            let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
            const top = y > 0 ? y : 0;
            z = z * P.hoofL * (z > 0 ? 1.0 : 0.85);
            const taper = z > 0 ? 1 - 0.35 * (z / P.hoofL) : 1;
            x = x * P.hoofW * taper;
            y = top * 0.115 * hs * (1 - 0.25 * Math.max(0, z) / P.hoofL);
            p.setXYZ(i, x + sx * P.hoofW * 0.98, y, z + 0.02 * hs);
          }
          sg.computeVertexNormals();
          hoofs.push(sg);
        });
        const hg = G.mergeGeos(hoofs);
        return { group: g, pastern: pL.geometry, hoof: hg };
      };
      const legDefs = [
        { front: true, side: 1 }, { front: true, side: -1 }, { front: false, side: 1 }, { front: false, side: -1 }
      ];
      legDefs.forEach(ld => {
        const L = { front: ld.front, side: ld.side, segs: [], joints: [] };
        const spec = ld.front ? P.front : P.hind;
        L.spec = spec;
        L.J = new V3(ld.side * P.jx * 0.8, 0, ld.front ? P.Lb / 2 : -P.Lb / 2);
        const foot = mkFoot(spec.foot);
        L.foot = foot.group;
        const pm = addCoat(foot.pastern, L.foot, 0, root);
        const hm = addCoat(foot.hoof, L.foot, 3, root);
        const fj = addCoat(G.ellipsoid(spec.rFet * 0.85, spec.rFet * 0.9, spec.rFet * 0.95, 12, 8), L.foot, 0, root);
        fj.position.set(0, spec.foot, -0.03 * hs);
        root.add(L.foot);
        const mk = (r0, r1, len) => { const m = addCoat(segGeo(r0, r1, len), root, 0, root); m.userData.len = len; return m; };
        if (ld.front) {
          L.segs.push(mk(spec.rUp[0], spec.rUp[1], spec.L1));
          L.segs.push(mk(spec.rCan[0], spec.rCan[1], spec.L2));
          const kn = addCoat(G.ellipsoid(spec.rKnee * 0.78, spec.rKnee * 0.95, spec.rKnee * 0.8, 12, 8), root, 0, root);
          L.joints.push(kn);
        } else {
          L.segs.push(mk(spec.rUp[0], spec.rUp[1], spec.a));
          L.segs.push(mk(spec.rShin[0], spec.rShin[1], spec.b));
          L.segs.push(mk(spec.rCan[0], spec.rCan[1], spec.c));
          L.joints.push(addCoat(G.ellipsoid(spec.rUp[1] * 0.85, spec.rUp[1] * 0.85, spec.rUp[1] * 0.9, 12, 8), root, 0, root));
          L.joints.push(addCoat(G.ellipsoid(spec.rKnee * 0.7, spec.rKnee * 0.95, spec.rKnee * 0.8, 12, 8), root, 0, root));
        }
        this.legs.push(L);
      });
      this.hs = hs;
      this.fetOff = [new V3(0, P.front.foot, -0.03 * hs), new V3(0, P.hind.foot, -0.03 * hs)];

      // skeleton
      root.updateMatrixWorld(true);
      this.skeleton = new THREE.Skeleton(this.neckBones);
      this.neckMesh.bind(this.skeleton, new M4());
      this.maneMesh.bind(this.skeleton, new M4());

      // ---- rest pose for coat baking
      const feet = [];
      this.legs.forEach((L, i) => {
        const g = new V3(L.J.x, L.J.y - (L.front ? standF : standH), L.J.z);
        feet.push({ g, q: new Q() });
      });
      this.poseLegsLocal(feet);
      root.updateMatrixWorld(true);
      this.coatMeshes.forEach(c => bakeCoat(c.mesh, c.space, c.part));
      this.tmpQ = new Q();
      this.standF = standF; this.standH = standH;
    }

    // feet: [{g: sole point (root-local), q: foot orientation (root-local)}]
    poseLegsLocal(feet) {
      const P = this.P;
      const hs = this.hs;
      const z = new V3(0, 0, 1), nz = new V3(0, 0, -1);
      const tmp = new V3();
      this.legs.forEach((L, i) => {
        const f = feet[i];
        const spec = L.spec;
        L.foot.position.copy(f.g);
        L.foot.quaternion.copy(f.q);
        const F = new V3(0, spec.foot, -0.03 * hs).applyQuaternion(f.q).add(f.g);
        L.F = F;
        const place = (mesh, a, b) => {
          const dir = tmp.subVectors(b, a);
          const d = dir.length();
          basisQ(dir, AX, mesh.quaternion);
          mesh.position.copy(a);
          mesh.scale.set(1, 1, d / mesh.userData.len);
        };
        if (L.front) {
          const K = twoBone(L.J, F, spec.L1, spec.L2, z);
          place(L.segs[0], L.J, K);
          place(L.segs[1], K, F);
          L.joints[0].position.copy(K);
          L.K = K;
        } else {
          const D = new V3().subVectors(F, L.J).length();
          const Dmax = this.hindReach;
          const bc = spec.b + spec.c;
          const Lt = bc * G.lerp(0.80, 0.985, G.sstep(0.80 * Dmax, 0.97 * Dmax, D));
          const Sg = twoBone(L.J, F, spec.a, Math.min(Lt, D + spec.a - 0.05), z);
          const Kh = twoBone(Sg, F, spec.b, spec.c, nz);
          place(L.segs[0], L.J, Sg);
          place(L.segs[1], Sg, Kh);
          place(L.segs[2], Kh, F);
          L.joints[0].position.copy(Sg);
          L.joints[1].position.copy(Kh);
          L.S = Sg; L.K = Kh;
        }
      });
    }

    // neck/head pose. A: forward bend of the neck (rad, + = down); yaw: lateral bend; headExtra: additional nod
    setNeck(A, yaw, headExtra, jaw, sway) {
      const w = this.P.neck.weights;
      for (let i = 0; i < 7; i++) {
        const q = this.neckBones[i].quaternion;
        q.copy(this.restQ[i]);
        this.tmpQ.setFromEuler(new THREE.Euler(A * w[i] + (sway || 0) * (i < 4 ? 0.2 : -0.12), yaw * (0.10 + 0.04 * i), 0, 'YXZ'));
        q.multiply(this.tmpQ);
      }
      const hq = this.neckBones[7].quaternion;
      hq.copy(this.restQ[7]);
      this.tmpQ.setFromAxisAngle(AX, A * this.P.neck.headK + headExtra);
      hq.multiply(this.tmpQ);
      this.jawPivot.quaternion.copy(this.jawQ0).multiply(this.tmpQ.setFromAxisAngle(AX, jaw));
    }

    setEars(l, r, flickL, flickR) {
      const set = (pv, v, f) => {
        pv.rotation.copy(pv.userData.base);
        pv.rotation.x += v * 0.5;
        pv.rotation.z += -pv.userData.s * (f || 0) * 0.6;
        pv.rotation.y += pv.userData.s * v * 0.3;
      };
      set(this.ears[0], l, flickL); set(this.ears[1], r, flickR);
    }

    setTail(t, energy) {
      const n = this.tailBones.length;
      for (let i = 0; i < n; i++) {
        const q = this.tailBones[i].quaternion;
        q.copy(this.tailRest[i]);
        const ph = t * 2.4 - i * 0.7;
        const e = 0.05 + 0.10 * energy;
        this.tmpQ.setFromEuler(new THREE.Euler(Math.sin(ph * 0.8 + 1) * e * 0.8, Math.sin(ph) * e * 1.5 * (0.4 + i / n), 0, 'YXZ'));
        q.multiply(this.tmpQ);
      }
    }

    mouthWorld(out) {
      const m = this.P.head.mouth;
      return this.jawPivot.parent.localToWorld(out.set(m[0], m[1], m[2]));
    }
  }

  G.GIRAFFE_ADULT = ADULT; G.GIRAFFE_CALF = CALF; G.COAT_ADULT = COAT_ADULT; G.COAT_CALF = COAT_CALF;
  G.Giraffe = Giraffe;
})(window.G);
