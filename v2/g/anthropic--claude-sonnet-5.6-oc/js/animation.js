'use strict';
(function () {
  const { clamp, lerp, smooth, mod, LOOP } = G;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const Q = () => new THREE.Quaternion();
  const UP = V(0, 1, 0), X = V(1, 0, 0), Z = V(0, 0, 1);
  const DUTY = 0.68, STOP_PHASE = 0.65;
  // lateral-sequence walk: left hind, left fore, right hind, right fore
  const OFFSET = { hl: 0.0, fl: 0.12, hr: 0.5, fr: 0.62 };
  // every foot is on the ground at STOP_PHASE, so the animals can halt there

  const bump = (t, a, b, c, d) => smooth(a, b, t) * (1 - smooth(c, d, t));

  function makePath(points) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => V(p[0], 0, p[1])), true, 'centripetal');
    curve.arcLengthDivisions = 2000;
    const N = 2000, table = curve.getSpacedPoints(N), length = curve.getLength();
    return {
      length,
      at(s, out) {
        const u = mod(s / length, 1) * N, i = Math.floor(u);
        return out.copy(table[i % N]).lerp(table[(i + 1) % N], u - i);
      },
    };
  }

  // rotation that takes (dirA, sideA) to (dirB, sideB), mapping joint a to joint b
  const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
  function basis(m, dir, side) {
    const y = dir.clone().normalize();
    const x = side.clone().addScaledVector(y, -side.dot(y)).normalize();
    return m.makeBasis(x, y, V(0, 0, 0).crossVectors(x, y));
  }
  function segMatrix(bindA, bindDir, curA, curDir, curSide) {
    basis(_m1, bindDir, X);
    basis(_m2, curDir, curSide);
    const m = _m2.clone().multiply(_m1.transpose());
    const t = bindA.clone().applyMatrix4(m);
    m.setPosition(curA.x - t.x, curA.y - t.y, curA.z - t.z);
    return m;
  }
  function rigid(bindA, curA, q) {
    const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
    const t = bindA.clone().applyMatrix4(m);
    m.setPosition(curA.x - t.x, curA.y - t.y, curA.z - t.z);
    return m;
  }

  function makeAnimal(spec, cfg) {
    const path = makePath(cfg.path);
    const cycles = Math.round(path.length / cfg.stride);
    const stride = path.length / cycles;
    const a = { spec, cfg, path, stride, cycles };

    // distance walked as a function of loop time
    const RATE = 240, n = LOOP * RATE;
    const cum = new Float64Array(n + 1);
    function speed(t) {
      let w = 1 - smooth(cfg.arrive - cfg.decel, cfg.arrive, t) * (1 - smooth(cfg.depart, cfg.depart + cfg.accel, t));
      if (a.stumbleT !== undefined) w *= 1 - 0.55 * bump(t, a.stumbleT - 0.05, a.stumbleT + 0.2, a.stumbleT + 0.55, a.stumbleT + 1.3);
      return w;
    }
    let V0 = 0;
    function integrate() {
      for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + speed((i + 0.5) / RATE) / RATE;
      V0 = path.length / cum[n];
    }
    const sample = t => {
      const u = mod(t, LOOP) * RATE, i = Math.floor(u);
      return lerp(cum[i], cum[Math.min(n, i + 1)], u - i);
    };
    a.travel = t => (sample(t) - sample(cfg.arrive)) * V0;
    a.phase = t => a.travel(t) / stride + STOP_PHASE;
    a.speedWeight = speed;
    integrate();

    const pa = V(0, 0, 0), pb = V(0, 0, 0);
    a.frame = function (s) {
      const h = cfg.halfLength;
      path.at(s - h, pa); path.at(s + h, pb);
      return { c: pa.clone().add(pb).multiplyScalar(0.5), yaw: Math.atan2(pb.x - pa.x, pb.z - pa.z) };
    };

    function placement(x, z, frame) {
      const qy = Q().setFromAxisAngle(UP, frame.yaw);
      const p = V(x, 0, z).applyQuaternion(qy).add(frame.c);
      p.y = G.height(p.x, p.z);
      const q = Q().setFromUnitVectors(UP, G.normal(p.x, p.z, V(0, 0, 0))).multiply(qy);
      return { p, q, flex: 0 };
    }

    const cache = {};
    function footprint(leg, k) {
      const id = leg + mod(k, cycles);
      if (!cache[id]) {
        const sole = spec.legs[leg][4];
        const sMid = (OFFSET[leg] + mod(k, cycles) + DUTY / 2 - STOP_PHASE) * stride;
        // hind feet track a little outside the fore feet
        cache[id] = placement(sole.x * (leg[0] === 'f' ? 1.12 : cfg.hindWidth), sole.z, a.frame(sMid));
      }
      return cache[id];
    }

    function step(from, to, u, height, flex0, flexAmp) {
      const e = u * u * (3 - 2 * u);
      const p = from.p.clone().lerp(to.p, e);
      const arc = Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.85));
      p.y += height * arc;
      p.y = Math.max(p.y, G.height(p.x, p.z) + 0.5 * height * Math.sin(Math.PI * u));
      const ground = from.p.clone().lerp(to.p, e);
      return {
        p, ground, q: from.q.clone().slerp(to.q, e),
        flex: lerp(flex0, to.flex, e) + flexAmp * Math.sin(Math.PI * u) * (1 - 0.55 * u),
      };
    }
    const planted = (fp, flex) => ({ p: fp.p.clone(), ground: fp.p, q: fp.q, flex });

    a.foot = function (leg, t) {
      const lp = a.phase(t) - OFFSET[leg], k = Math.floor(lp), f = lp - k;
      const H = cfg.lift * (leg[0] === 'h' ? 0.85 : 1), HEEL = 0.42, amp = leg[0] === 'f' ? 0.95 : 0.8;
      const trip = a.trip;
      if (trip && trip.leg === leg) {
        // the toe catches: short landing, a stuck moment, then a hasty recovery step
        const g = mod(lp - trip.k - DUTY, cycles);
        if (g < 0.66) {
          const A = footprint(leg, trip.k), B = footprint(leg, trip.k + 1), T = trip.at;
          if (g < 0.18) return step(A, T, g / 0.18, H * 0.45, HEEL, 0.4);
          if (g < 0.42) return planted(T, 0.3 * Math.sin(Math.PI * (g - 0.18) / 0.24));
          return step(T, B, (g - 0.42) / 0.24, H * 1.7, 0, 1.2);
        }
        if (g < 1) return planted(footprint(leg, trip.k + 1), HEEL * smooth(0.82, 1, g));
      }
      if (f < DUTY) return planted(footprint(leg, k), HEEL * smooth(DUTY - 0.16, DUTY, f));
      const u = (f - DUTY) / (1 - DUTY);
      const s = step(footprint(leg, k), footprint(leg, k + 1), u, H, HEEL, amp);
      // swing slightly outward so the feet clear each other in turns
      const out = (leg[1] === 'l' ? 1 : -1) * spec.legs.fl[4].x * 0.35 * Math.sin(Math.PI * u);
      const side = V(1, 0, 0).applyQuaternion(s.q);
      s.p.addScaledVector(side, out);
      s.p.y = Math.max(s.p.y, G.height(s.p.x, s.p.z));
      return s;
    };

    // extra steps taken while halted (splaying the forelegs to drink)
    a.standFoot = function (leg, t, state) {
      const st = cfg.stand && cfg.stand[leg];
      if (!st || t < st.out[0] || t > st.back[1]) return state;
      const base = { p: state.p, q: state.q, flex: state.flex };
      const target = placement(st.x, st.z, a.frame(0));
      if (t < st.out[1]) return step(base, target, (t - st.out[0]) / (st.out[1] - st.out[0]), cfg.lift * 0.8, base.flex, 0.7);
      if (t < st.back[0]) return planted(target, 0);
      return step(target, base, clamp((t - st.back[0]) / (st.back[1] - st.back[0]), 0, 1), cfg.lift * 0.8, 0, 0.7);
    };

    if (cfg.stumbleNear !== undefined) {
      const leg = 'fl';
      let tHit = cfg.stumbleNear, k = null;
      for (let it = 0; it < 5; it++) {
        a.stumbleT = tHit;
        integrate();
        if (k === null) k = Math.round(a.phase(tHit) - OFFSET[leg] - DUTY - 0.18);
        const want = OFFSET[leg] + k + DUTY + 0.18;
        let lo = 0, hi = cfg.arrive - 0.4;
        for (let b = 0; b < 40; b++) { const m = (lo + hi) / 2; if (a.phase(m) < want) lo = m; else hi = m; }
        tHit = lo;
      }
      a.stumbleT = tHit;
      integrate();
      const A = footprint(leg, k), B = footprint(leg, k + 1);
      const p = A.p.clone().lerp(B.p, 0.47);
      p.y = G.height(p.x, p.z);
      a.trip = { leg, k, at: { p, q: A.q.clone().slerp(B.q, 0.47), flex: 0 } };
      const fwd = B.p.clone().sub(A.p).setY(0).normalize();
      const rock = p.clone().addScaledVector(fwd, spec.hoofR + 0.085);
      a.rock = V(rock.x, G.height(rock.x, rock.z), rock.z);
    }
    return a;
  }

  // ---------------------------------------------------------------- full body pose

  function solveLeg(spec, leg, body, bodyQ, foot, mats, joints) {
    const [P, E, K, F, S] = spec.legs[leg];
    const toeBind = V(S.x, S.y, S.z + spec.hoofR);
    const toe = V(0, 0, spec.hoofR).applyQuaternion(foot.q).add(foot.p);
    const footQ = foot.q.clone().multiply(Q().setFromAxisAngle(X, foot.flex));
    const footM = rigid(toeBind, toe, footQ);
    const Fw = F.clone().applyMatrix4(footM);
    const Pw = P.clone().applyMatrix4(body);
    const side = X.clone().applyQuaternion(bodyQ);

    // shoulder / hip swings toward the foot
    const rest = F.clone().sub(P).normalize();
    const now = Fw.clone().sub(Pw).applyQuaternion(bodyQ.clone().invert()).normalize();
    const swing = Q().identity().slerp(Q().setFromUnitVectors(rest, now), leg[0] === 'f' ? 0.92 : 0.6);
    const upperDir = E.clone().sub(P).applyQuaternion(swing).applyQuaternion(bodyQ);
    const Ew = Pw.clone().add(upperDir);

    const la = E.distanceTo(K), lb = K.distanceTo(F);
    const dir = Fw.clone().sub(Ew);
    let d = dir.length();
    dir.normalize();
    // the scapula glides to make up any shortfall in reach
    // (eased in, so the joint never snaps straight)
    const reach = (la + lb) * 0.9995, ease = (la + lb) * 0.02;
    let excess = 0;
    if (d > reach - ease) {
      const eased = reach - ease * Math.exp(-(d - reach + ease) / ease);
      excess = d - eased;
      Ew.addScaledVector(dir, excess);
      d = eased;
    }
    d = Math.max(d, Math.abs(la - lb) + 0.02);
    const x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x));
    const pole = V(0, 0, leg[0] === 'f' ? 1 : -1).applyQuaternion(bodyQ);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const Kw = Ew.clone().addScaledVector(dir, x).addScaledVector(pole, h);

    const base = G.BONE[leg + '0'];
    mats[base] = segMatrix(E, E.clone().sub(P), Ew, upperDir, side);
    mats[base + 1] = segMatrix(E, K.clone().sub(E), Ew, Kw.clone().sub(Ew), side);
    mats[base + 2] = segMatrix(K, F.clone().sub(K), Kw, Fw.clone().sub(Kw), side);
    mats[base + 3] = footM;
    joints[leg] = [Pw, Ew, Kw, Fw, foot.p.clone()];
    joints[leg].excess = excess;
    joints[leg].flex = foot.flex;
  }

  function pose(a, t, extra) {
    const spec = a.spec, cfg = a.cfg;
    t = mod(t, LOOP);
    const travel = a.travel(t), phase = a.phase(t), walking = a.speedWeight(t);
    const frame = a.frame(travel);
    const qYaw = Q().setFromAxisAngle(UP, frame.yaw);
    const feet = {};
    for (const leg of G.LEGS) feet[leg] = a.standFoot(leg, t, a.foot(leg, t));

    const sp = cfg.drink ? bump(t, 5.1, 6.7, 11.3, 12.8) : 0;
    let e = 0, rebound = 0;
    if (a.stumbleT !== undefined) {
      const u = t - a.stumbleT;
      e = bump(u, 0.0, 0.32, 0.45, 1.15);
      rebound = bump(u, 0.55, 0.95, 1.05, 1.9);
    }

    const zf = spec.legs.fl[4].z, zr = spec.legs.hl[4].z;
    const fwd = V(0, 0, 1).applyQuaternion(qYaw);
    const hAt = z => G.height(frame.c.x + fwd.x * z, frame.c.z + fwd.z * z);
    const hf = (hAt(zf - 0.12) + hAt(zf) + hAt(zf + 0.12)) / 3, hr = (hAt(zr - 0.12) + hAt(zr) + hAt(zr + 0.12)) / 3;
    const k = spec.center.y / 2.15;
    const gait = Math.sin(phase * Math.PI * 4);

    const pitch = -Math.atan2(hf - hr, zf - zr) * 0.8 + 0.11 * sp + 0.30 * e - 0.05 * rebound + 0.008 * gait * walking;
    const roll = 0.022 * Math.sin(phase * Math.PI * 2 + 0.7) * walking + 0.13 * e;
    const bodyQ = qYaw.clone()
      .multiply(Q().setFromAxisAngle(X, pitch))
      .multiply(Q().setFromAxisAngle(Z, roll));
    const nominal = (hf + hr) / 2 + spec.center.y - 0.012 * k - 0.016 * k * Math.cos(phase * Math.PI * 4) * walking
      - 0.30 * sp - 0.19 * e;
    const rootPos = V(frame.c.x, nominal, frame.c.z);
    let body = rigid(spec.center, rootPos, bodyQ);

    // lower the trunk as far as needed for every leg to reach its foot
    let inv = 0;
    const soft = 0.012 * k, ys = [nominal];
    for (const leg of G.LEGS) {
      const [P, , , F, S] = spec.legs[leg];
      const Pw = P.clone().applyMatrix4(body);
      const Fg = F.clone().sub(S).applyQuaternion(feet[leg].q).add(feet[leg].ground);
      const max = P.distanceTo(F) + (leg[0] === 'f' ? 0.035 : 0.02) * k;
      const dh = Math.hypot(Pw.x - Fg.x, Pw.z - Fg.z);
      const py = Fg.y + Math.sqrt(Math.max(max * max - dh * dh, max * max * 0.6));
      ys.push(rootPos.y + py - Pw.y);
    }
    const lowest = Math.min(...ys);
    for (const y of ys) inv += Math.exp(-(y - lowest) / soft);
    rootPos.y = lowest - soft * Math.log(inv) * 0.5;
    body = rigid(spec.center, rootPos, bodyQ);

    const mats = [];
    const joints = {};
    mats[G.BONE.body] = body;
    for (const leg of G.LEGS) solveLeg(spec, leg, body, bodyQ, feet[leg], mats, joints);

    // ---- neck and head
    const neck = spec.neck, head = neck[6], mdir = spec.muzzle.clone().sub(head);
    const drink = extra && extra.drink !== undefined ? extra.drink : (cfg.drink ? a.drinkAmount * bump(t, 5.5, 7.5, 10.2, 12.1) : 0);
    const sip = cfg.drink ? bump(t, 7.3, 7.8, 9.8, 10.2) : 0;
    const look = extra && extra.look ? extra.look : { yaw: 0, pitch: 0 };
    const nod = gait * cfg.nod * walking;
    const idle = 0.02 * Math.sin(t * Math.PI * 2 * 3 / LOOP) + 0.012 * Math.sin(t * Math.PI * 2 * 7 / LOOP + 1);
    const joint = [neck[0].clone().applyMatrix4(body)];
    const dirOf = (p, yaw) => V(0, Math.sin(p), Math.cos(p)).applyAxisAngle(UP, yaw).applyQuaternion(bodyQ);
    const sideOf = yaw => X.clone().applyAxisAngle(UP, yaw).applyQuaternion(bodyQ);
    let yaw = 0;
    for (let i = 0; i < 6; i++) {
      const d = neck[i + 1].clone().sub(neck[i]);
      let p = Math.atan2(d.y, d.z) + nod * (i < 3 ? 1 : 0.2) + idle + (look.pitch + cfg.carry) / 2.4 * (i < 3 ? 0.8 : 0.2)
        - 0.55 * e + 0.2 * rebound - cfg.carryWalk * walking * (i < 2 ? 1 : 0.3);
      p = lerp(p, THREE.MathUtils.degToRad(cfg.drinkNeck[i]), drink);
      yaw += look.yaw / 6 * (1 - drink);
      const dir = dirOf(p, yaw);
      mats[G.BONE['n' + i]] = segMatrix(neck[i], d, joint[i], dir, sideOf(yaw));
      joint.push(joint[i].clone().addScaledVector(dir, d.length()));
    }
    let hp = Math.atan2(mdir.y, mdir.z) - nod * 0.8 + look.pitch * 0.4 + idle + 0.25 * e + 0.15 * rebound;
    hp = lerp(hp, THREE.MathUtils.degToRad(cfg.drinkHead), drink);
    hp += sip * 0.022 * Math.sin(t * Math.PI * 2 * 1.5) + (cfg.drink ? bump(t, 12.0, 12.4, 13.0, 13.8) * 0.16 : 0);
    const headYaw = yaw + look.yaw * 0.3 * (1 - drink);
    const headM = segMatrix(head, mdir, joint[6], dirOf(hp, headYaw).multiplyScalar(1), sideOf(headYaw));
    mats[G.BONE.head] = headM;
    let open = sip * (0.07 + 0.04 * Math.sin(t * Math.PI * 2 * 1.5));
    if (cfg.drink) open += bump(t, 10.6, 11, 13.6, 14.2) * 0.09 * Math.max(0, Math.sin(t * Math.PI * 2 * 1.8));
    open += 0.18 * e;
    const jawM = rigid(spec.jawPivot, spec.jawPivot.clone(), Q().setFromAxisAngle(X, open));
    mats[G.BONE.jaw] = headM.clone().multiply(jawM);

    // ---- tail
    let tp = spec.tail[0].clone().applyMatrix4(body);
    const tail = [tp];
    for (let i = 0; i < 3; i++) {
      const d = spec.tail[i + 1].clone().sub(spec.tail[i]);
      const w = Math.PI * 2 / LOOP;
      const swish = (i + 1) * (0.07 * Math.sin(t * w * 9 - i * 0.9) + 0.16 * Math.sin(t * w * 4 - i * 0.7) * Math.max(0, Math.sin(t * w * 2 + cfg.seed)))
        + 0.06 * Math.sin(phase * Math.PI * 2 - i * 0.8) * walking + e * 0.25 * (i + 1);
      const dir = d.clone().normalize().applyAxisAngle(Z, swish).applyAxisAngle(X, 0.25 * e * (i + 1)).applyQuaternion(bodyQ);
      mats[G.BONE['t' + i]] = segMatrix(spec.tail[i], d, tail[i], dir, X.clone().applyQuaternion(bodyQ));
      tail.push(tail[i].clone().addScaledVector(dir, d.length()));
    }

    joints.neck = joint;
    joints.tail = tail;
    joints.mouth = spec.muzzle.clone().applyMatrix4(headM);
    joints.root = rootPos;
    joints.body = body;
    joints.head = joint[6];
    return { mats, joints, stumble: e };
  }

  G.createAnimation = function () {
    const adultSpec = G.adultSpec(), calfSpec = G.calfSpec();
    const mother = makeAnimal(adultSpec, {
      // starts at the drinking spot on the east bank, leaves to the far side and comes round again
      path: [[4.15, 0.15], [3.2, -0.5], [3.1, -2.05], [4.5, -3.6], [6.8, -4.1], [9.0, -3.0], [9.6, -1.0], [8.4, 0.25], [6.4, 0.45]],
      stride: 1.8, halfLength: 0.7, hindWidth: 1.45, arrive: 5.0, decel: 1.3, depart: 12.8, accel: 1.2,
      lift: 0.17, nod: 0.035, carry: 0, carryWalk: 0.05, seed: 0, drink: true,
      drinkNeck: [-18, -30, -42, -52, -60, -66], drinkHead: -74,
      stand: {
        fl: { x: 0.56, z: 0.80, out: [5.05, 5.65], back: [11.75, 12.3] },
        fr: { x: -0.56, z: 0.72, out: [5.65, 6.25], back: [12.3, 12.82] },
      },
    });
    const calf = makeAnimal(calfSpec, {
      path: [[6.15, 1.45], [5.0, 1.0], [4.45, -0.3], [4.9, -2.0], [6.5, -2.8], [8.3, -2.1], [9.9, -0.7], [9.9, 0.9], [8.8, 1.7], [7.5, 1.65]],
      stride: 0.9, halfLength: 0.34, hindWidth: 1.75, arrive: 7.45, decel: 1.1, depart: 14.4, accel: 1.0,
      lift: 0.13, nod: 0.03, carry: 0.02, carryWalk: 0.06, seed: 2, stumbleNear: 4.45,
      drinkNeck: [0, 0, 0, 0, 0, 0], drinkHead: 0,
    });

    // how far the neck must go down for the muzzle to just break the surface
    mother.drinkAmount = 1;
    let lo = 0.5, hi = 1.45;
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2;
      const y = pose(mother, 8.5, { drink: m }).joints.mouth.y;
      if (y > G.WATER_Y - 0.012) lo = m; else hi = m;
    }
    mother.drinkAmount = lo;

    function calfLook(t, m) {
      // while waiting, the calf watches its mother and sometimes looks around
      const w = bump(t, 7.0, 8.0, 13.8, 14.8);
      if (w <= 0) return null;
      const self = calf.frame(calf.travel(t));
      const at = m.joints.head;
      let yaw = Math.atan2(at.x - self.c.x, at.z - self.c.z) - self.yaw;
      yaw = clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -0.9, 0.9);
      const away = bump(t, 8.6, 9.2, 9.9, 10.5);
      const sniff = bump(t, 11.0, 11.7, 12.3, 13.0);
      return { yaw: w * lerp(yaw, -0.7, away) * (1 - sniff), pitch: w * (0.05 - 0.3 * away * 0 - 1.1 * sniff) };
    }

    return {
      mother, calf,
      poseAt(t) {
        t = mod(t, LOOP);
        const m = pose(mother, t);
        const look = calfLook(t, m);
        return { mother: m, calf: pose(calf, t, look ? { look } : undefined) };
      },
    };
  };
})();
