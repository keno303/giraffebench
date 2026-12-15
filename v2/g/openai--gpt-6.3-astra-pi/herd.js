// Each hide is a periodic field of irregular cells, with individually dyed centres.
function hide(baby, leg = false) {
  return texture(1024, (ctx, n) => {
    let N = baby ? 10 : 9,
      nodes = [];
    for (let i = 0; i < N * N; i++) nodes.push([between(0.15, 0.85), between(0.15, 0.85), rand()]);
    let im = ctx.createImageData(n, n),
      p = im.data;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let u = (i / n) * TAU,
          v = (j / n) * TAU,
          x =
            (i / n) * N +
            0.066 * sin(5 * v + sin(6 * u)) +
            0.026 * sin(19 * v + 13 * u) +
            0.009 * sin(43 * u - 33 * v),
          y =
            (j / n) * N +
            0.072 * sin(7 * u + sin(7 * v)) +
            0.024 * sin(16 * u - 14 * v) +
            0.011 * cos(41 * v + 21 * u),
          a = 9,
          b = 9,
          dye = 0;
        for (let h = Math.floor(y) - 1; h <= Math.floor(y) + 1; h++)
          for (let k = Math.floor(x) - 1; k <= Math.floor(x) + 1; k++) {
            let cell = nodes[mod(h, N) * N + mod(k, N)],
              dx = x - k - cell[0],
              dy = y - h - cell[1],
              d = dx * dx + dy * dy;
            if (d < a) {
              b = a;
              a = d;
              dye = cell[2];
            } else if (d < b) b = d;
          }
        let w = smooth(0.064, 0.104, sqrt(b) - sqrt(a) - 0.078 * a + between(-0.009, 0.009)),
          f = leg ? smooth(0.34, 0.82, i / n) : 0,
          t = rand() * 12 - 6,
          shade = 22 * dye + 15 * a + 5 * cos(11 * u + sin(8 * v)) + t;
        for (let c = 0; c < 3; c++) {
          let cream = [249, 211, 148][c] + t,
            brown = (baby ? [159, 78, 25] : [124, 54, 19])[c] + shade;
          p[(j * n + i) * 4 + c] = mix(mix(cream, brown, w), [226, 181, 120][c] + t, f);
        }
        p[(j * n + i) * 4 + 3] = 255;
      }
    ctx.putImageData(im, 0, 0);
  });
}
const sphere = new T.SphereGeometry(1, 24, 16),
  dark = mat(0x402019),
  hair = mat(0x4a2517),
  ivory = mat(0xf9d99c),
  eyeMat = mat(0x150c09, { roughness: 0.14 }),
  hoofMat = mat(0x443633),
  lip = mat(0x694538),
  shine = new T.MeshBasicMaterial({ color: 0xfff9e5 });
function oval(parent, m, x, y, z, a, b, c, angle = 0) {
  let o = mesh(sphere, m, parent);
  o.position.set(x, y, z);
  o.scale.set(a, b, c);
  o.rotation.z = angle;
  return o;
}
// Smooth section loft. Profile = axial position, centre height, vertical and lateral radii.
function loft(parent, m, profile, uv = [0, 0, 1, 1], sub = 3, M = 28) {
  let pts = [],
    tex = [],
    ind = [],
    rows = (profile.length - 1) * sub;
  function sample(i, f) {
    let a = profile[max(0, i - 1)],
      b = profile[i],
      c = profile[i + 1],
      d = profile[min(profile.length - 1, i + 2)];
    return b.map(
      (v, k) =>
        v +
        0.5 *
          f *
          (c[k] - a[k] + f * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + f * (3 * (v - c[k]) + d[k] - a[k]))),
    );
  }
  for (let j = 0; j <= rows; j++) {
    let k = min(Math.floor(j / sub), profile.length - 2),
      [x, y, r, w] = sample(k, j / sub - k);
    for (let i = 0; i <= M; i++) {
      let a = (i / M) * TAU;
      pts.push(x, y - cos(a) * r, sin(a) * w);
      tex.push(
        uv[0] + uv[2] * ((x - profile[0][0]) / (profile.at(-1)[0] - profile[0][0])),
        uv[1] + (uv[3] * i) / M,
      );
      if (j && i) {
        let q = j * (M + 1) + i;
        ind.push(q - M - 2, q - 1, q, q - M - 2, q, q - M - 1);
      }
    }
  }
  let g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(tex, 2));
  g.setIndex(ind);
  g.computeVertexNormals();
  let normals = g.attributes.normal;
  for (let i = 0; i <= rows; i++) {
    let k = i * (M + 1),
      v = V()
        .fromBufferAttribute(normals, k)
        .add(V().fromBufferAttribute(normals, k + M))
        .normalize();
    for (let j of [k, k + M]) normals.setXYZ(j, v.x, v.y, v.z);
  }
  return mesh(g, m, parent);
}
function rod(parent, m, r1, r2) {
  return loft(
    parent,
    m,
    [
      [0, 0, r1, r1],
      [1, 0, r2, r2],
    ],
    undefined,
    1,
    8,
  );
}
function span(o, a, b) {
  let v = b.clone().sub(a);
  o.position.copy(a);
  o.scale.x = v.length();
  o.quaternion.setFromUnitVectors(V(1, 0, 0), v.normalize());
  return o;
}
function face(neck, coat, fawn, cream, baby) {
  let head = group(neck);
  head.position.set(1.99, 0.02, 0);
  head.scale.setScalar(baby ? 1.44 : 1);
  loft(head, fawn, [
    [-0.206, 0, 0.015, 0.016],
    [-0.15, 0.015, 0.157, 0.15],
    [0.018, 0.021, 0.211, 0.191],
    [0.2, 0.009, 0.172, 0.146],
    [0.39, -0.021, 0.112, 0.113],
    [0.54, -0.039, 0.116, 0.129],
    [0.634, -0.052, 0.084, 0.114],
    [0.666, -0.06, 0.008, 0.01],
  ]);
  oval(head, cream, 0.302, -0.118, 0, 0.307, 0.075, 0.117, 0.055);
  oval(head, lip, 0.572, -0.037, 0, 0.108, 0.089, 0.134);
  oval(head, dark, 0.561, -0.107, 0, 0.109, 0.024, 0.126);
  oval(head, lip, 0.537, -0.137, 0, 0.119, 0.039, 0.112);
  let lids = [];
  for (let s of [-1, 1]) {
    oval(head, lip, 0.595, 0.005, s * 0.092, 0.068, 0.048, 0.043, 0.23);
    oval(head, dark, 0.616, 0.018, s * 0.119, 0.04, 0.017, 0.011, 0.45);
    let horn = group(head);
    horn.position.set(-0.061, 0.159, s * 0.092);
    horn.rotation.x = s * 0.18;
    horn.rotation.z = 0.26;
    horn.scale.y = baby ? 0.68 : 1;
    span(rod(horn, coat, 0.048, 0.031), V(), V(0, 0.192, 0));
    oval(horn, hair, 0, 0.198, 0, 0.052, 0.048, 0.046);
    for (let j = 0; j < 10; j++)
      span(
        rod(horn, hair, 0.009, 0.001),
        V(rand() * 0.052 - 0.026, 0.215, rand() * 0.052 - 0.026),
        V(rand() * 0.071 - 0.055, 0.26 + rand() * 0.036, rand() * 0.065 - 0.03),
      );
    let ear = group(head);
    ear.position.set(-0.092, 0.091, s * 0.133);
    ear.rotation.y = -s * 1.99;
    ear.rotation.z = 0.46;
    ear.scale.setScalar(baby ? 1.12 : 1);
    loft(ear, cream, [
      [0, 0, 0.046, 0.039],
      [0.097, 0.006, 0.083, 0.063],
      [0.206, 0.005, 0.071, 0.048],
      [0.309, 0.027, 0.002, 0.002],
    ]);
    oval(ear, lip, 0.147, 0.013, -s * 0.047, 0.126, 0.053, 0.019, 0.078);
    oval(head, cream, 0.121, 0.073, s * 0.148, 0.105, 0.092, 0.055, -0.22);
    let eye = group(head);
    eye.position.set(0.141, 0.066, s * 0.186);
    eye.rotation.y = s * 0.33;
    oval(eye, dark, 0, 0, 0, 0.072, 0.061, 0.028);
    oval(eye, eyeMat, 0.005, 0.002, s * 0.015, 0.054, 0.049, 0.03);
    oval(eye, shine, 0.021, 0.02, s * 0.042, 0.009, 0.009, 0.005);
    lids.push(eye);
    oval(head, fawn, 0.118, 0.128, s * 0.16, 0.106, 0.034, 0.046, -0.16);
    for (let j = 0; j < 7; j++)
      span(
        rod(head, hair, 0.005, 0.0006),
        V(0.093 + j * 0.013, 0.11, s * 0.207),
        V(0.055 + j * 0.018, 0.139, s * 0.24),
      );
    for (let j = 0; j < 23; j++) {
      let x = between(-0.149, 0.32),
        y = between(-0.078, 0.15);
      if (Math.hypot(x - 0.13, y - 0.083) < 0.117) continue;
      let r = between(0.008, 0.033);
      oval(head, coat, x, y, s * (0.181 - 0.29 * abs(x) - 1.32 * y * y), r, r * 0.86, 0.012);
    }
  }
  return { head, lids };
}
function animal(baby) {
  let root = group(),
    body = group(root),
    coat = mat(0xffffff, { map: hide(baby) }),
    sock = mat(0xffffff, { map: hide(baby, true) }),
    fawn = mat(baby ? 0xd5944e : 0xc68641),
    cream = mat(0xf5cf93);
  const B = baby ? 0.544 : 1,
    H = baby ? 0.655 : 1,
    N = baby ? 0.47 : 1;
  body.scale.setScalar(B);
  loft(
    body,
    coat,
    [
      [-1.149, -0.017, 0.035, 0.044],
      [-1.095, 0.01, 0.258, 0.24],
      [-0.94, 0.003, 0.419, 0.371],
      [-0.71, -0.02, 0.5, 0.421],
      [-0.43, -0.036, 0.508, 0.438],
      [-0.05, -0.034, 0.544, 0.47],
      [0.34, 0.007, 0.596, 0.49],
      [0.653, 0.073, 0.595, 0.424],
      [0.872, 0.046, 0.46, 0.328],
      [1.036, 0.048, 0.285, 0.23],
      [1.105, 0.094, 0.029, 0.035],
    ],
    [0.19, 0.09, 0.78, 1],
  );
  const neck = group(root);
  neck.scale.setScalar(N);
  loft(
    neck,
    coat,
    [
      [-0.292, -0.014, 0.12, 0.12],
      [-0.087, -0.04, 0.378, 0.354],
      [0.163, -0.033, 0.398, 0.343],
      [0.45, -0.025, 0.339, 0.293],
      [0.826, -0.021, 0.281, 0.24],
      [1.37, -0.01, 0.208, 0.177],
      [1.77, 0.005, 0.171, 0.149],
      [1.97, 0.022, 0.166, 0.133],
      [2.065, 0.033, 0.055, 0.042],
    ],
    [0.07, 0.2, 0.965, 1],
  );
  for (let i = 0; i < 68; i++) {
    let t = i / 68,
      x = 0.055 + t * 1.884,
      r = 0.35 - 0.21 * t + 0.029 * cos(t * TAU),
      a = V(x, r - 0.046, 0),
      b = V(x - 0.064, r + between(0.046, 0.096), 0);
    let tuft = span(rod(neck, i % 4 ? hair : dark, 0.04, 0.014), a, b);
    tuft.scale.z = 0.87;
  }
  let { head, lids } = face(neck, coat, fawn, cream, baby);
  let legs = [];
  for (let front of [true, false])
    for (let side of [-1, 1]) {
      let leg = group(root),
        u = rand(),
        v = rand(),
        r = front ? 0.21 : 0.257;
      let thigh = loft(
        leg,
        coat,
        [
          [-0.37, 0, 0.07, 0.073],
          [-0.18, 0, r * 0.98, r * 0.74],
          [0.13, 0, r * 1.12, r * 0.84],
          [0.49, front ? -0.022 : 0.049, r * 0.91, r * 0.69],
          [0.84, 0, 0.133, 0.107],
          [1.095, 0, 0.07, 0.072],
        ],
        [u, v, 0.398, 0.38],
      );
      let shin = loft(
        leg,
        sock,
        [
          [-0.14, 0, 0.109, 0.092],
          [0.02, 0, 0.14, 0.11],
          [0.31, front ? 0.013 : -0.027, 0.107, 0.087],
          [0.736, 0, 0.068, 0.064],
          [0.988, 0, 0.078, 0.074],
          [1.05, 0, 0.048, 0.048],
        ],
        [0.06, v, 0.58, 0.25],
      );
      let cannon = loft(
        leg,
        sock,
        [
          [-0.09, 0, 0.04, 0.043],
          [0, 0, 0.088, 0.077],
          [0.14, 0, 0.066, 0.064],
          [0.66, 0, 0.048, 0.049],
          [0.92, 0, 0.055, 0.054],
          [1, 0, 0.069, 0.063],
          [1.059, 0, 0.033, 0.042],
        ],
        [0.546, v, 0.435, 0.2],
      );
      let pastern = rod(leg, cream, 0.065, 0.059),
        foot = group(leg);
      for (let s of [-1, 1]) {
        let h = mesh(new T.CylinderGeometry(0.069, 0.095, 0.104, 14), hoofMat, foot);
        h.scale.set(1.15, 1, 0.475);
        h.position.set(0.022, 0.053, s * 0.043);
        h.rotation.z = 0;
      }
      oval(foot, cream, -0.014, 0.114, 0, 0.078, 0.043, 0.074);
      leg.scale.setScalar(H);
      let contact = mesh(
        new T.PlaneGeometry(0.51, 0.4),
        new T.MeshBasicMaterial({
          map: contactMap,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
        foot,
        false,
      );
      contact.rotation.x = -PI / 2;
      contact.position.y = 0.008;
      legs.push({ front, side, thigh, shin, cannon, pastern, foot, contact });
    }
  let tail = Array.from({ length: 8 }, (_, i) =>
    rod(
      body,
      i < 6 ? fawn : hair,
      i < 6 ? 0.05 - i * 0.005 : 0.068,
      i < 6 ? 0.045 - i * 0.005 : i === 6 ? 0.079 : 0.008,
    ),
  );
  return { baby, root, body, neck, head, lids, legs, tail, B, H, N };
}
const contactMap = texture(64, (ctx) => {
  let g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, "#2b120aec");
  g.addColorStop(0.45, "#381a0a9a");
  g.addColorStop(1, "#381a0a00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
});
const cow = animal(false),
  calf = animal(true);
