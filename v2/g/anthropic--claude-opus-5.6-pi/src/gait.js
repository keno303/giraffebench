// Paths and footfall planning. Every hoof has an explicit list of swings; between
// two swings its position is one constant world point, so it cannot slide.

// Closed trail (ellipse), parametrised by arc length, always turning left.
G.Path = class {
  constructor(cx, cz, a, b) {
    Object.assign(this, { cx, cz, a, b, n: 2000 });
    this.len = new Float64Array(this.n + 1);
    let px = cx + a, pz = cz;
    for (let i = 1; i <= this.n; i++) {
      const q = (i / this.n) * Math.PI * 2, x = cx + a * Math.cos(q), z = cz - b * Math.sin(q);
      this.len[i] = this.len[i - 1] + Math.hypot(x - px, z - pz); px = x; pz = z;
    }
    this.L = this.len[this.n];
  }
  sAt(q) { return this.len[Math.round((q / (Math.PI * 2)) * this.n)]; }
  at(s) {
    s = G.mod(s, this.L);
    let lo = 0, hi = this.n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.len[m] <= s) lo = m; else hi = m; }
    const q = ((lo + (s - this.len[lo]) / (this.len[hi] - this.len[lo])) / this.n) * Math.PI * 2;
    let tx = -this.a * Math.sin(q), tz = -this.b * Math.cos(q);
    const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    return { x: this.cx + this.a * Math.cos(q), z: this.cz - this.b * Math.sin(q), tx, tz };
  }
  dist(x, z) { // approximate distance from the trail
    const dx = (x - this.cx) / this.a, dz = (z - this.cz) / this.b, r = Math.hypot(dx, dz) || 1e-6;
    return Math.abs(r - 1) * Math.hypot(x - this.cx, z - this.cz) / r;
  }
};

// Distance travelled over time, from a relative speed profile, periodic in T.
G.Travel = class {
  constructor(path, speed, tStop, sStop) {
    this.L = path.L; this.n = 8000;
    const c = (this.c = new Float64Array(this.n + 1)), dt = G.T / this.n;
    for (let i = 1; i <= this.n; i++) c[i] = c[i - 1] + speed((i - 0.5) * dt) * dt;
    const k = path.L / c[this.n];
    for (let i = 0; i <= this.n; i++) c[i] *= k;
    this.off = 0; this.off = sStop - this.s(tStop);
  }
  s(t) {
    const w = Math.floor(t / G.T), u = ((t - w * G.T) / G.T) * this.n, i = Math.min(this.n - 1, Math.floor(u));
    return this.off + w * this.L + this.c[i] + (this.c[i + 1] - this.c[i]) * (u - i);
  }
  inv(s) { // first time at which distance s is reached
    let lo = -G.T, hi = 3 * G.T;
    for (let i = 0; i < 44; i++) { const m = (lo + hi) / 2; if (this.s(m) < s) lo = m; else hi = m; }
    return hi;
  }
};

// Feet order: 0 left fore, 1 right fore, 2 left hind, 3 right hind
G.Plan = class {
  constructor(o) {
    Object.assign(this, o); // path, travel, stride count N, duty, phase0, offs, lat, toe, bodyLen, lift, tStop
    this.S = this.path.L / this.N;
    this.s0 = this.travel.s(this.tStop) - this.phase0 * this.S;
    this.feet = [0, 1, 2, 3].map((i) => this.planFoot(i));
  }
  phase(t) { return (this.travel.s(t) - this.s0) / this.S; }
  planFoot(i) {
    const T = G.T, sw = [], nominal = ((1 - this.duty) * T * 0.68) / this.N;
    const k0 = Math.floor(this.phase(0)) - 2;
    for (let k = k0; k < k0 + this.N + 5; k++) {
      const t0 = this.travel.inv(this.s0 + (k + this.offs[i] + this.duty) * this.S);
      if (t0 < 0 || t0 >= T) continue;
      const t1 = this.travel.inv(this.s0 + (k + this.offs[i] + 1) * this.S);
      sw.push({ t0, t1: Math.min(t1, t0 + nominal * 1.35), lift: this.lift });
    }
    for (const e of this.nudge.filter((e) => e.foot === i)) { // shorten a step that would land next to a lingering forefoot
      const s = sw.find((s) => Math.abs(s.t0 - e.near) < 0.35); if (s) s.target = { ds: e.ds, lat: e.lat }; else console.warn('nudge not found', i, e.near);
    }
    for (const e of this.script.filter((e) => e.foot === i)) {
      if (e.trip) { // the running swing is interrupted
        const s = sw.find((s) => s.t0 < e.t1 && s.t1 > e.t1 - 0.12);
        if (s) { s.t1 = e.t1; s.target = e.target; s.trip = true; s.lift = this.lift * 0.45; }
        else console.warn('trip step not found');
      } else sw.push({ lift: this.lift, ...e });
    }
    sw.sort((a, b) => a.t0 - b.t0);
    sw.forEach((s, j) => { // resolve the stance that follows each swing
      const nx = sw[(j + 1) % sw.length], tEnd = nx.t0 + (j + 1 === sw.length ? T : 0), g = s.target || {};
      s.end = tEnd;
      const sRef = g.at !== undefined ? this.travel.s(g.at) : (this.travel.s(s.t1) + this.travel.s(tEnd)) / 2;
      s.pos = this.neutral(i, sRef + (g.ds || 0), g.lat || 0);
    });
    return sw;
  }
  neutral(i, s, extra) {
    const fore = i < 2, p = this.path.at(s - (fore ? 0 : this.bodyLen)), sg = i % 2 ? -1 : 1;
    const lat = sg * (this.lat[fore ? 0 : 1] + extra), dz = this.toe[fore ? 0 : 1];
    // left of the heading (tx,tz) is (tz,-tx)
    return { x: p.x + p.tz * lat + p.tx * dz, z: p.z - p.tx * lat + p.tz * dz, yaw: Math.atan2(p.tx, p.tz) + sg * 0.05 };
  }
  // State of one hoof: toe position, yaw, heel-up pitch, fetlock flexion, swing weight
  foot(i, t) {
    const sw = this.feet[i], T = G.T; t = G.mod(t, T);
    let j = sw.length - 1, tt = t + T;
    for (let k = 0; k < sw.length; k++) if (sw[k].t0 <= t) { j = k; tt = t; }
    if (t >= sw[0].t0) tt = t;
    const s = sw[j], prev = sw[(j + sw.length - 1) % sw.length];
    const roll = 0.62;
    if (tt >= s.t1) {
      const u = (tt - s.t1) / (s.end - s.t1), rem = s.end - tt;
      const pre = 1 - G.smooth(0, Math.min(0.24, 0.35 * (s.end - s.t1)), rem);
      return { x: s.pos.x, z: s.pos.z, y: G.height(s.pos.x, s.pos.z), yaw: s.pos.yaw, pitch: roll * pre, flex: -0.12 * Math.sin(Math.PI * G.clamp(u)), w: 0, stance: true, lift: 0, u };
    }
    const u = (tt - s.t0) / (s.t1 - s.t0), a = prev.pos, b = s.pos;
    const m = s.trip ? u * u * (2 - u) * 0.98 + 0.02 * u : G.lerp(G.smooth(0, 1, u), G.smoother(0, 1, u), 0.4);
    let dy = b.yaw - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    // swing outwards around the standing leg; the outer feet also follow the curve of the trail
    const len = Math.hypot(b.x - a.x, b.z - a.z), sg = i % 2 ? -1 : 1, r = len / this.S, wide = this.lat[0];
    const bow = s.trip ? 0 : sg * Math.sin(Math.PI * m) * r * r * ((sg < 0 ? (this.S * this.S) / 26 : 0) + wide * (i < 2 ? 0.2 : 0.5)), yw = a.yaw + dy * m;
    const x = G.lerp(a.x, b.x, m) + Math.cos(yw) * bow, z = G.lerp(a.z, b.z, m) - Math.sin(yw) * bow;
    const up = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 1.25), lift = s.lift * up;
    const pitch = roll * (1 - G.smooth(0.0, 0.85, u)) + 0.55 * Math.sin(Math.PI * G.clamp(u / 0.8)) * (u < 0.8 ? 1 : 0);
    return { x, z, y: G.height(x, z) + lift, yaw: a.yaw + dy * m, pitch, flex: 0.75 * Math.sin(Math.PI * G.clamp(u * 1.08)) ** 2, w: Math.sin(Math.PI * u) ** 0.8, stance: false, lift, u };
  }
};

// ---- choreography -----------------------------------------------------------
// Mother: arrives 5.6 s, drinks 7.3-10.2 s, leaves 11.9 s.
G.mother = (() => {
  const path = new G.Path(-2.85, 1.75, 3.1, 3.75), tStop = 5.65, tGo = 11.8;
  const travel = new G.Travel(path, (t) => 1 - G.win(4.5, tStop, tGo, 12.9, t), 8, path.sAt(0.47));
  const splay = (ds) => ({ at: 8, ds, lat: 0.6 });
  const plan = new G.Plan({
    path, travel, tStop: 8, N: 9, duty: 0.66, phase0: 0.135, offs: [0.11, 0.61, 0, 0.5],
    lat: [0.14, 0.195], toe: [0.08, 0.08], bodyLen: 1.42, lift: 0.17,
    nudge: [{ foot: 2, near: 4.4, ds: -0.24, lat: 0.03 }],
    script: [
      { foot: 0, t0: 5.85, t1: 6.3, target: splay(0.22), lift: 0.1 },
      { foot: 1, t0: 6.35, t1: 6.8, target: splay(0.12), lift: 0.1 },
      { foot: 3, t0: 6.85, t1: 7.35, lift: 0.1 },
      { foot: 0, t0: 10.75, t1: 11.2, lift: 0.1 },
      { foot: 1, t0: 11.25, t1: 11.7, lift: 0.1 },
    ],
  });
  return { path, travel, plan, drink: (t) => G.smoother(5.75, 7.35, t) * (1 - G.smoother(10.15, 11.9, t)), t0: 7.35, t1: 10.2 };
})();

// Calf: follows, waits to the right of and behind the mother, sets off after her, stumbles, recovers.
G.calf = (() => {
  const path = new G.Path(-2.05, 2.15, 3.75, 3.05), tStop = 7.45;
  const make = (trip) => {
    const travel = new G.Travel(path, (t) =>
      (1 - G.win(6.5, tStop, 12.8, 13.5, t)) * (1 - 0.94 * G.smooth(trip - 0.12, trip + 0.2, t) * (1 - G.smoother(trip + 1.15, trip + 1.9, t))),
      9, path.sAt(0.22));
    const N = 14, S = path.L / N;
    return { travel, N, S, phase: (travel.s(trip) - travel.s(9)) / S + 0.135 };
  };
  // Pick the trip time so that the left fore is in mid swing at that moment.
  let best = null;
  for (let t = 14.9; t < 16.1; t += 0.01) {
    const m = make(t), e = Math.abs(G.mod(m.phase - 0.94 + 0.5, 1) - 0.5);
    if (!best || e < best.e) best = { ...m, e, trip: t };
  }
  const { travel, trip, N } = best;
  const plan = new G.Plan({
    path, travel, tStop: 9, N, duty: 0.66, phase0: 0.135, offs: [0.11, 0.61, 0, 0.5],
    lat: [0.08, 0.112], toe: [0.05, 0.05], bodyLen: 0.76, lift: 0.12,
    nudge: [{ foot: 2, near: 6.4, ds: -0.14, lat: 0.02 }, { foot: 3, near: 13.0, ds: -0.26, lat: 0.065 }],
    script: [
      { foot: 3, t0: 7.6, t1: 7.95, lift: 0.07 },
      { foot: 0, t1: trip, trip: true, target: { at: trip, ds: 0.0, lat: 0 } },
      { foot: 0, t0: trip + 0.2, t1: trip + 0.46, target: { at: trip + 0.6, ds: 0.24, lat: 0.17 }, lift: 0.15 },
      { foot: 1, t0: trip + 0.5, t1: trip + 0.76, target: { at: trip + 0.8, ds: 0.12, lat: 0.17 }, lift: 0.1 },
      { foot: 0, t0: trip + 1.12, t1: trip + 1.4, lift: 0.08 },
    ],
  });
  return { path, travel, plan, trip };
})();
