// Giraffe skeleton definition + procedural walk solver (FK spine/neck/tail, IK legs).
(function () {
  'use strict';
  const V3 = THREE.Vector3, Q = THREE.Quaternion;

  const BONES = ['pelvis', 'spine', 'thorax', 'neck0', 'neck1', 'neck2', 'neck3', 'neck4', 'neck5', 'head',
    'tail0', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5',
    'scapL', 'armL', 'foreL', 'cannonFL', 'hoofFL', 'scapR', 'armR', 'foreR', 'cannonFR', 'hoofFR',
    'femurL', 'tibiaL', 'cannonHL', 'hoofHL', 'femurR', 'tibiaR', 'cannonHR', 'hoofHR'];
  const PARENT = { spine: 'pelvis', thorax: 'spine', head: 'neck5', tail0: 'pelvis' };
  for (let i = 1; i < 6; i++) { PARENT['neck' + i] = 'neck' + (i - 1); PARENT['tail' + i] = 'tail' + (i - 1); }
  for (const s of ['L', 'R']) {
    PARENT['arm' + s] = 'scap' + s; PARENT['fore' + s] = 'arm' + s; PARENT['cannonF' + s] = 'fore' + s; PARENT['hoofF' + s] = 'cannonF' + s;
    PARENT['femur' + s] = 'pelvis'; PARENT['tibia' + s] = 'femur' + s; PARENT['cannonH' + s] = 'tibia' + s; PARENT['hoofH' + s] = 'cannonH' + s;
  }

  // Rest pose joint positions (metres). +Z = forward, +Y = up, +X = the giraffe's left.
  const J = {
    pelvis: [0, 2.62, -0.85], spine: [0, 2.72, -0.25], thorax: [0, 2.85, 0.45],
    neck0: [0, 2.79, 0.95], neck1: [0, 3.13, 1.18], neck2: [0, 3.48, 1.42], neck3: [0, 3.83, 1.66],
    neck4: [0, 4.16, 1.88], neck5: [0, 4.46, 2.09], head: [0, 4.74, 2.28],
    tail0: [0, 2.74, -1.16], tail1: [0, 2.50, -1.26], tail2: [0, 2.24, -1.30], tail3: [0, 1.98, -1.31],
    tail4: [0, 1.72, -1.31], tail5: [0, 1.46, -1.31]
  };
  for (const s of ['L', 'R']) {
    const x = s === 'L' ? 1 : -1;
    Object.assign(J, {
      ['scap' + s]: [0.20 * x, 3.02, 0.70], ['arm' + s]: [0.25 * x, 2.38, 1.02], ['fore' + s]: [0.23 * x, 1.97, 0.80],
      ['cannonF' + s]: [0.23 * x, 1.02, 0.86], ['hoofF' + s]: [0.23 * x, 0.29, 0.86],
      ['femur' + s]: [0.22 * x, 2.62, -0.82], ['tibia' + s]: [0.25 * x, 1.95, -0.50],
      ['cannonH' + s]: [0.25 * x, 1.15, -1.03], ['hoofH' + s]: [0.25 * x, 0.29, -0.96]
    });
  }

  // Head frame: points along the skull axis (s, metres before scaling), 'up' = towards the forehead, x = lateral.
  const HEAD = { k: 1.12, o: [0, 4.80, 2.18] };
  const headPoint = (s, up, x) => [x || 0, HEAD.o[1] - 0.5 * s * HEAD.k + 0.866 * (up || 0), HEAD.o[2] + 0.866 * s * HEAD.k + 0.5 * (up || 0)];
  HEAD.eye = headPoint(0.17, 0.03, 0.143);
  HEAD.nostril = headPoint(0.56, 0.035, 0.05);

  const GAIT = {
    strideT: 1.95,      // seconds per stride
    strideL: 2.1,       // metres per stride  (=> ~1.08 m/s)
    beta: 0.62,         // duty factor
    offset: { HL: 0.0, FL: 0.18, HR: 0.5, FR: 0.68 }, // lateral-sequence walk, pace-like
    znF: 0.92, znH: -0.87
  };
  GAIT.speed = GAIT.strideL / GAIT.strideT;
  GAIT.S = GAIT.beta * GAIT.strideL; // ground travel during stance

  const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1);
  const TAU = Math.PI * 2, DEG = Math.PI / 180;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const bump = (u) => { const s = Math.sin(Math.PI * Math.pow(u, 0.85)); return s * s; };
  const frac = (x) => x - Math.floor(x);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  const _m = new THREE.Matrix4(), _x = new V3(), _y = new V3(), _z = new V3();
  // quaternion whose local +Z maps to `dir` and local +X maps (as closely as possible) to `side`
  function frameQuat(dir, side, out) {
    _z.copy(dir).normalize();
    _x.copy(side).addScaledVector(_z, -side.dot(_z));
    if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0).addScaledVector(_z, -_z.x);
    _x.normalize();
    _y.crossVectors(_z, _x);
    _m.makeBasis(_x, _y, _z);
    return out.setFromRotationMatrix(_m);
  }

  function createSolver() {
    const n = BONES.length;
    const idx = {}; BONES.forEach((b, i) => { idx[b] = i; });
    const rest = BONES.map((b) => new V3().fromArray(J[b]));
    const restQInv = BONES.map(() => new Q());
    const legChild = {};
    for (const s of ['L', 'R']) {
      legChild['arm' + s] = 'fore' + s; legChild['fore' + s] = 'cannonF' + s; legChild['cannonF' + s] = 'hoofF' + s;
      legChild['femur' + s] = 'tibia' + s; legChild['tibia' + s] = 'cannonH' + s; legChild['cannonH' + s] = 'hoofH' + s;
    }
    for (const b in legChild) {
      const d = new V3().subVectors(rest[idx[legChild[b]]], rest[idx[b]]);
      frameQuat(d, X, restQInv[idx[b]]).invert();
    }
    const len = (a, b) => rest[idx[a]].distanceTo(rest[idx[b]]);
    const L = {};
    for (const s of ['L', 'R']) {
      L['arm' + s] = len('arm' + s, 'fore' + s); L['fore' + s] = len('fore' + s, 'cannonF' + s); L['canF' + s] = len('cannonF' + s, 'hoofF' + s);
      L['fem' + s] = len('femur' + s, 'tibia' + s); L['tib' + s] = len('tibia' + s, 'cannonH' + s); L['canH' + s] = len('cannonH' + s, 'hoofH' + s);
    }
    const ALPHA0F = Math.atan2(J.hoofFL[2] - J.armL[2], J.armL[1] - J.hoofFL[1]);
    const ALPHA0H = Math.atan2(J.hoofHL[2] - J.femurL[2], J.femurL[1] - J.hoofHL[1]);
    const TH_F0 = Math.atan2(J.tibiaL[2] - J.femurL[2], J.femurL[1] - J.tibiaL[1]);
    const PSI_OFF = 0.62;

    const q1 = new Q(), q2 = new Q(), q3 = new Q(), qT = new Q(), qP = new Q(), qS = new Q();
    const v1 = new V3(), v2 = new V3(), v3 = new V3(), e1 = new V3(), e2 = new V3(), side = new V3();
    const S = new V3(), E = new V3(), C = new V3(), F = new V3(), H = new V3(), K = new V3(), Hk = new V3(), Ft = new V3();
    const rx = (a, q) => q.setFromAxisAngle(X, a);
    const rz = (a, q) => q.setFromAxisAngle(Z, a);
    const ry = (a, q) => q.setFromAxisAngle(Y, a);

    // foot path in the body frame: hoof-centre z, hoof pitch, lift of the toe
    function footPath(ph, zn, out) {
      const b = GAIT.beta, Sg = GAIT.S;
      if (ph < b) {
        out.z = zn + Sg / 2 - Sg * ph / b;
        out.psi = PSI_OFF * Math.pow(smooth(0.58, 1.0, ph / b), 1.3);
        out.u = 0; out.lift = 0; out.stance = true;
      } else {
        const u = (ph - b) / (1 - b), z0 = zn - Sg / 2, z1 = zn + Sg / 2, m = -Sg * (1 - b) / b;
        const u2 = u * u, u3 = u2 * u;
        out.z = (2 * u3 - 3 * u2 + 1) * z0 + (u3 - 2 * u2 + u) * m + (-2 * u3 + 3 * u2) * z1 + (u3 - u2) * m;
        out.u = u; out.lift = bump(u); out.stance = false;
        const peak = 1.25;
        out.psi = u < 0.3 ? PSI_OFF + (peak - PSI_OFF) * smooth(0, 0.3, u)
          : u < 0.85 ? peak + (-0.10 - peak) * smooth(0.3, 0.85, u)
            : -0.10 * (1 - smooth(0.85, 1.0, u));
      }
      return out;
    }
    const fp = { z: 0, psi: 0, u: 0, lift: 0, stance: true }, fp2 = { z: 0, psi: 0, u: 0, lift: 0, stance: true };
    // fetlock relative to the toe for hoof pitch psi: rest offset (-0.18, +0.29) in (z,y)
    const fz = (psi) => -0.18 * Math.cos(psi) + 0.29 * Math.sin(psi);
    const fy = (psi) => 0.18 * Math.sin(psi) + 0.29 * Math.cos(psi);

    function twoBone(A, T, l1, l2, pole, mid, end) {
      v1.subVectors(T, A);
      let D = v1.length();
      const Dc = clamp(D, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
      v1.multiplyScalar(1 / (D || 1));
      const a = (l1 * l1 - l2 * l2 + Dc * Dc) / (2 * Dc);
      const h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
      v2.copy(pole).addScaledVector(v1, -pole.dot(v1)).normalize();
      mid.copy(A).addScaledVector(v1, a).addScaledVector(v2, h);
      end.copy(A).addScaledVector(v1, Dc);
    }

    function solveLegFront(s, ph, pos, quat, qTh, thoraxPos) {
      const iScap = idx['scap' + s], iArm = idx['arm' + s], iFore = idx['fore' + s], iCan = idx['cannonF' + s], iHoof = idx['hoofF' + s];
      const L1 = L['arm' + s], Lf = L['fore' + s], Lc = L['canF' + s];
      const fx = rest[iHoof].x;
      footPath(ph, GAIT.znF, fp);
      // scapula follows the limb swing a little
      const aLine = Math.atan2(fp.z - 0.09 - rest[iArm].z, rest[iArm].y - 0.29);
      const scapA = 0.32 * (aLine - ALPHA0F) + 0.10 * fp.lift;
      quat[iScap].copy(qTh).multiply(rx(-scapA, q1));
      pos[iScap].subVectors(rest[iScap], rest[idx.thorax]).applyQuaternion(qTh).add(thoraxPos);
      pos[iArm].subVectors(rest[iArm], rest[iScap]).applyQuaternion(quat[iScap]).add(pos[iScap]);
      S.copy(pos[iArm]);
      const stanceFet = (p, out) => {
        footPath(p, GAIT.znF, fp2);
        return out.set(fx, fy(fp2.psi), fp2.z + 0.09 + fz(fp2.psi));
      };
      const toeZ = fp.z + 0.09, toeY = 0;
      let phiC = 0, thetaE = 0, D, Dbase;
      if (fp.stance) {
        Ft.set(fx, toeY + fy(fp.psi), toeZ + fz(fp.psi));
        D = Dbase = Ft.distanceTo(S);
      } else {
        const D0 = stanceFet(GAIT.beta, v3).distanceTo(S);
        const D1 = stanceFet(0, v3).distanceTo(S);
        Dbase = D0 + (D1 - D0) * fp.u;
        D = Dbase - 0.34 * fp.lift;
        thetaE = 0.26 * fp.lift;
        Ft.z = toeZ + fz(fp.psi); Ft.x = fx;
      }
      // Elbow flexion comes from the stance-equivalent limb length (carpus locked), plus a little extra in swing;
      // the carpal flexion then makes up the remaining shortening.
      const Lfull = Lf + Lc;
      const cosE = clamp((L1 * L1 + Lfull * Lfull - Dbase * Dbase) / (2 * L1 * Lfull), -1, 1);
      thetaE += Math.PI - Math.acos(cosE);
      const c = Math.cos(thetaE);
      let L2 = -L1 * c + Math.sqrt(Math.max(L1 * L1 * c * c + D * D - L1 * L1, 0));
      L2 = clamp(L2, 0.62 * Lfull, Lfull);
      phiC = Math.acos(clamp((L2 * L2 - Lf * Lf - Lc * Lc) / (2 * Lf * Lc), -1, 1));
      if (!fp.stance) {
        // swing: fetlock height follows from the desired limb length
        const dz = Ft.z - S.z, dx = Ft.x - S.x;
        let ty = S.y - Math.sqrt(Math.max(D * D - dz * dz - dx * dx, 0.04));
        ty = Math.max(ty, fy(fp.psi));
        Ft.y = ty;
        D = Ft.distanceTo(S);
      }
      D = clamp(D, Math.abs(L2 - L1) + 1e-3, L1 + L2 - 1e-3);
      // plane basis
      e1.subVectors(Ft, S).normalize();
      side.copy(X).applyQuaternion(qTh);
      e2.crossVectors(e1, side).normalize();
      const a = (L1 * L1 - L2 * L2 + D * D) / (2 * D);
      const b = -Math.sqrt(Math.max(L1 * L1 - a * a, 0));
      E.copy(S).addScaledVector(e1, a).addScaledVector(e2, b);
      const gamma = Math.atan2(-b, D - a);
      const delta = Math.atan2(Lc * Math.sin(phiC), Lf + Lc * Math.cos(phiC));
      const aF = gamma + delta, aC = aF - phiC;
      C.copy(E).addScaledVector(e1, Lf * Math.cos(aF)).addScaledVector(e2, Lf * Math.sin(aF));
      F.copy(C).addScaledVector(e1, Lc * Math.cos(aC)).addScaledVector(e2, Lc * Math.sin(aC));
      pos[iFore].copy(E); pos[iCan].copy(C); pos[iHoof].copy(F);
      // orientations
      frameQuat(v1.subVectors(E, S), side, q2); quat[iArm].copy(q2).multiply(restQInv[iArm]);
      frameQuat(v1.subVectors(C, E), side, q2); quat[iFore].copy(q2).multiply(restQInv[iFore]);
      frameQuat(v1.subVectors(F, C), side, q2); quat[iCan].copy(q2).multiply(restQInv[iCan]);
      quat[iHoof].copy(rx(fp.psi, q1));
      return fp;
    }

    function solveLegHind(s, ph, pos, quat, qPel, pelvisPos) {
      const iFem = idx['femur' + s], iTib = idx['tibia' + s], iCan = idx['cannonH' + s], iHoof = idx['hoofH' + s];
      const Lf = L['fem' + s], Lt = L['tib' + s], Lc = L['canH' + s];
      const fx = rest[iHoof].x;
      footPath(ph, GAIT.znH, fp);
      H.subVectors(rest[iFem], rest[idx.pelvis]).applyQuaternion(qPel).add(pelvisPos);
      const toeZ = fp.z + 0.09, toeY = 0.26 * fp.lift;
      Ft.set(fx, toeY + fy(fp.psi), toeZ + fz(fp.psi));
      const alpha = Math.atan2(Ft.z - H.z, H.y - Ft.y);
      const thF = TH_F0 + 0.75 * (alpha - ALPHA0H) + 0.24 * fp.lift;
      v3.subVectors(Ft, H);
      const dist = v3.length();
      const dxl = v3.x * (Lf / dist);
      const sc = Math.sqrt(Math.max(1 - dxl * dxl, 0));
      K.set(H.x + dxl * Lf, H.y - Math.cos(thF) * sc * Lf, H.z + Math.sin(thF) * sc * Lf);
      side.copy(X).applyQuaternion(qPel);
      v3.set(0, 0, -1).applyQuaternion(qPel);
      twoBone(K, Ft, Lt, Lc, v3, Hk, F);
      pos[iFem].copy(H); pos[iTib].copy(K); pos[iCan].copy(Hk); pos[iHoof].copy(F);
      frameQuat(v1.subVectors(K, H), side, q2); quat[iFem].copy(q2).multiply(restQInv[iFem]);
      frameQuat(v1.subVectors(Hk, K), side, q2); quat[iTib].copy(q2).multiply(restQInv[iTib]);
      frameQuat(v1.subVectors(F, Hk), side, q2); quat[iCan].copy(q2).multiply(restQInv[iCan]);
      quat[iHoof].copy(rx(fp.psi, q1));
      return fp;
    }

    // phase: stride phase in [0,1); time: seconds (for slow tail swish)
    function solve(phase, time, pos, quat) {
      const p = frac(phase);
      const bobR = 0.018 * Math.cos(2 * TAU * (p - 0.31));
      const bobF = 0.020 * Math.cos(2 * TAU * (p - 0.49));
      const sway = 0.022 * Math.sin(TAU * (p - 0.15));
      const roll = 0.9 * DEG * Math.sin(TAU * (p - 0.15));
      const pitch = Math.atan2(bobF - bobR, 1.3);
      const yawP = -1.6 * DEG * Math.cos(TAU * p), yawT = -1.3 * DEG * Math.cos(TAU * (p - 0.18));
      const iPel = idx.pelvis, iSp = idx.spine, iTh = idx.thorax;
      const base = () => { rx(-pitch, q3); return q3; };
      // pelvis
      qP.copy(ry(yawP, q1)).multiply(base()).multiply(rz(roll, q2));
      quat[iPel].copy(qP);
      pos[iPel].copy(rest[iPel]); pos[iPel].x += sway; pos[iPel].y += bobR;
      // thorax orientation, spine = blend
      qT.copy(ry(yawT, q1)).multiply(base()).multiply(rz(roll * 0.6, q2));
      qS.copy(qP).slerp(qT, 0.5);
      quat[iSp].copy(qS);
      pos[iSp].subVectors(rest[iSp], rest[iPel]).applyQuaternion(qP).add(pos[iPel]);
      quat[iTh].copy(qT);
      pos[iTh].subVectors(rest[iTh], rest[iSp]).applyQuaternion(qS).add(pos[iSp]);
      // neck: rhythmic nod, head counter-rotates to stay level
      const nod = 4.4 * DEG * Math.cos(TAU * (p - 0.44)) + 1.6 * DEG * Math.cos(2 * TAU * (p - 0.49));
      const lat = 1.2 * DEG * Math.sin(TAU * (p - 0.2));
      const w = [0.30, 0.22, 0.16, 0.12, 0.10, 0.10];
      let prev = iTh;
      for (let i = 0; i < 6; i++) {
        const b = idx['neck' + i];
        pos[b].subVectors(rest[b], rest[prev]).applyQuaternion(quat[prev]).add(pos[prev]);
        quat[b].copy(quat[prev]).multiply(rx(nod * w[i], q1)).multiply(rz(lat * w[i], q2));
        prev = b;
      }
      const iHead = idx.head;
      pos[iHead].subVectors(rest[iHead], rest[prev]).applyQuaternion(quat[prev]).add(pos[prev]);
      quat[iHead].copy(quat[prev]).multiply(rx(-nod * 0.8, q1)).multiply(ry(1.5 * DEG * Math.sin(TAU * (p - 0.1)), q2));
      // tail: pendulum with lag + slow swish
      prev = iPel;
      const swish = Math.sin(time * 1.7) * Math.pow(Math.max(0, Math.sin(time * 0.43 + 1.0)), 3);
      for (let i = 0; i < 6; i++) {
        const b = idx['tail' + i];
        pos[b].subVectors(rest[b], rest[prev]).applyQuaternion(quat[prev]).add(pos[prev]);
        const sw = (2.5 + 1.2 * i) * DEG * Math.sin(TAU * (p - 0.09 * i) + 0.6) + swish * (2 + 2 * i) * DEG;
        const kick = 0.7 * DEG * Math.sin(2 * TAU * (p - 0.07 * i));
        quat[b].copy(quat[prev]).multiply(rz(sw, q1)).multiply(rx(kick + (i === 0 ? 0.05 : 0), q2));
        prev = b;
      }
      // legs
      const o = GAIT.offset;
      solveLegHind('L', frac(p - o.HL), pos, quat, qP, pos[iPel]);
      solveLegHind('R', frac(p - o.HR), pos, quat, qP, pos[iPel]);
      solveLegFront('L', frac(p - o.FL), pos, quat, qT, pos[iTh]);
      solveLegFront('R', frac(p - o.FR), pos, quat, qT, pos[iTh]);
    }
    return { solve, rest, idx };
  }

  window.GiraffeRig = { BONES, PARENT, JOINTS: J, GAIT, HEAD, headPoint, createSolver, frameQuat };
})();
