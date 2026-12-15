const period = 19.8,
  travel = 13,
  radius = 1.95,
  straight = 3.35,
  track = TAU * radius + 2 * straight,
  offset = 1.32;
function distance(t) {
  let a = clamp(t, 0, travel),
    r = 0.95;
  return (
    ((a < r ? (a * a) / (2 * r) : a > travel - r ? travel - r - (travel - a) ** 2 / (2 * r) : a - r * 0.5) *
      track) /
    (travel - r)
  );
}
function path(s, baby) {
  let r = radius + (baby ? offset : 0),
    a = 0,
    x = 0,
    z = r - radius;
  if (s < 0) x = s;
  else if (s < PI * radius) {
    a = s / radius;
    x = r * sin(a);
    z = r * cos(a) - radius;
  } else if (s < PI * radius + straight) {
    a = PI;
    x = PI * radius - s;
    z = -radius - r;
  } else if (s < TAU * radius + straight) {
    a = (s - straight) / radius;
    x = -straight + r * sin(a);
    z = r * cos(a) - radius;
  } else {
    x = s - track;
    a = TAU;
  }
  return { x, z, a };
}
function route(t, baby) {
  return path(distance(t) - (baby ? 2.14 : 0), baby);
}
// A step owns two fixed world-space footprints. Only interpolate during swing.
function footstep(t, leg, baby) {
  const { side, front } = leg,
    cycle = baby ? 0.72 : 1.22,
    shift = (front ? -0.12 : 0) + (side > 0 ? 0.5 : 0),
    f = t / cycle + shift,
    k = Math.floor(f),
    u = f - k,
    step = smooth(0.57, 1, u),
    lift = sin(step * PI);
  function anchor(n) {
    let time = (n + 0.285 - shift) * cycle,
      p = route(time < cycle * 0.715 ? 0 : time > travel - cycle * 0.715 ? travel : time, baby),
      h = baby ? 0.544 : 1,
      X = (front ? 0.72 : -0.73) * h,
      Z = (front ? 0.278 : 0.256) * side * h;
    if (baby && front && side === 1) X -= 0.218 * smooth(11.3, 11.78, time) * smooth(12.57, 12.06, time);
    let x = p.x + X * cos(p.a) + Z * sin(p.a),
      z = p.z - X * sin(p.a) + Z * cos(p.a);
    return { point: V(x, floorY(x, z), z), yaw: p.a };
  }
  let a = anchor(k),
    b = anchor(k + 1),
    p = a.point.clone().lerp(b.point, step),
    height = lift * (baby ? 0.148 : 0.187) * clamp(a.point.distanceTo(b.point) * 3);
  if (!baby && front && t > travel) {
    let d = side > 0 ? 0.49 : 0,
      w = smooth(13.12 + d, 13.93 + d, t) - smooth(18.04 + d, 18.91 + d, t);
    p.x = mix(p.x, side > 0 ? 0.548 : 0.81, w);
    p.z = mix(p.z, 1.346 * side, w);
    height += sin(w * PI) * 0.203;
  }
  p.y = floorY(p.x, p.z) + height;
  leg.yaw = mix(a.yaw, b.yaw, step);
  leg.lift = height;
  return p;
}
function animateAnimal(an, t) {
  let { baby, body, root, legs, neck, head, lids, tail, B, H, N } = an,
    p = route(t, baby),
    walking = smooth(0, 0.77, t) * smooth(travel, travel - 0.76, t),
    phase = (TAU * t) / (baby ? 0.72 : 1.22),
    bob = sin(2 * phase) * walking,
    drink = baby ? 0 : smooth(13.54, 15.32, t) - smooth(17.12, 18.82, t),
    brace = baby ? 0 : smooth(13.13, 14.56, t) - smooth(17.61, 19.43, t),
    fall = baby ? smooth(11.58, 11.98, t) * smooth(12.68, 12.08, t) : 0,
    rebound = baby ? sin(PI * smooth(12.28, 13.19, t)) : 0;
  root.position.set(p.x, 0, p.z);
  root.rotation.y = p.a;
  let groundY = ground(p.x, p.z);
  let roll = 0.021 * cos(phase) * walking + 0.145 * fall,
    pitch = -0.205 * brace + 0.013 * bob - 0.255 * fall + 0.053 * rebound,
    bodyY =
      groundY +
      H *
        (2.387 +
          0.026 * bob +
          0.008 * sin(((t * TAU) / period) * 6) -
          0.362 * brace -
          0.45 * fall +
          0.071 * rebound);
  body.rotation.set(roll, 0, pitch);
  body.position.set(0.063 * brace, bodyY, 0.093 * fall);
  function local(x, y, z) {
    return V(x, y, z).multiplyScalar(B).applyQuaternion(body.quaternion).add(body.position);
  }
  neck.position.copy(local(0.626, 0.239, 0));
  let grazing = baby ? smooth(14, 15.64, t) * smooth(18.95, 17.38, t) : 0;
  let tilt =
    1.208 +
    0.033 * sin(phase + 0.21) * walking +
    0.031 * sin((t * TAU * 4) / period) -
    0.77 * fall +
    0.155 * rebound -
    0.37 * grazing;
  let headAngle =
    -0.385 +
    0.042 * cos(phase) * walking -
    0.24 * fall +
    0.12 * rebound -
    0.232 * grazing +
    0.042 * sin((t * TAU * 3) / period);
  let dip = -1.014,
    tipY = 0.646 * sin(dip) - 0.129 * cos(dip),
    goal = Math.asin(clamp((-0.017 - tipY - neck.position.y) / 1.9901, -1, 1)) - 0.01005;
  let neckAngle = mix(tilt, goal, drink);
  headAngle = mix(headAngle, dip, drink);
  neck.rotation.z = neckAngle;
  head.rotation.z = headAngle - neckAngle;
  head.rotation.y = (0.078 * sin((t * TAU * 3) / period) + (baby ? 0.24 : 0) * grazing) * (1 - drink);
  for (let lid of lids)
    lid.scale.y = 1 - 0.96 * pow(max(0, cos((t * TAU * 5) / period + (baby ? 2 : 0))), 140);
  for (let leg of legs) {
    let { front, side, foot, thigh, shin, cannon, pastern } = leg,
      stance = footstep(t, leg, baby),
      lift = leg.lift,
      { x, z } = stance;
    let normal = V(
      floorY(x - 0.065, z) - floorY(x + 0.065, z),
      0.13,
      floorY(x, z - 0.065) - floorY(x, z + 0.065),
    )
      .normalize()
      .applyAxisAngle(V(0, 1, 0), -p.a);
    let f = stance
      .sub(root.position)
      .applyAxisAngle(V(0, 1, 0), -p.a)
      .divideScalar(H);
    foot.quaternion.setFromUnitVectors(V(0, 1, 0), normal);
    foot.rotateY(
      leg.yaw - p.a - side * (front && !baby && t > travel ? 0.42 : 0) * smooth(0.31, 1.32, abs(f.z)),
    );
    leg.contact.material.opacity = 1 - smooth(0, 0.08, lift);
    // Support the entire split hoof on the local terrain, not just its centre.
    let support = 0,
      probe = V();
    for (let toe of [-1, 1])
      for (let j = 0; j < 14; j++) {
        let a = (j * TAU) / 14;
        probe
          .set(0.022 + 0.10925 * cos(a), 0.001, toe * 0.043 + 0.045125 * sin(a))
          .applyQuaternion(foot.quaternion)
          .applyAxisAngle(V(0, 1, 0), p.a)
          .multiplyScalar(H);
        support = max(support, floorY(x + probe.x, z + probe.z) - probe.y - floorY(x, z));
      }
    f.y += (support + 0.00075) / H;
    foot.position.copy(f);
    let A = local(
        front ? 0.673 : -0.708,
        front ? 0.092 : -0.015,
        side * (front ? 0.237 : 0.235),
      ).divideScalar(H),
      F = f.clone().add(V(-0.044, 0.216, 0)),
      delta = F.clone().sub(A),
      bend = front ? 1 : -1;
    let E = A.clone().addScaledVector(delta, front ? 0.284 : 0.306);
    E.x += (front ? -0.15 : 0.26) * (1 - 0.42 * brace);
    E.y += 0.026;
    let ef = F.clone().sub(E),
      dist = ef.length(),
      dir = ef.clone().normalize(),
      perp = V(-dir.y, dir.x, 0).normalize(),
      deflect = front ? 0.064 : 0.252;
    // Two-link solve from elbow/stifle to fetlock. Absorb reach in the shoulder girdle.
    if (front) deflect += 0.402 * fall + (0.92 * lift) / H + 0.063 * brace;
    else deflect += (0.65 * lift) / H + 0.117 * brace + 0.112 * fall;
    let length = front ? 0.823 : 0.81,
      reach = 2 * sqrt(max(0.01, length * length - deflect * deflect));
    E.addScaledVector(dir, clamp(dist - reach, -0.105, 0.187));
    ef.subVectors(F, E);
    let half = ef.length() * 0.5;
    deflect = max(deflect, sqrt(max(0, length * length - half * half)));
    let K = E.clone()
      .addScaledVector(ef, 0.5)
      .addScaledVector(perp, bend * deflect);
    K.z += side * (0.025 + 0.057 * fall);
    span(thigh, A, E);
    span(shin, E, K);
    span(cannon, K, F);
    span(pastern, F, f.clone().add(V(-0.016, 0.1, 0)));
  }
  let a = V(-1.058, 0.168, 0);
  tail.forEach((o, i) => {
    let w = sin((t * TAU * 7) / period - i * 0.35);
    let b = a
      .clone()
      .add(V(-0.04 - 0.076 * Math.exp(-i), -0.157, i * 0.012 * sin((t * TAU * 4) / period) + 0.055 * w));
    span(o, a, b);
    a = b;
  });
  root.updateMatrixWorld();
  return head.localToWorld(V(0.646, -0.129, 0));
}
// Project the mirrored scene into a wind-roughened water surface.
let mirror = new T.PerspectiveCamera(),
  reflection = new T.WebGLRenderTarget(768, 512, { type: T.HalfFloatType }),
  projection = new T.Matrix4(),
  waves = Array.from({ length: 17 }, () => new T.Vector4(0, 0, -1, 0));
let pool = mesh(
  new T.PlaneGeometry(10.4, 10.4),
  new T.ShaderMaterial({
    uniforms: {
      mirrorMap: { value: reflection.texture },
      projector: { value: projection },
      clock: { value: 0 },
      waves: { value: waves },
    },
    vertexShader: `uniform mat4 projector;varying vec4 screen;varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;screen=projector*vec4(p,1.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec3 p;varying vec4 screen;uniform float clock;uniform sampler2D mirrorMap;uniform vec4 waves[17];
void main(){vec2 u=p.xz;float t=clock*6.2831853;vec2 slope=vec2(.015*sin(21.*u.x+4.*u.y+t*9.)+.009*cos(dot(u,vec2(45.,33.))-t*15.),.026*sin(u.y*19.+sin(u.x*6.+t*4.)+t*8.)+.012*sin(54.*u.y+13.*u.x-t*16.));float light=0.;
for(int i=0;i<17;i++){vec4 w=waves[i];vec2 delta=u-w.xy;float r=length(delta),age=w.z;if(age>=0.){float q=r-age*.81,amp=exp(-q*q*89.-age*1.5)*w.w;float a=cos(q*57.);slope+=amp*a*delta/(r+.01);light+=amp*max(a,0.);}}
vec3 v=normalize(cameraPosition-p),n=normalize(vec3(slope.x,1.,slope.y));vec2 uv=screen.xy/screen.w*.5+.5+slope*.081;vec3 image=texture2D(mirrorMap,uv).rgb;float edge=smoothstep(4.,4.82,distance(u,vec2(5.28,2.86)));vec3 base=mix(vec3(.038,.179,.168),vec3(.28,.207,.104),edge);float f=.28+.65*pow(1.-max(0.,dot(n,v)),3.);vec3 col=mix(base,image,f)+light*.53+vec3(1.,.78,.45)*pow(max(0.,dot(reflect(-v,n),normalize(vec3(.7,1.,-.4)))),148.)*.88;gl_FragColor=vec4(col,1.);
#include <colorspace_fragment>
}`,
  }),
  scene,
  false,
);
pool.rotation.x = -PI / 2;
pool.position.set(5.28, 0, 2.86);
let drops = Array.from({ length: 5 }, (_, i) =>
  mesh(sphere, mat(0x9cdee0, { roughness: 0.16, metalness: 0.19 }), scene, false),
);
const sip = animateAnimal(cow, 16),
  sources = drops.map((_, i) => animateAnimal(cow, 17.35 + 0.098 * i));
function water(t) {
  pool.material.uniforms.clock.value = t / period;
  for (let i = 0; i < 4; i++) {
    let start = 15.25 + 0.445 * i,
      age = t - start;
    waves[i].set(sip.x, 0, age, 0.24 * smooth(2, 1.25, age));
  }
  calf.legs.forEach((leg, i) => {
    for (let j = 0; j < 2; j++) {
      let phase = t / 0.72 + (leg.front ? -0.12 : 0) + (leg.side > 0 ? 0.5 : 0),
        age = 0.72 * (mod(phase, 1) + j),
        pt = footstep(t - age, { front: leg.front, side: leg.side }, true);
      waves[9 + 2 * i + j].set(pt.x, pt.z, age, 0.21 * smooth(0.035, -0.04, pt.y) * smooth(1.28, 0.64, age));
    }
  });
  drops.forEach((o, i) => {
    let start = 17.35 + 0.098 * i,
      dt = t - start;
    let origin = sources[i],
      flight = sqrt((max(0, origin.y) * 2) / 9.81);
    o.visible = dt >= 0 && dt < flight;
    o.position.copy(origin);
    o.position.y -= 4.905 * dt * dt;
    o.scale.set(0.016, 0.039 + dt * 0.054, 0.016);
    waves[4 + i].set(origin.x, origin.z, dt - flight, 0.175 * smooth(1, 0.58, dt - flight));
  });
}
let azimuth = 0,
  elevation = 0.115,
  zoom = 1,
  drag = null;
renderer.domElement.onpointerdown = (e) => {
  drag = [e.clientX, e.clientY];
  renderer.domElement.setPointerCapture(e.pointerId);
};
renderer.domElement.onpointermove = (e) => {
  if (drag) {
    azimuth -= (e.clientX - drag[0]) * 0.006;
    elevation = clamp(elevation + (e.clientY - drag[1]) * 0.005, 0.035, 1.28);
    drag = [e.clientX, e.clientY];
  }
};
renderer.domElement.onpointerup = renderer.domElement.onpointercancel = () => (drag = null);
renderer.domElement.onwheel = (e) => (zoom = clamp(zoom * Math.exp(e.deltaY * 0.0008), 0.7, 2.2));
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(min(devicePixelRatio, 1.65));
  renderer.setSize(innerWidth, innerHeight);
  reflection.setSize(
    Math.min(800, Math.max(1, Math.round(800 * camera.aspect))),
    Math.min(800, Math.max(1, Math.round(800 / camera.aspect))),
  );
}
resize();
window.addEventListener("resize", resize);
function render(t) {
  animateAnimal(cow, t);
  animateAnimal(calf, t);
  water(t);
  let p = route(t, false),
    c = route(t, true),
    s = distance(t),
    angle =
      azimuth +
      0.51 +
      (path(s - 1.52, false).a + path(s - 0.47, false).a + path(s - 0.97, false).a + path(s, false).a) * 0.25;
  let low = smooth(13.38, 15.23, t) - smooth(17.24, 19.12, t),
    target = V(
      mix(p.x, c.x, 0.38) + 0.42 * cos(p.a),
      2.51 - low * 0.87,
      mix(p.z, c.z, 0.38) - 0.42 * sin(p.a),
    );
  let dist = (10.06 - 0.89 * low) * zoom * max(1, 1.29 / camera.aspect);
  camera.position
    .copy(target)
    .addScaledVector(
      V(
        sin(angle) * cos(elevation + 0.065 * low),
        sin(elevation + 0.065 * low),
        cos(angle) * cos(elevation + 0.065 * low),
      ),
      dist,
    );
  camera.lookAt(target);
  camera.updateMatrixWorld();
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  mirror.position.copy(camera.position);
  mirror.position.y *= -1;
  mirror.up.set(0, -1, 0);
  mirror.lookAt(target.x, -target.y, target.z);
  mirror.updateMatrixWorld();
  projection.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  if (
    new T.Frustum()
      .setFromProjectionMatrix(
        new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      )
      .intersectsSphere(new T.Sphere(pool.position, 5))
  ) {
    pool.visible = false;
    renderer.setRenderTarget(reflection);
    renderer.render(scene, mirror);
    renderer.setRenderTarget(null);
    pool.visible = true;
  }
  renderer.render(scene, camera);
}
let startTime = performance.now();
function frame(now) {
  render(mod(8.84 + (now - startTime) / 1000, period));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
