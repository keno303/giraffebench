// Articulated giraffe: stateless (function of loop time) kinematics + dynamic skinned-tube meshes
(function () {
  const G = window.G;
  const V = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4;
  const { clamp, lerp, sstep } = G;
  const OFF = [0, 0.25, 0.5, 0.75];            // LH, LF, RH, RF
  const SIDE = [-1, -1, 1, 1];                  // left = -1, right = +1
  const smin = (a, b, k) => -Math.log(Math.exp(-k * a) + Math.exp(-k * b)) / k;
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const UP = new V(0, 1, 0);

  class Giraffe {
    constructor(spec, path, tl, ctl) {
      this.spec = spec; this.path = path; this.tl = tl; this.ctl = ctl;
      this.c = { D: 0, target: new V(), dip: 0, dipL: 0, dipR: 0, neckA: 0, neckB: 0, headPitch: 0, headPitchD: 0, look: 0, tail: 1, pitchF: 0, lowestMuzzle: 0 };
      this.cache = new Map();
      this.aP = {}; this.aC = {};
      this.feet = [];
      this.legs = [];
      for (let i = 0; i < 4; i++) {
        this.feet.push({ pos: new V(), w: 1, u: -1, yaw: 0, q: new Q(), planted: true });
        this.legs.push(G.newLegOut());
      }
      this.J = [new V(), new V(), new V(), new V()];       // hip/shoulder joints
      this.neck = []; for (let i = 0; i <= spec.neck.K; i++) this.neck.push({ p: new V(), th: 0, phi: 0 });
      this.headPos = new V(); this.headF = new V(1, 0, 0); this.headU = new V(0, 1, 0);
      this.muzzle = new V(); this.muzzleVel = new V(); this._pm = new V();
      this.tailPts = []; for (let i = 0; i <= spec.tail.n + 3; i++) this.tailPts.push(new V());
      this.chainLen = {
        fore: this._chain(spec.legs.fore), hind: this._chain(spec.legs.hind)
      };
      this.bodyY = { H: 0, S: 0 };
      this.tmp = { a: new V(), b: new V(), c: new V(), d: new V(), n: new V(), pole: new V(), fwd: new V() };
      this.t = -1;
    }
    _chain(L) { const W = Math.sqrt(L.c * L.c + L.p * L.p + 2 * L.c * L.p * Math.cos(L.psi0)); return L.a + L.r + W; }

    // ---------------- foot planting ----------------
    plant(i, k) {
      const key = i + 4 * (k + 100000);
      let r = this.cache.get(key);
      if (r) return r;
      const sp = this.spec, front = (i & 1) === 1;
      const tm = this.tl.tOfNu(k + OFF[i] + sp.duty / 2);
      const sm = this.tl.sOf(tm);
      const A = this.path.at(sm + (front ? sp.Ls / 2 : -sp.Ls / 2), {});
      const mod = (sp.stepMod && sp.stepMod(i, k)) || null;
      const fwd = (front ? sp.footFwd.fore : sp.footFwd.hind) + (mod ? (mod.fwd || 0) : 0);
      const lat = SIDE[i] * ((front ? sp.footLat.fore : sp.footLat.hind) + (mod ? (mod.lat || 0) : 0));
      const cx = Math.cos(A.psi), sx = Math.sin(A.psi);
      const x = A.x + cx * fwd - sx * lat, z = A.z + sx * fwd + cx * lat;
      r = { x, z, y: G.terrainH(x, z) + (mod && mod.up ? mod.up : 0), psi: A.psi, lift: mod && mod.lift !== undefined ? mod.lift : 1 };
      if (this.cache.size > 4000) this.cache.clear();
      this.cache.set(key, r);
      return r;
    }
    footAt(i, t) {
      const sp = this.spec, F = this.feet[i], front = (i & 1) === 1;
      const x = this.tl.nuOf(t) - OFF[i];
      const k = Math.floor(x), phi = x - k;
      if (phi < sp.duty) {
        const A = this.plant(i, k);
        F.pos.set(A.x, A.y, A.z); F.yaw = A.psi; F.u = -1; F.w = 1; F.wg = 1; F.planted = true;
      } else {
        const u = (phi - sp.duty) / (1 - sp.duty);
        const A = this.plant(i, k), B = this.plant(i, k + 1);
        const e = 0.5 * (u + u * u * (3 - 2 * u));
        const xx = lerp(A.x, B.x, e), zz = lerp(A.z, B.z, e);
        const lift = (front ? sp.lift.fore : sp.lift.hind) * lerp(A.lift, B.lift, u);
        const arc = Math.sin(Math.PI * Math.pow(u, 0.8));
        const yy = Math.max(G.terrainH(xx, zz), lerp(A.y, B.y, e)) + lift * arc + 0.0;
        F.pos.set(xx, yy, zz); F.yaw = A.psi + angDiff(B.psi, A.psi) * e; F.u = u; F.planted = false;
        F.w = (1 - sstep(0.0, 0.3, u)) + sstep(0.5, 1.0, u);       // support weight
        F.wg = 1 - sstep(0.0, 0.25, u) * (1 - sstep(0.75, 1.0, u));            // ground-alignment weight
      }
      const L = front ? sp.legs.fore : sp.legs.hind;
      F.psiF = L.psi0 + (F.u >= 0 ? (40 * Math.PI / 180) * Math.pow(Math.sin(Math.PI * F.u), 0.7) : 0);
      F.chain = L.a + L.r + Math.sqrt(L.c * L.c + L.p * L.p + 2 * L.c * L.p * Math.cos(F.psiF));
      return F;
    }

    // ---------------- full pose ----------------
    pose(t) {
      const sp = this.spec, c = this.c, tl = this.tl, T = this.tmp;
      this.t = t;
      c.D = 0; c.dip = 0; c.dipL = 0; c.dipR = 0; c.neckA = 0; c.neckB = 0; c.headPitch = 0; c.headPitchD = 0; c.look = 0; c.tail = 1; c.pitchF = 0;
      this.ctl(t, c);
      const s = tl.sOf(t);
      const aP = this.path.at(s - sp.Ls / 2, this.aP), aC = this.path.at(s + sp.Ls / 2, this.aC);
      for (let i = 0; i < 4; i++) this.footAt(i, t);
      // vertical placement of pelvis and shoulders
      const nuv = tl.nuOf(t);
      const roll = 0.02 * Math.sin(Math.PI * 2 * nuv) * (this.walkAmt || 1);
      for (const front of [false, true]) {
        const A = front ? aC : aP, idx = front ? [1, 3] : [0, 2];
        const jl = front ? sp.jointLat.fore : sp.jointLat.hind;
        let ws = 0, ys = 0, ymax = 1e9;
        const rx = -Math.sin(A.psi), rz = Math.cos(A.psi);
        for (const i of idx) {
          const F = this.feet[i];
          ws += F.w; ys += F.w * F.pos.y;
          const jx = A.x + rx * SIDE[i] * jl, jz = A.z + rz * SIDE[i] * jl;
          const h2 = (jx - F.pos.x) ** 2 + (jz - F.pos.z) ** 2;
          const ch = F.chain * 0.975;
          let my = F.pos.y + Math.sqrt(Math.max(ch * ch - h2, 0.05));
          if (F.u >= 0) my = lerp(my + 0.6, my, F.w);          // swinging legs may flex freely
          ymax = ymax > 1e8 ? my : smin(ymax, my, 22);
        }
        let nom = ys / Math.max(ws, 1e-3) + (front ? sp.H0.fore : sp.H0.hind);
        const gnd = G.terrainH(A.x, A.z);
        if (front) nom -= c.dip;
        let y = smin(nom, ymax, 22);
        (this.clampAmt || (this.clampAmt = {}))[front ? 'S' : 'H'] = nom - y;
        const minY = gnd + (front ? (sp.Ls > 1 ? 1.45 : 0.74) : (sp.Ls > 1 ? 1.2 : 0.7));
        if (y < minY) y = minY;
        if (front) this.bodyY.S = y; else this.bodyY.H = y;
        for (const i of idx) {
          const J = this.J[i];
          J.set(A.x + rx * SIDE[i] * jl, y + SIDE[i] * roll * jl * (front ? -1 : 1) * 4 + (front ? (SIDE[i] < 0 ? -c.dipL : -c.dipR) : 0), A.z + rz * SIDE[i] * jl);
        }
      }
      // legs
      for (let i = 0; i < 4; i++) {
        const F = this.feet[i], front = (i & 1) === 1, L = front ? sp.legs.fore : sp.legs.hind;
        const A = front ? aC : aP;
        T.fwd.set(Math.cos(A.psi), 0, Math.sin(A.psi));
        T.pole.copy(T.fwd).multiplyScalar(front ? -1 : 1);
        const psiF = F.psiF;
        G.solveLeg(L, this.J[i], F.pos, T.pole, T.fwd, psiF, this.legs[i]);
        // hoof orientation: blend between ground aligned and chain aligned
        const lg = this.legs[i];
        G.terrainN(F.pos.x, F.pos.z, T.n);
        const fw = T.a.set(Math.cos(F.yaw), 0, Math.sin(F.yaw));
        fw.addScaledVector(T.n, -fw.dot(T.n)).normalize();
        const m = new M4();
        const Xg = T.b.crossVectors(T.n, fw);
        m.makeBasis(Xg, T.n, fw);
        const qg = new Q().setFromRotationMatrix(m);
        const Xp = T.c.crossVectors(lg.Uh, lg.Fh);
        m.makeBasis(Xp, lg.Uh, lg.Fh);
        const qp = new Q().setFromRotationMatrix(m);
        F.q.copy(qp).slerp(qg, F.wg);
      }
      this.poseNeck(t, aC);
      this.poseTail(t, aP);
    }

    poseNeck(t, aC) {
      const sp = this.spec, nk = sp.neck, c = this.c, K = nk.K, l = nk.len / K;
      const yc = this.bodyY.S + sp.chestUp;
      const cf = new V(Math.cos(aC.psi), 0, Math.sin(aC.psi));
      const N0 = this.neck[0].p.set(aC.x + cf.x * sp.neckBase.fwd, yc + sp.neckBase.up, aC.z + cf.z * sp.neckBase.fwd);
      const pitchChest = Math.atan2(this.bodyY.S - this.bodyY.H, sp.Ls);
      const D = clamp(c.D, 0, 1);
      let aW = nk.walkA + c.neckA + pitchChest * 0.7, bW = nk.walkB + c.neckB, cW = nk.walkC;
      let phiW = aC.psi;
      let a = aW, b = bW, cc = cW, phi0 = phiW, etaD = nk.headPitchDrink + c.headPitchD;
      let phiHead = null;
      if (D > 0.0005) {
        const muz = sp.head.muzzle, Tg = c.target;
        const dx = Tg.x - N0.x, dz = Tg.z - N0.z, phiT = Math.atan2(dz, dx);
        const cE = Math.cos(etaD), sE = Math.sin(etaD), cP = Math.cos(phiT), sP = Math.sin(phiT);
        const Fh = [cE * cP, sE, cE * sP], Uh = [-sE * cP, cE, -sE * sP];
        const ox = Tg.x - Fh[0] * muz[2] - Uh[0] * muz[1], oy = Tg.y - Fh[1] * muz[2] - Uh[1] * muz[1], oz = Tg.z - Fh[2] * muz[2] - Uh[2] * muz[1];
        const hd = Math.hypot(ox - N0.x, oz - N0.z), dy = oy - N0.y;
        const phiO = Math.atan2(oz - N0.z, ox - N0.x);
        const cD = 4 * Math.PI / 180;
        const P = (a_, b_, out) => {
          let X = 0, Y = 0;
          for (let j = 0; j < K; j++) { const u = j / (K - 1), th = a_ + b_ * u + cD * Math.sin(Math.PI * u); X += l * Math.cos(th); Y += l * Math.sin(th); }
          out[0] = X; out[1] = Y;
        };
        let tx = hd, ty = dy; const dist0 = Math.hypot(tx, ty), maxd = nk.len * 0.985;
        if (dist0 > maxd) { tx *= maxd / dist0; ty *= maxd / dist0; }
        const dist = Math.hypot(tx, ty), tAng = Math.atan2(ty, tx), r0 = [0, 0];
        const solveA = (b_) => {
          let lo = -1.7, hi = 1.7;
          for (let it = 0; it < 28; it++) {
            const mid = 0.5 * (lo + hi); P(mid, b_, r0);
            if (Math.atan2(r0[1], r0[0]) < tAng) lo = mid; else hi = mid;
          }
          return 0.5 * (lo + hi);
        };
        let blo = -1.5, bhi = 0.0;
        P(solveA(0), 0, r0);
        let aa, bb;
        if (Math.hypot(r0[0], r0[1]) <= dist) { bb = 0; aa = solveA(0); }
        else {
          for (let it = 0; it < 28; it++) {
            const bm = 0.5 * (blo + bhi); const am = solveA(bm); P(am, bm, r0);
            if (Math.hypot(r0[0], r0[1]) > dist) bhi = bm; else blo = bm;
          }
          bb = 0.5 * (blo + bhi); aa = solveA(bb);
        }
        const aD = aa, bD = bb; 
        // blend angles
        a = lerp(aW, aD, D); b = lerp(bW, bD, D); cc = lerp(cW, cD, D);
        const dphi = angDiff(phiO, phiW);
        phi0 = phiW + dphi * D;
        phiHead = phi0;
      }
      // chain
      let X = N0.x, Y = N0.y, Z = N0.z;
      for (let j = 0; j < K; j++) {
        const u = j / (K - 1);
        const th = a + b * u + cc * Math.sin(Math.PI * u);
        const phi = phi0 + c.look * Math.pow(u, 1.2);
        this.neck[j].th = th; this.neck[j].phi = phi;
        X += l * Math.cos(th) * Math.cos(phi); Y += l * Math.sin(th); Z += l * Math.cos(th) * Math.sin(phi);
        this.neck[j + 1].p.set(X, Y, Z);
      }
      const phiE = this.neck[K - 1].phi;
      const eta = lerp(nk.headPitchWalk + c.headPitch, etaD, D);
      const cE = Math.cos(eta), sE = Math.sin(eta), cP = Math.cos(phiE), sP = Math.sin(phiE);
      this.headPos.copy(this.neck[K].p);
      this.headF.set(cE * cP, sE, cE * sP);
      this.headU.set(-sE * cP, cE, -sE * sP);
      const mz = sp.head.muzzle;
      const prev = this._pm.copy(this.muzzle);
      this.muzzle.copy(this.headPos).addScaledVector(this.headF, mz[2]).addScaledVector(this.headU, mz[1]);
    }

    poseTail(t, aP) {
      const sp = this.spec, tl = sp.tail, nuv = this.tl.nuOf(t);
      const yc = this.bodyY.H + 0.09;
      const b = this.tailPts[0];
      const cf = new V(Math.cos(aP.psi), 0, Math.sin(aP.psi)), rt = new V(-Math.sin(aP.psi), 0, Math.cos(aP.psi));
      const rump = sp.torso[2];
      b.set(aP.x + cf.x * rump[0] * sp.Ls * 0.9, yc + 0.07, aP.z + cf.z * rump[0] * sp.Ls * 0.9);
      const total = tl.n + 3;
      let th = -0.35, X = b.x, Y = b.y, Z = b.z;
      const w = Math.PI * 2 / G.T;
      for (let j = 0; j < total; j++) {
        const u = j / total;
        th = -0.35 - 1.1 * u * u - 0.25 * u;
        const sway = (0.5 * Math.sin(w * 3 * t + 0.4 - u * 2.4) + 0.2 * Math.sin(Math.PI * 2 * nuv - u * 1.5) + 0.12 * Math.sin(w * 7 * t - u * 3)) * u * 1.1 * this.c.tail;
        const seg = j < tl.n ? tl.seg : tl.tuft / 3;
        const dirx = Math.cos(th) * (-1), dy = Math.sin(th);
        X += cf.x * (-Math.cos(th)) * seg + rt.x * Math.sin(sway) * seg * Math.cos(th);
        Z += cf.z * (-Math.cos(th)) * seg + rt.z * Math.sin(sway) * seg * Math.cos(th);
        Y += dy * seg;
        this.tailPts[j + 1].set(X, Y, Z);
      }
    }
  }
  G.Giraffe = Giraffe;
})();
