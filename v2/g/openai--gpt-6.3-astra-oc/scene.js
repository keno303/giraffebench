const cow = animal(false),
  calf = animal(true),
  mirror = new T.PerspectiveCamera(),
  mirrorTex = new T.WebGLRenderTarget(768, 512, { type: T.HalfFloatType }),
  vp = new T.Matrix4(),
  clip = new T.Plane(V(0, 1, 0), 0);
const impacts = Array.from({ length: 14 }, () => V(0, 0, -1));
const waterMat = new T.ShaderMaterial({
  uniforms: {
    ref: { value: mirrorTex.texture },
    vp: { value: vp },
    clock: { value: 0 },
    events: { value: impacts },
  },
  vertexShader: `varying vec3 world;varying vec4 proj;uniform mat4 vp;
void main(){world=(modelMatrix*vec4(position,1.)).xyz;proj=vp*vec4(world,1.);gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
  fragmentShader: `varying vec3 world;varying vec4 proj;uniform sampler2D ref;uniform float clock;uniform vec3 events[14];
void main(){vec2 p=world.xz;float t=clock;vec2 s=vec2(.0);
for(int i=0;i<6;i++){float a=float(i);vec2 d=vec2(cos(a*4.),sin(a*4.));s+=d*sin(dot(p,d)*(13.+a*14.)+sin(p.y*9.+a+t*2.)+t*(1.+a))*.0045;}
float light=0.;for(int i=0;i<14;i++){float age=events[i].z;if(age>=0.&&age<2.4){vec2 v=p-events[i].xy;float r=length(v);float diff=r-age*.76;float f=exp(-abs(diff)*10.)*(1.-age/2.4);s+=v/(.01+r)*cos(diff*46.)*f*.145;light+=f*pow(max(0.,sin(diff*46.)),5.)*.32;}}
vec3 view=normalize(cameraPosition-world);float fr=pow(1.-max(.0,view.y),3.);vec3 reflection=texture2D(ref,proj.xy/proj.w*.5+.5+s*.53).rgb;
vec3 c=mix(vec3(.053,.195,.179),reflection,clamp(.26+.78*fr,.0,.97));c+=light+vec3(.85,.76,.53)*pow(max(.0,dot(normalize(vec3(s.x,1.,s.y)),normalize(view+vec3(-.48,.32,-.85)))),190.);gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`,
});
let water = mesh(new T.PlaneGeometry(8.8, 8.8), waterMat);
water.rotation.x = -PI / 2;
water.position.set(4.36, 0, 2.25);
water.castShadow = false;
const dropMat = mat(0x88bacd, { roughness: 0.08, metalness: 0.27 });
const drops = Array.from({ length: 10 }, (_, i) => {
  let drop = oval(scene, dropMat, 0, 0, 0, 0.018, 0.039, 0.018);
  drop.castShadow = false;
  oval(drop, glint, -0.27, 0.33, 0.68, 0.32, 0.26, 0.31);
  return drop;
});
let yaw = 0.345,
  tilt = 0.095,
  zoom = 1,
  drag = null;
onpointerdown = (e) => {
  drag = e;
  renderer.domElement.setPointerCapture(e.pointerId);
};
onpointermove = (e) => {
  if (drag) {
    yaw -= (e.clientX - drag.clientX) * 0.006;
    tilt = min(1.36, max(-0.025, tilt + (e.clientY - drag.clientY) * 0.005));
    drag = e;
  }
};
onpointercancel = onpointerup = () => (drag = null);
onwheel = (e) => (zoom = min(2.25, max(0.64, zoom * exp(e.deltaY * 0.001))));
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(min(1.7, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
}
onresize = resize;
resize();
function lipAt(t) {
  let { head } = cow(t);
  return head.localToWorld(V(0.571, -0.148, 0));
}
let sipPoint = lipAt(5.6),
  release = drops.map((o, i) => {
    let t = 7.33 + i * 0.086,
      pos = lipAt(t);
    return { t, pos, fall: sqrt((2 * max(0, pos.y)) / 9.81) };
  });
function render(t) {
  let mom = cow(t),
    little = calf(t),
    drinking = pulse(t, 2.6, 4.97, 7.39, 9.3),
    target = V(0.63 * mom.x + 0.37 * little.x + 0.52, 2.4 - 0.65 * drinking, 0.62 * mom.z + 0.38 * little.z),
    dist = (11.48 - 1.05 * drinking) * max(1, 1.34 / camera.aspect) * zoom,
    angle = tilt + 0.082 * drinking;
  treeCutoff.value = max(2, dist - 5);
  camera.position
    .copy(target)
    .addScaledVector(V(sin(yaw) * cos(angle), sin(angle), cos(yaw) * cos(angle)), dist);
  camera.lookAt(target);
  for (let i = 0; i < 4; i++) impacts[i].set(sipPoint.x, sipPoint.z, t - 4.74 - i * 0.7);
  drops.forEach((o, i) => {
    let { t: start, pos, fall } = release[i],
      u = t - start;
    o.visible = u >= 0 && u <= fall;
    o.position.copy(pos);
    o.position.y -= 4.905 * u * u;
    o.position.x += 0.14 * u;
    impacts[i + 4].set(pos.x + 0.14 * fall, pos.z, u - fall);
  });
  waterMat.uniforms.clock.value = (t * 3 * tau) / period;
  water.visible = false;
  mirror.copy(camera);
  mirror.position.y *= -1;
  mirror.up.set(0, -1, 0);
  mirror.lookAt(target.x, -target.y, target.z);
  mirror.updateMatrixWorld();
  vp.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
  renderer.setRenderTarget(mirrorTex);
  renderer.clippingPlanes = [clip];
  renderer.shadowMap.autoUpdate = true;
  renderer.render(scene, mirror);
  renderer.setRenderTarget(null);
  renderer.clippingPlanes = [];
  renderer.shadowMap.autoUpdate = false;
  water.visible = true;
  renderer.render(scene, camera);
}
let origin;
function frame(ms) {
  if (origin === undefined) origin = ms;
  render(((ms - origin) / 1000 + 0.83) % period);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
