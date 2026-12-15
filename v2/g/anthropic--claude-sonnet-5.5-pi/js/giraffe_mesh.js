// Meshes for the giraffe (extends Giraffe from giraffe.js)
(function () {
  const G = window.G;
  const V = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4;
  const P = G.Giraffe.prototype;
  const { lerp, clamp } = G;
  const DARK = [0.17, 0.10, 0.06];

  function mk(geo, mat, shadow = true) {
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; return m;
  }

  P.build = function (scene) {
    const sp = this.spec, g = this.group = new THREE.Group();
    this.mat = G.makeCoatMaterial(sp.coat);
    const darkMat = this.darkMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.06, 0.04, 0.03), roughness: 0.9 });
    const hoofMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.045, 0.04, 0.036), roughness: 0.55, metalness: 0.0 });
    // body tube: 5 torso nodes + neck nodes (N0..NK)
    const K = sp.neck.K;
    this.nBody = sp.torso.length + K + 1;
    this.body = new G.Tube(this.nBody, 4, 22, {});
    this.bodyNodes = [];
    for (let i = 0; i < this.nBody; i++) this.bodyNodes.push(G.node(0, 0, 0, 0.1, 0.1, 0, 1, 1));
    this.bodyMesh = mk(this.body.geo, this.mat); g.add(this.bodyMesh);
    // mane (dark ridge along neck top)
    this.mane = new G.Tube(K + 2, 3, 6, {});
    this.maneNodes = []; for (let i = 0; i < K + 2; i++) this.maneNodes.push(G.node(0, 0, 0, 0.02, 0.04, 0.02, 0, 0, DARK));
    this.maneMesh = mk(this.mane.geo, this.mat, false); g.add(this.maneMesh);
    // legs
    this.legT = []; this.legNodes = []; this.legMesh = []; this.hoofMesh = [];
    const hg = G.makeHoofGeometry(sp.hoof.len, sp.hoof.wid, sp.hoof.hgt);
    for (let i = 0; i < 4; i++) {
      const t = new G.Tube(10, 3, 12, {});
      this.legT.push(t);
      const nodes = []; for (let k = 0; k < 10; k++) nodes.push(G.node(0, 0, 0, 0.05, 0.05, 0, 1, 0));
      this.legNodes.push(nodes);
      const m = mk(t.geo, this.mat); g.add(m); this.legMesh.push(m);
      const h = mk(hg, hoofMat); h.matrixAutoUpdate = false; g.add(h); this.hoofMesh.push(h);
    }
    // tail
    const tn = sp.tail.n + 4;
    this.tail = new G.Tube(tn, 3, 8, {});
    this.tailNodes = []; for (let i = 0; i < tn; i++) this.tailNodes.push(G.node(0, 0, 0, 0.02, 0.02, 0, 0.8, 0, null));
    this.tailMesh = mk(this.tail.geo, this.mat); g.add(this.tailMesh);
    // head
    this.head = this._buildHead();
    g.add(this.head.root);
    scene.add(g);
  };

  P._buildHead = function () {
    const sp = this.spec, H = sp.head, root = new THREE.Group(), L = H.len;
    root.matrixAutoUpdate = false;
    const nodes = H.sec.map((s, i) => {
      const f = i / (H.sec.length - 1);
      const dark = G.sstep(0.80, 1.0, f);
      const col = [lerp(0.80, 0.30, dark), lerp(0.66, 0.26, dark), lerp(0.52, 0.24, dark)];
      return G.node(0, 0, s[0] * L, s[1], s[2], s[3], 0.25 * (1 - G.sstep(0.35, 0.8, f)), G.sstep(0.35, 0.9, f) * 0.6, col);
    });
    const tube = new G.Tube(nodes.length, 3, 20, {});
    tube.update(nodes, new V(0, 1, 0), new V(40 + sp.seed, 0, 0), 0);
    const skull = mk(tube.geo, this.mat); root.add(skull);
    // eyes
    const e = H.eye;
    const eyeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.012, 0.008, 0.006), roughness: 0.12, metalness: 0.0 });
    for (const sx of [-1, 1]) {
      const eye = mk(new THREE.SphereGeometry(e.r, 16, 12), eyeMat, false);
      eye.position.set(sx * e.x, e.y, e.z); eye.scale.set(0.75, 1, 1); root.add(eye);
      // lid / brow ridge
      const lid = mk(new THREE.SphereGeometry(e.r * 1.25, 14, 10), this.mat, false);
      lid.position.set(sx * (e.x - 0.012), e.y + 0.012, e.z - 0.005); lid.scale.set(0.5, 0.95, 1.05);
      root.add(lid);
      const eye2 = mk(new THREE.SphereGeometry(e.r * 0.85, 16, 12), eyeMat, false);
      eye2.position.set(sx * (e.x + 0.002), e.y, e.z + 0.002); eye2.scale.set(0.75, 1, 1); root.add(eye2);
      // lashes (dark thin arc)
      const lash = mk(new THREE.TorusGeometry(e.r * 1.05, e.r * 0.07, 4, 14, Math.PI), darkMat0(), false);
      lash.position.set(sx * (e.x + 0.004), e.y + 0.004, e.z); lash.rotation.set(0, sx * Math.PI / 2, Math.PI * 0.06); root.add(lash);
    }
    function darkMat0() { return new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 1 }); }
    // nostrils
    for (const sx of [-1, 1]) {
      const n = mk(new THREE.SphereGeometry(0.014, 8, 6), darkMat0(), false);
      n.position.set(sx * 0.028, H.muzzle[1] + 0.022, L * 0.965); n.scale.set(0.7, 1, 1.4); root.add(n);
    }
    // ears
    this.ears = [];
    const eg = G.makeEarGeometry(H.ear.len, H.ear.wid);
    const earMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.28, 0.14, 0.07), roughness: 0.85, side: THREE.DoubleSide });
    for (const sx of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(sx * H.ear.x, H.ear.y, H.ear.z * 1);
      const ear = mk(eg, earMat, false);
      ear.rotation.set(0, 0, 0);
      piv.add(ear);
      // base orientation: point sideways/up/back
      piv.userData = { sx, ear };
      root.add(piv); this.ears.push(piv);
    }
    // ossicones
    const O = H.ossi;
    const oMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.30, 0.20, 0.12), roughness: 0.8 });
    for (const sx of [-1, 1]) {
      const og = new THREE.CylinderGeometry(O.r * 0.78, O.r, O.len, 10, 1); og.translate(0, O.len / 2, 0);
      const m = mk(og, oMat, false);
      const piv = new THREE.Group(); piv.position.set(sx * O.x, O.y, O.z);
      piv.rotation.set(O.tilt, 0, -sx * 0.10);
      piv.add(m);
      const tuft = mk(new THREE.SphereGeometry(O.tuft, 10, 8), darkMat0(), false);
      tuft.position.set(0, O.len + O.tuft * 0.5, 0); tuft.scale.set(1, 1.5, 1); piv.add(tuft);
      root.add(piv);
    }
    if (H.len > 0.5) {   // small median horn on the adult
      const mg = new THREE.ConeGeometry(0.03, 0.05, 8); mg.translate(0, 0.025, 0);
      const m = mk(mg, oMat, false); m.position.set(0, 0.098, L * 0.2); root.add(m);
    }
    return { root, ears: this.ears };
  };

  const _m = new M4(), _x = new V(), _q = new Q(), _v = new V();
  function setBasisMatrix(mat, X, Y, Z, p) {
    mat.makeBasis(X, Y, Z); mat.setPosition(p);
  }

  P.updateMesh = function (t) {
    const sp = this.spec, K = sp.neck.K;
    const w = Math.PI * 2 / G.T;
    // ---- body nodes ----
    const nodes = this.bodyNodes, aP = this.aP;
    const s = this.tl.sOf(t);
    const pt = {};
    const nT = sp.torso.length;
    const yH = this.bodyY.H + 0.09, yS = this.bodyY.S + sp.chestUp;
    for (let i = 0; i < nT; i++) {
      const tn = sp.torso[i], nd = nodes[i];
      this.path.at(s - sp.Ls / 2 + tn[0] * sp.Ls, pt);
      const fz = tn[0];
      nd.p.set(pt.x, lerp(yH, yS, fz), pt.z);
      if (fz < 0) nd.p.y = yH + (yS - yH) * fz * 0.8;
      nd.w = tn[1]; nd.h = tn[2]; nd.yo = tn[3]; nd.patch = 1; nd.belly = 1;
    }
    for (let j = 0; j <= K; j++) {
      const nd = nodes[nT + j], r = sp.neck.rad[j];
      nd.p.copy(this.neck[j].p); nd.w = r[0]; nd.h = r[1]; nd.yo = r[2]; nd.patch = j < 5 ? 1 : 0.85; nd.belly = 1 - j / K * 0.5;
    }
    this.body.update(nodes, new V(0, 1, 0), new V(sp.seed * 1.7, 0, 0), 0);
    // mane along top of neck
    const bt = this.body, rps = bt.rps, mn = this.maneNodes;
    for (let j = 0; j <= K + 1; j++) {
      const bi = Math.min((nT - 1 + j) * rps, bt.R - 1), Uv = bt.Uv[bi], C = bt.C[bi];
      const top = bt.Hd[bi] + bt.Yo[bi] - 0.008;
      mn[j].p.set(C.x + Uv.x * top, C.y + Uv.y * top, C.z + Uv.z * top);
      const f = j / (K + 1);
      mn[j].w = 0.010 + 0.004 * (1 - f); mn[j].h = (j === 0 || j === K + 1) ? 0.01 : 0.03 + 0.022 * (1 - f);
      mn[j].yo = mn[j].h * 0.6;
    }
    // (first mane node sits on the withers; clamp index)
    this.mane.update(mn, new V(0, 1, 0), new V(0, 0, 0), 0);
    // ---- legs ----
    const lr = sp.leg, E = new V();
    for (let i = 0; i < 4; i++) {
      const front = (i & 1) === 1, lg = this.legs[i], S = this.J[i], F = this.feet[i], nds = this.legNodes[i];
      const rad = front ? lr.fore : lr.hind;
      const hoofUp = sp.hoof.hgt * 0.85;
      // hoof frame
      _m.makeRotationFromQuaternion(F.q);
      const Z = new V(0, 0, 1).applyQuaternion(F.q), Y = new V(0, 1, 0).applyQuaternion(F.q), X = new V(1, 0, 0).applyQuaternion(F.q);
      const cor = new V().copy(F.pos).addScaledVector(Y, hoofUp).addScaledVector(Z, -0.015);
      const pts = [
        new V().copy(S).addScaledVector(Y.set(0, 1, 0), 0.04),
        new V().lerpVectors(S, lg.E, 0.5), lg.E, new V().lerpVectors(lg.E, lg.K, 0.5), new V().lerpVectors(lg.E, lg.K, 0.9),
        lg.K, new V().lerpVectors(lg.K, lg.f, 0.2), new V().lerpVectors(lg.K, lg.f, 0.62), lg.f, cor];
      for (let k = 0; k < 10; k++) {
        const nd = nds[k]; nd.p.copy(pts[k]); nd.w = rad[k] * (k >= 6 ? 0.95 : 1.0); nd.h = rad[k]; nd.patch = lr.patch[k];
        nd.belly = 0;
      }
      this.legT[i].update(nds, new V(0, 0, 1), new V(i * 3.3, 0, i * 5.1 + 20), 0);
      // hoof
      const Yh = new V(0, 1, 0).applyQuaternion(F.q);
      _m.makeBasis(X.set(1, 0, 0).applyQuaternion(F.q), Yh, new V(0, 0, 1).applyQuaternion(F.q));
      _m.setPosition(F.pos);
      this.hoofMesh[i].matrix.copy(_m); this.hoofMesh[i].matrixWorldNeedsUpdate = true;
      this.hoofMesh[i].matrixWorld.copy(_m);
    }
    // ---- tail ----
    const tn = this.tailNodes, tpts = this.tailPts, nTail = sp.tail.n;
    for (let i = 0; i < tn.length; i++) {
      tn[i].p.copy(tpts[i]);
      const f = i / (tn.length - 1);
      if (i < nTail) { tn[i].w = tn[i].h = sp.tail.r0 * (1 - 0.55 * i / nTail); tn[i].col = null; tn[i].patch = i < 3 ? 1 : 0.6; }
      else {
        const k = i - nTail;
        const rr = [0.016, 0.040, 0.044, 0.012][Math.min(k, 3)] * (sp.tail.tuft / 0.3 > 0.8 ? 1 : 0.85);
        tn[i].w = tn[i].h = rr; tn[i].col = DARK; tn[i].patch = 0;
      }
    }
    // colour blending needs col on neighbours: give coat nodes white
    for (let i = 0; i < tn.length; i++) if (!tn[i].col) tn[i].col = [1, 1, 1];
    this.tail.update(tn, new V(0, 1, 0), new V(0, 40, 0), 0);
    // ---- head ----
    const hm = new M4();
    const Fh = this.headF, Uh = this.headU;
    const Xh = new V().crossVectors(Uh, Fh);
    hm.makeBasis(Xh, Uh, Fh); hm.setPosition(this.headPos);
    this.head.root.matrix.copy(hm); this.head.root.matrixWorldNeedsUpdate = true;
    for (const piv of this.ears) {
      const sx = piv.userData.sx;
      const flick = Math.pow(Math.max(0, Math.sin(w * (sx > 0 ? 5 : 7) * t + (sx > 0 ? 0.5 : 2.0))), 14) * 0.5;
      const drop = 0.25 * Math.sin(w * 2 * t + sx);
      piv.rotation.set(0.1 - flick * 0.4, 0, 0);
      piv.userData.ear.rotation.set(0, sx * (0.25 + flick * 0.5), -sx * (1.35 - drop * 0.15 - flick * 0.3));
    }
    this.head.root.updateMatrixWorld(true);
  };
})();
