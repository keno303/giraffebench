// Procedural geometry: swept tubes (body, neck, legs, tail), head, hoof, ear, and the coat shader
(function () {
  const G = window.G;
  const V = THREE.Vector3;

  // ---------- Catmull-Rom helpers ----------
  function cr(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }
  function crd(p0, p1, p2, p3, t) {
    const t2 = t * t;
    return 0.5 * ((-p0 + p2) + 2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) * t + 3 * (-p0 + 3 * p1 - 3 * p2 + p3) * t2);
  }
  G.cr = cr;

  // ---------- Tube ----------
  // A swept elliptical tube with fixed topology. Rings are produced from control nodes:
  // node = {p: Vector3, w, h, yo, col?:[r,g,b], patch, belly}
  class Tube {
    constructor(nNodes, ringsPerSeg, radial, opts = {}) {
      this.nNodes = nNodes; this.rps = ringsPerSeg; this.S = radial;
      this.R = (nNodes - 1) * ringsPerSeg + 1;
      this.capEnd = !!opts.capEnd; this.capStart = !!opts.capStart;
      const R = this.R, S = radial;
      const nv = R * (S + 1);
      this.pos = new Float32Array(nv * 3);
      this.rest = new Float32Array(nv * 3);
      this.info = new Float32Array(nv * 2);
      this.colr = new Float32Array(nv * 3).fill(1);
      const idx = [];
      for (let j = 0; j < R - 1; j++) for (let k = 0; k < S; k++) {
        const a = j * (S + 1) + k, b = a + 1, c = a + S + 1, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
      this.geo = new THREE.BufferGeometry();
      this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
      this.geo.setAttribute('aRest', new THREE.BufferAttribute(this.rest, 3));
      this.geo.setAttribute('aInfo', new THREE.BufferAttribute(this.info, 2));
      this.geo.setAttribute('color', new THREE.BufferAttribute(this.colr, 3));
      this.geo.setIndex(idx);
      this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
      // per ring cache (for derived tubes such as the mane)
      this.C = []; this.Rv = []; this.Uv = []; this.Wd = new Float32Array(R); this.Hd = new Float32Array(R); this.Yo = new Float32Array(R);
      for (let j = 0; j < R; j++) { this.C.push(new V()); this.Rv.push(new V()); this.Uv.push(new V()); }
      this.arc = new Float32Array(R);
      this._t = new V(); this._q = new THREE.Quaternion(); this._pt = new V();
      this.restInit = false;
    }
    // nodes: array of node objects; up0: initial up reference; roll(j/R): optional
    update(nodes, up0, restOffset, rollEnd) {
      const n = this.nNodes, rps = this.rps, R = this.R, S = this.S;
      const t = this._t, q = this._q;
      const P = (i) => nodes[Math.max(0, Math.min(n - 1, i))];
      let prevT = null, arcLen = 0;
      for (let j = 0; j < R; j++) {
        const g = j / rps; let i = Math.min(Math.floor(g), n - 2); const f = g - i;
        const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
        const C = this.C[j];
        C.set(cr(p0.p.x, p1.p.x, p2.p.x, p3.p.x, f), cr(p0.p.y, p1.p.y, p2.p.y, p3.p.y, f), cr(p0.p.z, p1.p.z, p2.p.z, p3.p.z, f));
        t.set(crd(p0.p.x, p1.p.x, p2.p.x, p3.p.x, f), crd(p0.p.y, p1.p.y, p2.p.y, p3.p.y, f), crd(p0.p.z, p1.p.z, p2.p.z, p3.p.z, f));
        if (t.lengthSq() < 1e-10) t.copy(prevT || new V(1, 0, 0));
        t.normalize();
        const U = this.Uv[j], Rr = this.Rv[j];
        if (j === 0) {
          U.copy(up0).addScaledVector(t, -up0.dot(t)).normalize();
        } else {
          q.setFromUnitVectors(prevT, t);
          U.copy(this.Uv[j - 1]).applyQuaternion(q);
          U.addScaledVector(t, -U.dot(t)).normalize();
        }
        Rr.crossVectors(t, U);
        if (rollEnd) {                     // twist about t
          const ang = rollEnd * (j / (R - 1));
          const c = Math.cos(ang), s = Math.sin(ang);
          const U2 = U.clone().multiplyScalar(c).addScaledVector(Rr, s);
          const R2 = Rr.clone().multiplyScalar(c).addScaledVector(U, -s);
          U.copy(U2); Rr.copy(R2);
        }
        if (j > 0) arcLen += C.distanceTo(this.C[j - 1]);
        this.arc[j] = arcLen;
        const sm = (a, b) => a + (b - a) * (f * f * (3 - 2 * f));
        const w = Math.max(cr(p0.w, p1.w, p2.w, p3.w, f), 0.002), h = Math.max(cr(p0.h, p1.h, p2.h, p3.h, f), 0.002);
        const yo = cr(p0.yo, p1.yo, p2.yo, p3.yo, f);
        this.Wd[j] = w; this.Hd[j] = h; this.Yo[j] = yo;
        const patch = sm(p1.patch, p2.patch), belly = sm(p1.belly, p2.belly);
        const c1 = p1.col, c2 = p2.col;
        for (let k = 0; k <= S; k++) {
          const th = (k / S) * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th);
          const lx = w * ct, ly = yo + h * st;
          const o = (j * (S + 1) + k);
          this.pos[o * 3] = C.x + Rr.x * lx + U.x * ly;
          this.pos[o * 3 + 1] = C.y + Rr.y * lx + U.y * ly;
          this.pos[o * 3 + 2] = C.z + Rr.z * lx + U.z * ly;
          if (!this.restInit) {
            this.rest[o * 3] = lx + restOffset.x; this.rest[o * 3 + 1] = ly + restOffset.y; this.rest[o * 3 + 2] = arcLen + restOffset.z;
            this.info[o * 2] = patch;
            this.info[o * 2 + 1] = belly * Math.max(0, Math.min(1, (-st - 0.15) * 2.2));
            if (c1) {
              this.colr[o * 3] = sm(c1[0], c2[0]); this.colr[o * 3 + 1] = sm(c1[1], c2[1]); this.colr[o * 3 + 2] = sm(c1[2], c2[2]);
            }
          }
        }
        prevT = prevT || new V(); prevT.copy(t);
      }
      if (!this.restInit) {
        // rest z (arc) must be final: recompute with consistent arclength on first call
        this.geo.attributes.aRest.needsUpdate = true; this.geo.attributes.aInfo.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
        this.restInit = true;
      }
      this.geo.attributes.position.needsUpdate = true;
      this.geo.computeVertexNormals();
      // seam normals (k = 0 and k = S share positions)
      const nrm = this.geo.attributes.normal.array;
      for (let j = 0; j < R; j++) {
        const a = (j * (S + 1)) * 3, b = (j * (S + 1) + S) * 3;
        for (let c = 0; c < 3; c++) { const v = nrm[a + c] + nrm[b + c]; nrm[a + c] = v; nrm[b + c] = v; }
      }
      this.geo.attributes.normal.needsUpdate = true;
      // normalise the merged seam normals
      for (let j = 0; j < R; j++) for (const o of [(j * (S + 1)) * 3, (j * (S + 1) + S) * 3]) {
        const l = Math.hypot(nrm[o], nrm[o + 1], nrm[o + 2]) || 1; nrm[o] /= l; nrm[o + 1] /= l; nrm[o + 2] /= l;
      }
      this.geo.boundingSphere = new THREE.Sphere(new V(0, 2, 0), 30);
    }
  }
  G.Tube = Tube;

  G.node = function (x, y, z, w, h, yo, patch, belly, col) {
    return { p: new V(x, y, z), w, h, yo: yo || 0, patch: patch === undefined ? 1 : patch, belly: belly || 0, col: col || null };
  };

  // ---------- hoof (cloven) ----------
  G.makeHoofGeometry = function (len, wid, hgt) {
    const parts = [];
    for (const sx of [-1, 1]) {
      const g = new THREE.SphereGeometry(1, 14, 10);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const yy = Math.max(y, 0);
        let Y = yy * hgt * (1 - 0.55 * G.sstep(-0.2, 1, z));
        const X = x * wid * 0.5 * (1 - 0.15 * Math.max(z, 0)) + sx * wid * 0.27;
        const Z = z * len * 0.5 + len * 0.05;
        p.setXYZ(i, X, Y, Z);
      }
      g.computeVertexNormals();
      parts.push(g);
    }
    const merged = THREE.BufferGeometryUtils.mergeGeometries(parts.map(g => g.toNonIndexed()));
    return merged;
  };

  // ---------- ear ----------
  G.makeEarGeometry = function (len, wid) {
    const g = new THREE.SphereGeometry(1, 12, 10);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      // leaf: base at origin, extends +x, thin in z
      const u = (y + 1) / 2;                            // 0..1 along length
      const wd = Math.sin(Math.PI * Math.pow(u, 0.75)) * wid;
      p.setXYZ(i, z * wd * 0.0 + x * wd, u * len, z * 0.006 * (1 - u * 0.5) + 0.004 * Math.sin(u * 3));
    }
    g.computeVertexNormals();
    return g;
  };

  // ---------- coat shader ----------
  G.makeCoatMaterial = function (cfg) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.0, vertexColors: true });
    const U = {
      uCell: { value: cfg.cell }, uLine: { value: cfg.line }, uWarp: { value: cfg.warp }, uSeed: { value: cfg.seed },
      uA: { value: new V(...cfg.a) }, uB: { value: new V(...cfg.b) }, uLineCol: { value: new V(...cfg.lineCol) },
      uCream: { value: new V(...cfg.cream) }, uMode: { value: cfg.mode }, uBlot: { value: cfg.blot }
    };
    mat.userData.U = U;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aRest; attribute vec2 aInfo; varying vec3 vRest; varying vec2 vInfo;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = aRest; vInfo = aInfo;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vRest; varying vec2 vInfo;
          uniform float uCell, uLine, uWarp, uSeed, uMode, uBlot;
          uniform vec3 uA, uB, uLineCol, uCream;
          vec3 h33(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453123); }
          float h31(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
          float vn3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
            return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x), mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                       mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x), mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y), f.z); }
          void vor(vec3 x, out float f1, out float f2, out vec3 id){
            vec3 p = floor(x), f = fract(x); f1 = 8.; f2 = 8.; id = vec3(0.);
            for (int k=-1;k<=1;k++) for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
              vec3 g = vec3(float(i),float(j),float(k));
              vec3 o = h33(p+g+uSeed);
              vec3 r = g + 0.08 + 0.84*o - f;
              float d = dot(r,r);
              if (d < f1){ f2 = f1; f1 = d; id = p+g; } else if (d < f2){ f2 = d; }
            }
            f1 = sqrt(f1); f2 = sqrt(f2);
          }
          vec3 coat(vec3 rest, vec2 info){
            vec3 q = rest / uCell;
            q += uWarp * (vec3(vn3(q*1.7+3.1), vn3(q*1.7+7.7), vn3(q*1.7+1.3)) - 0.5);
            float f1, f2; vec3 id; vor(q, f1, f2, id);
            float edge = f2 - f1;
            float aa = fwidth(edge) + 0.002;
            float hv = h31(id + uSeed);
            vec3 pcol = mix(uA, uB, hv);
            pcol *= 0.80 + 0.40*smoothstep(0.0, 0.75, f1) * 0.7 + 0.12*vn3(rest*9.0);
            float m;
            if (uMode < 0.5) {            // polygonal network (reticulated)
              m = smoothstep(uLine, uLine + aa, edge);
            } else {                       // rounded blotches (calf)
              float rad = uBlot * (0.62 + 0.55*h31(id*1.37 + 5.0));
              m = 1.0 - smoothstep(rad - 0.04, rad + 0.05, f1 + 0.0*edge);
              m *= smoothstep(uLine*0.5, uLine*0.5 + aa, edge);
            }
            vec3 c = mix(uLineCol, pcol, m);
            // fur grain
            c *= 0.93 + 0.14 * vn3(rest * 55.0);
            c = mix(uCream, c, clamp(info.x, 0.0, 1.0));
            c = mix(c, uCream * 0.95, info.y * 0.8);
            return c;
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb = coat(vRest, vInfo) * vColor.rgb;`);
    };
    mat.customProgramCacheKey = () => 'coat' + cfg.mode;
    return mat;
  };
})();
