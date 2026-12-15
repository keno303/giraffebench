function group(parent) {
  let o = new T.Group();
  parent.add(o);
  return o;
}
const sphere = new T.SphereGeometry(1, 24, 16),
  dark = mat(0x281713),
  lip = mat(0x56362a),
  tan = mat(0xc38348),
  cream = mat(0xffdda1),
  inner = mat(0xb67a5c),
  eye = mat(0x130d0a, { roughness: 0.19 }),
  glint = new T.MeshBasicMaterial({ color: 0xfff7db });
function oval(parent, m, x, y, z, a, b, c, turn = 0) {
  let o = mesh(sphere, m, parent);
  o.position.set(x, y, z);
  o.scale.set(a, b, c);
  o.rotation.z = turn;
  return o;
}
function rod(parent, m, a, b, w, r = w) {
  let o = mesh(new T.CylinderGeometry(r, w, a.distanceTo(b), 10), m, parent);
  o.position.lerpVectors(a, b, 0.5);
  o.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  return o;
}
// Rest-space cellular pigment, shared across the moving skin of each animal.
function hide(baby) {
  let m = mat('white');
  m.customProgramCacheKey = () => `hide${baby}`;
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      'attribute vec4 skinCoord; varying vec4 hideP;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nhideP=skinCoord;');
    s.fragmentShader =
      `varying vec4 hideP;
 vec3 rnd(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
 vec3 pattern(){vec3 v=hideP.xyz*${baby ? '3.55' : '3.22'}+${baby ? '16.1' : '3.4'};
 v+=.046*sin(8.*v.yzx+sin(v.zxy*4.))+.018*sin(19.*v.zxy+sin(v.yzx*9.))+.009*sin(v*53.);
 vec3 id=floor(v),uv=fract(v);float a=9.,b=9.,shade=.5;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){
 vec3 off=vec3(i,j,k);vec3 r=rnd(id+off);vec3 delta=off+.12+.76*r-uv;float d=dot(delta,delta);
 if(d<a){b=a;a=d;shade=r.y;}else b=min(b,d);}
 float line=sqrt(b)-sqrt(a);float fw=min(.05,fwidth(line)*.6);float spot=smoothstep(.076-fw,.12+fw,line)*smoothstep(.0,.42,hideP.w);
 vec3 gold=mix(vec3(.97,.72,.41),vec3(.96,.62,.24),clamp(hideP.w,0.,1.));
 vec3 brown=mix(${baby ? 'vec3(.38,.098,.018),vec3(.64,.235,.044)' : 'vec3(.19,.042,.009),vec3(.46,.137,.021)'},shade)*(.84+min(.27,a));
 return mix(gold,brown,spot)*(.97+.07*rnd(floor(hideP.xyz*470.)).x);}
 ` +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb*=pattern();',
      );
  };
  return m;
}
// Rings use a longitudinal centreline, a sagittal radius, and a transverse radius.
function skin(parent, m, n, w = 28) {
  let p = new T.BufferAttribute(new Float32Array((n + 1) * w * 3), 3),
    uv = new T.BufferAttribute(new Float32Array((n + 1) * w * 4), 4),
    idx = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < w; j++) {
      let a = i * w + j,
        b = i * w + ((j + 1) % w);
      idx.push(a, b, a + w, b, b + w, a + w);
    }
  for (let i = 1; i < w - 1; i++) {
    idx.push(0, i + 1, i, n * w, n * w + i, n * w + i + 1);
  }
  let g = new T.BufferGeometry();
  g.setAttribute('position', p);
  g.setAttribute('skinCoord', uv);
  g.setIndex(idx);
  let obj = mesh(g, m, parent);
  obj.frustumCulled = false;
  obj.draw = (sample, rest) => {
    for (let i = 0; i <= n; i++) {
      let t = i / n,
        [x, y, z, ang, h, d] = sample(t);
      for (let j = 0; j < w; j++) {
        let a = (j * tau) / w,
          u = h * cos(a),
          v = d * sin(a),
          k = i * w + j,
          X = x - sin(ang) * u,
          Y = y + cos(ang) * u,
          Z = z + v;
        p.setXYZ(k, X, Y, Z);
        if (rest) uv.setXYZW(k, ...rest(t, X, Y, Z, u, v));
      }
    }
    p.needsUpdate = true;
    g.computeVertexNormals();
  };
  return obj;
}
function profile(parent, m, keys, rest, n = 40) {
  let o = skin(parent, m, n);
  o.draw((t) => {
    let f = t * (keys.length - 1),
      i = min(keys.length - 2, floor(f)),
      u = f - i;
    let [x, y, h, d] = keys[i].map((b, j) => {
      let a = keys[max(0, i - 1)][j],
        c = keys[i + 1][j],
        d = keys[min(keys.length - 1, i + 2)][j];
      return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
    });
    return [x, y, 0, 0, h, d];
  }, rest);
  return o;
}
function makeHead(parent, m, baby) {
  let head = group(parent);
  head.scale.setScalar(baby ? 1.17 : 1);
  profile(
    head,
    m,
    [
      [-0.25, 0.04, 0.01, 0.01],
      [-0.195, 0.04, 0.165, 0.146],
      [-0.08, 0.035, 0.234, 0.198],
      [0.077, 0.046, 0.21, 0.182],
      [0.21, 0.007, 0.152, 0.145],
      [0.38, -0.036, 0.119, 0.112],
      [0.518, -0.082, 0.103, 0.12],
      [0.56, -0.088, 0.04, 0.06],
    ],
    (t, x, y, z) => [x * 2 + 4, y * 2, z * 2, 0.06 + 0.37 * smooth((0.57 - t) * 3)],
  );
  oval(head, tan, 0.208, -0.119, 0, 0.312, 0.083, 0.128, -0.22);
  oval(head, lip, 0.468, -0.169, 0, 0.141, 0.058, 0.122, -0.13);
  oval(head, inner, 0.493, -0.085, 0, 0.129, 0.086, 0.141, -0.2);
  oval(head, lip, 0.566, -0.102, 0, 0.069, 0.064, 0.125, -0.16);
  let ears = [],
    lids = [];
  for (let s of [-1, 1]) {
    oval(head, dark, 0.536, -0.053, s * 0.114, 0.049, 0.021, 0.014, 0.34);
    rod(head, dark, V(0.37, -0.137, s * 0.118), V(0.586, -0.155, s * 0.101), 0.006);
    oval(head, tan, 0.069, 0.088, 0.17 * s, 0.097, 0.08, 0.04, -0.18);
    oval(head, dark, 0.092, 0.09, 0.194 * s, 0.065, 0.051, 0.022, -0.08);
    oval(head, eye, 0.096, 0.091, 0.201 * s, 0.051, 0.041, 0.026);
    oval(head, glint, 0.115, 0.106, 0.225 * s, 0.008, 0.007, 0.004);
    lids.push(oval(head, tan, 0.085, 0.14, 0.194 * s, 0.078, 0.019, 0.03, -0.07));
    for (let i = 0; i < 8; i++)
      rod(
        head,
        dark,
        V(0.045 + i * 0.012, 0.124, 0.216 * s),
        V(0.026 + i * 0.014, 0.14, 0.243 * s),
        0.003,
        0.0005,
      );
    let h = baby ? 0.145 : 0.235;
    rod(head, tan, V(-0.065, 0.188, s * 0.098), V(-0.107, 0.198 + h, s * 0.118), 0.061, 0.034);
    oval(head, baby ? tan : lip, -0.107, 0.202 + h, s * 0.118, 0.049, 0.058, 0.048);
    for (let i = 0; i < 11; i++)
      rod(
        head,
        dark,
        V(-0.107, 0.24 + h, s * 0.118),
        V(-0.145 + 0.066 * rand(), 0.254 + h + rand() * 0.028, s * 0.118 + rand() * 0.05 - 0.025),
        0.008,
        0.001,
      );
    let ear = group(head);
    ear.position.set(-0.133, 0.149, s * 0.119);
    ear.rotation.y = -s * 2.04;
    ears.push(ear);
    profile(
      ear,
      cream,
      [
        [0, 0, 0.032, 0.03],
        [0.12, 0.031, 0.086, 0.048],
        [0.237, 0.07, 0.078, 0.038],
        [0.335, 0.092, 0.002, 0.002],
      ],
      null,
      14,
    );
    oval(ear, inner, 0.168, 0.052, s * 0.035, 0.134, 0.057, 0.018, 0.27);
  }
  head.act = (t) => {
    ears.forEach(
      (e, i) =>
        (e.rotation.z =
          0.19 + 0.14 * sin(9 * t + i) + 0.35 * sin(38 * t + i) * pow(max(0, sin(6 * t + i)), 10)),
    );
    lids.forEach((e) => {
      let f = pow(max(0, cos(t * 6)), 110);
      e.scale.y = 0.019 + 0.037 * f;
      e.position.y = 0.14 - 0.05 * f;
    });
  };
  return head;
}
const radius = 1.72,
  straight = 3,
  lap = straight * 2 + tau * radius,
  period = 19.8,
  stop = 2.1,
  leave = 9.5;
function route(d, baby) {
  d = ((d % lap) + lap) % lap;
  let r = radius,
    a = 0,
    x,
    z;
  if (d < PI * radius) {
    a = d / radius;
    x = r * sin(a);
    z = r * cos(a) - radius;
  } else if (d < PI * radius + straight) {
    a = PI;
    x = PI * radius - d;
    z = -radius - r;
  } else if (d < tau * radius + straight) {
    a = (d - straight) / radius;
    x = -straight + r * sin(a);
    z = -radius + r * cos(a);
  } else {
    x = d - lap;
    z = r - radius;
  }
  // The calf catches up on the outside of the last bend, then takes the dry inner line past the pond.
  if (baby) {
    let u = clamp((lap - d) / 2.55),
      v = clamp((d - PI * radius - straight) / (PI * radius));
    z += 0.86 * smooth(u) * smooth(v);
    a += Math.atan((0.86 * 6 * u * (1 - u)) / 2.55);
  }
  return { x, z, a };
}
function distance(t) {
  let total = period + stop - leave,
    u = (t - leave + period) % period,
    v = lap / (total - 0.85);
  if (u >= total) return 0;
  let e = min(u, total - u);
  let d = v * (e < 0.85 ? (e * e) / 1.7 : e - 0.425);
  return u < total / 2 ? d : -d;
}
function pulse(t, a, b, c, d) {
  return smooth((t - a) / (b - a)) * smooth((d - t) / (d - c));
}
const hoofMat = mat(0x443129),
  hoofGeo = new T.CylinderGeometry(0.069, 0.096, 0.118, 14);
{
  let p = hoofGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let y = p.getY(i);
    p.setXYZ(i, p.getX(i) * 1.17 + (y < 0 ? 0.043 : 0.008), y + 0.059, p.getZ(i) * 0.45);
  }
  hoofGeo.computeVertexNormals();
}
const sole = [];
for (let s of [-1, 1])
  for (let j = 0; j < 14; j++)
    sole.push(
      V(0.043 + 0.096 * 1.17 * cos((j * tau) / 14), 0, 0.096 * 0.45 * sin((j * tau) / 14))
        .applyAxisAngle(V(0, 1, 0), -s * 0.059)
        .add(V(0, 0, s * 0.041)),
    );
function placeHoof(foot, p, heading, rootAngle, S, lift) {
  let h = 0.075 * S,
    dx = (surface(p.x + h, p.z) - surface(p.x - h, p.z)) / (2 * h),
    dz = (surface(p.x, p.z + h) - surface(p.x, p.z - h)) / (2 * h);
  let up = V(-dx, 1, -dz).normalize(),
    q = new T.Quaternion()
      .setFromUnitVectors(V(0, 1, 0), up)
      .multiply(new T.Quaternion().setFromAxisAngle(V(0, 1, 0), heading));
  let y = surface(p.x, p.z);
  for (let point of sole) {
    let v = point.clone().applyQuaternion(q).multiplyScalar(S);
    y = max(y, surface(p.x + v.x, p.z + v.z) - v.y);
  }
  p.y = y + lift * S + 0.0007;
  foot.quaternion.setFromAxisAngle(V(0, 1, 0), -rootAngle).multiply(q);
}
// A single skin spans the upper limb, forearm/shank and cannon bone. Round just the
// bends, retaining the long straight sections between the four joint centres.
function legSkin(root, m, front, side) {
  let o = skin(root, m, 36, 18),
    first = true;
  const widths = front
    ? [0.216, 0.206, 0.167, 0.127, 0.103, 0.095, 0.077, 0.071, 0.084, 0.063, 0.054, 0.055, 0.072]
    : [0.27, 0.254, 0.212, 0.16, 0.126, 0.116, 0.087, 0.073, 0.086, 0.061, 0.053, 0.054, 0.071];
  return (joints) => {
    let pos = o.geometry.attributes.position,
      uv = o.geometry.attributes.skinCoord;
    const point = (t) => {
      let i = min(2, max(0, floor(t)));
      return joints[i].clone().lerp(joints[i + 1], t - i);
    };
    for (let i = 0; i <= 36; i++) {
      let t = i / 12,
        a = point(t - 0.105),
        b = point(t + 0.105),
        p = point(t).lerp(a.clone().lerp(b, 0.5), 0.54),
        axis = b.sub(a).normalize(),
        u = axis
          .clone()
          .cross(V(0, 0, -1))
          .normalize(),
        v = axis.clone().cross(u),
        k = min(11, floor(t * 4)),
        r = mix(widths[k], widths[k + 1], smooth(t * 4 - k));
      if (i === 36) p.y -= 0.057;
      for (let j = 0; j < 18; j++) {
        let l = i * 18 + j,
          x = r * cos((j * tau) / 18),
          z = r * 0.856 * sin((j * tau) / 18);
        pos.setXYZ(l, p.x + u.x * x + v.x * z, p.y + u.y * x + v.y * z, p.z + u.z * x + v.z * z);
        if (first)
          uv.setXYZW(
            l,
            (front ? 0.62 : -0.68) + 1.44 * x,
            -0.948 * t,
            side * 0.265 + z * 1.45,
            smooth((2.54 - t) * 1.32),
          );
      }
    }
    first = false;
    pos.needsUpdate = true;
    o.geometry.computeVertexNormals();
  };
}
function animal(baby) {
  let root = group(scene),
    body = group(root),
    m = hide(baby),
    S = baby ? 0.595 : 1,
    L = baby ? 2.56 : 2.45,
    neckLen = baby ? 1.53 : 1.99;
  root.scale.setScalar(S);
  body.scale.x = baby ? 0.88 : 1;
  profile(
    body,
    m,
    [
      [-1.09, -0.064, 0.015, 0.015],
      [-1.025, -0.08, 0.267, 0.242],
      [-0.86, -0.071, 0.42, 0.374],
      [-0.61, -0.05, 0.472, 0.42],
      [-0.32, -0.038, 0.483, 0.41],
      [0.025, -0.034, 0.548, 0.439],
      [0.34, 0.003, 0.607, 0.445],
      [0.59, 0.06, 0.619, 0.408],
      [0.795, 0.091, 0.544, 0.335],
      [0.94, 0.08, 0.36, 0.256],
      [0.99, 0.115, 0.088, 0.096],
    ],
    (t, x, y, z) => [x, y, z, smooth((y + 0.56) * 4)],
    60,
  );
  let head = makeHead(root, m, baby),
    neck = skin(root, m, 36, 32),
    tail = [],
    legs = [];
  let mane = new T.InstancedMesh(new T.SphereGeometry(1, 7, 6), mat(0xffffff), 144),
    tuft = new T.Object3D(),
    lengths = [];
  root.add(mane);
  mane.castShadow = true;
  mane.frustumCulled = false;
  for (let i = 0; i < 144; i++) {
    lengths.push(0.079 + rand() * 0.034);
    mane.setColorAt(i, C(0x221310).lerp(C(0x764322), rand() * 0.62));
  }
  for (let i = 0; i < 14; i++)
    tail.push(
      oval(body, i < 10 ? tan : dark, 0, 0, 0, i < 10 ? 0.031 : 0.059, 0.106, i < 10 ? 0.032 : 0.056),
    );
  for (let front of [false, true])
    for (let side of [-1, 1]) {
      let foot = group(root);
      for (let s of [-1, 1]) {
        let toe = mesh(hoofGeo, hoofMat, foot);
        toe.position.z = s * 0.041;
        toe.rotation.y = -s * 0.059;
      }
      legs.push({ front, side, foot, bendSkin: legSkin(root, m, front, side) });
    }
  let init = true;
  return (t) => {
    let clock = (t + (baby ? -0.36 : 0) + period) % period,
      d = distance(clock),
      offset = baby ? -2.51 : 0,
      base = route(d + offset, baby),
      { x, z, a } = base;
    let low = baby ? 0 : pulse(t, 2.69, 4.85, 7.07, 9.04),
      sip = baby ? 0 : pulse(t, 4.66, 5, 7.04, 7.42),
      trip = baby ? pulse(t, 1.23, 1.52, 1.63, 2.24) : 0;
    let cycle = lap / (baby ? 24 : 15),
      phase = d / cycle,
      speed = smooth(abs(d) * 3),
      bounce = sin(phase * tau * 2) * 0.03 * speed;
    let beat = (t * tau) / period;
    root.position.set(x, ground(x, z), z);
    root.rotation.y = a;
    let pitch = -0.235 * low - 0.29 * trip + 0.016 * sin(phase * tau) * speed;
    body.position.y = L + bounce - 0.37 * low - 0.33 * trip + 0.009 * sin(10 * beat);
    body.rotation.z = pitch;
    body.rotation.x = 0.028 * sin(phase * tau) * speed + 0.172 * trip;
    body.updateMatrix();
    let at = (x, y, z) => V(x, y, z).applyMatrix4(body.matrix);
    let start = at(0.566, 0.233, 0),
      ang =
        1.19 +
        0.04 * sin((t * 7 * tau) / period) +
        0.036 * sin(phase * tau) * speed -
        0.28 * trip +
        (baby ? -0.115 : 0);
    let end = start.clone().add(V(neckLen * cos(ang), neckLen * sin(ang), 0));
    // Follow an arc down, then constrain the lips to the water plane.
    let headAngle = mix(-0.22 + 0.045 * cos((t * 8 * tau) / period) - 0.22 * trip, -1.135, low),
      targetY = 0.604 - root.position.y - 0.026 * sip + 0.008 * sin(t * 9);
    if (low > 0) {
      let down = Math.asin(max(-0.99, (targetY - start.y) / neckLen));
      ang = mix(ang, down, low);
      end = start.clone().add(V(neckLen * cos(ang), neckLen * sin(ang), 0));
    }
    let glance = baby ? pulse(t, 3.38, 4.52, 5.27, 6.88) : 0;
    let turn = (baby ? 0.23 : 0.11) * sin((t * 5 * tau) / period) * (1 - low) - 0.76 * glance;
    end.z = 0.15 * sin((t * 5 * tau) / period) * (1 - low) + 0.24 * glance;
    head.position.copy(end);
    head.rotation.set(0, turn, headAngle, 'YXZ');
    head.act(beat);
    function line(u) {
      let h = 0.175 + 0.244 * (1 - u) ** 2 + 0.022 * smooth((u - 0.82) * 6),
        b = 0.095 * sin(u * PI),
        p = start.clone().lerp(end, u);
      return [
        p.x - sin(ang) * b,
        p.y + cos(ang) * b,
        p.z,
        ang + Math.atan((0.095 * PI * cos(u * PI)) / neckLen),
        h,
        0.145 + 0.177 * (1 - u) ** 2,
      ];
    }
    neck.draw(line, init ? (u, x, y, z, r, v) => [0.61 - r, neckLen * u + 0.22, v, 1] : null);
    init = false;
    lengths.forEach((l, i) => {
      let [x, y, z, a, h] = line(0.08 + (i / 143) * 0.87);
      tuft.position.set(x - sin(a) * (h + 0.012), y + cos(a) * (h + 0.012), z);
      tuft.rotation.z = a + 0.29;
      tuft.scale.set(0.019, l, 0.027);
      tuft.updateMatrix();
      mane.setMatrixAt(i, tuft.matrix);
    });
    mane.instanceMatrix.needsUpdate = true;
    tail.forEach((o, i) => {
      let u = i / 13;
      o.position.set(
        -1.014 - 0.185 * sin(u * 2.1) - 0.09 * u * sin((13 * t * tau) / period - u * 3),
        0.085 - u * 1.21,
        u * u * 0.39 * sin((11 * t * tau) / period - 2 * u),
      );
      o.rotation.x = -u * 0.57 * sin((11 * t * tau) / period - 2 * u);
      o.rotation.z = -0.28 * cos(u * 2.1);
    });
    for (let { front, side, foot, bendSkin } of legs) {
      // Stance is a fixed world-space contact. Only the swing interval interpolates.
      let shift = (side > 0 ? 0.5 : 0) + (front ? 0.21 : 0),
        k = floor(phase - shift) + shift,
        from = k * cycle,
        to = from + cycle,
        u = clamp((phase - k - 0.27) / 0.46),
        w = smooth(u),
        lift = 0.195 * sin(w * PI);
      let spread =
        front && !baby
          ? pulse(
              t,
              2.11 + (side > 0 ? 0.39 : 0),
              2.71 + (side > 0 ? 0.39 : 0),
              8.56 + (side > 0 ? 0.4 : 0),
              9.15 + (side > 0 ? 0.4 : 0),
            )
          : 0;
      function anchor(distance) {
        let q = route(distance + offset, baby),
          f = ((front ? 0.666 : -0.71) * (baby ? 0.88 : 1) + spread * 0.41) * S,
          l = side * (0.25 + spread * 0.86) * S;
        return V(q.x + cos(q.a) * f + sin(q.a) * l, 0, q.z - sin(q.a) * f + cos(q.a) * l);
      }
      let snap = (q) => (abs(q) <= cycle * 0.501 ? 0 : q * (0.79 + 0.21 * smooth(abs(q) / cycle - 1)));
      from = snap(from);
      to = snap(to);
      if (from === to) lift = 0;
      let p = anchor(from).lerp(anchor(to), w);
      placeHoof(
        foot,
        p,
        route(mix(from, to, w) + offset, baby).a - side * spread * 0.35,
        a,
        S,
        lift + 0.134 * sin(spread * PI),
      );
      p.sub(root.position)
        .applyAxisAngle(V(0, 1, 0), -a)
        .multiplyScalar(1 / S);
      foot.position.copy(p);
      let hip = at(front ? 0.603 : -0.676, front ? -0.036 : -0.047, side * 0.242),
        ankle = p.clone().add(V(-0.021, 0.158, 0).applyQuaternion(foot.quaternion)),
        bend = front ? -1 : 1,
        fold = lift * 1.29 + (front ? trip * (side > 0 ? 0.46 : 0.24) : 0),
        elbow = hip.clone().lerp(ankle, 0.315),
        knee = hip.clone().lerp(ankle, 0.61);
      elbow.x += bend * ((front ? 0.118 : 0.26) + fold * 0.77);
      knee.x -= bend * ((front ? 0.024 : 0.145) + fold * 0.62);
      knee.y += fold * 0.5;
      if (front) {
        knee.x += 0.17 * trip;
        elbow.y -= 0.11 * trip;
        knee.z += side * 0.1 * spread;
      }
      bendSkin([hip, elbow, knee, ankle]);
    }
    return { x, z, head };
  };
}
