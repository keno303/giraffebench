// Locomotion: reactive foot planting (hooves stay fixed while planted), IK-driven body height / pitch / roll.
(function (G) {
  const V3 = THREE.Vector3;
  const wrapPi = (a) => { while (a > Math.PI) a -= G.TAU; while (a < -Math.PI) a += G.TAU; return a; };
  G.wrapPi = wrapPi;

  class Walker {
    constructor(P, opt) {
      this.P = P;
      this.opt = opt;   // {thrWalk, thrStand, swing, arc, splayX, splayZ, hindBack}
      this.frontReach = (P.front.L1 + P.front.L2) * 0.985;
      this.hindReach = P.hind.a * 0.97 + (P.hind.b + P.hind.c) * 0.985;
      this.homeLocal = [
        [P.jx, P.Lb / 2], [-P.jx, P.Lb / 2], [P.jx, -P.Lb / 2 - opt.hindBack], [-P.jx, -P.Lb / 2 - opt.hindBack]
      ];
      this.feet = [];
      this.pos = new V3(); this.yaw = 0; this.vel = new V3(); this.y = 0; this.pitch = 0; this.roll = 0;
      this.urgency = 0;
      this.maxStretch = 0;
    }

    home(i, out, splay) {
      const h = this.homeLocal[i];
      let lx = h[0], lz = h[1];
      if (i < 2 && splay) {
        lx += Math.sign(h[0]) * this.opt.splayX * splay;
        lz += this.opt.splayZ * splay;
      }
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      // local +X is left; forward is (sin yaw, cos yaw); left = (cos yaw, -sin yaw)
      out.set(this.pos.x + lx * c + lz * s, 0, this.pos.z - lx * s + lz * c);
      return out;
    }

    init(x, z, yaw, speed, phaseSeed) {
      this.pos.set(x, 0, z); this.yaw = yaw;
      const fr = [0.55, 0.05, 0.1, 0.6];  // stagger
      const tmp = new V3();
      this.feet = [];
      for (let i = 0; i < 4; i++) {
        this.home(i, tmp, 0);
        const off = (fr[i] - 0.3) * (speed > 0.1 ? 0.9 * this.opt.thrWalk * 2 : 0);
        const px = tmp.x + Math.sin(yaw) * off, pz = tmp.z + Math.cos(yaw) * off;
        this.feet.push({ x: px, z: pz, y: G.heightAt(px, pz) + 0.012, yaw: yaw, u: 0, swing: false, fx: 0, fz: 0, fy: 0, fyaw: 0, tx: 0, tz: 0, ty: 0, tyaw: 0, dur: 0.5, arc: 0.2, err: 0 });
      }
      this.pitch = 0; this.roll = 0;
      this.y = this.computeCeil().y;
    }

    groundY(f) { return G.heightAt(f.x, f.z) + 0.012; }

    // ceiling for body height from reach constraints
    computeCeil() {
      const P = this.P, tmp = new V3();
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      const res = { yf: 1e9, yh: 1e9 };
      let worst = 0;
      for (let i = 0; i < 4; i++) {
        const f = this.feet[i];
        const spec = i < 2 ? P.front : P.hind;
        const reach = i < 2 ? this.frontReach : this.hindReach;
        const h = this.homeLocal[i];
        const jx = Math.sign(h[0]) * P.jx * 0.8, jz = i < 2 ? P.Lb / 2 : -P.Lb / 2;
        const jwx = this.pos.x + jx * c + jz * s, jwz = this.pos.z - jx * s + jz * c;
        const hz = Math.hypot(f.x - jwx, f.z - jwz);
        const vert = Math.sqrt(Math.max(reach * reach - hz * hz, reach * reach * 0.25));
        const cy = f.y + spec.foot + vert;
        if (i < 2) res.yf = Math.min(res.yf, cy); else res.yh = Math.min(res.yh, cy);
      }
      res.y = (res.yf + res.yh) / 2;
      return res;
    }

    update(dt, ctl) {
      // ctl: {x,z,yaw,vx,vz, splay, drop, urgency, speed}
      const o = this.opt, P = this.P;
      this.pos.x = ctl.x; this.pos.z = ctl.z;
      this.yaw = ctl.yaw;
      const speed = Math.hypot(ctl.vx, ctl.vz);
      this.speed = speed;
      const vdx = speed > 0.05 ? ctl.vx / speed : Math.sin(this.yaw), vdz = speed > 0.05 ? ctl.vz / speed : Math.cos(this.yaw);
      const urg = ctl.urgency || 0;
      const walkF = G.sstep(0.15, 0.7, speed);
      const thr = G.lerp(o.thrStand, o.thrWalk, walkF) * (1 - 0.35 * urg);
      const tmp = new V3();

      // advance swinging feet
      let swinging = 0;
      for (let i = 0; i < 4; i++) {
        const f = this.feet[i];
        if (!f.swing) continue;
        swinging++;
        f.u += dt / f.dur;
        // retarget towards current predicted landing spot (until late in the swing)
        if (f.u < 0.7) {
          const t = this.landingTarget(i, f, ctl, vdx, vdz, speed, thr);
          const k = Math.min(1, dt * 9);
          f.tx += (t.x - f.tx) * k; f.tz += (t.z - f.tz) * k; f.tyaw += wrapPi(t.yaw - f.tyaw) * k;
        }
        if (f.u >= 1) {
          f.u = 0; f.swing = false;
          f.x = f.tx; f.z = f.tz; f.yaw = f.tyaw; f.y = this.groundY(f);
          swinging--;
        } else {
          const e = f.u * f.u * (3 - 2 * f.u);
          f.x = G.lerp(f.fx, f.tx, e); f.z = G.lerp(f.fz, f.tz, e);
          f.yaw = f.fyaw + wrapPi(f.tyaw - f.fyaw) * e;
          const ly = G.lerp(f.fy, G.heightAt(f.tx, f.tz) + 0.012, e);
          const gy = G.heightAt(f.x, f.z) + 0.04;
          f.y = Math.max(ly, gy) + f.arc * Math.pow(Math.sin(Math.PI * f.u), 0.85);
        }
      }

      // decide new steps
      const cand = [];
      for (let i = 0; i < 4; i++) {
        const f = this.feet[i];
        if (f.swing) continue;
        this.home(i, tmp, ctl.splay || 0);
        let ex = f.x - tmp.x, ez = f.z - tmp.z;
        const err = Math.hypot(ex, ez);
        // yaw error (turning in place)
        f.err = err;
        let stretchE = 0;
        if (!(i < 2 && (ctl.splay || 0) > 0.2)) {
          const reach = i < 2 ? this.frontReach : this.hindReach;
          const jx = Math.sign(this.homeLocal[i][0]) * P.jx * 0.8, jz = i < 2 ? P.Lb / 2 : -P.Lb / 2;
          const cc = Math.cos(this.yaw), ss = Math.sin(this.yaw);
          const hz = Math.hypot(f.x - (this.pos.x + jx * cc + jz * ss), f.z - (this.pos.z - jx * ss + jz * cc));
          if (hz > 0.6 * reach) stretchE = 2 * hz / (0.6 * reach) * thr;
        }
        const yawErr = Math.abs(wrapPi(f.yaw - (this.yaw + (i < 2 ? Math.sign(this.homeLocal[i][0]) * (ctl.splay || 0) * o.splayYaw : 0)))) * 0.25;
        const eff = Math.max(err, yawErr, stretchE);
        if (eff > thr) cand.push({ i, e: eff / thr });
      }
      cand.sort((a, b) => b.e - a.e);
      for (const c of cand) {
        const i = c.i, partner = i ^ 1, side = i ^ 2;
        let cnt = 0; for (let k = 0; k < 4; k++) if (this.feet[k].swing) cnt++;
        const emergency = c.e > 1.5 || urg > 0.5;
        const superE = c.e > 2.4;
        const maxSw = superE ? 4 : (emergency ? 3 : 2);
        if (cnt >= maxSw) continue;
        const pS = this.feet[partner].swing, sS = this.feet[side].swing;
        if (superE) { /* must step */ } else {
        if (!emergency && (pS || sS)) continue;
        if (emergency && pS && sS) continue;
        if (emergency && pS && urg < 0.5 && c.e < 2.2) continue;
        }
        const f = this.feet[i];
        f.swing = true; f.u = 0.0001;
        f.fx = f.x; f.fz = f.z; f.fy = f.y; f.fyaw = f.yaw;
        const sp = speed;
        f.dur = o.swing * (1 - 0.35 * urg) * (sp < 0.2 ? 0.9 : 1 - 0.08 * Math.min(sp, 1.5));
        f.arc = o.arc * (0.45 + 0.55 * G.sstep(0.0, 1.2, sp)) * (1 - 0.3 * urg);
        if (ctl.lowStep && ctl.lowStep.i === i) { f.arc *= ctl.lowStep.k; }
        const t = this.landingTarget(i, f, ctl, vdx, vdz, speed, thr);
        f.tx = t.x; f.tz = t.z; f.tyaw = t.yaw;
        if (ctl.shortStep && ctl.shortStep.i === i) { f.tx = G.lerp(f.fx, f.tx, ctl.shortStep.k); f.tz = G.lerp(f.fz, f.tz, ctl.shortStep.k); f.dur *= 0.8; }
      }

      this.solveBody(dt, ctl);
    }

    landingTarget(i, f, ctl, vdx, vdz, speed, thr) {
      const tmp = this._lt || (this._lt = new V3());
      this.home(i, tmp, ctl.splay || 0);
      const T = f.dur;
      const ahead = Math.max(0, T * 0.92);
      let tx = tmp.x + ctl.vx * ahead, tz = tmp.z + ctl.vz * ahead;
      const ov = this.opt.overshoot * thr * G.sstep(0.15, 0.7, speed);
      tx += vdx * ov; tz += vdz * ov;
      let yaw = this.yaw + (ctl.yawRate || 0) * T * 0.5;
      if (i < 2) yaw += Math.sign(this.homeLocal[i][0]) * (ctl.splay || 0) * this.opt.splayYaw;
      return { x: tx, z: tz, yaw };
    }

    solveBody(dt, ctl) {
      const P = this.P;
      const ceil = this.computeCeil();
      let yf = ceil.yf, yh = ceil.yh;
      // desired front drop (drinking / stumbling)
      const gF = (this.feet[0].y + this.feet[1].y) * 0.5, gH = (this.feet[2].y + this.feet[3].y) * 0.5;
      const straightF = gF + P.front.foot + this.frontReach;
      yf = Math.min(yf, straightF - (ctl.drop || 0));
      yh = Math.min(yh, gH + P.hind.foot + this.hindReach - (ctl.dropH || 0));
      // smooth upward motion only (never above ceiling)
      if (this.first === undefined) { this.first = true; this.yf = yf; this.yh = yh; }
      const lam = ctl.snap ? 40 : 9;
      this.yf = Math.min(yf, G.damp(this.yf, yf, lam, dt));
      this.yh = Math.min(yh, G.damp(this.yh, yh, lam, dt));
      const sinp = G.clamp((this.yf - this.yh) / P.Lb, -0.6, 0.6);
      const pitchT = Math.asin(sinp) + (ctl.pitchAdd || 0);
      const lw = (this.feet[0].y + this.feet[2].y) * 0.5, rw = (this.feet[1].y + this.feet[3].y) * 0.5;
      const rollT = G.clamp((lw - rw) / (P.jx * 2), -0.5, 0.5) * 0.35 + (ctl.rollAdd || 0);
      this.pitch = pitchT;
      this.roll = G.damp(this.roll, rollT, 6, dt);
      this.y = (this.yf + this.yh) * 0.5;
      // joints along the body axis: M.y +- Lb/2 sin(pitch)
      // consistent with ceilings: front joint y = M.y + Lb/2 sinp
    }
  }

  G.Walker = Walker;
})(window.G);
