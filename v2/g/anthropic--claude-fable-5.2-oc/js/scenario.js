'use strict';
// The 20 s story: mother walks in, drinks, leaves; the calf follows, stumbles once and recovers.
var Scenario = (function () {
  const Sc = {};
  const T = Terrain, ss = U.sstep;
  Sc.LOOP = 20;
  const pulse = (a, b, c, d, t) => ss(a, b, t) * (1 - ss(c, d, t));

  // call before Terrain.build(): plans everything in the horizontal plane and registers terrain bumps
  Sc.plan = function (adultModel, calfModel, opt) {
    opt = Object.assign({ obl: 0.45, standK: 1.075, R: 2.4, dip: -0.04, dipR: 0.45 }, opt || {});
    // ----- mother -----
    const mS = adultModel.S, mR = adultModel.R;
    const th = 0.10, Rp = T.pondRadius(th) * opt.standK;
    const mAng = th + Math.PI - opt.obl;
    const fm = [Math.cos(th) * Rp, Math.sin(th) * Rp], lx = mR.fSole[0] - mR.midX;
    const mStand = { x: fm[0] - Math.cos(mAng) * lx, z: fm[1] - Math.sin(mAng) * lx, ang: mAng };
    const mPath = Anim.makePath(mStand, [[3.2, 0], [5, 0.05], [8, 0]], [[0.15, 0], [1.3 * opt.R, -1 / opt.R], [3, -0.05], [9, 0]]);
    const M = { tDec: 3.85, tStop: 5.3, tPhiStop: 5.8, tGo: 13.25, tPhiGo: 13.3, v0: 1.3 };
    const mc0 = M.v0 / mS.stride;
    const mCfg = {
      v0: M.v0, path: mPath, stands: [[M.tPhiStop, M.tPhiGo]],
      s: Anim.integrate((t) => M.v0 * (1 - ss(M.tDec, M.tStop, t)) + M.v0 * ss(M.tGo, M.tGo + 1.5, t), 9, 0),
      phi: Anim.integrate((t) => (t < M.tPhiStop || t > M.tPhiGo ? mc0 : 0), 9, 0.14),
      beh(t) {
        const down = ss(6.3, 8.0, t) * (1 - ss(11.2, 12.7, t));
        const drink = pulse(7.9, 8.1, 11.1, 11.3, t);
        return {
          neckDown: down, sip: 0.04 + 0.012 * drink * Math.sin(t * 8.5),
          crouchF: 0.4 * pulse(6.4, 7.5, 11.6, 12.5, t), crouchH: 0.06 * pulse(6.4, 7.5, 11.6, 12.5, t), roll: 0,
          neckPitch: -0.1 * pulse(4.6, 5.6, 6.2, 6.6, t) + 0.06 * pulse(12.3, 12.9, 13.6, 14.6, t), neckYaw: -0.25 * pulse(12.5, 13.2, 14.2, 15.2, t),
          headPitch: 0.1 * pulse(12.3, 12.9, 13.6, 14.6, t), headYaw: -0.5 * pulse(12.5, 13.2, 14.2, 15.2, t) + 0.08 * Math.sin(t * 0.9), headRoll: 0,
          earL: 0.25 * Math.max(0, Math.sin(t * 3.1 + 1)) ** 8 - 0.3 * drink, earR: 0.25 * Math.max(0, Math.sin(t * 2.3)) ** 8 - 0.3 * drink,
          tailLift: 0.05, tailSwing: 0.1 + 0.3 * Math.max(0, Math.sin(t * 0.9 + 2)) ** 4, tailPhase: t * 6.5
        };
      }
    };
    const mother = new Anim.Animal(adultModel, mCfg);
    mother.genEvents();
    // splay the forelegs to drink, gather them again afterwards
    mother.addStep(1, 5.9, 6.5, 9, 0.06, -1.0, 0.12);
    mother.addStep(3, 6.55, 7.15, 9, 0.02, 1.0, 0.12);
    mother.addStep(3, 12.15, 12.7, 9, 0, 0, 0.12);
    mother.addStep(1, 12.75, 13.28, 9, 0, 0, 0.12);

    // a slightly deeper pocket where she drinks
    Sc.dip = [fm[0] + Math.cos(mAng) * 1.05, fm[1] + Math.sin(mAng) * 1.05];
    if (opt.dip) T.addBump(Sc.dip[0], Sc.dip[1], opt.dip, opt.dipR);
    // ----- calf -----
    const cS = calfModel.S;
    const hx = Math.cos(mAng), hz = Math.sin(mAng), rx = -hz, rz = hx;
    const cAng = mAng - 0.3;
    const cStand = { x: mStand.x + rx * 2.1 - hx * 2.6, z: mStand.z + rz * 2.1 - hz * 2.6, ang: cAng };
    const cPath = Anim.makePath(cStand, [[2.5, 0], [4, 0.07], [9, 0]], [[0.2, 0], [2.9, -1 / 2.2], [3.0, 0.1], [9, 0.0]]);
    const C = { tL: 2.45, tStop: 6.9, tPhiStop: 7.3, tGo: 14.0, tPhiGo: 13.95, v0: 1.3 };
    const cc0 = C.v0 / cS.stride;
    const tS = C.tL + 0.55 * (1 - cS.duty) / cc0;
    C.tS = tS;
    const slow = (t) => pulse(tS - 0.02, tS + 0.18, tS + 0.42, tS + 0.9, t), fast = (t) => pulse(tS + 0.7, tS + 1.1, tS + 2.2, tS + 2.8, t);
    const stall = (t) => pulse(tS + 0.09, tS + 0.13, tS + 0.42, tS + 0.52, t);
    const hurry = (t) => 1 - ss(17.2, 18.8, t);
    const vC = (t) => (t < 10 ? C.v0 * (1 - 0.6 * slow(t) + 0.27 * fast(t)) * (1 - ss(C.tStop - 1.3, C.tStop, t)) : C.v0 * ss(C.tGo, C.tGo + 1.0, t) * (1 + 0.3 * hurry(t)));
    let kf = 1;
    const tA = tS + 3.0;
    const cC = (t) => (t < C.tPhiStop ? cc0 * (1 - 0.92 * stall(t) + 0.3 * fast(t)) * (t > tA ? kf : 1) : t > C.tPhiGo ? cc0 * (1 + 0.2 * hurry(t)) : 0);
    const anchorPhi = cS.duty + cS.lag; // LF lifts exactly at tL
    let phi = Anim.integrate(cC, C.tL, anchorPhi);
    {
      const pe = phi.at(C.tPhiStop);
      let best = 1e9, tgt = 0;
      for (let n = Math.floor(pe) - 1; n <= Math.floor(pe) + 1; n++) for (const w of [0.12, 0.62]) if (Math.abs(n + w - pe) < best) { best = Math.abs(n + w - pe); tgt = n + w; }
      kf = 1 + (tgt - pe) / (phi.at(C.tPhiStop) - phi.at(tA));
      phi = Anim.integrate(cC, C.tL, anchorPhi);
    }
    const cCfg = {
      v0: C.v0, path: cPath, stands: [[C.tPhiStop, C.tPhiGo]],
      s: Anim.integrate(vC, 10, 0), phi,
      beh(t) {
        const u = t - tS;
        const dip = pulse(0, 0.16, 0.3, 0.8, u);
        const look1 = pulse(7.6, 8.5, 10.4, 11.2, t), look2 = pulse(11.2, 12.0, 12.9, 13.7, t), sniff = pulse(8.4, 9.4, 10.3, 11.0, t);
        return {
          neckDown: 0, sip: 0,
          crouchF: 0.27 * dip, crouchH: 0.04 * dip, roll: -0.11 * pulse(0, 0.15, 0.3, 0.7, u),
          neckPitch: -0.95 * pulse(0, 0.14, 0.22, 0.52, u) + 0.36 * pulse(0.32, 0.58, 0.8, 1.5, u) - 0.75 * sniff - 0.06 * Math.sin(t * 1.3),
          neckYaw: 0.5 * look1 - 0.6 * look2,
          headPitch: 0.25 * pulse(0, 0.14, 0.4, 0.9, u) - 0.15 * sniff, headYaw: 0.45 * look1 - 0.55 * look2 + 0.1 * Math.sin(t * 1.7), headRoll: 0.12 * pulse(0.1, 0.3, 0.6, 1.0, u),
          earL: 0.3 * Math.max(0, Math.sin(t * 4.1)) ** 6 - 0.6 * pulse(0, 0.12, 0.6, 1.2, u), earR: 0.3 * Math.max(0, Math.sin(t * 3.3 + 2)) ** 6 - 0.6 * pulse(0, 0.12, 0.6, 1.2, u),
          tailLift: 0.12 + 0.9 * pulse(0.02, 0.25, 0.8, 1.6, u), tailSwing: 0.25 + 0.35 * Math.max(0, Math.sin(t * 1.3)) ** 2, tailPhase: t * 9
        };
      }
    };
    const calf = new Anim.Animal(calfModel, cCfg);
    calf.genEvents();
    // stumble: the left fore hoof catches on a hummock, lands short, the calf lurches and catches itself
    {
      const ev = calf.ev[1];
      let k = 1;
      for (let i = 1; i < ev.length; i++) if (Math.abs(ev[i].t0 - C.tL) < Math.abs(ev[k].t0 - C.tL)) k = i;
      const e = ev[k], p = ev[k - 1];
      e.t1 = tS;
      e.x = p.x + (e.x - p.x) * 0.5; e.z = p.z + (e.z - p.z) * 0.5;
      e.lift = cS.lift * 0.55;
      const bx = e.x + Math.cos(e.yaw) * 0.2, bz = e.z + Math.sin(e.yaw) * 0.2;
      T.addBump(bx, bz, 0.1, 0.24);
      Sc.bump = [bx, bz];
      calf.addStep(1, tS + 0.17, tS + 0.43, tS + 0.62, 0.1, -0.07, cS.lift * 1.5);
    }
    Sc.mother = mother; Sc.calf = calf; Sc.M = M; Sc.C = C;
    // zones kept free of tall vegetation and rocks
    Sc.clear = [];
    const fr = {};
    for (const an of [mother, calf]) for (let s = -11; s <= 12; s += 0.7) { an.path.at(s, fr); Sc.clear.push({ x: fr.x, z: fr.z, r: 1.5 }); }
    return Sc;
  };
  // call after Terrain.build()
  Sc.finalize = function () {
    Sc.mother.finalize(); Sc.calf.finalize();
    Sc.mother.pose(9.5);
    Sc.mother.drinkA0 = -Sc.mother._np[0];
  };
  return Sc;
})();
if (typeof module !== 'undefined') module.exports = Scenario;
