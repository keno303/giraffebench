'use strict';
// Choreography. Every pose is a pure function of loop time, so the 20 s cycle is seamless.
const wrapT = t => ((t % PERIOD) + PERIOD) % PERIOD;
const pulse = (t, a, b, c, d) => smooth(a, b, t) * (1 - smooth(c, d, t));
const ang = d => d * Math.PI / 180;
const osc = (t, n, ph) => Math.sin(t / PERIOD * n * Math.PI * 2 + (ph || 0));   // integer n keeps the loop closed
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1);
const qa = (axis, a) => new THREE.Quaternion().setFromAxisAngle(axis, a);

// closed walking circuit; s = 0 is where the mother stands to drink
const PATH = (() => {
  const curve = new THREE.CatmullRomCurve3([[0, 0], [-2.3, .35], [-4.2, 2.3], [-3.7, 5.2], [-.9, 6.7], [2.3, 6.0], [3.7, 3.5], [2.5, 1.0]].map(p => new V3(p[0], 0, p[1])), true, 'centripetal');
  curve.arcLengthDivisions = 1000;
  const L = curve.getLength(), M = 2000, tab = [];
  for (let i = 0; i < M; i++) tab.push(curve.getPointAt(i / M));
  return {
    L,
    at(s) { const u = (((s / L) % 1) + 1) % 1 * M, i = Math.floor(u), f = u - i; return tab[i % M].clone().lerp(tab[(i + 1) % M], f); },
    // point offset sideways; also returns heading
    off(s, d) {
      const p = this.at(s), t = this.at(s + .25).sub(this.at(s - .25)).normalize();
      p.x += t.z * d; p.z -= t.x * d;
      return { x: p.x, z: p.z, yaw: Math.atan2(t.x, t.z) };
    }
  };
})();

// distance-vs-time table built from speed keyframes; the pause is at `stopS`
function distanceProfile(keys, stopT, stopS) {
  const N = 4000, dt = PERIOD / N, tab = new Float64Array(N + 1);
  const v = t => { let i = 0; while (keys[i + 1][0] < t) i++; const a = keys[i], b = keys[i + 1]; return lerp(a[1], b[1], smooth(a[0], b[0], t)); };
  for (let i = 0; i < N; i++) tab[i + 1] = tab[i] + v((i + .5) * dt) * dt;
  const scale = PATH.L / tab[N], shift = stopS - tab[Math.round(stopT / dt)] * scale;
  for (let i = 0; i <= N; i++) tab[i] = tab[i] * scale + shift;
  return {
    start: tab[0], speed: scale,
    s(t) { const k = Math.floor(t / PERIOD), u = (t - k * PERIOD) / dt, i = Math.min(N - 1, Math.floor(u)); return tab[i] + (tab[i + 1] - tab[i]) * (u - i) + k * PATH.L; },
    v(t) { return (this.s(t + .04) - this.s(t - .04)) / .08; },
    time(s) {                                   // first time the distance s is reached, in [0,20)
      s = tab[0] + ((((s - tab[0]) % PATH.L) + PATH.L) % PATH.L);
      let lo = 0, hi = N;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m] < s) lo = m; else hi = m; }
      return (lo + clamp((s - tab[lo]) / Math.max(tab[hi] - tab[lo], 1e-9), 0, 1)) * dt;
    }
  };
}

// lateral-sequence walk (LH, LF, RH, RF); the foreleg lifts `lag` of a cycle after the hind leg on its side
const GAIT = { m: { cycles: 11, swing: .34, lag: .18, wide: .08, apart: .16 }, c: { cycles: 14, swing: .34, lag: .09, wide: .05, apart: .1 } };
const phaseOf = lag => [lag, lag + .5, 0, .5];

class Actor {
  constructor(g, o) {
    this.g = g; Object.assign(this, o);
    Object.assign(this, this.gait);
    this.phases = phaseOf(this.lag);
    this.stride = PATH.L / this.cycles;
    this.hipZ = g.legs[2].H.z; this.shZ = g.legs[0].H.z;
    this.k = g.def === ADULT ? 1 : .55;           // size factor for offsets
    this.buildSteps();
  }

  plantAt(i, s, extraX) {
    // hind hooves track a little wider and further back than the fore hooves, so the legs pass each other
    const L = this.g.legs[i], dz = (L.front ? 1 : -1) * this.apart, x = L.H.x + (L.front ? -.3 : 1) * L.side * this.wide;
    const p = PATH.off(s + L.H.z + dz, this.lat(s) + x + (extraX || 0));
    return p;
  }

  buildSteps() {
    const st = this.stride, stop = this.stopS;
    this.steps = this.g.legs.map((leg, i) => {
      const list = [];
      for (let k = 0; k < this.cycles; k++) {
        let sl = (k + this.phases[i] - this.phase0) * st;
        const s0 = this.prof.start;
        sl = s0 + ((((sl - s0) % PATH.L) + PATH.L) % PATH.L);
        const land = sl + this.swing * st;
        let sp = land + (1 - this.swing) * st * .5;
        const q = stop + Math.round((sl - stop) / PATH.L) * PATH.L;
        if (sl <= q && land > q) sp = Math.min(sp, q + .28 * st);
        const t0 = this.prof.time(sl);
        let t1 = this.prof.time(land); if (t1 <= t0) t1 += PERIOD;
        t1 = Math.min(t1, t0 + .7);
        list.push({ t0, t1, to: this.plantAt(i, sp), lift: (leg.front ? .2 : .17) * this.k + .03 });
      }
      return list.sort((a, b) => a.t0 - b.t0);
    });
  }

  addStep(i, t0, t1, to, lift) {
    this.steps[i].push({ t0, t1, to, lift });
    this.steps[i].sort((a, b) => a.t0 - b.t0);
  }
  // planted position of a foot at time t (ignoring any step in progress)
  lastStep(i, t) {
    const L = this.steps[i];
    let n = -1; for (let j = 0; j < L.length; j++) if (L[j].t0 <= t) n = j;
    return (n + L.length) % L.length;
  }

  foot(i, t) {
    const L = this.steps[i], n = this.lastStep(i, t), e = L[n], prev = L[(n - 1 + L.length) % L.length], next = L[(n + 1) % L.length];
    let tau = t - e.t0; if (tau < 0) tau += PERIOD;
    let dur = e.t1 - e.t0;
    // if the last step of the previous cycle is still in the air
    const out = { x: e.to.x, z: e.to.z, yaw: e.to.yaw, y: 0, pitch: 0, air: 0, stance: true };
    if (tau < dur) {
      const u = tau / dur, A = prev.to, B = e.to;
      let m = smooth(0, 1, u), h = Math.sin(Math.PI * u) * e.lift, pitch = (1 - u) * .42 + Math.sin(Math.PI * u) * .45, flex = Math.sin(Math.PI * Math.pow(u, .85));
      if (e.trip) {
        // toe catches the rock, hangs there, then whips through
        if (tau < .2) { m = .38 * smooth(0, .2, tau); h = .11 * smooth(0, .2, tau); pitch = .4 + .3 * m; flex = .5 * tau / .2; }
        else if (tau < .48) { m = .38; h = .11 - .03 * smooth(.2, .48, tau); pitch = .55 + .35 * smooth(.2, .35, tau); flex = .5 + .5 * smooth(.2, .48, tau); }
        else { const w = (tau - .48) / (dur - .48); m = lerp(.38, 1, smooth(0, 1, w)); h = .08 * (1 - w) + Math.sin(Math.PI * (w + .22 * Math.sin(Math.PI * w))) * .25; pitch = .9 * (1 - w); flex = 1 - smooth(0, 1, w); }
      }
      out.x = lerp(A.x, B.x, m); out.z = lerp(A.z, B.z, m);
      let dy = B.yaw - A.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); out.yaw = A.yaw + dy * m;
      out.y = lerp(groundH(A.x, A.z), groundH(B.x, B.z), m) + h;
      out.y = Math.max(out.y, groundH(out.x, out.z) + Math.min(h, .03));
      // step high over the rock
      if (this.rock && !e.trip) out.y = Math.max(out.y, groundH(out.x, out.z) + .19 * smooth(.34, .17, Math.hypot(out.x - this.rock.x, out.z - this.rock.z)) * smooth(0, .25, u) * smooth(1, .75, u));
      out.pitch = pitch; out.air = flex; out.stance = false;
    } else {
      out.y = groundH(out.x, out.z);
      let until = next.t0 - t; if (until < 0) until += PERIOD;
      out.pitch = .42 * smooth(.22, 0, until);      // heel peels off before lifting
    }
    return out;
  }

  // how far the body must sink so that no planted leg is over-stretched, smoothed over the loop
  bake() {
    const n = 1000, w = 9;                      // +-0.18 s
    this.dropTab = null;
    let tab = Array.from({ length: n }, (_, i) => this.pose(i * PERIOD / n).drop);
    const at = (a, i) => a[(i + n) % n];
    tab = tab.map((_, i) => { let m = 0; for (let k = -w; k <= w; k++) m = Math.max(m, at(tab, i + k)); return m; });
    this.dropTab = tab.map((_, i) => { let s = 0; for (let k = -w; k <= w; k++) s += at(tab, i + k); return s / (2 * w + 1); });
  }

  // ---- pose ----
  pose(t) {
    t = wrapT(t);
    const g = this.g, D = g.def, k = this.k, prof = this.prof;
    const s = prof.s(t), v = prof.v(t), walk = clamp(v / prof.speed, 0, 1), ph = s / this.stride + this.phase0;
    const c = this.control(t, walk, ph);
    const off = z => PATH.off(s + z, this.lat(s));
    const pf = off(this.shZ), pr = off(this.hipZ), len = this.shZ - this.hipZ;
    const hAt = z => { let h = 0; for (const d of [-.5, 0, .5]) { const p = off(z + d * k); h += groundH(p.x, p.z); } return h / 3; };
    const hf = hAt(this.shZ), hr = hAt(this.hipZ);
    const yaw = Math.atan2(pf.x - pr.x, pf.z - pr.z);
    const center = new V3((pf.x + pr.x) / 2, (hf + hr) / 2, (pf.z + pr.z) / 2);
    center.y += -.035 * k + Math.cos(ph * Math.PI * 4) * .025 * k * walk - c.drop;
    const qy = qa(Y, yaw);
    const slope = Math.atan2(hr - hf, len);
    const qp = qa(X, slope + c.pitch).multiply(qa(Z, Math.sin(ph * Math.PI * 2) * .028 * walk + c.roll));
    const bodyQ = qy.clone().multiply(qp);
    const pivot = new V3(0, D.hind.S[1], this.hipZ);
    const body = p => p.clone().sub(pivot).applyQuaternion(qp).add(pivot).applyQuaternion(qy).add(center);
    const fwd = Z.clone().applyQuaternion(qy), side = X.clone().applyQuaternion(qy);

    // feet
    const feet = g.legs.map((leg, i) => {
      const f = this.foot(i, t);
      const qyaw = qa(Y, f.yaw), toeZ = D.hoof.r * .95;
      const qf = qyaw.clone().multiply(qa(X, f.pitch));
      const toe = new V3(f.x, f.y, f.z).add(new V3(0, 0, toeZ).applyQuaternion(qyaw));
      const F = leg.F.clone().sub(leg.H).sub(new V3(0, 0, toeZ)).applyQuaternion(qf).add(toe);
      // the shoulder blade / pelvis travels a little with the leg
      const neutral = body(leg.H.clone());
      const dz = clamp(new V3(f.x, neutral.y, f.z).sub(neutral).dot(fwd), -1.2 * k, 1.2 * k);
      const S = leg.S.clone(); S.z += dz * (leg.front ? .3 : .14);
      S.y += Math.sin(Math.PI * f.air) * 0;
      const bend = leg.front ? .14 + f.air * 1.15 + (f.stance ? c.buckle : 0) : 0;
      return { leg, f, qf, F, S, bend };
    });
    // lower the body if a leg would have to stretch: planted hooves never slide
    let drop = 0; const reach = [];
    for (const q of feet) {
      const { leg } = q, S = body(q.S);
      let Lmax;
      if (leg.front) Lmax = leg.l1 + Math.sqrt(leg.l2 * leg.l2 + leg.l3 * leg.l3 + 2 * leg.l2 * leg.l3 * Math.cos(q.bend));
      else Lmax = leg.l1 + leg.l2 + leg.l3 * .93;
      const hx = Math.hypot(S.x - q.F.x, S.z - q.F.z), vy = S.y - q.F.y;
      const room = Math.sqrt(Math.max(Lmax * Lmax * .99 - hx * hx, .01));
      const need = vy - room;
      reach.push(need);
      // smooth positive part
      const soft = need > .03 * k ? need : need < -.03 * k ? 0 : (need + .03 * k) ** 2 / (.12 * k);
      drop = Math.max(drop, soft);
    }
    if (this.dropTab) {
      const u = t / PERIOD * this.dropTab.length, i = Math.floor(u), n = this.dropTab.length;
      drop = lerp(this.dropTab[i % n], this.dropTab[(i + 1) % n], u - i);
    }
    center.y -= drop;

    // torso
    const set = (idx, pos, q) => { const b = g.bones[idx]; b.position.copy(pos); b.quaternion.copy(q); };
    set(0, body(g.bind[0]), bodyQ);

    // legs
    const info = [];
    for (const q of feet) {
      const { leg, F } = q, S = body(q.S);
      const inPlane = (dir, toward, a) => { const p = toward.clone().addScaledVector(dir, -toward.dot(dir)).normalize(); return dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(p, Math.sin(a)); };
      const twoBone = (R, T, a, b, pole) => {
        const d = T.clone().sub(R); let l = d.length(); d.normalize();
        l = clamp(l, Math.abs(a - b) + .001, a + b - .0005);
        const cs = clamp((a * a + l * l - b * b) / (2 * a * l), -1, 1);
        return R.clone().addScaledVector(inPlane(d, pole, Math.acos(cs)), a);
      };
      let E, K, err;
      if (leg.front) {
        const reachMax = S.distanceTo(F) + leg.l1 * .85;
        const Lf = Math.sqrt(leg.l2 * leg.l2 + leg.l3 * leg.l3 + 2 * leg.l2 * leg.l3 * Math.cos(q.bend));
        if (Lf > reachMax) q.bend = Math.acos(clamp((reachMax * reachMax - leg.l2 * leg.l2 - leg.l3 * leg.l3) / (2 * leg.l2 * leg.l3), -1, 1));
        const Lc = Math.sqrt(leg.l2 * leg.l2 + leg.l3 * leg.l3 + 2 * leg.l2 * leg.l3 * Math.cos(q.bend));
        const beta = Math.atan2(leg.l3 * Math.sin(q.bend), leg.l2 + leg.l3 * Math.cos(q.bend));
        E = twoBone(S, F, leg.l1, Lc, fwd.clone().negate());
        const comb = F.clone().sub(E).normalize();
        K = E.clone().addScaledVector(inPlane(comb, fwd, beta), leg.l2);
        err = E.distanceTo(F) - Lc;
      } else {
        const bindA = Math.atan2(leg.F.z - leg.K.z, leg.K.y - leg.F.y);
        const rel = F.clone().sub(S), neutral = Math.atan2(leg.F.z - leg.S.z, leg.S.y - leg.F.y);
        const swing = Math.atan2(rel.dot(fwd), -rel.y) - neutral;
        const a = bindA + swing * .75 + q.f.air * .75;
        const dir = fwd.clone().multiplyScalar(Math.sin(a)).addScaledVector(Y, -Math.cos(a)).addScaledVector(side, rel.dot(side) / rel.length()).normalize();
        K = F.clone().addScaledVector(dir, -leg.l3);
        // if the hip cannot reach the hock, straighten the hock instead of stretching
        const max = (leg.l1 + leg.l2) * .999;
        if (S.distanceTo(K) > max) {
          const toS = S.clone().sub(F).normalize(), want = K.clone().sub(F).normalize();
          for (let n = 1; n <= 20 && S.distanceTo(K) > max; n++) K = F.clone().addScaledVector(want.clone().lerp(toS, n / 20).normalize(), leg.l3);
        }
        E = twoBone(S, K, leg.l1, leg.l2, fwd);
        err = E.distanceTo(K) - leg.l2;
      }
      const frame = (dir, sd) => {
        const y = dir.clone().negate().normalize(), x = sd.clone().addScaledVector(y, -sd.dot(y)).normalize(), z = new V3().crossVectors(x, y);
        return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      };
      const bindQ = (a, b) => frame(b.clone().sub(a), X).invert();
      set(leg.u, S, frame(E.clone().sub(S), side).multiply(bindQ(leg.S, leg.E)));
      set(leg.m, E, frame(K.clone().sub(E), side).multiply(bindQ(leg.E, leg.K)));
      set(leg.c, K, frame(F.clone().sub(K), side).multiply(bindQ(leg.K, leg.F)));
      set(leg.f, F, q.qf);
      info.push({ S, E, K, F, err, x: q.f.x, y: q.f.y, z: q.f.z, stance: q.f.stance });
    }

    // neck and head, solved in the body's sagittal plane
    const NN = g.neck.length, nb = v3(D.neck.base), nt = v3(D.neck.top);
    const bindEl = Math.atan2(nt.y - nb.y, nt.z - nb.z);
    const headBind = Math.atan2(g.nose.y - nt.y, g.nose.z - nt.z);
    const neckPose = adj => {
      const joints = [], quats = [];
      let p = nb.clone();
      for (let i = 0; i < NN; i++) {
        const u = i / (NN - 1);
        const el = lerp(bindEl + ang(c.neck[0] + (c.neck[1] - c.neck[0]) * u), ang(lerp(c.drinkEl[0], c.drinkEl[1], u)) + adj, c.drink);
        const yw = c.yaw * (.35 + u) / (NN * .85);
        joints.push(p.clone());
        quats.push(qa(Y, yw * (i + 1) * .5).multiply(qa(X, bindEl - el)));
        p.addScaledVector(new V3(0, Math.sin(el), Math.cos(el)).applyQuaternion(qa(Y, yw * (i + 1) * .5)), g.neckLen);
      }
      const hel = lerp(headBind + ang(c.head), ang(c.drinkHead) + adj * .3, c.drink);
      const hq = qa(Y, c.yaw * 1.25).multiply(qa(X, headBind - hel)).multiply(qa(Z, c.tilt));
      const mouth = g.mouth.clone().sub(nt).applyQuaternion(hq).add(p);
      return { joints, quats, head: p, hq, mouth };
    };
    let np = neckPose(0);
    if (c.drink > 0) {
      // find the neck angle at which the lips just meet the water
      let lo = -.9, hi = .9;
      const target = -.015 + c.sip;
      for (let it = 0; it < 18; it++) {
        const m = (lo + hi) / 2;
        const full = c.drink; c.drink = 1; const y = body(neckPose(m).mouth).y; c.drink = full;
        if (y > target) hi = m; else lo = m;
      }
      np = neckPose((lo + hi) / 2);
    }
    for (let i = 0; i < NN; i++) set(g.neck[i], body(np.joints[i]), bodyQ.clone().multiply(np.quats[i]));
    const headPos = body(np.head), headQ = bodyQ.clone().multiply(np.hq);
    set(g.head, headPos, headQ);
    [1, -1].forEach((sd, i) => {
      const local = g.bind[g.ears[i]].clone().sub(nt).applyQuaternion(headQ).add(headPos);
      set(g.ears[i], local, headQ.clone().multiply(qa(Z, sd * c.ear[i])).multiply(qa(Y, sd * c.ear[i] * .7)));
    });
    // tail
    let p = body(g.bind[g.tail[0]]);
    const tdir = v3(D.tail.b).sub(v3(D.tail.a));
    let q = bodyQ.clone();
    for (let i = 0; i < 4; i++) {
      q = q.clone().multiply(qa(Z, osc(t, this.tailN, -i * .8) * (.07 + .07 * i) * c.swish)).multiply(qa(X, (i === 0 ? c.tailLift : c.tailLift * .15)));
      set(g.tail[i], p, q);
      p = p.clone().addScaledVector(tdir.clone().normalize().applyQuaternion(q), g.tailLen);
    }
    return { mouth: body(np.mouth), feet: info, center, yaw, drop, reach, headPos };
  }
}

// ---------------- the two performers ----------------
const STOP_C = -3.9;

function makeMother(g) {
  const prof = distanceProfile([[0, 1], [3.2, 1], [4.5, 0], [11.1, 0], [12.4, 1], [20, 1]], 6, 0);
  const a = new Actor(g, { prof, stopS: 0, gait: GAIT.m, phase0: .49, tailN: 11, lat: () => 0 });
  // splay the forelegs to reach the water, one foot at a time, then gather them again
  const home = [0, 1].map(i => a.steps[i][a.lastStep(i, 7)].to);
  const splay = i => PATH.off(a.g.legs[i].H.z + .12, a.g.legs[i].side * .82);
  a.addStep(0, 4.65, 5.25, splay(0), .14);
  a.addStep(1, 5.25, 5.85, splay(1), .14);
  a.addStep(1, 9.85, 10.45, home[1], .14);
  a.addStep(0, 10.45, 11.05, home[0], .14);
  a.control = (t, walk, ph) => {
    const spread = .5 * smooth(4.7, 5.3, t) + .5 * smooth(5.3, 5.9, t) - .5 * smooth(9.85, 10.45, t) - .5 * smooth(10.45, 11.05, t);
    const drink = smooth(5.35, 7.0, t) * (1 - smooth(8.55, 10.0, t));
    const glance = pulse(t, 2.5, 3.1, 3.5, 4.4) * .0 + pulse(t, 14.2, 15.2, 15.8, 17.0);
    const flick = (at, d) => Math.max(0, Math.sin((t - at) / d * Math.PI * 3)) * pulse(t, at, at + .05, at + d - .05, at + d);
    return {
      drop: .14 * spread, pitch: .10 * smooth(5.2, 6.8, t) * (1 - smooth(8.7, 10.1, t)), roll: 0, buckle: 0,
      neck: [-9 + Math.sin(ph * Math.PI * 4) * 2.6 * walk + osc(t, 3) * 1.2, -1 + Math.sin(ph * Math.PI * 4 - .7) * 3 * walk],
      head: -2 + Math.sin(ph * Math.PI * 4 - 1.4) * 3 * walk - pulse(t, 9.4, 10.0, 10.6, 11.4) * 4,
      drink, drinkEl: [-20, -62], drinkHead: -68,
      sip: Math.max(0, osc(t, 44)) * .02 * smooth(.9, 1, drink),
      yaw: glance * .55 + osc(t, 2, 1) * .05 * (1 - drink), tilt: pulse(t, 9.6, 10.1, 10.6, 11.2) * .1,
      ear: [flick(1.2, .5) * .4 + flick(10.4, .7) * .5 + drink * .15, flick(3.7, .5) * .4 + flick(15.3, .6) * .5 + drink * .15],
      swish: .7 + .5 * osc(t, 2), tailLift: .04
    };
  };
  return a;
}

function makeCalf(g) {
  const prof = distanceProfile([[0, 1.05], [2.0, 1], [2.55, .3], [3.1, .45], [4.0, 1.3], [5.0, 1], [6.3, 0], [12.2, 0], [13.3, 1.15], [15.5, .95], [20, 1.05]], 9, STOP_C);
  const near = s => { let d = (s - STOP_C) % PATH.L; if (d > PATH.L / 2) d -= PATH.L; if (d < -PATH.L / 2) d += PATH.L; return d; };
  const a = new Actor(g, { prof, stopS: STOP_C, gait: GAIT.c, phase0: .2, tailN: 17, lat: s => .62 + .55 * Math.exp(-((near(s) / 2.6) ** 2)) });
  // trip the left fore hoof on a rock
  let best = null;
  for (const e of a.steps[0]) if (!best || Math.abs(e.t0 - 2.15) < Math.abs(best.t0 - 2.15)) best = e;
  const n = a.steps[0].indexOf(best), A = a.steps[0][(n - 1 + a.steps[0].length) % a.steps[0].length].to;
  best.trip = true; best.t1 = best.t0 + .86;
  const T = best.t0 + .16;
  // the rock sits just in front of the hoof where it is caught
  const caught = a.foot(0, best.t0 + .3);
  const dl = Math.hypot(best.to.x - A.x, best.to.z - A.z);
  a.rock = { x: caught.x + (best.to.x - A.x) / dl * .2, z: caught.z + (best.to.z - A.z) / dl * .2, r: .12 };
  // no hoof is ever set down on the rock itself
  for (const list of a.steps) for (const e of list) {
    const dx = e.to.x - a.rock.x, dz = e.to.z - a.rock.z, d = Math.hypot(dx, dz);
    if (d < .23) e.to = { x: a.rock.x + dx / d * .23, z: a.rock.z + dz / d * .23, yaw: e.to.yaw };
  }
  a.tripTime = T;
  a.control = (t, walk, ph) => {
    const e = smooth(T, T + .34, t) * (1 - smooth(T + .42, T + 1.05, t));       // falling forward
    const r = pulse(t, T + .55, T + .95, T + 1.0, T + 1.7);                      // over-correction
    const curious = pulse(t, 7.4, 8.6, 10.0, 11.0);
    const look = pulse(t, 6.2, 7.0, 7.3, 8.0) + pulse(t, 10.8, 11.5, 12.0, 12.8);
    const flick = (at, d) => Math.max(0, Math.sin((t - at) / d * Math.PI * 3)) * pulse(t, at, at + .05, at + d - .05, at + d);
    return {
      drop: .085 * e, pitch: .30 * e - .07 * r, roll: .13 * e * Math.sin((t - T) * 9), buckle: 1.0 * e,
      neck: [-8 + Math.sin(ph * Math.PI * 4) * 3 * walk - 34 * e + 14 * r - 62 * curious, -2 - 18 * e + 12 * r - 30 * curious],
      head: Math.sin(ph * Math.PI * 4 - 1.2) * 4 * walk + 22 * e - 8 * r - 34 * curious + osc(t, 13) * 3 * curious,
      drink: 0, drinkEl: [0, 0], drinkHead: 0, sip: 0,
      yaw: -.45 * look - .2 * curious + osc(t, 5, .5) * .05 + .12 * e * Math.sin((t - T) * 11),
      tilt: .18 * pulse(t, 10.6, 11.2, 11.8, 12.4) + .12 * e,
      ear: [-.5 * e + flick(7.2, .5) * .5 + flick(14.8, .6) * .4, -.5 * e + flick(9.6, .7) * .5 + flick(17.9, .5) * .4],
      swish: .6 + .4 * osc(t, 3, 2), tailLift: .05 + .75 * e + .4 * r
    };
  };
  return a;
}
