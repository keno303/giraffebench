// Choreography: simulates the whole 20 s sequence once (deterministic, fixed time step), then plays it back.
(function (G) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4;
  const AX = new V3(1, 0, 0);
  const LOOP = 20, DT = 1 / 60, PRE = 3.0;
  G.LOOP = LOOP;
  const wrapPi = (a) => G.wrapPi(a);

  // ------------------------------------------------------------------ timeline (seconds)
  const TL = {
    decelStart: 3.5, stop: 5.4,          // mother arrives
    splayUp: [5.1, 6.7], neckDown: [5.9, 7.3],
    sips: [[8.25, 8.85, 0.17], [9.65, 10.2, 0.2]],
    lift: [10.9, 12.0],                   // head back up
    splayDown: [11.2, 12.7],
    leave: 11.9, accel: 1.6,
    stumble: 14.0
  };
  G.TL = TL;
  const V_IN = 1.8, V_OUT = 1.8;

  // ------------------------------------------------------------------ paths
  const WATER_Y = G.POND.level;
  const STOP = new V3(-2.15, 0, 3.55);
  const H_DRINK = 2.07;      // heading (rad) while drinking
  const curveA = new THREE.CatmullRomCurve3([
    new V3(-23, 0, 10.5), new V3(-17, 0, 9.0), new V3(-11, 0, 7.2), new V3(-6.2, 0, 5.4), STOP.clone()
  ], false, 'centripetal');
  const curveB = new THREE.CatmullRomCurve3([
    STOP.clone(), new V3(-0.9, 0, 4.2), new V3(1.8, 0, 4.7), new V3(5.4, 0, 4.9), new V3(9.0, 0, 3.6), new V3(12.6, 0, 0.6), new V3(16.5, 0, -3.8), new V3(20.5, 0, -9.5)
  ], false, 'centripetal');
  G.PATH_POINTS = curveA.getSpacedPoints(100).concat(curveB.getSpacedPoints(100));
  const LA = curveA.getLength(), LB = curveB.getLength();
  function pathAt(s, out) {
    if (s < LA) { curveA.getPointAt(G.clamp(s / LA, 0, 1), out); return curveA.getTangentAt(G.clamp(s / LA, 0, 1)); }
    const u = G.clamp((s - LA) / LB, 0, 1);
    curveB.getPointAt(u, out); return curveB.getTangentAt(u);
  }

  // ------------------------------------------------------------------ foot orientation
  const _n = new V3(), _z = new V3(), _x = new V3(), _m = new M4(), _qp = new Q(), UP = new V3(0, 1, 0);
  function footQuat(x, z, yaw, u, out) {
    G.normalAt(x, z, _n);
    _n.lerp(UP, 0.2).normalize();
    _z.set(Math.sin(yaw), 0, Math.cos(yaw));
    _z.addScaledVector(_n, -_z.dot(_n)).normalize();
    _x.crossVectors(_n, _z);
    _m.makeBasis(_x, _n, _z);
    out.setFromRotationMatrix(_m);
    if (u > 0) {
      const p = 0.62 * Math.sin(Math.PI * u) * (1 - 0.45 * u);
      out.multiply(_qp.setFromAxisAngle(AX, p));
    }
    return out;
  }

  // ------------------------------------------------------------------ record layout
  const K = 37;
  const F0 = 6;   // feet start
  const I_NA = 26, I_NY = 27, I_HE = 28, I_JAW = 29, I_SW = 30, I_GP = 31, I_EN = 32, I_MX = 33;

  class Director {
    constructor(scene, mother, calf, water) {
      this.scene = scene; this.mother = mother; this.calf = calf; this.water = water;
      this.N = Math.round(LOOP / DT) + 2;
      this.rec = [new Float32Array(this.N * K), new Float32Array(this.N * K)];
      this.simulate();
      this.rockInfo = null;
      if (this.stumble.tx !== undefined) {
        const st = this.stumble, fx = Math.sin(st.yaw), fz = Math.cos(st.yaw);
        let best = null;
        for (let d = 0.22; d <= 1.0; d += 0.03) for (let l = -0.4; l <= 0.4; l += 0.1) {
          const x = st.tx + fx * d + fz * l, z = st.tz + fz * d - fx * l;
          let m = 1e9;
          for (let ai = 0; ai < 2; ai++) { const r = this.rec[ai]; for (let k = 0; k < this.N; k++) for (let i = 0; i < 4; i++) { const b = k * K + F0 + i * 5; if (r[b + 1] - G.heightAt(r[b], r[b + 2]) < 0.3) m = Math.min(m, Math.hypot(r[b] - x, r[b + 2] - z)); } }
          const sc = Math.hypot(d - 0.3, l * 1.5);
          if (m > 0.36 && (!best || sc < best.sc)) best = { x, z, sc };
        }
        this.rockInfo = best;
      }
      this.initFX();
      this.lastT = -1;
    }

    // -------------------------------------------------------------- simulation
    simulate() {
      const mother = this.mother, calf = this.calf;
      const wm = new G.Walker(mother.P, { thrWalk: 0.60, thrStand: 0.20, swing: 0.55, arc: 0.30, splayX: 1.3, splayZ: 0.30, splayYaw: 0.35, overshoot: 0.85, hindBack: 0.04 });
      const wc = new G.Walker(calf.P, { thrWalk: 0.40, thrStand: 0.13, swing: 0.45, arc: 0.21, splayX: 0, splayZ: 0, splayYaw: 0, overshoot: 0.85, hindBack: 0.03 });
      this.wm = wm; this.wc = wc;
      const nPre = Math.round(PRE / DT), nTot = nPre + this.N;
      // mother speed profile -> arc length
      const sStop = LA;
      const sStart = sStop - (V_IN * (TL.decelStart + PRE) + V_IN * (TL.stop - TL.decelStart) * 0.5);
      let s = sStart;
      const p = new V3(), pp = new V3();
      const hist = [];   // mother history for calf: {x,z,yaw,vx,vz}
      let yawM = 0, prev = null, gpM = 0, gpC = 0;
      let tangent = pathAt(s, p);
      yawM = Math.atan2(tangent.x, tangent.z);
      let M = { x: p.x, z: p.z };
      wm.init(M.x, M.z, yawM, V_IN);
      let cs = null;     // calf state
      const mouth = new V3(), qTmp = new Q(), e = new THREE.Euler();
      this.stumble = { t0: -1, foot: 0 };
      let tripDone = false;
      const stumbleInfo = this.stumble;
      let calfYaw = 0, cx = 0, cz = 0, cvx = 0, cvz = 0, calfInit = false;
      let sAmt = 0;
      const mRest = new V3();
      let motherA = 0, headX = 0;
      const mouthPrev = new V3();
      for (let k = 0; k < nTot; k++) {
        const t = -PRE + k * DT;
        // ---------------- mother
        let v;
        if (t < TL.decelStart) v = V_IN;
        else if (t < TL.stop) v = V_IN * (1 - G.sstep(TL.decelStart, TL.stop, t));
        else if (t < TL.leave) v = 0;
        else v = V_OUT * G.sstep(TL.leave, TL.leave + TL.accel, t);
        s += v * DT;
        const tg = pathAt(s, p);
        const vx = (p.x - M.x) / DT, vz = (p.z - M.z) / DT;
        M.x = p.x; M.z = p.z;
        let tgtYaw = Math.atan2(tg.x, tg.z);
        if (t < TL.leave) tgtYaw = tgtYaw + wrapPi(H_DRINK - tgtYaw) * G.sstep(TL.decelStart + 0.4, TL.stop, t);
        else tgtYaw = tgtYaw;
        const lam = t < TL.leave ? 2.5 : 1.6;
        const dy = wrapPi(tgtYaw - yawM);
        const yr = G.clamp(dy * lam, -0.8, 0.8);
        yawM += yr * DT;
        const splay = G.sstep(TL.splayUp[0], TL.splayUp[1], t) * (1 - G.sstep(TL.splayDown[0], TL.splayDown[1], t));
        const ctlM = { x: M.x, z: M.z, yaw: yawM, vx, vz, splay, drop: 0.5 * splay, dropH: 0.15 * splay, yawRate: yr, urgency: 0 };
        wm.update(DT, ctlM);
        // mother pose to rig
        this.poseRoot(mother, wm);
        // neck
        const spd = Math.hypot(vx, vz);
        gpM += spd * DT / 2.15;
        const walkF = G.sstep(0.2, 1.0, spd);
        const dn = G.sstep(TL.neckDown[0], TL.neckDown[1], t) * (1 - G.sstep(TL.lift[0], TL.lift[1], t));
        let sway = 0.07 * Math.sin(gpM * G.TAU - 0.9) * walkF;
        let yawN = 0.3 * Math.sin(t * 0.85) * (1 - walkF) * (1 - dn) * G.sstep(TL.stop, TL.stop + 0.6, t) * (1 - G.sstep(TL.neckDown[0] - 0.2, TL.neckDown[0] + 0.6, t));
        let A = 0.05 * Math.sin(t * 1.3) * (1 - walkF);
        let headExtra = 0.0, jaw = 0.02;
        if (dn > 0.001) {
          // mouth target: water surface (with sips)
          mother.setNeck(0, 0, 0, 0, 0);
          mother.head.updateWorldMatrix(true, false);
          mother.mouthWorld(mRest);
          let tgt = WATER_Y - 0.018;
          let lift = 0;
          for (const sp of TL.sips) {
            if (t > sp[0] && t < sp[1]) lift = Math.max(lift, sp[2] * Math.sin(Math.PI * (t - sp[0]) / (sp[1] - sp[0])));
          }
          // final lift: head rises
          const rise = G.sstep(TL.lift[0], TL.lift[1], t);
          const baseY = G.lerp(mRest.y, tgt + lift, G.sstep(0, 1, dn / Math.max(0.0001, 1)));
          const targetY = dn < 0.999 ? G.lerp(mRest.y, tgt + lift, dn) : tgt + lift;
          A = this.solveNeck(mother, targetY, -0.4, 2.6, yawN, headExtra);
          mother.head.updateWorldMatrix(true, false); mother.mouthWorld(mouth);
          const bedY = G.heightAt(mouth.x, mouth.z) + 0.022;
          if (dn > 0.999 && bedY > targetY) A = this.solveNeck(mother, bedY, -0.4, 2.6, yawN, headExtra);
          jaw = 0.05 + 0.10 * (1 - G.sstep(0.9, 1.0, dn)) * 0 + (lift > 0.02 ? 0.12 : 0.1) * dn;
          if (t > TL.sips[0][0] && t < TL.sips[0][1] || t > TL.sips[1][0] && t < TL.sips[1][1]) jaw = 0.02;
        }
        mother.setNeck(A, yawN, headExtra, jaw, sway);
        mother.head.updateWorldMatrix(true, false);
        mother.mouthWorld(mouth);
        hist.push({ x: M.x, z: M.z, yaw: yawM, vx, vz });
        if (t >= 0) this.record(0, k - nPre, wm, [A, yawN, headExtra, jaw, sway, gpM, walkF], mouth);

        // ---------------- calf
        const lag = 0.5;
        const hi = Math.max(0, k - Math.round(lag / DT));
        const hm = hist[hi];
        const fx = Math.sin(hm.yaw), fz = Math.cos(hm.yaw);
        const rx = Math.cos(hm.yaw) * -1, rz = Math.sin(hm.yaw);    // right = -left; left=(cos,-sin)
        const Dx = hm.x + rx * 1.8 - fx * 0.95, Dz = hm.z + rz * 1.8 - fz * 0.95;
        if (!calfInit) {
          calfInit = true; cx = Dx; cz = Dz; cvx = hm.vx; cvz = hm.vz; calfYaw = hm.yaw;
          wc.init(cx, cz, calfYaw, Math.hypot(cvx, cvz));
        }
        // stumble envelope
        const tripT = stumbleInfo.t0;
        let urg = 0, early = 0, late = 0;
        sAmt = 0;
        if (tripT >= 0) {
          const q = t - (tripT + 0.18);
          if (q > 0) { sAmt = G.sstep(0, 0.28, q) * (1 - G.sstep(0.5, 1.7, q)); early = G.sstep(0, 0.3, q) * (1 - G.sstep(0.3, 0.65, q)); late = G.sstep(0.3, 0.75, q) * (1 - G.sstep(0.9, 1.9, q)); }
          urg = sAmt > 0.05 ? 0.85 : 0;
        }
        const dx = Dx - cx, dz = Dz - cz;
        const dist = Math.hypot(dx, dz);
        let vdx = hm.vx + dx * 1.6, vdz = hm.vz + dz * 1.6;
        let vmax = 1.85 * (1 - 0.8 * sAmt);
        if (dist < 0.12 && Math.hypot(hm.vx, hm.vz) < 0.2) { vdx = dx * 1.2; vdz = dz * 1.2; }
        const vm = Math.hypot(vdx, vdz);
        if (vm > vmax) { vdx *= vmax / vm; vdz *= vmax / vm; }
        // acceleration limit
        const ax = vdx - cvx, az = vdz - cvz, am = Math.hypot(ax, az), amax = 3.2 * DT * (1 + sAmt);
        if (am > amax) { cvx += ax / am * amax; cvz += az / am * amax; } else { cvx = vdx; cvz = vdz; }
        cx += cvx * DT; cz += cvz * DT;
        const cspd = Math.hypot(cvx, cvz);
        let tYaw = cspd > 0.35 ? Math.atan2(cvx, cvz) : hm.yaw + 0.25;
        const cdy = wrapPi(tYaw - calfYaw);
        const cyr = G.clamp(cdy * 3.0, -1.6, 1.6);
        calfYaw += cyr * DT;
        // trip trigger: first swing of front-left foot starting after the stumble time
        let shortStep = null, lowStep = null;
        if (!tripDone && t >= TL.stumble && cspd > 0.6) {
          shortStep = { i: 0, k: 0.42 }; lowStep = { i: 0, k: 0.3 };
        }
        const before = wc.feet[0].swing;
        const ctlC = { x: cx, z: cz, yaw: calfYaw, vx: cvx, vz: cvz, splay: 0, drop: 0.40 * sAmt, dropH: 0.07 * sAmt, pitchAdd: 0.0, rollAdd: 0.16 * sAmt, urgency: urg, yawRate: cyr, shortStep, lowStep, snap: sAmt > 0.01 };
        wc.update(DT, ctlC);
        if (!tripDone && shortStep && !before && wc.feet[0].swing) {
          tripDone = true; stumbleInfo.t0 = t;
          stumbleInfo.tx = wc.feet[0].tx; stumbleInfo.tz = wc.feet[0].tz; stumbleInfo.yaw = calfYaw;
        }
        this.poseRoot(calf, wc);
        gpC += cspd * DT / 1.45;
        const walkC = G.sstep(0.2, 1.0, cspd);
        const swayC = 0.09 * Math.sin(gpC * G.TAU - 0.9) * walkC;
        // calf head: looks at mother, gentle idle, counter-balance during the stumble
        const toMx = hm.x - cx, toMz = hm.z - cz;
        const left = [Math.cos(calfYaw), -Math.sin(calfYaw)];
        const angToM = Math.atan2(toMx * left[0] + toMz * left[1], toMx * Math.sin(calfYaw) + toMz * Math.cos(calfYaw));
        const yawC = G.clamp(angToM * 0.5, -0.7, 0.7) * (1 - walkC * 0.6) + 0.12 * Math.sin(t * 1.1 + 1) * (1 - walkC);
        const Ac = 0.08 * Math.sin(t * 1.7) * (1 - walkC) + 0.12 * (1 - G.sstep(TL.decelStart, TL.stop, t)) * 0 + 0.5 * early - 0.55 * late;
        const headC = 0.1 * Math.sin(t * 1.5) + 0.25 * early - 0.35 * late;
        calf.setNeck(Ac, yawC, headC, 0.02, swayC);
        calf.head.updateWorldMatrix(true, false);
        calf.mouthWorld(mouth);
        if (t >= 0) this.record(1, k - nPre, wc, [Ac, yawC, headC, 0.02, swayC, gpC, walkC], mouth);
      }
      // gentle reset so first frame/last frame are consistent
    }

    solveNeck(g, targetY, lo, hi, yawN, headExtra) {
      const v = this._sv || (this._sv = new V3());
      for (let it = 0; it < 16; it++) {
        const mid = (lo + hi) * 0.5;
        g.setNeck(mid, yawN, headExtra, 0, 0);
        g.head.updateWorldMatrix(true, false);
        g.mouthWorld(v);
        if (v.y > targetY) lo = mid; else hi = mid;
      }
      return (lo + hi) * 0.5;
    }

    poseRoot(g, w) {
      g.root.position.set(w.pos.x, w.y, w.pos.z);
      g.root.rotation.set(-w.pitch, w.yaw, w.roll, 'YXZ');
      g.root.updateMatrixWorld(false);
    }

    record(ai, k, w, neck, mouth) {
      if (k < 0 || k >= this.N) return;
      const r = this.rec[ai], o = k * K;
      r[o] = w.pos.x; r[o + 1] = w.y; r[o + 2] = w.pos.z; r[o + 3] = w.yaw; r[o + 4] = w.pitch; r[o + 5] = w.roll;
      for (let i = 0; i < 4; i++) {
        const f = w.feet[i], b = o + F0 + i * 5;
        r[b] = f.x; r[b + 1] = f.y; r[b + 2] = f.z; r[b + 3] = f.yaw; r[b + 4] = f.swing ? f.u : 0;
      }
      r[o + I_NA] = neck[0]; r[o + I_NY] = neck[1]; r[o + I_HE] = neck[2]; r[o + I_JAW] = neck[3]; r[o + I_SW] = neck[4]; r[o + I_GP] = neck[5]; r[o + I_EN] = neck[6];
      r[o + I_MX] = mouth.x; r[o + I_MX + 1] = mouth.y; r[o + I_MX + 2] = mouth.z;
    }

    // -------------------------------------------------------------- playback
    sample(ai, t, out) {
      const r = this.rec[ai];
      let f = G.clamp(t / DT, 0, this.N - 2);
      const i0 = Math.floor(f), a = f - i0;
      const o0 = i0 * K, o1 = o0 + K;
      for (let j = 0; j < K; j++) {
        let v0 = r[o0 + j], v1 = r[o1 + j];
        const isYaw = j === 3 || (j >= F0 && j < F0 + 20 && (j - F0) % 5 === 3);
        out[j] = isYaw ? v0 + wrapPi(v1 - v0) * a : v0 + (v1 - v0) * a;
      }
      // swing u: if one of the frames is planted (0), avoid interpolating from 0 -> mid across a lift/land
      for (let i = 0; i < 4; i++) {
        const b = F0 + i * 5 + 4;
        const u0 = r[o0 + b], u1 = r[o1 + b];
        out[b] = (u0 === 0 && u1 === 0) ? 0 : (u0 === 0 ? u1 * a : (u1 === 0 ? G.lerp(u0, 1, a) : out[b]));
      }
      return out;
    }

    pose(g, s, t) {
      g.root.position.set(s[0], s[1], s[2]);
      g.root.rotation.set(-s[4], s[3], s[5], 'YXZ');
      g.root.updateMatrixWorld(true);
      const inv = this._inv || (this._inv = new M4());
      inv.copy(g.root.matrixWorld).invert();
      const rq = g.root.quaternion.clone().invert();
      const feet = [];
      for (let i = 0; i < 4; i++) {
        const b = F0 + i * 5;
        const gw = new V3(s[b], s[b + 1], s[b + 2]);
        const qw = footQuat(s[b], s[b + 2], s[b + 3], s[b + 4], new Q());
        feet.push({ g: gw.applyMatrix4(inv), q: qw.premultiply(rq) });
      }
      g.poseLegsLocal(feet);
      g.setNeck(s[I_NA], s[I_NY], s[I_HE], s[I_JAW], s[I_SW]);
      const en = s[I_EN];
      g.setTail(t, 0.3 + en * 0.7);
      g.root.updateMatrixWorld(true);
    }

    // -------------------------------------------------------------- effects
    initFX() {
      const N = 220;
      this.dropMax = N;
      const geo = new THREE.IcosahedronGeometry(1, 1);
      const mat = new THREE.MeshStandardMaterial({ color: G.lin(0.75, 0.85, 0.9), roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.8, envMapIntensity: 1.5 });
      this.drops = new THREE.InstancedMesh(geo, mat, N);
      this.drops.frustumCulled = false;
      this.drops.count = 0;
      this.scene.add(this.drops);
      this.dp = [];   // active particles
      this.fxT = 0; this.fxRng = G.rng(77); this.wet = 0; this.touching = false; this.touchCool = 0;
      this.prevMouth = new V3(); this.hasPrev = false;
      this.stA = new Float32Array(K); this.stB = new Float32Array(K);
    }

    resetFX() {
      this.dp.length = 0; this.fxT = 0; this.fxRng = G.rng(77); this.wet = 0; this.touching = false; this.touchCool = 0; this.hasPrev = false;
      this.water.ripples.reset();
    }

    fxStep(t, mouth) {
      const rip = this.water.ripples, rnd = this.fxRng;
      const L = G.POND.level;
      let vel = new V3();
      if (this.hasPrev) vel.subVectors(mouth, this.prevMouth).divideScalar(DT);
      this.prevMouth.copy(mouth); this.hasPrev = true;
      const inWater = mouth.y < L + 0.025;
      const overPond = G.pondR(mouth.x, mouth.z) < 1.0;
      if (inWater && overPond) {
        if (!this.touching) { rip.impulse(mouth.x, mouth.z, 0.020, 0.10); this.touchCool = 0; }
        this.touching = true;
        this.touchCool -= DT;
        if (this.touchCool <= 0) {
          rip.impulse(mouth.x + (rnd() - 0.5) * 0.08, mouth.z + (rnd() - 0.5) * 0.08, 0.007 + 0.004 * rnd(), 0.07);
          this.touchCool = 0.16 + rnd() * 0.12;
        }
        this.wet = 1;
      } else {
        if (this.touching && overPond) rip.impulse(mouth.x, mouth.z, 0.012, 0.09);   // leaving the surface
        this.touching = false;
        this.wet = Math.max(0, this.wet - DT / 2.6);
      }
      // drips: water runs off the muzzle when the head is raised
      if (this.wet > 0 && !inWater && mouth.y > L + 0.03) {
        const rate = 46 * this.wet;
        let n = rate * DT; n = Math.floor(n) + (rnd() < n - Math.floor(n) ? 1 : 0);
        for (let i = 0; i < n && this.dp.length < this.dropMax; i++) {
          this.dp.push({
            p: new V3(mouth.x + (rnd() - 0.5) * 0.09, mouth.y - 0.03 - rnd() * 0.02, mouth.z + (rnd() - 0.5) * 0.09),
            v: new V3(vel.x * 0.3 + (rnd() - 0.5) * 0.15, Math.min(vel.y, 1.0) * 0.2 - rnd() * 0.1, vel.z * 0.3 + (rnd() - 0.5) * 0.15),
            r: 0.015 + rnd() * 0.011, life: 0, splash: false
          });
        }
      }
      for (let i = this.dp.length - 1; i >= 0; i--) {
        const d = this.dp[i];
        d.v.y -= 9.81 * DT;
        d.p.addScaledVector(d.v, DT);
        d.life += DT;
        const gy = Math.max(L, G.heightAt(d.p.x, d.p.z));
        if (d.p.y < gy + 0.005 && d.v.y < 0) {
          const inPond = G.pondR(d.p.x, d.p.z) < 1.0 && G.heightAt(d.p.x, d.p.z) < L;
          if (inPond && !d.splash) {
            rip.impulse(d.p.x, d.p.z, 0.010 + d.r * 0.4, 0.06);
            if (d.r > 0.012 && rnd() < 0.7) {
              for (let k = 0; k < 2; k++) this.dp.push({ p: new V3(d.p.x, L + 0.01, d.p.z), v: new V3((rnd() - 0.5) * 0.5, 0.8 + rnd() * 0.8, (rnd() - 0.5) * 0.5), r: 0.005 + rnd() * 0.003, life: 0, splash: true });
            }
          }
          this.dp.splice(i, 1);
        } else if (d.life > 4) this.dp.splice(i, 1);
      }
    }

    updateFX(t, mouth) {
      if (t < this.lastT - 0.0001 || this.lastT < 0) { this.resetFX(); this.fxT = 0; }
      if (t - this.fxT > 0.3) {
        // fast-forward (seek)
        const was = this.fxT;
        this.fxT = Math.max(0, was);
      }
      const rip = this.water.ripples;
      let guard = 0;
      const s = this.stA;
      while (this.fxT + DT <= t && guard < 1300) {
        this.fxT += DT; guard++;
        this.sample(0, this.fxT, s);
        this._mv = this._mv || new V3();
        this._mv.set(s[I_MX], s[I_MX + 1], s[I_MX + 2]);
        this.fxStep(this.fxT, this._mv);
        rip.stepOnce();
      }
      rip.tex.needsUpdate = true;
      // instance matrices
      const m4 = new M4(), q = new Q(), sc = new V3(), pos = new V3();
      const n = this.dp.length;
      for (let i = 0; i < n; i++) {
        const d = this.dp[i];
        const stretch = 1 + Math.min(1.2, Math.abs(d.v.y) * 0.12);
        sc.set(d.r, d.r * stretch, d.r);
        m4.compose(d.p, q.identity(), sc);
        this.drops.setMatrixAt(i, m4);
      }
      this.drops.count = n;
      this.drops.instanceMatrix.needsUpdate = true;
    }


    // -------------------------------------------------------------- self-test (used during development, no UI)
    verify() {
      const res = { footSlide: 0, footBelowGround: 1e9, overStretch: 0, jointBelowGround: 1e9, minGap: 1e9, minGapT: 0, mouthBelowBed: 1e9, rockClear: 1e9 };
      const segDist = (p1, q1, p2, q2) => {
        const d1 = new V3().subVectors(q1, p1), d2 = new V3().subVectors(q2, p2), r = new V3().subVectors(p1, p2);
        const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
        let s, t;
        const c = d1.dot(r), b = d1.dot(d2), den = a * e - b * b;
        s = den > 1e-9 ? G.clamp((b * f - c * e) / den, 0, 1) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = G.clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = G.clamp((b - c) / a, 0, 1); }
        const c1 = p1.clone().addScaledVector(d1, s), c2 = p2.clone().addScaledVector(d2, t);
        return c1.distanceTo(c2);
      };
      const caps = (g, torsoR) => {
        const w = (x, y, z) => g.root.localToWorld(new V3(x, y, z));
        const list = [];
        list.push([w(0, 0.15, -g.P.Lb / 2), w(0, 0.2, g.P.Lb / 2 + 0.1), torsoR]);
        const nb = g.neckBones;
        for (let i = 0; i < 7; i++) {
          const a = nb[i].getWorldPosition(new V3()), b = nb[i + 1].getWorldPosition(new V3());
          list.push([a, b, g.P.neck.rx[i] * 0.95]);
        }
        const hp = nb[7].getWorldPosition(new V3()), mp = g.mouthWorld(new V3());
        list.push([hp, mp, g.P.head.keys[2].rx * 0.9]);
        g.legs.forEach(L => {
          const J = g.root.localToWorld(L.J.clone()), F = g.root.localToWorld(L.F.clone());
          const K = g.root.localToWorld(L.K.clone());
          if (L.S) { const S = g.root.localToWorld(L.S.clone()); list.push([J, S, L.spec.rUp[1]]); list.push([S, K, L.spec.rShin[1]]); } else list.push([J, K, L.spec.rUp[1]]);
          list.push([K, F, L.spec.rCan[1]]);
        });
        return list;
      };
      let prevF = null;
      const s0 = new Float32Array(K), s1 = new Float32Array(K);
      const joints = [];
      for (let k = 1; k < this.N - 2; k++) {
        const t = k * DT;
        for (let ai = 0; ai < 2; ai++) {
          const r = this.rec[ai];
          for (let i = 0; i < 4; i++) {
            const b = k * K + F0 + i * 5, a = b - K;
            if (r[b + 4] === 0 && r[a + 4] === 0) res.footSlide = Math.max(res.footSlide, Math.hypot(r[b] - r[a], r[b + 1] - r[a + 1], r[b + 2] - r[a + 2]));
            res.footBelowGround = Math.min(res.footBelowGround, r[b + 1] - G.heightAt(r[b], r[b + 2]));
          }
        }
        if (k % 3 === 0) {
          this.apply(t);
          const cm = caps(this.mother, 0.30), cc = caps(this.calf, 0.20);
          let m = 1e9;
          for (const A of cm) for (const B of cc) m = Math.min(m, segDist(A[0], A[1], B[0], B[1]) - A[2] - B[2]);
          if (m < res.minGap) { res.minGap = m; res.minGapT = t; }
          [this.mother, this.calf].forEach(g => {
            g.legs.forEach(L => {
              const Kw = g.root.localToWorld(L.K.clone());
              res.jointBelowGround = Math.min(res.jointBelowGround, Kw.y - 0.04 - G.heightAt(Kw.x, Kw.z));
              if (L.S) { const Sw = g.root.localToWorld(L.S.clone()); res.jointBelowGround = Math.min(res.jointBelowGround, Sw.y - 0.06 - G.heightAt(Sw.x, Sw.z)); }
              const Jw = g.root.localToWorld(L.J.clone()), Fw = g.root.localToWorld(L.F.clone());
              const lim = L.front ? (L.spec.L1 + L.spec.L2) : (L.spec.a + L.spec.b + L.spec.c);
              res.overStretch = Math.max(res.overStretch, Jw.distanceTo(Fw) / ((L.front ? lim : this.hindReachOf(g)) ));
            });
            const mw = g.mouthWorld(new V3());
            res.mouthBelowBed = Math.min(res.mouthBelowBed, mw.y - G.heightAt(mw.x, mw.z));
            const hw = g.head.getWorldPosition(new V3());
            res.mouthBelowBed = Math.min(res.mouthBelowBed, hw.y - 0.1 - G.heightAt(hw.x, hw.z));
          });
        }
      }
      if (this.rockInfo) {
        const r = this.rec[1];
        for (let k = 0; k < this.N; k++) for (let i = 0; i < 4; i++) {
          const b = k * K + F0 + i * 5;
          res.rockClear = Math.min(res.rockClear, Math.hypot(r[b] - this.rockInfo.x, r[b + 2] - this.rockInfo.z));
        }
      }
      res.stumbleT = this.stumble.t0;
      return res;
    }
    hindReachOf(g) { return g.P.hind.a + g.P.hind.b + g.P.hind.c; }

    apply(t) {
      t = ((t % LOOP) + LOOP) % LOOP;
      const a = this.stA;
      const sm = this.sample(0, t, a);
      this.pose(this.mother, sm, t);
      const mouth = new V3(sm[I_MX], sm[I_MX + 1], sm[I_MX + 2]);
      this.mouth = mouth;
      const b = new Float32Array(K);
      this.sample(1, t, b);
      this.pose(this.calf, b, t + 3.0);
      // dissolve at the loop seam
      this.mother.uFade.value = G.sstep(0.0, 1.2, t) * (1 - G.sstep(18.4, 19.8, t));
      this.calf.uFade.value = G.sstep(0.2, 1.6, t) * (1 - G.sstep(18.4, 19.8, t));
      this.mother.root.visible = this.mother.uFade.value > 0.001;
      this.calf.root.visible = this.calf.uFade.value > 0.001;
      // ear flicks (deterministic)
      const flick = (tt, list) => { let v = 0; for (const f of list) { const d = tt - f; if (d > 0 && d < 0.8) v += Math.exp(-d * 5) * Math.sin(d * 38); } return v; };
      const fm = flick(t, [2.4, 7.9, 9.1, 13.6, 16.8]), fc = flick(t, [1.3, 6.2, 11.1, 15.9]);
      this.mother.setEars(0.12 * Math.sin(t * 0.7) + 0.3 * fm, -0.1 * Math.sin(t * 0.6) + 0.2 * flick(t, [3.9, 10.4]), fm, flick(t, [3.9, 10.4]));
      this.calf.setEars(0.2 * Math.sin(t * 0.9) + 0.4 * fc, 0.15 * Math.sin(t * 1.1) + 0.3 * flick(t, [5.0, 12.2, 17.5]), fc, flick(t, [5.0, 12.2, 17.5]));
      this.updateFX(t, mouth);
      this.lastT = t;
    }
  }
  G.Director = Director;
})(window.G);
