// Rigging, inverse kinematics, body motion, and the water contact effects.
(() => {
  const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion, X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1);
  const Tr = (v, s = 1) => new M4().makeTranslation(v.x * s, v.y * s, v.z * s);
  const RQ = (q) => new M4().makeRotationFromQuaternion(q);
  const about = (pos, q, rest) => Tr(pos).multiply(RQ(q)).multiply(Tr(rest, -1)); // rest point -> pos, rotated by q
  const rx = (a) => new Q4().setFromAxisAngle(X, a), ry = (a) => new Q4().setFromAxisAngle(Y, a), rz = (a) => new Q4().setFromAxisAngle(Z, a);

  const coatMaterial = (S) => {
    const m = new THREE.MeshPhysicalMaterial({ roughness: 0.78, sheen: 0.25, sheenRoughness: 0.6, sheenColor: 0xffe2b0, envMapIntensity: 0.9 }), c = S.coat;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { cA: { value: new THREE.Color(c.patch[0]) }, cB: { value: new THREE.Color(c.patch[1]) }, cL: { value: new THREE.Color(c.base) }, cP: { value: new THREE.Vector4(1 / c.cell, c.line, c.jag, S.seed) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 coat,tint; varying vec4 vCoat,vTint; varying vec3 vRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoat=coat; vTint=tint; vRest=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vCoat,vTint; varying vec3 vRest; uniform vec3 cA,cB,cL; uniform vec4 cP; float cH;` + G.glslNoise)
        .replace('#include <color_fragment>', `
          vec3 cp=vCoat.xyz*cP.x+cP.w; cp+=cP.z*2.*(vec3(vnoise(cp*2.3),vnoise(cp*2.3+9.),vnoise(cp*2.3+21.))-.5)+cP.z*.8*(vec3(vnoise(cp*6.),vnoise(cp*6.+9.),vnoise(cp*6.+21.))-.5);
          vec3 ci=floor(cp), cf=fract(cp), id=vec3(0.); float f1=9., f2=9.;
          for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec3 o=vec3(i,j,k), h=h33(ci+o+17.), r=o+.12+.76*h-cf; float d=dot(r,r); if(d<f1){f2=f1;f1=d;id=h;}else if(d<f2)f2=d; }
          f1=sqrt(f1); f2=sqrt(f2); float e=f2-f1, aa=max(fwidth(e),.004)*.8+.012;
          float grain=vnoise(vRest*vec3(300.,90.,300.)), mott=fbm(vRest*9.);
          float th=cP.y+(1.-vCoat.w)*(.55+.5*id.x);
          float patchA=smoothstep(th-aa,th+aa+.02,e)*smoothstep(.02,.2,vCoat.w);
          vec3 pc=mix(cA,cB,clamp(smoothstep(.1,.75,e)*.65+(id.y-.4)*.7,0.,1.)); pc*=.8+.4*mott;
          vec3 lc=cL*(.84+.26*mott); lc=mix(lc*vec3(.93,.86,.76),lc,vCoat.w);
          vec3 col=mix(lc,pc,patchA); col=mix(col,vTint.rgb,vTint.a); col*=.88+.24*grain;
          diffuseColor.rgb=col; cH=(grain*.0012+mott*.004)*(1.-.5*vTint.a);`)
        .replace('#include <normal_fragment_maps>', 'normal=bumpN(normal,-vViewPosition,cH);');
    };
    return m;
  };
  const noFlip = (m) => { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'); }; return m; };

  // One-parameter folding tables: angle between segments 1-2 and 2-3 at flexion q
  const FORE = { a: (q, w) => 0.2 + 1.7 * q, b: (q, w) => -(q * q * 1.0 * (1 - w) + 2.3 * q * w) };
  const HIND = { a: (q) => -(0.28 + 1.85 * q), b: (q) => 0.2 + 1.75 * q };

  class Animal {
    constructor(scene, S, script, motion) {
      this.S = S; this.plan = script.plan; this.travel = script.travel; this.path = script.path; this.motion = motion;
      const B = (this.B = G.buildBody(S));
      this.bones = Array.from({ length: G.NB }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; return b; });
      const root = new THREE.Group(); this.root = root; root.add(...this.bones);
      this.skel = new THREE.Skeleton(this.bones, this.bones.map(() => new M4())); // bone matrices are complete rest -> world transforms
      const add = (geo, mat) => { const m = new THREE.SkinnedMesh(geo, mat); m.bind(this.skel, new M4()); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; root.add(m); return m; };
      this.skin = add(B.geo, coatMaterial(S));
      this.hair = add(B.hair, noFlip(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 })));
      scene.add(root);
      this.headParts();
      this.legs = [0, 1, 2, 3].map((i) => {
        const j = (i < 2 ? S.fore : S.hind).map((a) => new V3(i % 2 ? -a[0] : a[0], a[1], a[2])), l = [0, 1, 2].map((k) => j[k].distanceTo(j[k + 1])), tab = i < 2 ? FORE : HIND;
        const leg = { j, l, tab, i }; leg.max = this.reach(leg, 0, 0) * 0.998;
        const d = j[3].clone().sub(j[0]).normalize(), side = new V3().crossVectors(d, Z).normalize(); // same convention as in pose()
        leg.restInv = [0, 1, 2].map((k) => this.frame(j[k], j[k + 1], side).invert());
        return leg;
      });
      this.C0 = new V3(0, S.yG, S.zC); this.P0 = new V3(0, S.yG, S.zP); this.Lb = S.zC - S.zP;
      this.heights();
    }
    reach(leg, q, w) { const a = leg.tab.a(q, w), b = a + leg.tab.b(q, w), l = leg.l; return Math.hypot(l[0] + l[1] * Math.cos(a) + l[2] * Math.cos(b), l[1] * Math.sin(a) + l[2] * Math.sin(b)); }
    frame(a, b, side) { const z = b.clone().sub(a).normalize(), x = side.clone().addScaledVector(z, -side.dot(z)).normalize(), y = new V3().crossVectors(z, x); return new M4().makeBasis(x, y, z).setPosition(a); }

    headParts() {
      const S = this.S, H = S.head, B = this.B, g = (this.headG = new THREE.Group()); g.matrixAutoUpdate = false; this.root.add(g);
      const at = (o, x, v, w) => { o.position.set(...B.hp(x, v * H.L, w * H.L)); g.add(o); o.castShadow = true; return o; };
      const eyeM = new THREE.MeshPhysicalMaterial({ color: 0x120805, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6 });
      const lidM = new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.8, side: THREE.DoubleSide }), lashM = new THREE.MeshStandardMaterial({ color: 0x0d0806, roughness: 1, side: THREE.DoubleSide });
      this.lids = []; this.ears = [];
      const earM = noFlip(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 }));
      for (const s of [1, -1]) {
        at(new THREE.Mesh(new THREE.SphereGeometry(H.eye, 24, 16), eyeM), s * H.eyeX, 0.088, H.eyeW);
        const lid = at(new THREE.Group(), s * H.eyeX, 0.088, H.eyeW), cap = new THREE.Mesh(new THREE.SphereGeometry(H.eye * 1.09, 20, 10, 0, 6.2832, 0, 1.25), lidM); lid.add(cap); cap.rotation.z = -s * 0.25;
        const p = [], ix = [];
        for (let i = 0; i < 16; i++) { const a = (i / 15 - 0.5) * 2.5, r = H.eye * 1.05, bx = s * Math.cos(a) * r, bz = Math.sin(a) * r, L = H.eye * (0.75 + 0.25 * Math.cos(a)), y = H.eye * 0.33 - Math.abs(bx) * 0.1; p.push(bx, y, bz - 0.0012, bx, y, bz + 0.0012, bx * (1 + L / r * 0.8), y - L * 0.3, bz * (1 + L / r * 0.5)); ix.push(i * 3, i * 3 + 1, i * 3 + 2); }
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); lg.setIndex(ix); lg.computeVertexNormals(); lid.add(new THREE.Mesh(lg, lashM)); this.lids.push(lid);
        // cupped leaf-shaped ear pointing outwards
        const ep = [], ec = [], en = [], ei = [], nu = 12, nv = 8, cb = new THREE.Color(S.coat.base), e = new THREE.Color(S.coat.patch[0]);
        for (let layer = 0; layer < 2; layer++) for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
          const u = i / nu, v = (j / nv) * 2 - 1, wd = H.ear * 0.235 * Math.pow(Math.sin(Math.PI * Math.pow(0.07 + 0.93 * u, 0.72)), 0.8) + 0.002, cup = (1 - v * v) * wd * (0.85 - 0.45 * u);
          ep.push(s * u * H.ear, v * wd + 0.1 * u * H.ear, -cup - layer * 0.004 * (1 - v * v)); en.push(layer ? s * 0.2 : 0, 0.35 + v * 0.4 * (layer ? 1 : -1), layer ? -1 : 1);
          const c = layer ? cb.clone().lerp(e, 0.2 + 0.45 * u) : new THREE.Color(0.78, 0.62, 0.45).lerp(new THREE.Color(0.24, 0.14, 0.09), (1 - v * v) * (1 - u) * 0.9); ec.push(c.r, c.g, c.b);
          if (i < nu && j < nv) { const a = layer * (nu + 1) * (nv + 1) + i * (nv + 1) + j; ei.push(a, a + 1, a + nv + 1, a + nv + 1, a + 1, a + nv + 2); }
        }
        const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3)); eg.setAttribute('normal', new THREE.Float32BufferAttribute(en, 3)); eg.setAttribute('color', new THREE.Float32BufferAttribute(ec, 3)); eg.setIndex(ei);
        const ear = at(new THREE.Mesh(eg, earM), s * H.cran * 0.68, 0.1, 0.0); this.ears.push(ear);
      }
    }

    // World frame of the trunk at time t, before heights are known
    ground(t) {
      const s = this.travel.s(t), m = this.motion(t, this), c = this.path.at(s), p = this.path.at(s - this.Lb), ch = Math.atan2(c.x - p.x, c.z - p.z);
      const near = (a, b) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return d; };
      const yc = ch + 0.4 * near(ch, Math.atan2(c.tx, c.tz)), yp = ch + 0.4 * near(ch, Math.atan2(p.tx, p.tz));
      const f = [Math.sin(ch), Math.cos(ch)], sway = m.sway || 0;
      return { m, s, ch, yc, yp, C: [c.x + f[0] * m.lurch + f[1] * sway, c.z + f[1] * m.lurch - f[0] * sway], P: [p.x + f[1] * sway * 0.8, p.z - f[0] * sway * 0.8] };
    }
    footPose(i, t) {
      const f = this.plan.foot(i, t), leg = this.legs[i], n = G.normal(f.x, f.z, new V3());
      const k = f.stance ? 1 : 1 - Math.min(1, f.lift / (0.05 * this.S.size)), tilt = new Q4().setFromUnitVectors(Y, n.lerp(Y, 1 - k).normalize());
      const q = tilt.multiply(ry(f.yaw)).multiply(rx(f.pitch)), pos = new V3(f.x, f.y, f.z), hoof = about(pos, q, leg.j[5]);
      const K = leg.j[4].clone().applyMatrix4(hoof), pq = q.clone().multiply(rx(f.flex)), F = leg.j[3].clone().sub(leg.j[4]).applyQuaternion(pq).add(K);
      return { f, hoof, K, pq, F };
    }
    // Trunk height curves: follow the ground but never exceed what the planted legs can reach
    heights() {
      const n = (this.nh = 800), S = this.S, avg = (x, z, r) => (G.height(x, z) * 2 + G.height(x + r, z) + G.height(x - r, z) + G.height(x, z + r) + G.height(x, z - r)) / 6;
      const raw = [new Float64Array(n), new Float64Array(n)];
      for (let k = 0; k < n; k++) {
        const t = (k / n) * G.T, g = this.ground(t);
        [0, 1].forEach((h) => {
          const [x, z] = h ? g.P : g.C, yaw = h ? g.yp : g.yc; let y = S.yG + avg(x, z, 0.3 * S.size) - (h ? g.m.dropP : g.m.dropC);
          for (const i of h ? [2, 3] : [0, 1]) {
            const leg = this.legs[i], F = this.footPose(i, t).F, j = leg.j[0], o = new V3(j.x, 0, j.z - (h ? S.zP : S.zC)).applyAxisAngle(Y, yaw);
            const d = Math.max(0, Math.hypot(F.x - x - o.x, F.z - z - o.z) - 0.07 * S.size), D = leg.max * 0.995;
            y = Math.min(y, F.y + Math.sqrt(Math.max(0.01, D * D - d * d)) - (j.y - S.yG));
          }
          raw[h][k] = y;
        });
      }
      const w = Math.round((0.11 / G.T) * n) + 1;
      this.h = raw.map((a) => {
        const lo = a.map((_, k) => { let m = 9; for (let d = -w; d <= w; d++) m = Math.min(m, a[(k + d + n) % n]); return m; });
        return lo.map((_, k) => { let s = 0, q = 0; for (let d = -w; d <= w; d++) { const c = 1 + Math.cos((Math.PI * d) / (w + 1)); s += c * lo[(k + d + n) % n]; q += c; } return s / q; });
      });
    }
    hAt(i, t) { const u = (G.mod(t, G.T) / G.T) * this.nh, k = Math.floor(u) % this.nh, a = this.h[i]; return G.lerp(a[k], a[(k + 1) % this.nh], u - Math.floor(u)); }

    neck(base, qb, pitch, yaw, headPitch, headYaw, set) {
      const nj = this.B.nj, prof = [0.3, 0.56, 0.76, 0.89, 0.96, 1, 1], p = base.clone();
      for (let i = 0; i < 7; i++) {
        const q = qb.clone().multiply(ry((yaw * (i + 1)) / 7)).multiply(rx(pitch * prof[i]));
        if (set) this.bones[2 + i].matrix.copy(about(p, q, nj[i]));
        p.add(nj[i + 1].clone().sub(nj[i]).applyQuaternion(q));
      }
      return about(p, qb.clone().multiply(ry(yaw + headYaw)).multiply(rx(headPitch)), nj[7]);
    }

    pose(t) {
      const S = this.S, g = this.ground(t), m = g.m, b = this.bones, yC = this.hAt(0, t), yP = this.hAt(1, t);
      const pitch = -Math.atan2(yC - yP, this.Lb), C = new V3(g.C[0], yC, g.C[1]), cp = Math.cos(pitch) * this.Lb;
      const P = new V3(C.x - Math.sin(g.ch) * cp, yP, C.z - Math.cos(g.ch) * cp);
      const qC = ry(g.yc).multiply(rx(pitch)).multiply(rz(m.roll)), qP = ry(g.yp).multiply(rx(pitch)).multiply(rz(m.roll * 0.6));
      const MC = about(C, qC, this.C0), MP = about(P, qP, this.P0);
      b[1].matrix.copy(MC); b[0].matrix.copy(MP);

      // legs
      this.excess = 0;
      for (let i = 0; i < 4; i++) {
        const leg = this.legs[i], M = i < 2 ? MC : MP, fp = this.footPose(i, t), F = fp.F, H = leg.j[0].clone().applyMatrix4(M), id = G.LEG0 + 6 * i;
        // the shoulder blade glides over the ribs; the hip moves far less
        const flat = new V3(F.x - H.x, 0, F.z - H.z), l = flat.length(), sl = new V3();
        if (l > 1e-5) sl.addScaledVector(flat, (Math.min(l, 0.6 * S.size) * (i < 2 ? 0.14 : 0.08)) / l);
        H.add(sl);
        const over = H.distanceTo(F) - leg.max; if (over > 0) { const e = F.clone().sub(H).normalize().multiplyScalar(over); H.add(e); sl.add(e); this.excess = Math.max(this.excess, over); }
        const D = H.distanceTo(F), w = i < 2 ? G.clamp(fp.f.w + m.buckle) : fp.f.w; let lo = 0, hi = 1;
        for (let k = 0; k < 20; k++) { const q = (lo + hi) / 2; if (this.reach(leg, q, w) > D) lo = q; else hi = q; }
        const a1 = leg.tab.a(lo, w), a2 = a1 + leg.tab.b(lo, w), L = leg.l, th = -Math.atan2(L[1] * Math.sin(a1) + L[2] * Math.sin(a2), L[0] + L[1] * Math.cos(a1) + L[2] * Math.cos(a2));
        const d = F.clone().sub(H).normalize(), fw = new V3(0, 0, 1).applyQuaternion(i < 2 ? qC : qP), e = fw.addScaledVector(d, -fw.dot(d)).normalize(), side = new V3().crossVectors(d, e);
        const dir = (a) => d.clone().multiplyScalar(Math.cos(a)).addScaledVector(e, Math.sin(a));
        const J1 = H.clone().addScaledVector(dir(th), L[0]), J2 = J1.clone().addScaledVector(dir(th + a1), L[1]);
        b[id].matrix.copy(Tr(sl, 0.55).multiply(M));
        b[id + 1].matrix.copy(this.frame(H, J1, side).multiply(leg.restInv[0]));
        b[id + 2].matrix.copy(this.frame(J1, J2, side).multiply(leg.restInv[1]));
        b[id + 3].matrix.copy(this.frame(J2, F, side).multiply(leg.restInv[2]));
        b[id + 4].matrix.copy(about(fp.K, fp.pq, leg.j[4]));
        b[id + 5].matrix.copy(fp.hoof);
      }

      // neck and head; while drinking the neck angle is solved so the lips meet the water
      const base = this.B.nj[0].clone().applyMatrix4(MC), qb = ry(g.yc).slerp(qC, 0.45); let np = m.neck, hp = m.head;
      if (m.drink > 0) {
        const hd = 0.5; let lo = 0.3, hi = 2.6;
        for (let k = 0; k < 22; k++) { const q = (lo + hi) / 2, y = this.B.lip.clone().applyMatrix4(this.neck(base, qb, q, m.yaw, hd, m.headYaw)).y; if (y > m.lipY) lo = q; else hi = q; }
        np = G.lerp(np, lo, m.drink); hp = G.lerp(hp, hd, m.drink);
      }
      const HM = this.neck(base, qb, np, m.yaw, hp, m.headYaw, true);
      b[9].matrix.copy(HM); this.headG.matrix.copy(HM);
      b[10].matrix.copy(HM).multiply(about(this.B.jawPivot, rx(m.jaw), this.B.jawPivot));
      this.lipPos = this.B.lip.clone().applyMatrix4(b[10].matrix);
      this.lids.forEach((l) => { l.rotation.x = -0.5 + 1.5 * m.blink; });
      this.ears.forEach((e, i) => { const s = i ? -1 : 1, f = m.ears[i]; e.rotation.set(-0.15 - 0.5 * f, s * (0.25 + 0.7 * f), s * (0.12 - 0.3 * f)); });

      // tail
      const tj = this.B.tj, tp = tj[0].clone().applyMatrix4(MP), qt = ry(g.yp);
      for (let i = 0; i < 5; i++) {
        const lag = i * 0.45, q = qt.clone().multiply(rz(m.tail(lag) * (0.35 + 0.22 * i))).multiply(rx(0.08 * Math.sin(m.tp - lag)));
        b[G.TAIL0 + i].matrix.copy(about(tp, q, tj[i])); tp.add(tj[i + 1].clone().sub(tj[i]).applyQuaternion(q));
      }
      for (const x of b) x.matrixWorldNeedsUpdate = true;
      this.headG.matrixWorldNeedsUpdate = true;
    }
  }

  const TAU = Math.PI * 2, w0 = TAU / G.T, bump = (t, c, w) => { const d = G.mod(t - c + G.T / 2, G.T) - G.T / 2; return Math.exp(-(d * d) / (w * w)); };
  const speedOf = (a, t) => G.clamp(((a.travel.s(t + 0.04) - a.travel.s(t - 0.04)) / 0.08) * (G.T / a.path.L) * 0.68);

  const motherMotion = (t, a) => {
    const w = G.mother.drink(t), mv = speedOf(a, t), ph = TAU * a.plan.phase(t), sip = G.win(7.4, 7.7, 9.9, 10.15, t);
    const look = G.win(14.9, 16.0, 17.1, 18.4, t), glance = G.win(2.0, 2.8, 3.4, 4.3, t);
    return {
      drink: w, lipY: -0.022 + 0.008 * sip * Math.sin(w0 * 28 * t), lurch: 0, buckle: 0,
      dropC: 0.03 + 0.2 * w + 0.018 * mv * Math.cos(2 * ph + 0.6), dropP: 0.035 + 0.016 * mv * Math.cos(2 * ph + 2.4),
      sway: 0.022 * mv * Math.sin(ph - 0.9), roll: 0.022 * mv * Math.sin(ph - 0.6),
      neck: 0.1 + 0.17 * mv + 0.055 * mv * Math.sin(2 * ph + 0.3) + 0.012 * Math.sin(w0 * 5 * t) + 0.12 * look,
      head: 0.02 + 0.08 * mv + 0.03 * mv * Math.sin(2 * ph - 0.6) + 0.12 * look,
      yaw: (1.35 * look - 0.3 * glance + 0.04 * Math.sin(w0 * 3 * t)) * (1 - w), headYaw: (0.55 * look - 0.2 * glance) * (1 - w),
      jaw: 0.025 + 0.05 * sip * (0.5 + 0.5 * Math.sin(w0 * 28 * t)) + 0.07 * G.win(11.6, 12, 14, 14.6, t) * (0.5 + 0.5 * Math.sin(w0 * 36 * t)),
      blink: Math.max(bump(t, 1.7, 0.09), bump(t, 6.1, 0.1), bump(t, 11.4, 0.1), bump(t, 15.2, 0.09), bump(t, 18.3, 0.09)),
      ears: [Math.max(bump(t, 3.1, 0.16), bump(t, 8.6, 0.14), bump(t, 9.0, 0.14)) + 0.3 * look, Math.max(bump(t, 5.2, 0.15), bump(t, 8.8, 0.15), bump(t, 13.4, 0.16))],
      tail: (l) => 0.2 * Math.sin(w0 * 11 * t - l) + 0.14 * mv * Math.sin(ph - l) + 0.55 * (bump(t, 8.9, 0.7) + bump(t, 1.2, 0.6)) * Math.sin(w0 * 24 * t - l * 1.3), tp: w0 * 9 * t,
    };
  };
  const calfMotion = (t, a) => {
    const mv = speedOf(a, t), ph = TAU * a.plan.phase(t), tau = t - G.calf.trip, on = tau > -0.05 && tau < 4 ? 1 : 0;
    const dip = on * G.smoother(-0.02, 0.3, tau) * (1 - G.smoother(0.42, 1.15, tau)), wob = on * G.smooth(0.1, 0.35, tau) * Math.exp(-1.5 * Math.max(0, tau - 0.2)) * (1 - G.smooth(2.4, 3.4, tau));
    const fling = on * G.win(0, 0.34, 0.4, 0.95, tau), up = on * G.win(0.6, 1.0, 1.2, 2.0, tau), shake = on * G.win(1.6, 1.85, 2.25, 2.6, tau);
    const wait = G.win(6.6, 7.8, 12.2, 13.2, t), sniff = G.win(8.4, 9.3, 10.0, 10.9, t);
    return {
      drink: 0, lipY: 0, lurch: 0.1 * dip, buckle: 0.75 * dip,
      dropC: 0.02 + 0.27 * dip + 0.012 * mv * Math.cos(2 * ph + 0.6), dropP: 0.022 + 0.035 * dip + 0.011 * mv * Math.cos(2 * ph + 2.4),
      sway: 0.012 * mv * Math.sin(ph - 0.9) + 0.045 * wob * Math.sin(8.2 * tau - 0.8), roll: 0.02 * mv * Math.sin(ph - 0.6) + 0.17 * wob * Math.sin(8.2 * tau - 0.3),
      neck: 0.1 + 0.16 * mv + 0.05 * mv * Math.sin(2 * ph + 0.3) + 0.85 * fling - 0.22 * up + 0.7 * sniff + 0.015 * Math.sin(w0 * 7 * t),
      head: 0.04 + 0.08 * mv + 0.35 * fling - 0.2 * up + 0.5 * sniff,
      yaw: 0.5 * wait * (1 - sniff) * (0.75 + 0.25 * Math.sin(w0 * 4 * t)) + 0.3 * wob * Math.sin(7 * tau + 1) + 0.1 * shake * Math.sin(26 * tau),
      headYaw: 0.25 * wait * (1 - sniff) + 0.32 * shake * Math.sin(26 * tau + 0.5),
      jaw: 0.02 + 0.12 * fling,
      blink: Math.max(bump(t, 0.9, 0.08), bump(t, 4.4, 0.08), bump(t, 8.1, 0.09), bump(t, 11.2, 0.09), bump(t, G.calf.trip + 0.35, 0.16), bump(t, 18.9, 0.08)),
      ears: [Math.max(bump(t, 2.1, 0.13), bump(t, 7.9, 0.13), bump(t, 11.7, 0.13), 0.8 * dip), Math.max(bump(t, 4.9, 0.13), bump(t, 8.2, 0.13), bump(t, 10.8, 0.13), 0.8 * dip)],
      tail: (l) => 0.22 * Math.sin(w0 * 15 * t - l) + 0.16 * mv * Math.sin(ph - l) + 0.7 * (bump(t, 9.6, 0.6) + bump(t, G.calf.trip + 0.7, 0.6)) * Math.sin(w0 * 34 * t - l * 1.3), tp: w0 * 13 * t,
    };
  };

  G.buildAnimals = (scene) => ({ mother: new Animal(scene, G.specs.mother, G.mother, motherMotion), calf: new Animal(scene, G.specs.calf, G.calf, calfMotion) });

  // Ripples and falling drops, derived once from the animation so that the loop repeats exactly.
  G.buildWaterFx = (scene, animals, world) => {
    const T = G.T, mo = animals.mother, ev = [], drops = [], R = G.rng(5);
    const lip = (t) => { mo.pose(t); return mo.lipPos.clone(); };
    let inside = false;
    for (let t = 5; t < 13; t += 0.02) {
      const p = lip(t), now = p.y < 0.004 && G.height(p.x, p.z) < 0;
      if (now !== inside) { ev.push([p.x, p.z, t, now ? 0.75 : 0.95]); inside = now; if (!now) G.lipOut = t; }
      else if (now && Math.floor(t / 0.46) !== Math.floor((t - 0.02) / 0.46)) ev.push([p.x, p.z, t, 0.42 + 0.12 * R()]);
    }
    const t0 = G.lipOut;
    for (let i = 0; i < 140; i++) {
      const u = i / 140, t = t0 + 0.03 + 3.0 * Math.pow(u, 1.9) + 0.03 * R(), p = lip(t), v = lip(t + 0.02).sub(p).multiplyScalar(50 * 0.55);
      p.x += (R() - 0.5) * 0.05; p.z += (R() - 0.5) * 0.05; p.y -= 0.01; v.x += (R() - 0.5) * 0.12; v.z += (R() - 0.5) * 0.12;
      let f = 0; while (f < 2) { f += 0.005; const y = p.y + v.y * f - 4.905 * f * f; if (y < Math.max(0, G.height(p.x + v.x * f, p.z + v.z * f))) break; }
      const x = p.x + v.x * f, z = p.z + v.z * f, r = 0.005 + 0.005 * R(); drops.push({ t, p, v, f, r });
      if (G.height(x, z) < -0.01) ev.push([x, z, t + f, 0.07 + r * 15]);
      // tiny crown thrown up by the impact
      if (G.height(x, z) < 0) for (let k = 0; k < 2; k++) { const a = R() * TAU, s = 0.25 + 0.3 * R(), vy = 0.7 + 0.6 * R(); drops.push({ t: t + f, p: new V3(x, 0.004, z), v: new V3(Math.cos(a) * s, vy, Math.sin(a) * s), f: vy / 4.905, r: 0.004 }); }
    }
    for (const a of [animals.mother, animals.calf]) for (let i = 0; i < 4; i++) for (const s of a.plan.feet[i]) {
      if (G.height(s.pos.x, s.pos.z) < 0.0) { ev.push([s.pos.x, s.pos.z, s.t1, 0.7 * a.S.size + 0.1]); ev.push([s.pos.x, s.pos.z, s.end, 0.45 * a.S.size]); }
    }
    G.waterEvents = ev; G.drops = drops;
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshPhysicalMaterial({ color: 0xe8f2f6, roughness: 0.03, metalness: 0, envMapIntensity: 1.8, clearcoat: 1, transparent: true, opacity: 0.6 }), drops.length);
    im.frustumCulled = false; scene.add(im); const o = new THREE.Object3D(), vel = new V3();
    return {
      update(t) {
        const live = ev.map((e) => [e, G.mod(t - e[2], T)]).filter((e) => e[1] < 4.6).map(([e, a]) => [e, a, e[3] * Math.exp(-a)]).sort((a, b) => b[2] - a[2]);
        world.ripples.forEach((r, i) => { const l = live[i]; l ? r.set(l[0][0], l[0][1], l[1], l[0][3] * 0.62) : r.set(0, 0, -1, 0); });
        let n = 0;
        for (const d of drops) {
          const a = G.mod(t - d.t, T); if (a > d.f) continue;
          vel.copy(d.v); vel.y -= 9.81 * a; o.position.copy(d.p).addScaledVector(d.v, a); o.position.y -= 4.905 * a * a;
          const st = 1 + Math.min(2.6, vel.length() * 0.55); o.quaternion.setFromUnitVectors(Y, vel.normalize()); o.scale.set(d.r / Math.sqrt(st), d.r * st, d.r / Math.sqrt(st)); o.updateMatrix(); im.setMatrixAt(n++, o.matrix);
        }
        im.count = n; im.instanceMatrix.needsUpdate = true;
      },
    };
  };
})();
