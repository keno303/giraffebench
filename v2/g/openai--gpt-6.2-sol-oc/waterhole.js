'use strict';

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#d4b997', .022);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
document.body.appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(38, 1, .08, 112);
const focus = V(-2.03,2.36,.29);
let azimuth=.19, elevation=.189, radius=15.15, drag=null;
function orbit() {
  const r=radius*Math.max(1, .93/camera.aspect);
  camera.position.set(focus.x+r*Math.cos(elevation)*Math.sin(azimuth),focus.y+r*Math.sin(elevation),focus.z+r*Math.cos(elevation)*Math.cos(azimuth));
  camera.lookAt(focus); camera.updateMatrixWorld();
}
const canvas = renderer.domElement;
canvas.addEventListener('pointerdown',e=>{ if(e.button!==0) return; drag=[e.clientX,e.clientY]; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove',e=>{
  if(!drag) return;
  azimuth-=(e.clientX-drag[0])*.0055; elevation=clamp(elevation+(e.clientY-drag[1])*.0055,.05,1.34);
  drag=[e.clientX,e.clientY]; orbit();
});
for (const name of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(name,()=>{drag=null;});
canvas.addEventListener('wheel',e=>{e.preventDefault(); radius=clamp(radius*Math.exp(e.deltaY*.00095),7.3,28); orbit();}, { passive:false });

scene.add(new THREE.HemisphereLight('#f8e6cd','#887056',2.05));
const sun = new THREE.DirectionalLight('#ffddb4',2.42);
sun.position.set(-10,10,-9); sun.target.position.set(-.85,.5,.2);
sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-12,right:12,top:10,bottom:-10,near:.4,far:36});
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias=.037; sun.shadow.bias=-.00023;
scene.add(sun,sun.target);
const fill = new THREE.DirectionalLight('#e1ebff',.45); fill.position.set(1,5,8); scene.add(fill);
sky(scene); terrain(scene); plants(scene); trees(scene);

const reflectedCamera = new THREE.PerspectiveCamera();
const reflection = new THREE.WebGLRenderTarget(768,512,{type:THREE.HalfFloatType, colorSpace:THREE.LinearSRGBColorSpace});
const reflectionMatrix = new THREE.Matrix4();
const contactPool = Array.from({length:19},()=>new THREE.Vector4(0,0,-10,0));
const waterMat = new THREE.ShaderMaterial({
  uniforms:{ mirror:{value:reflection.texture}, mirrorMatrix:{value:reflectionMatrix}, seconds:{value:0},
    eye:{value:camera.position}, center:{value:new THREE.Vector2(pond.x,pond.z)}, size:{value:new THREE.Vector2(pond.rx,pond.rz)}, contacts:{value:contactPool},
  },
  vertexShader:`
    uniform mat4 mirrorMatrix; varying vec4 ref; varying vec3 world;
    void main(){vec4 p=modelMatrix*vec4(position,1.);world=p.xyz;ref=mirrorMatrix*p;gl_Position=projectionMatrix*viewMatrix*p;}
  `,
  fragmentShader:`
    uniform sampler2D mirror; uniform float seconds; uniform vec3 eye; uniform vec2 center,size;
    uniform vec4 contacts[19]; varying vec4 ref; varying vec3 world;
    void main(){
      vec2 p=world.xz, rel=(p-center)/size;
      float angle=atan(rel.y,rel.x);
      float depth=1.+.055*sin(3.*angle+.2)+.035*cos(5.*angle-.4)-length(rel);
      if(depth<-.001) discard;
      float phase=seconds*.3173325913;
      vec2 slope=vec2(.024*sin(dot(p,vec2(6.,2.4))+phase*8.)+.020*sin(dot(p,vec2(2.5,10.))+phase*6.),
        .025*sin(dot(p,vec2(1.8,7.7))-phase*7.)+.018*cos(dot(p,vec2(-12.,5.))+phase*5.));
      slope+=.011*vec2(sin(dot(p,vec2(20.1,13.2))+phase*9.),cos(dot(p,vec2(13.,-24.))+phase*8.));
      float crest=0.; float trough=0.;
      for(int i=0;i<19;i++){
        vec4 hit=contacts[i];
        vec2 d=p-hit.xy; float lengthD=length(d), age=seconds-hit.z;
        float front=lengthD-age*(.61+.31*hit.w);
        float envelope=exp(-abs(front)*12.)*exp(-age*1.35)*hit.w*smoothstep(0.,.055,age);
        slope+=normalize(d+vec2(.00001))*sin(front*45.)*envelope*.21;
        crest+=pow(.5+.5*cos(front*45.),7.)*envelope*.29;
        trough+=pow(.5-.5*cos(front*45.),5.)*envelope*.28;
      }
      vec3 n=normalize(vec3(-slope.x,1.,-slope.y)); vec3 v=normalize(eye-world);
      float fresnel=.12+.73*pow(1.-max(dot(v,n),0.),3.9);
      vec2 projected=ref.xy/ref.w + slope*vec2(.091,.19);
      vec3 reflected=texture2D(mirror,clamp(projected,.002,.998)).rgb;
      vec3 bed=mix(vec3(.244,.160,.089),vec3(.047,.082,.067),smoothstep(.005,.39,depth));
      vec3 col=mix(bed,reflected,fresnel*smoothstep(.004,.11,depth));
      vec3 l=normalize(vec3(-.65,.6,-.64));
      float gleam=pow(max(dot(n,normalize(l+v)),0.),177.);
      col*=1.-clamp(trough,0.,.35);
      col+=vec3(.79,.88,.87)*(gleam*.55+crest);
      col+=vec3(.043,.028,.013)*exp(-abs(depth-.012)*290.);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const water = new THREE.Mesh(new THREE.PlaneGeometry(pond.rx*2.4,pond.rz*2.4),waterMat);
water.rotation.x=-Math.PI/2; water.position.set(pond.x,pond.y,pond.z); scene.add(water);

function reflect() {
  reflectedCamera.copy(camera,false);
  reflectedCamera.position.y=2*pond.y-camera.position.y;
  const look=camera.getWorldDirection(V()); look.y*=-1;
  reflectedCamera.up.set(0,-1,0); reflectedCamera.lookAt(reflectedCamera.position.clone().add(look));
  reflectedCamera.updateMatrixWorld();
  reflectionMatrix.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1);
  reflectionMatrix.multiply(reflectedCamera.projectionMatrix).multiply(reflectedCamera.matrixWorldInverse);
  // Clip the reflected camera against the water plane so submerged terrain cannot occlude the reflection.
  const plane=new THREE.Plane(V(0,1,0),-pond.y).applyMatrix4(reflectedCamera.matrixWorldInverse);
  const clip=new THREE.Vector4(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
  const p=reflectedCamera.projectionMatrix.elements;
  const corner=new THREE.Vector4((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
  clip.multiplyScalar(2/clip.dot(corner)); p[2]=clip.x;p[6]=clip.y;p[10]=clip.z+1-.002;p[14]=clip.w;
  water.visible=false; renderer.shadowMap.autoUpdate=false;
  renderer.setRenderTarget(reflection); renderer.render(scene,reflectedCamera); renderer.setRenderTarget(null);
  renderer.shadowMap.autoUpdate=true; water.visible=true;
}

const mother = giraffe(scene,false), calf = giraffe(scene,true);
const track = new THREE.CatmullRomCurve3([
  V(-2.23,0,-.38), V(-1.52,0,.04), V(-1.48,0,2.24), V(-3.38,0,4.03),
  V(-5.92,0,3.60), V(-7.23,0,1.71), V(-6.75,0,-.13), V(-4.89,0,-.76), V(-3.58,0,-.29),
],true,'centripetal');
track.arcLengthDivisions=1200;
const trackLength=track.getLength(), period=19.8, leaveTime=5.86, runTime=period-leaveTime, ramp=.82;
function course(s, side=0, fore=0) {
  const u=cycle(s,trackLength)/trackLength;
  const p=track.getPointAt(u), v=track.getTangentAt(u);
  p.x+=v.x*fore-v.z*side;p.z+=v.z*fore+v.x*side;p.y=ground(p.x,p.z);
  return {p,yaw:Math.atan2(-v.z,v.x)};
}
// The same velocity profile and footstep lattice wrap at the end of each circuit.
function distanceAt(t) {
  const segment=Math.floor(t/period), u=t-segment*period;
  const e=clamp(u-leaveTime,0,runTime);
  const integral=x=>(x*x*x)/(ramp*ramp)-.5*(x**4)/(ramp**3);
  const covered=e<ramp?integral(e):e>runTime-ramp?runTime-ramp-integral(runTime-e):e-ramp*.5;
  return segment*trackLength + covered*trackLength/(runTime-ramp);
}
function stepBetween(a,b,amount,height) {
  const u=clamp(amount), f=smooth(0,1,u);
  const p=a.p.clone().lerp(b.p,f);
  p.y=ground(p.x,p.z)+height*Math.sin(Math.PI*u)**1.52;
  if(u<=0) p.copy(a.p); if(u>=1) p.copy(b.p);
  return {p,yaw:a.yaw+cycle(b.yaw-a.yaw+Math.PI,TAU)*f-Math.PI*f};
}

const calfGap=3.42, offsets=[0,.5,.13,.63], duty=.265;
const lengthFor=young=>trackLength/Math.round(trackLength/(young?1.01:1.82));
const tripS=-calfGap+(Math.round((-6+calfGap)/lengthFor(true)+.30-.142)-.30+.142)*lengthFor(true);
function footprint(s,leg,young) {
  const stride=lengthFor(young), stop=young?-calfGap:0, index=(leg.front?0:2)+(leg.side>0?1:0);
  const clock=(s-stop)/stride+.30+offsets[index], phase=cycle(clock,1);
  const start=s-phase*stride;
  const halfWidth=young?(leg.front?.198:.209):(leg.front?.318:.352);
  const lateral=(young?.31:0)+leg.side*halfWidth;
  const fore=(leg.front?.71:-.76)*(young?.65:1);
  const old=course(start-(1-duty)*.5*stride+fore,lateral);
  const next=course(start+(duty+(1-duty)*.5)*stride+fore,lateral);
  let lift=young?.155:.205;
  const trips=young&&index===0&&Math.abs(cycle(start-tripS+.142*stride+trackLength*.5,trackLength)-trackLength*.5)<.04;
  if(trips && phase<duty) {
    const u=phase/duty;
    const catchPoint=stepBetween(old,next,.57,0);
    if (u<.61) return stepBetween(old,catchPoint,u/.61,.067);
    if (u<.79) return catchPoint;
    return stepBetween(catchPoint,next,(u-.79)/.21,.054);
  }
  return phase<duty?stepBetween(old,next,phase/duty,lift):next;
}

function pose(animal, t) {
  const {young,root,trunk,legs}=animal;
  const moveTime=t-(young?.46:0), s=distanceAt(moveTime)-(young?calfGap:0);
  const time=cycle(t,period), gait = Math.sin(TAU*s/lengthFor(young));
  const speed=clamp((distanceAt(moveTime+.018)-distanceAt(moveTime-.018))/.036);
  const held=smooth(1.03,2.67,time)*(1-smooth(3.69,4.92,time));
  const drink=young?0:held;
  const aroundTrip=cycle(s-tripS+trackLength*.5,trackLength)-trackLength*.5;
  const stumble=young?smooth(-.052,.157,aroundTrip)*(1-smooth(.19,.59,aroundTrip)):0;
  const recoil=young?smooth(.30,.57,aroundTrip)*(1-smooth(.63,.94,aroundTrip)):0;
  const here=course(s,young?.31:0);
  root.position.copy(here.p); root.rotation.y=here.yaw;
  trunk.position.y=(young?1.56:2.427)+speed*.033*Math.cos(TAU*2*s/lengthFor(young))
    +.012*Math.sin(time/period*TAU*5)-drink*.22-stumble*.247+recoil*.08;
  trunk.rotation.z=speed*.024*gait-drink*.19-stumble*.25+recoil*.072;
  trunk.rotation.x=.026*speed*Math.cos(TAU*s/lengthFor(young))-(young?stumble*.18:0);
  let oralY=0;
  if(!young) {
    const fullPitch=-.19, m=animal.mouth.clone().applyAxisAngle(V(0,0,1),-.86);
    const target=pond.y+.008-m.y;
    const pitch=mix(fullPitch,trunk.rotation.z,smooth(.94,1,drink));
    const bodyY=here.p.y+mix(2.427-.22,trunk.position.y,smooth(.94,1,drink));
    oralY=target-bodyY;
    for(let i=0;i<5;i++) {
      const tipX=.70+Math.sqrt(Math.max(.1,2.62**2-(oralY-.19)**2));
      oralY=(target-bodyY-Math.sin(pitch)*tipX)/Math.cos(pitch);
    }
  }
  neckAndTail(animal,time*TAU/period,drink,oralY,stumble,gait*speed);
  for(const leg of legs) {
    let foot=footprint(s,leg,young);
    if(!young && leg.front && time<leaveTime) {
      const stepStart=leg.side<0?.14:.62, stepEnd=stepStart+.55;
      const backStart=leg.side<0?5.14:4.66, backEnd=backStart+.55;
      if(time>stepStart && time<backEnd) {
        const spread=course(0,leg.side*(leg.side<0?1.37:1.48),leg.side<0?.59:.90);
        if(time<stepEnd) foot=stepBetween(foot,spread,(time-stepStart)/(stepEnd-stepStart),.164);
        else if(time<backStart) foot=spread;
        else foot=stepBetween(spread,foot,(time-backStart)/(backEnd-backStart),.164);
      }
    }
    bendLeg(animal,leg,foot.p,foot.yaw);
  }
  root.updateMatrixWorld(true);
  return animal.head.localToWorld(animal.mouth.clone());
}

const dropMat=new THREE.MeshPhysicalMaterial({color:'#85b3bb', roughness:.12, metalness:.10, transparent:true,opacity:.96, clearcoat:1});
const drops=Array.from({length:12},()=>{
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(1,8,7),dropMat); scene.add(mesh); return mesh;
});
const splashTimes=[2.56,2.79,3.02,3.25,3.49,3.70];
const sipPositions=splashTimes.map(t=>pose(mother,t));
const dripping=drops.map((mesh,i)=>{
  const start=3.79+i*.078, point=pose(mother,start);
  const velocity=V(.05+.06*Math.sin(i*2.3),.013,.12*Math.sin(i*4.3));
  const life=Math.sqrt(Math.max(.001,point.y-pond.y)*2/9.81), landing=point.clone().addScaledVector(velocity,life);
  return {mesh,start,point,velocity,life,landing};
});

const dustOrigin=footprint(tripS+(.61*duty-.142)*lengthFor(true),calf.legs[0],true).p;
const dustCanvas=document.createElement('canvas'); dustCanvas.width=dustCanvas.height=64;
const dustContext=dustCanvas.getContext('2d');
const dustGradient=dustContext.createRadialGradient(32,32,2,32,32,31);
dustGradient.addColorStop(0,'rgba(255,232,186,.55)'); dustGradient.addColorStop(.46,'rgba(255,229,182,.21)');
dustGradient.addColorStop(1,'rgba(255,229,182,0)');
dustContext.fillStyle=dustGradient; dustContext.fillRect(0,0,64,64);
const dustMap=new THREE.CanvasTexture(dustCanvas); dustMap.colorSpace=THREE.SRGBColorSpace;
const dustPuffs=Array.from({length:6},()=>{
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:dustMap,depthWrite:false}));
  scene.add(sprite); return sprite;
});

function resize() {
  const w=innerWidth,h=innerHeight;
  renderer.setSize(w,h); camera.aspect=w/h; camera.updateProjectionMatrix(); orbit();
  const rw=Math.round(Math.min(1000,Math.max(420,w*.63)));
  reflection.setSize(rw,Math.round(rw/Math.max(camera.aspect,.65)));
}
addEventListener('resize',resize); resize();
const epoch=performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const time=cycle((now-epoch)*.001-3.6,period);
  pose(mother,time); pose(calf,time);
  waterMat.uniforms.seconds.value=time;
  sipPositions.forEach((p,i)=>contactPool[i].set(p.x,p.z,splashTimes[i],time>=splashTimes[i]?.94:0));
  dripping.forEach(({mesh,start,point,velocity,life,landing},i)=>{
    const age=time-start; mesh.visible=age>=0&&age<life;
    if(mesh.visible) {
      mesh.position.copy(point).addScaledVector(velocity,age); mesh.position.y-=4.905*age*age;
      const k=.018+.009*(.5+.5*Math.sin(i*3)); mesh.scale.set(k,k*(1.04+age*1.67),k);
    }
    contactPool[i+6].set(landing.x,landing.z,start+life,time>=start+life?.48:0);
  });
  const calfDistance=distanceAt(time-.46)-calfGap;
  const tripAge=cycle(calfDistance-tripS+trackLength*.5,trackLength)-trackLength*.5-.025;
  dustPuffs.forEach((sprite,i)=>{
    const age=tripAge-i*.022;
    sprite.visible=age>0 && age<.63;
    if(!sprite.visible) return;
    const angle=i*2.35, r=.028+i*.024+age*.29, size=.09+age*.24;
    sprite.position.copy(dustOrigin).add(V(Math.cos(angle)*r,.039+age*.17,Math.sin(angle)*r));
    sprite.scale.set(size,size*.67,1);
    sprite.material.opacity=smooth(0,.13,age)*(1-smooth(.18,.63,age))*.66;
  });
  reflect(); renderer.render(scene,camera);
}
requestAnimationFrame(frame);
