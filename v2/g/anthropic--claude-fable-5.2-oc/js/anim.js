'use strict';
// Locomotion: paths, footfall planning (planted hooves), inverse kinematics and full body pose.
var Anim = (function () {
  const A = {};
  const T = Terrain, G = Giraffe, B = G.B, NN = G.NECK_N;
  const TAB0 = -4, TAB1 = 25, DT = 1 / 240;

  // ---------- path ----------
  // stand: {x,z,ang}; back/fwd: [[length, curvature], ...] ; s = 0 at the stand point
  A.makePath = function (stand, back, fwd) {
    const ds = 0.05;
    const prof = (segs) => { const k = []; for (const [len, c] of segs) for (let i = 0; i < Math.round(len / ds); i++) k.push(c); return k; };
    const smooth = (k) => { const w = 12, o = []; for (let i = 0; i < k.length; i++) { let s = 0, n = 0; for (let j = -w; j <= w; j++) { const q = k[U.clamp(i + j, 0, k.length - 1)]; s += q; n++; } o.push(s / n); } return o; };
    const kb = smooth(prof(back)), kf = smooth(prof(fwd));
    const pts = [];
    let x = stand.x, z = stand.z, a = stand.ang;
    const bp = [];
    for (let i = 0; i < kb.length; i++) { a -= kb[i] * ds * 0.5; x -= Math.cos(a) * ds; z -= Math.sin(a) * ds; a -= kb[i] * ds * 0.5; bp.push([x, z, a]); }
    for (let i = bp.length - 1; i >= 0; i--) pts.push(bp[i]);
    const i0 = pts.length;
    pts.push([stand.x, stand.z, stand.ang]);
    x = stand.x; z = stand.z; a = stand.ang;
    for (let i = 0; i < kf.length; i++) { a += kf[i] * ds * 0.5; x += Math.cos(a) * ds; z += Math.sin(a) * ds; a += kf[i] * ds * 0.5; pts.push([x, z, a]); }
    return {
      pts, i0, ds,
      at(s, o) {
        const f = s / ds + i0, n = pts.length;
        const i = U.clamp(Math.floor(f), 0, n - 2), t = f - i;
        const p = pts[i], q = pts[i + 1];
        const ang = p[2] + (q[2] - p[2]) * U.clamp(t, 0, 1);
        o.x = p[0] + (q[0] - p[0]) * t; o.z = p[1] + (q[1] - p[1]) * t; o.hx = Math.cos(ang); o.hz = Math.sin(ang); o.ang = ang;
        return o;
      }
    };
  };
  // integrate a rate function into a table anchored so that value(tAnchor) = vAnchor
  A.integrate = function (rate, tAnchor, vAnchor) {
    const n = Math.round((TAB1 - TAB0) / DT) + 1, a = new Float64Array(n);
    let prev = rate(TAB0);
    for (let i = 1; i < n; i++) { const r = rate(TAB0 + i * DT); a[i] = a[i - 1] + (prev + r) * 0.5 * DT; prev = r; }
    const tb = new U.Table(TAB0, DT, a), off = vAnchor - tb.at(tAnchor);
    for (let i = 0; i < n; i++) a[i] += off;
    return tb;
  };

  // ---------- small vector / matrix helpers (column based 3x3) ----------
  const mul = (a, b, o) => {
    const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
    for (let c = 0; c < 3; c++) {
      const x = b[c * 3], y = b[c * 3 + 1], z = b[c * 3 + 2];
      o[c * 3] = a0 * x + a3 * y + a6 * z; o[c * 3 + 1] = a1 * x + a4 * y + a7 * z; o[c * 3 + 2] = a2 * x + a5 * y + a8 * z;
    }
    return o;
  };
  const rotY = (a, o) => { const c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = 0; o[2] = -s; o[3] = 0; o[4] = 1; o[5] = 0; o[6] = s; o[7] = 0; o[8] = c; return o; };
  const rotZ = (a, o) => { const c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = s; o[2] = 0; o[3] = -s; o[4] = c; o[5] = 0; o[6] = 0; o[7] = 0; o[8] = 1; return o; };
  const rotX = (a, o) => { const c = Math.cos(a), s = Math.sin(a); o[0] = 1; o[1] = 0; o[2] = 0; o[3] = 0; o[4] = c; o[5] = s; o[6] = 0; o[7] = -s; o[8] = c; return o; };
  const tmpA = new Float64Array(9), tmpB = new Float64Array(9), tmpC = new Float64Array(9);
  // o = r * Ry(y) * Rz(p) * Rx(x)
  const rotYZX = (r, y, p, x, o) => { mul(r, rotY(y, tmpA), tmpB); mul(tmpB, rotZ(p, tmpA), tmpC); mul(tmpC, rotX(x, tmpA), o); return o; };

  // ---------- animal ----------
  class Animal {
    constructor(model, cfg) {
      this.model = model; this.S = model.S; this.R = model.R; this.cfg = cfg;
      const S = this.S, R = this.R;
      this.path = cfg.path; this.s = cfg.s; this.phi = cfg.phi;
      this.offs = [0, -S.lag, 0.5, 0.5 - S.lag]; // LH, LF, RH, RF
      this.rest = [
        [R.hSole[0] - R.midX, -S.hTrack], [R.fSole[0] - R.midX, -S.fTrack], [R.hSole[0] - R.midX, S.hTrack], [R.fSole[0] - R.midX, S.fTrack]
      ];
      this.ev = [[], [], [], []];
      this.cur = [0, 0, 0, 0];
      this.F = new Float64Array(G.NB * 12);
      this.foot = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, w: 0, gy: 0, psi: 0, yaw: 0, nx: 0, ny: 1, nz: 0, fet: [0, 0, 0], fx: [1, 0, 0], fy: [0, 1, 0], fz: [0, 0, 1], landed: -1 }));
      this.sole = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
      this.mouth = [0, 0, 0];
      this.J = {}; // named joints for tests
      this.Rt = new Float64Array(9); this.O = [0, 0, 0];
      this.fr = { x: 0, z: 0, hx: 1, hz: 0, ang: 0 };
      this.LmaxF = (S.L1 + S.L2) * 0.9992;
      this.LmaxH = (R.lenA + R.lenT) * 0.99;
    }
    local(fr, lx, lz) { return [fr.x + fr.hx * lx - fr.hz * lz, fr.z + fr.hz * lx + fr.hx * lz]; }
    genEvents() {
      const S = this.S, beta = S.duty, phi = this.phi, s = this.s, stands = this.cfg.stands, fr = {};
      const p0 = phi.a[0], p1 = phi.a[phi.n - 1];
      for (let i = 0; i < 4; i++) {
        const o = this.offs[i], ev = this.ev[i];
        for (let n = Math.floor(p0) - 2; n <= Math.ceil(p1) + 1; n++) {
          const pl = n + beta - o, pd = n + 1 - o, pm = n + 1 + beta / 2 - o;
          if (pl <= p0 + 1e-6 || pd >= p1 - 1e-6) continue;
          const t0 = phi.inv(pl), t1 = phi.inv(pd);
          let tm = phi.inv(Math.min(pm, p1));
          for (const st of stands) if (t1 <= st[0] + 1e-6 && tm > st[0]) tm = st[0];
          this.path.at(s.at(tm), fr);
          const p = this.local(fr, this.rest[i][0], this.rest[i][1]);
          ev.push({ t0, t1, x: p[0], z: p[1], yaw: fr.ang, gen: true });
        }
      }
    }
    // extra step with a target given in the path frame at time tRef (local offsets relative to rest position)
    addStep(i, t0, t1, tRef, dx, dz, lift) {
      const fr = {};
      this.path.at(this.s.at(tRef), fr);
      const p = this.local(fr, this.rest[i][0] + dx, this.rest[i][1] + dz);
      this.ev[i].push({ t0, t1, x: p[0], z: p[1], yaw: fr.ang, lift });
      this.ev[i].sort((a, b) => a.t0 - b.t0);
    }
    stanceDx(i, x, z, t) {
      const fr = this.path.at(this.s.at(t), {});
      return (x - fr.x) * fr.hx + (z - fr.z) * fr.hz - this.rest[i][0];
    }
    psiStance(dx) {
      const Rr = this.S.duty * this.S.stride * 0.5;
      return 0.62 * U.sstep(0.45 * Rr, 1.2 * Rr, -dx);
    }
    finalize() {
      const S = this.S;
      for (let i = 0; i < 4; i++) {
        const ev = this.ev[i];
        for (let k = 0; k < ev.length; k++) {
          const e = ev[k];
          e.y = T.heightAt(e.x, e.z);
          const n = T.normalAt(e.x, e.z, 0.12);
          // limit hoof tilt
          const tl = Math.hypot(n[0], n[2]), mx = 0.3;
          if (tl > mx) { n[0] *= mx / tl; n[2] *= mx / tl; n[1] = Math.sqrt(1 - mx * mx); }
          e.n = n;
          if (k > 0) {
            const p = ev[k - 1], d = Math.hypot(e.x - p.x, e.z - p.z);
            if (e.lift === undefined) e.lift = S.lift * U.clamp(d / (0.4 * S.stride), 0.12, 1.15) * (i % 2 ? 1 : 0.9);
            e.psiOff = this.psiStance(this.stanceDx(i, p.x, p.z, e.t0));
            e.flex = U.clamp(d / (0.45 * S.stride), 0.15, 1);
          } else { e.lift = 0; e.psiOff = 0; e.flex = 0; }
        }
      }
    }
    footState(i, t) {
      const ev = this.ev[i], f = this.foot[i];
      let k = this.cur[i];
      if (k >= ev.length || ev[k].t0 > t) k = 1;
      while (k + 1 < ev.length && ev[k + 1].t0 <= t) k++;
      this.cur[i] = k;
      const e = ev[k], p = ev[k - 1];
      f.k = k;
      if (t < e.t1) {
        const w = (t - e.t0) / (e.t1 - e.t0), ew = w * w * (3 - 2 * w);
        f.w = w;
        f.x = p.x + (e.x - p.x) * ew; f.z = p.z + (e.z - p.z) * ew;
        if (e.gen) { // keep the swinging hoof on its own track while the body turns
          const cf = this.fr, lz = -(f.x - cf.x) * cf.hz + (f.z - cf.z) * cf.hx, k = (this.rest[i][1] * 1.08 - lz) * Math.sin(Math.PI * w);
          f.x -= cf.hz * k; f.z += cf.hx * k;
        }
        f.gy = p.y + (e.y - p.y) * ew;
        const arc = Math.sin(Math.PI * Math.pow(w, 0.85));
        f.y = Math.max(f.gy + e.lift * arc, T.heightAt(f.x, f.z) + 0.3 * e.lift * arc + 0.004 * Math.sin(Math.PI * w));
        let dy = e.yaw - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        f.yaw = p.yaw + dy * ew;
        f.nx = p.n[0] + (e.n[0] - p.n[0]) * ew; f.ny = p.n[1] + (e.n[1] - p.n[1]) * ew; f.nz = p.n[2] + (e.n[2] - p.n[2]) * ew;
        const fl = (i % 2 ? 0.95 : 0.7) * e.flex;
        f.psi = e.psiOff * (1 - U.sstep(0, 0.45, w)) + fl * Math.pow(Math.sin(Math.PI * U.sstep(0, 1, w)), 1.3)
          - 0.13 * e.flex * U.sstep(0.62, 0.85, w) * (1 - U.sstep(0.9, 1, w));
        f.landed = -1;
      } else {
        f.w = 0; f.x = e.x; f.y = e.y; f.z = e.z; f.gy = e.y; f.yaw = e.yaw; f.nx = e.n[0]; f.ny = e.n[1]; f.nz = e.n[2];
        f.psi = this.psiStance(this.stanceDx(i, e.x, e.z, t));
        f.landed = e.t1;
      }
      // foot frame and fetlock
      const ft = i % 2 ? this.S.fFoot : this.S.hFoot;
      let nl = Math.hypot(f.nx, f.ny, f.nz); const nx = f.nx / nl, ny = f.ny / nl, nz = f.nz / nl;
      let hx = Math.cos(f.yaw), hz = Math.sin(f.yaw);
      const hd = hx * nx + hz * nz;
      let fx = hx - hd * nx, fy = -hd * ny, fz = hz - hd * nz; nl = Math.hypot(fx, fy, fz); fx /= nl; fy /= nl; fz /= nl;
      const rx = fy * nz - fz * ny, ry = fz * nx - fx * nz, rz = fx * ny - fy * nx; // right = fwd x up
      const c = Math.cos(f.psi), s = Math.sin(f.psi);
      const ax = c * fx - s * nx, ay = c * fy - s * ny, az = c * fz - s * nz; // pitched forward axis
      const ux = s * fx + c * nx, uy = s * fy + c * ny, uz = s * fz + c * nz; // pitched up axis
      const pl = f.psi >= 0 ? ft.tl : -ft.hl, q = -ft.fb - pl;
      f.fet[0] = f.x + pl * fx + q * ax + ft.fh * ux; f.fet[1] = f.y + pl * fy + q * ay + ft.fh * uy; f.fet[2] = f.z + pl * fz + q * az + ft.fh * uz;
      f.fx[0] = ax; f.fx[1] = ay; f.fx[2] = az; f.fy[0] = ux; f.fy[1] = uy; f.fy[2] = uz; f.fz[0] = rx; f.fz[1] = ry; f.fz[2] = rz;
      return f;
    }
    setFrame(b, o, x, y, z) {
      const F = this.F, k = b * 12;
      F[k] = o[0]; F[k + 1] = o[1]; F[k + 2] = o[2]; F[k + 3] = x[0]; F[k + 4] = x[1]; F[k + 5] = x[2];
      F[k + 6] = y[0]; F[k + 7] = y[1]; F[k + 8] = y[2]; F[k + 9] = z[0]; F[k + 10] = z[1]; F[k + 11] = z[2];
    }
    setFrameR(b, o, r) {
      const F = this.F, k = b * 12;
      F[k] = o[0]; F[k + 1] = o[1]; F[k + 2] = o[2];
      for (let i = 0; i < 9; i++) F[k + 3 + i] = r[i];
    }
    setLimb(b, o, e, n) { // y along o->e, z = n, x = y cross z
      let yx = e[0] - o[0], yy = e[1] - o[1], yz = e[2] - o[2]; const l = Math.hypot(yx, yy, yz) || 1; yx /= l; yy /= l; yz /= l;
      const F = this.F, k = b * 12;
      F[k] = o[0]; F[k + 1] = o[1]; F[k + 2] = o[2];
      F[k + 3] = yy * n[2] - yz * n[1]; F[k + 4] = yz * n[0] - yx * n[2]; F[k + 5] = yx * n[1] - yy * n[0];
      F[k + 6] = yx; F[k + 7] = yy; F[k + 8] = yz; F[k + 9] = n[0]; F[k + 10] = n[1]; F[k + 11] = n[2];
    }
    trunkPt(x, y, z) {
      const r = this.Rt, O = this.O, R = this.R, a = x - R.midX, b = y - R.midY;
      return [O[0] + r[0] * a + r[3] * b + r[6] * z, O[1] + r[1] * a + r[4] * b + r[7] * z, O[2] + r[2] * a + r[5] * b + r[8] * z];
    }
    // neck + head forward kinematics; returns mouth position
    neckFK(np, ny, hp, hy, hr, write) {
      const R = this.R, S = this.S;
      let r = new Float64Array(this.Rt), r2 = new Float64Array(9);
      let J = this.trunkPt(S.neck.j0[0], S.neck.j0[1], 0);
      const dx = R.neckDir[0] * R.neckSeg, dy = R.neckDir[1] * R.neckSeg;
      for (let i = 0; i < NN; i++) {
        rotYZX(r, ny[i], np[i], 0, r2); const t = r; r = r2; r2 = t;
        if (write) { this.setFrameR(B.neck + i, J, r); this.J['neck' + i] = J; }
        J = [J[0] + r[0] * dx + r[3] * dy, J[1] + r[1] * dx + r[4] * dy, J[2] + r[2] * dx + r[5] * dy];
      }
      rotYZX(r, hy, hp, hr, r2);
      const mx = R.mouth[0] - R.headJ[0], my = R.mouth[1] - R.headJ[1];
      const m = [J[0] + r2[0] * mx + r2[3] * my, J[1] + r2[1] * mx + r2[4] * my, J[2] + r2[2] * mx + r2[5] * my];
      if (write) {
        this.setFrameR(B.head, J, r2); this.J.head = J; this.Rh = r2;
        this.mouth[0] = m[0]; this.mouth[1] = m[1]; this.mouth[2] = m[2];
      }
      return m;
    }
    pose(t) {
      const S = this.S, R = this.R, cfg = this.cfg, fr = this.fr;
      const s = this.s.at(t), vel = (this.s.at(t + 0.02) - this.s.at(t - 0.02)) / 0.04;
      this.path.at(s, fr);
      const act = U.clamp(vel / cfg.v0, 0, 1.4), ph = this.phi.at(t) * Math.PI * 2;
      const bh = cfg.beh(t, this);
      const hx = fr.hx, hz = fr.hz;
      const f = [this.footState(0, t), this.footState(1, t), this.footState(2, t), this.footState(3, t)];
      // ---- trunk height from reach ----
      const sway = 0.022 * act * Math.sin(ph + 1.2) * (S.stride / 2.3);
      const px = fr.x - hz * sway, pz = fr.z + hx * sway;
      let gF = 0, gH = 0, minF = 1e9, minH = 1e9;
      const sxv = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) {
        const fi = f[i], front = i % 2 === 1, sd = i < 2 ? -1 : 1;
        const lx = (fi.fet[0] - px) * hx + (fi.fet[2] - pz) * hz;
        const lzv = -(fi.fet[0] - px) * hz + (fi.fet[2] - pz) * hx;
        if (front) {
          const sx = U.clamp(0.3 * (lx - (S.sh[0] - R.midX)), -S.scap, S.scap); sxv[i] = sx;
          const ddx = lx - (S.sh[0] - R.midX + sx), ddz = lzv - sd * S.sh[2], hd2 = ddx * ddx + ddz * ddz;
          const Hr = fi.fet[1] + Math.sqrt(Math.max(this.LmaxF * this.LmaxF - hd2, 0.1 * this.LmaxF * this.LmaxF));
          minF = Math.min(minF, Hr); gF += fi.gy * 0.5;
        } else {
          const ddx = lx - (S.hip[0] - R.midX), ddz = lzv - sd * S.hip[2], hd2 = ddx * ddx + ddz * ddz;
          const Hr = fi.fet[1] + Math.sqrt(Math.max(this.LmaxH * this.LmaxH - hd2, 0.1 * this.LmaxH * this.LmaxH));
          minH = Math.min(minH, Hr); gH += fi.gy * 0.5;
        }
      }
      const bob = 0.008 * act * (S.stride / 2.3);
      let yS = U.smin(gF + S.sh[1] - 0.004 - bh.crouchF + bob * Math.cos(2 * ph + 0.6), minF + S.dDown * 0.8, 0.07 * S.sh[1]);
      let yH = U.smin(gH + S.hip[1] - bh.crouchH + bob * Math.cos(2 * ph + 2.2), minH - 0.01, 0.04 * S.sh[1]);
      const dX = S.sh[0] - S.hip[0], dY = S.sh[1] - S.hip[1], rho = Math.hypot(dX, dY);
      const pitch = Math.asin(U.clamp((yS - yH) / rho, -0.9, 0.9)) - Math.atan2(dY, dX);
      const groundRoll = ((f[2].gy - f[0].gy) / (2 * S.hTrack) + (f[3].gy - f[1].gy) / (2 * S.fTrack)) * 0.12;
      const roll = U.clamp(-groundRoll, -0.08, 0.08) + 0.018 * act * Math.sin(ph + 0.4) + bh.roll;
      rotYZX([1, 0, 0, 0, 1, 0, 0, 0, 1], -fr.ang + 0.012 * act * Math.sin(ph + 2.0), pitch, roll, this.Rt);
      const Rt = this.Rt;
      this.O[0] = px; this.O[1] = (yS + yH) / 2; this.O[2] = pz;
      this.setFrameR(B.trunk, this.trunkPt(0, 0, 0), Rt);
      const fwd = [Rt[0], Rt[1], Rt[2]], up = [Rt[3], Rt[4], Rt[5]];
      // ---- legs ----
      for (let i = 0; i < 4; i++) {
        const fi = f[i], front = i % 2 === 1, sd = i < 2 ? -1 : 1, F = fi.fet;
        const bone = front ? (sd < 0 ? B.FL : B.FR) : (sd < 0 ? B.HL : B.HR);
        let P, end;
        if (front) {
          const P0 = this.trunkPt(S.sh[0] + sxv[i], S.sh[1], sd * S.sh[2]);
          const qx = P0[0] - F[0], qy = P0[1] - F[1], qz = P0[2] - F[2];
          const bq = up[0] * qx + up[1] * qy + up[2] * qz, cq = qx * qx + qy * qy + qz * qz - this.LmaxF * this.LmaxF;
          let dl = -bq + Math.sqrt(Math.max(bq * bq - cq, 0));
          dl = U.clamp(dl, -S.dDown - 0.05, S.dUp);
          if (fi.w > 0) dl *= 1 - U.sstep(0, 0.3, fi.w) * U.sstep(1, 0.7, fi.w);
          P = [P0[0] + up[0] * dl, P0[1] + up[1] * dl, P0[2] + up[2] * dl];
          let vx = F[0] - P[0], vy = F[1] - P[1], vz = F[2] - P[2], d = Math.hypot(vx, vy, vz);
          vx /= d; vy /= d; vz /= d;
          const L1 = S.L1, L2 = S.L2, ks = fi.w > 0 ? 0.04 * (L1 + L2) * Math.sin(Math.PI * fi.w) : 0;
          const dc = Math.max(ks > 1e-6 ? U.smin(d, this.LmaxF, ks) : Math.min(d, this.LmaxF + 1e-9), Math.abs(L1 - L2) + 0.02);
          let nx = vy * fwd[2] - vz * fwd[1], ny = vz * fwd[0] - vx * fwd[2], nz = vx * fwd[1] - vy * fwd[0]; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
          const bx = ny * vz - nz * vy, by = nz * vx - nx * vz, bz = nx * vy - ny * vx;
          const a = (L1 * L1 - L2 * L2 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(L1 * L1 - a * a, 0));
          const K = [P[0] + a * vx + h * bx, P[1] + a * vy + h * by, P[2] + a * vz + h * bz];
          end = [P[0] + dc * vx, P[1] + dc * vy, P[2] + dc * vz];
          const n = [nx, ny, nz];
          this.setLimb(bone, P, K, n); this.setLimb(bone + 1, K, end, n); this.setFrame(bone + 2, end, fi.fx, fi.fy, fi.fz);
          this.J['p' + i] = P; this.J['k' + i] = K; this.J['f' + i] = end;
        } else {
          P = this.trunkPt(S.hip[0], S.hip[1], sd * S.hip[2]);
          let vx = F[0] - P[0], vy = F[1] - P[1], vz = F[2] - P[2], d = Math.hypot(vx, vy, vz);
          vx /= d; vy /= d; vz /= d;
          const LA = R.lenA, LT = R.lenT, dc = U.clamp(d, Math.abs(LA - LT) + 0.02, LA + LT - 1e-5);
          let nx = vy * fwd[2] - vz * fwd[1], ny = vz * fwd[0] - vx * fwd[2], nz = vx * fwd[1] - vy * fwd[0]; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
          const bx = ny * vz - nz * vy, by = nz * vx - nx * vz, bz = nx * vy - ny * vx;
          const a = (LA * LA - LT * LT + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(LA * LA - a * a, 0));
          // e1 along virtual segment, e2 = n x e1
          const e1x = (a * vx + h * bx) / LA, e1y = (a * vy + h * by) / LA, e1z = (a * vz + h * bz) / LA;
          const e2x = ny * e1z - nz * e1y, e2y = nz * e1x - nx * e1z, e2z = nx * e1y - ny * e1x;
          const a0x = R.A0[0] / LA, a0y = R.A0[1] / LA; // rest e1 ; rest e2 = (-a0y, a0x)
          const f1 = R.fem[0] * a0x + R.fem[1] * a0y, f2 = -R.fem[0] * a0y + R.fem[1] * a0x;
          const c1 = R.can[0] * a0x + R.can[1] * a0y, c2 = -R.can[0] * a0y + R.can[1] * a0x;
          const st = [P[0] + f1 * e1x + f2 * e2x, P[1] + f1 * e1y + f2 * e2y, P[2] + f1 * e1z + f2 * e2z];
          end = [P[0] + dc * vx, P[1] + dc * vy, P[2] + dc * vz];
          const hk = [end[0] - (c1 * e1x + c2 * e2x), end[1] - (c1 * e1y + c2 * e2y), end[2] - (c1 * e1z + c2 * e2z)];
          const n = [nx, ny, nz];
          this.setLimb(bone, P, st, n); this.setLimb(bone + 1, st, hk, n); this.setLimb(bone + 2, hk, end, n); this.setFrame(bone + 3, end, fi.fx, fi.fy, fi.fz);
          this.J['p' + i] = P; this.J['k' + i] = st; this.J['h' + i] = hk; this.J['f' + i] = end;
        }
        // actual sole centre (for verification, ripples)
        const ft = front ? S.fFoot : S.hFoot, so = this.sole[i];
        const pl = fi.psi >= 0 ? ft.tl : -ft.hl;
        // inverse of fetlock construction using the achieved fetlock position
        so[0] = fi.x + (end[0] - F[0]); so[1] = fi.y + (end[1] - F[1]); so[2] = fi.z + (end[2] - F[2]);
      }
      // ---- neck / head ----
      const np = this._np || (this._np = new Float64Array(NN)), ny = this._ny || (this._ny = new Float64Array(NN));
      const wob = act * Math.sin(2 * ph + 0.9);
      const lean = -0.03 * Math.min(act, 1);
      const dist = [0.3, 0.26, 0.2, 0.14, 0.1];
      for (let i = 0; i < NN; i++) { np[i] = (i < 2 ? lean : 0) + 0.02 * wob * (i < 3 ? 1 : 0.3) + bh.neckPitch * dist[i]; ny[i] = bh.neckYaw * (i >= 1 ? 0.25 : 0) ; }
      let hp = bh.headPitch - 0.05 * wob - 0.5 * bh.neckPitch, hy = bh.headYaw, hr = bh.headRoll;
      if (bh.neckDown > 0) {
        // the neck swings down mostly at its base; the base angle is solved so the lips meet the water
        const hpD = 1.3, dn = new Float64Array([0, -0.1, -0.08, -0.06, -0.05]), zero = new Float64Array(NN);
        const target = T.WATER_Y - bh.sip;
        const my = (A2) => { dn[0] = -A2; return this.neckFK(dn, zero, hpD, 0, 0, false)[1]; };
        let a = 0.4, b = 2.7;
        for (let k = 0; k < 20; k++) { const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3; if (my(m1) < my(m2)) b = m2; else a = m1; }
        let lo = 0.4, hi = (a + b) / 2; // hi = lowest reachable point of the lips
        if (my(hi) > target) lo = hi;
        else for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2; if (my(mid) > target) lo = mid; else hi = mid; }
        const q = bh.neckDown;
        // away from the fully lowered pose use the angle of the settled drinking stance (keeps the motion smooth)
        dn[0] = -(this.drinkA0 === undefined ? lo : U.lerp(this.drinkA0, lo, U.sstep(0.97, 1, q)));
        for (let i = 0; i < NN; i++) { np[i] = np[i] * (1 - q) + dn[i] * q; ny[i] *= 1 - q; }
        hp = hp * (1 - q) + hpD * q; hy *= 1 - q; hr *= 1 - q;
      }
      this.neckFK(np, ny, hp, hy, hr, true);
      // ears
      {
        const Rh = this.Rh, eb = R.earBase, hj = R.headJ, r2 = new Float64Array(9);
        for (const sd of [-1, 1]) {
          const ox = eb[0] - hj[0], oy = eb[1] - hj[1], oz = sd * eb[2], J = this.J.head;
          const o = [J[0] + Rh[0] * ox + Rh[3] * oy + Rh[6] * oz, J[1] + Rh[1] * ox + Rh[4] * oy + Rh[7] * oz, J[2] + Rh[2] * ox + Rh[5] * oy + Rh[8] * oz];
          const a = sd < 0 ? bh.earL : bh.earR;
          rotYZX(Rh, sd * a * 0.9, 0, -sd * a * 0.5, r2);
          this.setFrameR(sd < 0 ? B.earL : B.earR, o, r2);
        }
      }
      // tail
      {
        let r = new Float64Array(9), r2 = new Float64Array(9);
        rotYZX(Rt, 0, -pitch * 0.8 - bh.tailLift, 0, r);
        let J = this.trunkPt(R.tailJ[0][0], R.tailJ[0][1], 0);
        const dx = R.tailDir[0] * R.tailSeg, dy = R.tailDir[1] * R.tailSeg;
        for (let i = 0; i < 4; i++) {
          const sw = bh.tailSwing * 0.34 * Math.sin(bh.tailPhase - i * 0.7) + 0.03 * act * Math.sin(ph - i * 0.6);
          mul(r, rotX(sw, tmpA), r2); mul(r2, rotZ(-0.035 * act * (i + 1) + bh.tailLift * 0.35 * i, tmpA), tmpB); r.set(tmpB);
          this.setFrameR(B.tail + i, J, r);
          this.J['tail' + i] = J;
          J = [J[0] + r[0] * dx + r[3] * dy, J[1] + r[1] * dx + r[4] * dy, J[2] + r[2] * dx + r[5] * dy];
        }
        this.J.tailEnd = J;
      }
      this.act = act;
      return this.F;
    }
    // capsules (a, b, radius) for clearance tests
    capsules() {
      const J = this.J, S = this.S, c = S.capR, out = [];
      const hipM = this.trunkPt(S.hip[0] - 0.1, S.hip[1] + 0.05, 0), shM = this.trunkPt(S.sh[0], S.sh[1] + 0.25, 0);
      out.push([hipM, shM, c.trunk, 'trunk']);
      let prev = shM;
      for (let i = 1; i < NN; i++) { out.push([prev, J['neck' + i], c.neck * (1 - 0.1 * i), 'neck']); prev = J['neck' + i]; }
      out.push([prev, J.head, c.neck * 0.5, 'neck']);
      out.push([J.head, this.mouth, c.head, 'head']);
      for (let i = 0; i < 4; i++) {
        out.push([J['p' + i], J['k' + i], c.leg * 1.5, 'leg']);
        if (i % 2 === 0) { out.push([J['k' + i], J['h' + i], c.leg, 'leg']); out.push([J['h' + i], J['f' + i], c.leg, 'leg']); }
        else out.push([J['k' + i], J['f' + i], c.leg, 'leg']);
        out.push([J['f' + i], this.sole[i], c.leg, 'foot']);
      }
      out.push([J.tail0, J.tail2, 0.06, 'tail']); out.push([J.tail2, J.tailEnd, 0.08, 'tail']);
      return out;
    }
  }
  A.Animal = Animal;
  return A;
})();
if (typeof module !== 'undefined') module.exports = Anim;
