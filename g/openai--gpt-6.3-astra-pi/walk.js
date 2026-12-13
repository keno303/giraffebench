'use strict';
const stride = 2.04,
  period = 1.64,
  stance = 0.61;
// World-space positions also drive contact shadows and the trail of dust.
const contacts = Array.from({ length: 4 }, () => V());
function hoof(parent) {
  const h = group(parent);
  for (const side of [-1, 1]) {
    const keratin = solid(0xffffff, 0.68);
    keratin.vertexColors = true;
    const toe = loft(
      h,
      keratin,
      [
        [0, 0.037, 0.036 * side, 0.109, 0.042],
        [0.017, 0.037, 0.036 * side, 0.111, 0.042],
        [0.06, 0.026, 0.034 * side, 0.094, 0.041],
        [0.103, 0.006, 0.031 * side, 0.072, 0.036],
        [0.128, -0.008, 0.027 * side, 0.057, 0.031],
        [0.143, -0.016, 0.025 * side, 0.002, 0.001],
      ],
      'y',
      16,
      24,
      ([x, y, z]) => [x, y, side * max(0.002 + x * 0.034, abs(z))]
    );
    // Close the underside of each cloven hoof, visible during the swing.
    const sole = [];
    for (let i = 1; i < 23; i++) sole.push(0, i, i + 1);
    toe.geometry.setIndex([...toe.geometry.index.array, ...sole]);
    const shades = [],
      points = toe.geometry.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const y = points.getY(i),
        tone = new T.Color(0x332723).lerp(new T.Color(0x85614a), smooth(0.018, 0.136, y));
      tone.multiplyScalar(0.92 + 0.086 * cos(i * 35.63) + 0.068 * cos(i * 6.54));
      shades.push(...tone.toArray());
    }
    toe.geometry.setAttribute('color', new T.Float32BufferAttribute(shades, 3));
    toe.rotation.y = -side * 0.037;
    ell(h, solid(0x765139), -0.083, 0.191, side * 0.031, 0.014, 0.027, 0.012).rotation.z = -0.39;
  }
  return h;
}
// Affine frames follow each bone. Only stretch along its axis, not across it.
function frame(a, b, c, d) {
  const ux = b[0] - a[0],
    uy = b[1] - a[1],
    vx = d[0] - c[0],
    vy = d[1] - c[1],
    r = 1 / (ux * ux + uy * uy),
    s = 1 / sqrt((vx * vx + vy * vy) / r);
  let A = ux * vx * r + uy * vy * s,
    B = uy * vx * r - ux * vy * s,
    C = ux * vy * r - uy * vx * s,
    D = uy * vy * r + ux * vx * s;
  return [A, B, c[0] - A * a[0] - B * a[1], C, D, c[1] - C * a[0] - D * a[1]];
}
function leg(parent, fore, side) {
  const foot = hoof(parent),
    rest = fore
      ? [
          [0.675, 2.34],
          [0.57, 1.75],
          [0.747, 1.01],
          [0.71, 0.27],
          [0.8, 0.11],
        ]
      : [
          [-0.78, 2.36],
          [-0.63, 1.726],
          [-0.94, 1.035],
          [-0.856, 0.28],
          [-0.766, 0.11],
        ];
  const contact = contacts[fore * 2 + (side > 0)];
  return (phase, bob, sway) => {
    let u = (phase + (side < 0 ? 0.5 : 0) + (fore ? 0 : 0.136)) % 1,
      w = clamp((u - stance) / (1 - stance)),
      swing = w * w * (3 - 2 * w),
      lift = sin(PI * w) ** 2;
    let dx = stride * (stance * 0.5 - u + swing),
      height = lift * (fore ? 0.18 : 0.158) * (1 + 0.16 * sin(w * TAU));
    const roll = -0.52 * lift * (1 + sin(w * TAU)),
      fx = rest[4][0] + dx,
      fy = height + 0.1 * abs(sin(roll));
    contact.set(fx + 0.034, fy, (fore ? 0.226 : 0.223) * side);
    foot.rotation.z = roll;
    foot.position.set(fx, fy - bob, contact.z - sway);
    const ankle = [fx - 0.09 * cos(roll) - 0.248 * sin(roll), fy + 0.265 * cos(roll) - 0.09 * sin(roll)],
      toe = [fx - 0.11 * sin(roll), fy + 0.11 * cos(roll)];
    let top = [rest[0][0] + dx * 0.106, rest[0][1] + 0.035 * cos(TAU * (u - 0.292))];
    let upper = [
      rest[1][0] + dx * (fore ? 0.389 : 0.363) + lift * (fore ? 0.13 : 0.18),
      rest[1][1] - 0.089 * dx * dx + 0.062 * lift,
    ];
    let midX = (ankle[0] + upper[0]) * 0.5,
      midY = (ankle[1] + upper[1]) * 0.5;
    let a = upper[0] - ankle[0],
      b = upper[1] - ankle[1],
      dist = sqrt(a * a + b * b);
    // Opposite bending directions for the fore carpus and hind hock.
    let bend = fore ? 0.052 + 0.285 * lift - 0.046 * dx * dx : -0.176 - 0.136 * lift + 0.05 * dx * dx;
    let joint = [midX + (b * bend) / dist, midY - (a * bend) / dist];
    const moved = [top, upper, joint, ankle, toe];
    return moved.slice(1).map((v, i) => frame(rest[i], rest[i + 1], moved[i], v));
  };
}
function giraffe(scene) {
  const animal = group(scene),
    torso = group(animal),
    geo = skinGeometry(),
    skin = mesh(torso, geo, coat());
  skin.frustumCulled = false;
  const head = group(torso, 1.46, 4.81),
    facial = headDetails(head),
    swing = tail(torso),
    crest = mane(torso);
  const legs = [leg(torso, false, -1), leg(torso, false, 1), leg(torso, true, -1), leg(torso, true, 1)];
  const pos = geo.attributes.position,
    p = pos.array,
    bind = geo.attributes.bindPos.array,
    weights = [],
    back = [];
  pos.setUsage(T.DynamicDrawUsage);
  geo.attributes.normal.setUsage(T.DynamicDrawUsage);
  for (let i = 0; i < bind.length; i += 3) {
    let x = bind[i],
      y = bind[i + 1],
      z = bind[i + 2],
      fore = x > 0;
    if (y > 1.38 && y < 3.19)
      back.push([
        i,
        smooth(1.38, 2.32, y) * smooth(3.19, 2.41, y),
        smooth(0.7, -0.81, x),
        smooth(0.71, 0.12, abs(x)),
      ]);
    if (y > 2.7) continue;
    // The belly midline is shared by both sides: give it zero leg influence.
    const inside = smooth(0.006, 0.253, abs(z));
    let mix =
      smooth(2.6, 1.545, y) * smooth(0.084, 0.561, abs(x)) * (1 - smooth(1.376, 1.7, y) * (1 - inside));
    if (!mix) continue;
    let b = y > 1.38 ? 0 : y > 0.66 ? 1 : 2,
      mid = [1.749, 1.025, 0.271][b],
      width = [0.24, 0.16, 0.082][b];
    weights.push([i, 2 * fore + (z > 0), b, smooth(mid + width, mid - width, y), mix]);
  }

  return (t) => {
    const phase = (t / period + 0.452) % 1,
      cycle = phase * TAU;
    const bob = 0.031 * cos(2 * cycle - 3.72),
      sway = 0.036 * sin(cycle + 0.23);
    torso.position.set(0, bob, sway);
    // Each stride advances the ground by exactly the stance travel of the hooves.
    const frames = legs.map((l) => l(phase, bob, sway));
    p.set(bind);
    for (let j = 0; j < weights.length; j++) {
      const [i, l, b, f, m] = weights[j],
        A = frames[l][b],
        B = frames[l][b + 1],
        x = bind[i],
        y = bind[i + 1];
      let ax = A[0] * x + A[1] * y + A[2],
        ay = A[3] * x + A[4] * y + A[5],
        bx = B[0] * x + B[1] * y + B[2],
        by = B[3] * x + B[4] * y + B[5];
      p[i] = x + (ax + (bx - ax) * f - x) * m;
      p[i + 1] = y + (ay + (by - ay) * f - y - bob) * m;
      p[i + 2] = bind[i + 2] - sway * m * smooth(1.95, 0.54, y);
    }
    // Pelvis leads the shoulders. The small lateral roll transfers weight onto
    // the planted side without moving a hoof relative to the ground.
    const hip = 0.028 * cos(2 * cycle - 2.05) - bob,
      roll = 0.052 * sin(cycle - 0.28),
      breath = 0.018 * sin(t * 2.3);
    for (let j = 0; j < back.length; j++) {
      const [i, weight, rear, ribs] = back[j];
      p[i + 1] += weight * (hip * rear + roll * bind[i + 2]);
      p[i + 2] += weight * (ribs * breath * bind[i + 2] + rear * 0.027 * sin(cycle + 1.58));
    }
    const glance = pow(max(0, cos(t * 0.485 - 2.43)), 5);
    const nod = 0.039 * sin(2 * cycle - 0.88) + 0.024 * sin(t * 1.3) + glance * 0.032,
      lean = 0.026 * sin(cycle - 0.42) + glance * 0.051;
    for (let i = 0; i < p.length; i += 3) {
      let y = bind[i + 1];
      if (y < 2.71) continue;
      let x = bind[i],
        m = smooth(2.71, 3.5, y),
        a = m * nod;
      p[i] -= a * (y - 2.82);
      p[i + 1] += a * (x - 0.72);
      p[i + 2] += lean * m * (y - 2.82);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    for (const m of crest) {
      m.rotation.z = nod;
      m.position.set(nod * 2.82, -nod * 0.72, -lean * 2.82);
      m.rotation.x = lean;
    }
    head.position.set(1.46 - nod * 1.99, 4.81 + nod * 0.74, lean * 1.99);
    head.rotation.set(
      0.023 * sin(1.3 * t) - 0.058 * glance,
      -0.095 - 0.127 * sin(0.64 * t) - 0.21 * pow(max(0, sin(0.94 * t)), 6) - 0.558 * glance,
      -0.366 + nod + 0.045 * sin(2 * cycle - 1.27) + 0.055 * sin(0.81 * t) + 0.052 * glance,
      'YXZ'
    );
    facial(t);
    swing(t);
  };
}
