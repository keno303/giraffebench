// Closed walking paths (uniformly resampled) and loop-periodic timelines
(function () {
  const G = window.G;
  const { clamp, sstep5 } = G;

  class Path {
    // pts: array of [x,z]; closed catmull-rom through them
    static fromControl(pts) {
      const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'centripetal');
      const M = 6000, xs = [], zs = [];
      for (let i = 0; i < M; i++) { const v = curve.getPoint(i / M); xs.push(v.x); zs.push(v.z); }
      return new Path(xs, zs);
    }
    constructor(xs, zs) {
      // resample the closed polyline at uniform arclength
      const M = xs.length, cum = [0];
      for (let i = 0; i < M; i++) { const j = (i + 1) % M; cum.push(cum[i] + Math.hypot(xs[j] - xs[i], zs[j] - zs[i])); }
      const L = cum[M]; const N = Math.max(800, Math.round(L / 0.01));
      this.L = L; this.N = N; this.ds = L / N;
      this.x = new Float64Array(N); this.z = new Float64Array(N); this.psi = new Float64Array(N);
      let k = 0;
      for (let i = 0; i < N; i++) {
        const s = i * this.ds;
        while (cum[k + 1] < s) k++;
        const f = (s - cum[k]) / (cum[k + 1] - cum[k] || 1), j = (k + 1) % M;
        this.x[i] = xs[k] + (xs[j] - xs[k]) * f; this.z[i] = zs[k] + (zs[j] - zs[k]) * f;
      }
      // light smoothing for stable headings
      for (let it = 0; it < 6; it++) {
        const nx = new Float64Array(N), nz = new Float64Array(N);
        for (let i = 0; i < N; i++) {
          const a = (i + N - 8) % N, b = (i + 8) % N;
          nx[i] = (this.x[a] + 2 * this.x[i] + this.x[b]) / 4; nz[i] = (this.z[a] + 2 * this.z[i] + this.z[b]) / 4;
        }
        this.x = nx; this.z = nz;
      }
      for (let i = 0; i < N; i++) {
        const a = (i + N - 12) % N, b = (i + 12) % N;
        this.psi[i] = Math.atan2(this.z[b] - this.z[a], this.x[b] - this.x[a]);
      }
    }
    // out: {x,z,psi}
    at(s, out) {
      const N = this.N;
      let u = G.mod(s, this.L) / this.ds;
      const i = Math.floor(u) % N, f = u - Math.floor(u), j = (i + 1) % N;
      out.x = this.x[i] + (this.x[j] - this.x[i]) * f;
      out.z = this.z[i] + (this.z[j] - this.z[i]) * f;
      let d = this.psi[j] - this.psi[i]; d = Math.atan2(Math.sin(d), Math.cos(d));
      out.psi = this.psi[i] + d * f;
      return out;
    }
    // arclength of the closest path point to (x,z)
    closest(x, z) {
      let best = 1e9, bi = 0;
      for (let i = 0; i < this.N; i += 2) { const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < best) { best = d; bi = i; } }
      return bi * this.ds;
    }
    maxCurvature() {
      let m = 0;
      for (let i = 0; i < this.N; i += 5) {
        const a = (i + 20) % this.N; let d = this.psi[a] - this.psi[i]; d = Math.atan2(Math.sin(d), Math.cos(d));
        m = Math.max(m, Math.abs(d) / (20 * this.ds));
      }
      return m;
    }
  }
  G.Path = Path;

  // Timeline: s(t) (arclength) and nu(t) (gait phase, in cycles), periodic with period T.
  // W(t) is a 0..1 speed weight which is exactly 0 on the standing plateau.
  class Timeline {
    constructor(o) {
      const T = G.T, n = 12000, dt = T / n;
      this.n = n; this.dt = dt; this.L = o.L; this.N = o.N;
      const I = new Float64Array(n + 1), J = new Float64Array(n + 1);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) * dt, w = o.W(t);
        I[i + 1] = I[i] + w * dt;
        J[i + 1] = J[i] + Math.pow(Math.max(w, 0), o.gamma) * dt;
      }
      const v0 = o.L / I[n], c0 = o.N / J[n];
      const iRef = Math.round(o.tRef / dt);
      this.s = new Float64Array(n + 1); this.nu = new Float64Array(n + 1);
      for (let i = 0; i <= n; i++) {
        this.s[i] = o.sRef + v0 * (I[i] - I[iRef]);
        this.nu[i] = o.nuRef + c0 * (J[i] - J[iRef]);
      }
      this.v0 = v0; this.c0 = c0;
    }
    _look(arr, t) {
      const T = G.T; const cyc = Math.floor(t / T); const tt = t - cyc * T;
      const x = tt / this.dt; const i = Math.min(Math.floor(x), this.n - 1); const f = x - i;
      return { v: arr[i] + (arr[i + 1] - arr[i]) * f, cyc };
    }
    sOf(t) { const r = this._look(this.s, t); return r.v + r.cyc * this.L; }
    nuOf(t) { const r = this._look(this.nu, t); return r.v + r.cyc * this.N; }
    // inverse of nu(t) (monotone non-decreasing)
    tOfNu(v) {
      const nu = this.nu, n = this.n, base = nu[0], N = this.N;
      const cyc = Math.floor((v - base) / N);
      const rem = v - cyc * N;
      let lo = 0, hi = n;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (nu[m] <= rem) lo = m; else hi = m; }
      const f = (rem - nu[lo]) / ((nu[lo + 1] - nu[lo]) || 1e-12);
      return (lo + clamp(f, 0, 1)) * this.dt + cyc * G.T;
    }
  }
  G.Timeline = Timeline;
})();
