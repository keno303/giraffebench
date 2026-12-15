// Analytic leg solver: 2-bone IK (upper bone + "virtual" lower bone with a carpus/hock bend),
// fetlock and hoof frame. Works in 3D with a pole vector.
(function () {
  const G = window.G;
  const V = THREE.Vector3;
  const u = new V(), n = new V(), m2 = new V(), tmp = new V(), w = new V(), pl = new V(), pp = new V();
  const rad = Math.PI / 180;

  // spec: {a, r, c, p, eps0, epsK}  upper, second bone, cannon, fetlock->sole length
  // out: E (elbow/stifle), K (carpus/hock), f (fetlock), F (sole), Fh, Uh (hoof axes), flex (carpus flex rad), over
  G.solveLeg = function (spec, S, F, pole, fwd, psiF, out) {
    const a = spec.a, R1 = spec.r, Lc = spec.c, Pf = spec.p;
    const W = Math.sqrt(Lc * Lc + Pf * Pf + 2 * Lc * Pf * Math.cos(psiF));
    u.subVectors(F, S);
    let d = u.length(); u.divideScalar(d);
    const chain = a + R1 + W;
    out.over = false;
    if (d > 0.9992 * chain) { d = 0.9992 * chain; out.over = true; }
    out.F.copy(S).addScaledVector(u, d);
    const rho = 1 - d / chain;
    const eps = (spec.eps0 + spec.epsK * Math.max(rho - 0.03, 0)) * rad;
    let D2 = -a * Math.cos(eps) + Math.sqrt(Math.max(d * d - a * a * Math.sin(eps) * Math.sin(eps), 0));
    D2 = Math.min(Math.max(D2, Math.abs(R1 - W) + 1e-3), R1 + W - 1e-4);
    let x = (d * d + a * a - D2 * D2) / (2 * d);
    x = Math.min(Math.max(x, -a * 0.999), a * 0.999);
    const y = Math.sqrt(Math.max(a * a - x * x, 0));
    // pole direction perpendicular to u
    n.copy(pole).addScaledVector(u, -pole.dot(u));
    if (n.lengthSq() < 1e-8) n.set(0, 0, 1).addScaledVector(u, -u.z);
    n.normalize();
    out.E.copy(S).addScaledVector(u, x).addScaledVector(n, y);
    // virtual bone E->F
    w.subVectors(out.F, out.E);
    const Dv = w.length(); w.divideScalar(Dv);
    m2.copy(n).addScaledVector(w, -n.dot(w)).normalize();
    let cd = (R1 * R1 + Dv * Dv - W * W) / (2 * R1 * Dv);
    cd = Math.min(Math.max(cd, -1), 1);
    const sd = Math.sqrt(1 - cd * cd);
    out.K.copy(out.E).addScaledVector(w, R1 * cd).addScaledVector(m2, -R1 * sd);
    // carpus flexion angle (between radius direction and lower bone)
    tmp.subVectors(out.E, out.K).normalize();           // K->E
    w.subVectors(out.F, out.K); const KF = w.length(); w.divideScalar(KF);
    out.flex = Math.PI - Math.acos(Math.min(Math.max(tmp.dot(w), -1), 1));
    // plane normal of the lower leg
    pl.crossVectors(u, n).normalize();
    // in-plane perpendicular to K->F on the "forward" side
    pp.crossVectors(pl, w);
    if (pp.dot(fwd) < 0) pp.negate();
    let co = (Lc * Lc + KF * KF - Pf * Pf) / (2 * Lc * KF);
    co = Math.min(Math.max(co, -1), 1);
    const so = Math.sqrt(1 - co * co);
    out.f.copy(out.K).addScaledVector(w, Lc * co).addScaledVector(pp, -Lc * so);
    // hoof axes
    tmp.subVectors(out.F, out.f).normalize();            // g (down along pastern)
    pp.crossVectors(pl, tmp);
    if (pp.dot(fwd) < 0) pp.negate();                    // g-perp, forward side
    const gx = Math.sin(spec.psi0), gy = -Math.cos(spec.psi0);
    out.Fh.copy(tmp).multiplyScalar(gx).addScaledVector(pp, -gy);
    out.Uh.copy(tmp).multiplyScalar(gy).addScaledVector(pp, gx);
    return out;
  };
  G.newLegOut = () => ({ E: new V(), K: new V(), f: new V(), F: new V(), Fh: new V(), Uh: new V(), flex: 0, over: false });
})();
