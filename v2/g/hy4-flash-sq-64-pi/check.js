
'use strict';
(function(){
const T = window.THREE;
const LOOP = 20;
const WATER_LEVEL = -0.18;
const WATER_RADIUS = 5.8;
const UP = new T.Vector3(0,1,0);

function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
function smoothstep(a,b,x){ const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); }
function lerp(a,b,u){ return a+(b-a)*u; }
function wrapAngle(a){ let x=(a+Math.PI)% (Math.PI*2); if(x<0)x+=Math.PI*2; return x-Math.PI; }

const renderer = new T.WebGLRenderer({ antialias:true, powerPreference:'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.setSize(window.innerWidth,window.innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.toneMapping=T.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.06;
renderer.outputColorSpace=T.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new T.Scene();
scene.fog = new T.Fog(0xd9c9a8, 48, 120);

const camera = new T.PerspectiveCamera(46, window.innerWidth/window.innerHeight, 0.1, 600);
const orbit = { theta:0.65, phi:1.12, radius:21, target:new T.Vector3(0,1.8,0),
               dragging:false, lastX:0, lastY:0 };
function updateCamera(){
 const r=orbit.radius, p=orbit.phi, th=orbit.theta;
 camera.position.set(orbit.target.x + r*Math.sin(p)*Math.cos(th),
                     orbit.target.y + r*Math.cos(p),
                     orbit.target.z + r*Math.sin(p)*Math.sin(th));
 camera.lookAt(orbit.target);
}
updateCamera();

const el=renderer.domElement;
el.addEventListener('pointerdown',e=>{ orbit.dragging=true; orbit.lastX=e.clientX; orbit.lastY=e.clientY; el.setPointerCapture(e.pointerId); });
el.addEventListener('pointermove',e=>{ if(!orbit.dragging)return; orbit.theta -= (e.clientX-orbit.lastX)*0.006; orbit.phi = clamp(orbit.phi+(e.clientY-orbit.lastY)*0.005,0.20,1.46); orbit.lastX=e.clientX; orbit.lastY=e.clientY; updateCamera(); });
el.addEventListener('pointerup',e=>{ orbit.dragging=false; try{el.releasePointerCapture(e.pointerId);}catch(err){} });
el.addEventListener('wheel',e=>{ e.preventDefault(); orbit.radius=clamp(orbit.radius+e.deltaY*0.02,9,55); updateCamera(); },{passive:false});
window.addEventListener('resize',()=>{ camera.aspect=window.innerWidth/window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth,window.innerHeight); });

const skyMat = new T.ShaderMaterial({
 uniforms:{},
 side:T.BackSide, depthWrite:false,
 vertexShader:'varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
 fragmentShader:'varying vec3 vDir; void main(){ float h=clamp(normalize(vDir).y*0.5+0.5,0.0,1.0); vec3 low=vec3(0.83,0.72,0.55); vec3 mid=vec3(0.46,0.67,0.80); vec3 high=vec3(0.20,0.45,0.70); vec3 c=mix(low,mid,smoothstep(0.42,0.62,h)); c=mix(c,high,smoothstep(0.62,0.95,h)); gl_FragColor=vec4(c,1.0); }'
});
const sky = new T.Mesh(new T.SphereGeometry(300,32,20),skyMat);
scene.add(sky);

const hemi = new T.HemisphereLight(0xcfe4ff,0x6b5532,1.25); scene.add(hemi);
const sun = new T.DirectionalLight(0xfff0d2,2.0);
sun.position.set(-16,26,12);
sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left=-38; sun.shadow.camera.right=38; sun.shadow.camera.top=38; sun.shadow.camera.bottom=-38;
sun.shadow.camera.near=1; sun.shadow.camera.far=90;
sun.shadow.bias=-0.0005;
scene.add(sun);

function terrainH(x,z){
 const r=Math.hypot(x,z);
 const wave=0.20*Math.sin(x*0.23)*Math.cos(z*0.27)+0.09*Math.sin(x*0.77+z*0.31)+0.05*Math.cos(z*0.91-x*0.42);
 const bowl=-0.82*(1-smoothstep(4.6,8.8,r));
 return wave+bowl-0.02;
}

const groundGeo = new T.PlaneGeometry(120,120,120,120);
groundGeo.rotateX(-Math.PI/2);
{
 const pos=groundGeo.attributes.position; const col=[];
 const dry=new T.Color(0x9b8f58); const grass=new T.Color(0x567d3c); const mud=new T.Color(0x775c37);
 const c=new T.Color();
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i), z=pos.getZ(i);
  const y=terrainH(x,z); pos.setY(i,y);
  const r=Math.hypot(x,z);
  const shade=0.65+0.35*(0.5+0.5*Math.sin(x*0.7)*Math.cos(z*0.6));
  c.copy(grass).lerp(dry,clamp((Math.sin(x*0.31+z*0.23)+1)*0.32,0,0.75));
  c.lerp(mud, 1-smoothstep(5.6,9.0,r));
  c.multiplyScalar(shade);
  col.push(c.r,c.g,c.b);
 }
 groundGeo.setAttribute('color',new T.Float32BufferAttribute(col,3));
 groundGeo.computeVertexNormals();
}
const ground=new T.Mesh(groundGeo,new T.MeshStandardMaterial({vertexColors:true,roughness:0.96,metalness:0}));
ground.receiveShadow=true; scene.add(ground);

const rippleData=[];
const MAX_RIPPLES=10;
const rippleUniform = [];
for(let i=0;i<MAX_RIPPLES;i++) rippleUniform.push(new T.Vector4(0,0,-100,0));
const waterUniforms={ uTime:{value:0}, uRipples:{value:rippleUniform}, uRippleCount:{value:0},
                      uCenter:{value:new T.Vector2(0,0)}, uRadius:{value:WATER_RADIUS} };
const waterMat=new T.ShaderMaterial({
 uniforms:waterUniforms, transparent:true, side:T.DoubleSide, depthWrite:true,
 vertexShader:[
 'uniform float uTime;','uniform vec4 uRipples['+MAX_RIPPLES+'];','uniform int uRippleCount;',
 'varying vec3 vWorld;','varying float vWave;',
 'void main(){','vec3 p=position;',
 'float w=0.022*sin(p.x*1.05+uTime*1.2)*cos(p.z*0.87-uTime*0.9);',
 'float rip=0.0;',
 'for(int i=0;i<'+MAX_RIPPLES+';i++){',
 ' if(i>=uRippleCount) break;',
 ' vec4 r=uRipples[i]; float age=uTime-r.z;',
 ' if(age>0.0 && age<2.6){ float d=distance(p.xz,r.xy); float ring=d-age*1.45;',
 ' float env=exp(-age*1.05)*exp(-abs(ring)*2.6); rip+=env*r.w*sin(ring*17.0); } }',
 'p.y+=w+rip*0.075; vWave=w+rip*0.075;',
 'vec4 wp=modelMatrix*vec4(p,1.0); vWorld=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp;','}'
 ].join('\n'),
 fragmentShader:[
 'uniform float uTime;','uniform vec2 uCenter;','uniform float uRadius;',
 'varying vec3 vWorld;','varying float vWave;',
 'void main(){',
 ' float d=distance(vWorld.xz,uCenter);',
 ' if(d>uRadius) discard;',
 ' vec3 deep=vec3(0.055,0.245,0.27); vec3 shallow=vec3(0.18,0.44,0.42);',
 ' vec3 col=mix(deep,shallow,clamp(0.45+vWave*5.0,0.0,1.0));',
 ' float c=0.045*sin(vWorld.x*2.4+uTime*0.9)*sin(vWorld.z*2.0-uTime*0.7);',
 ' col+=vec3(c*0.7,c,c*0.9);',
 ' float edge=smoothstep(uRadius-0.55,uRadius,d);',
 ' col=mix(col,vec3(0.38,0.33,0.25),edge*0.42);',
 ' gl_FragColor=vec4(col,0.94);','}'
 ].join('\n')
});
const waterGeo=new T.PlaneGeometry(13,13,80,80); waterGeo.rotateX(-Math.PI/2);
const water=new T.Mesh(waterGeo,waterMat); water.position.set(0,WATER_LEVEL,0); water.receiveShadow=true; scene.add(water);

function addRipple(x,z,amp){
 rippleData.push({x:x,z:z,t:currentTime,amp:amp});
 if(rippleData.length>MAX_RIPPLES) rippleData.shift();
}

function createCoatTexture(kind){
 const c=document.createElement('canvas'); c.width=512; c.height=512;
 const ctx=c.getContext('2d');
 ctx.fillStyle = kind==='calf' ? '#e9cda0' : '#e8c37e';
 ctx.fillRect(0,0,512,512);
 const count = kind==='calf' ? 105 : 66;
 const base = kind==='calf' ? '#9a6231' : '#7a3d19';
 for(let i=0;i<count;i++){
  const cx=Math.random()*512, cy=Math.random()*512;
  const rx=(kind==='calf'?13:27)*(0.55+Math.random()*0.9);
  const ry=(kind==='calf'?11:23)*(0.55+Math.random()*0.9);
  ctx.fillStyle = Math.random()<0.18 ? '#5b2c15' : base;
  ctx.beginPath();
  const n=9;
  for(let k=0;k<=n;k++){
   const a=k/n*Math.PI*2;
   const wob=0.78+0.38*Math.sin(a*3+i*1.7)+0.12*Math.sin(a*5+i);
   const px=cx+Math.cos(a)*rx*wob, py=cy+Math.sin(a)*ry*wob;
   if(k===0)ctx.moveTo(px,py); else ctx.lineTo(px,py);
  }
  ctx.closePath(); ctx.fill();
 }
 const tex=new T.CanvasTexture(c);
 tex.colorSpace=T.SRGBColorSpace; tex.wrapS=T.RepeatWrapping; tex.wrapT=T.RepeatWrapping;
 tex.anisotropy=4;
 return tex;
}

const coatMother=createCoatTexture('adult');
const coatCalf=createCoatTexture('calf');
const matHideA=new T.MeshStandardMaterial({map:coatMother,roughness:0.86,metalness:0.0});
const matHideB=new T.MeshStandardMaterial({map:coatCalf,roughness:0.88,metalness:0.0});
const matLegA=new T.MeshStandardMaterial({color:0xd8b878,roughness:0.9});
const matLegB=new T.MeshStandardMaterial({color:0xe2c698,roughness:0.9});
const matHoof=new T.MeshStandardMaterial({color:0x3d2b1d,roughness:0.8});
const matDark=new T.MeshStandardMaterial({color:0x20160f,roughness:0.6});

function ellipsoid(mesh){ mesh.geometry=new T.SphereGeometry(1,28,20); return mesh; }
const sphereGeo=new T.SphereGeometry(1,20,14);
const upperCylA=new T.CylinderGeometry(0.115,0.145,1,16);
const upperCylB=new T.CylinderGeometry(0.075,0.095,1,16);
const lowerCylA=new T.CylinderGeometry(0.075,0.095,1,16);
const lowerCylB=new T.CylinderGeometry(0.05,0.065,1,16);
const hoofGeoA=new T.CylinderGeometry(0.19,0.22,1,12);
const hoofGeoB=new T.CylinderGeometry(0.12,0.14,1,12);

function makeAnimal(kind){
 const p = kind==='mother' ? {
   kind:'mother', bodyHalfLen:1.70, bodyRY:0.60, bodyRZ:0.57,
   torsoH:2.55, hipX:1.05, hipY:-0.17, hipZ:0.40,
   neckBaseX:1.05, neckBaseY:0.52, neckLen:2.52, neckSeg:4, neckR0:0.205, neckR1:0.135,
   headLen:0.86, headR:0.235, ossH:0.34, stride:1.55, liftH:0.28, ankleH:0.19, hoofH:0.19,
   lateral:0.45, coat:matHideA, legMat:matLegA, hoofGeo:hoofGeoA, upperGeo:upperCylA, lowerGeo:lowerCylA
 } : {
   kind:'calf', bodyHalfLen:1.02, bodyRY:0.38, bodyRZ:0.36,
   torsoH:1.42, hipX:0.63, hipY:-0.10, hipZ:0.26,
   neckBaseX:0.66, neckBaseY:0.35, neckLen:1.18, neckSeg:4, neckR0:0.125, neckR1:0.085,
   headLen:0.58, headR:0.155, ossH:0.16, stride:1.28, liftH:0.22, ankleH:0.12, hoofH:0.12,
   lateral:-0.48, coat:matHideB, legMat:matLegB, hoofGeo:hoofGeoB, upperGeo:upperCylB, lowerGeo:lowerCylB
 };
 const body=new T.Group(); scene.add(body);
 const torso=new T.Mesh(new T.SphereGeometry(1,32,22),p.coat);
 torso.scale.set(p.bodyHalfLen,p.bodyRY,p.bodyRZ); torso.castShadow=true; body.add(torso);
 const shoulder=new T.Mesh(sphereGeo,p.coat); shoulder.scale.set(p.bodyHalfLen*0.30,p.bodyRY*0.95,p.bodyRZ*0.98);
 shoulder.position.set(p.bodyHalfLen*0.78,0.05,0); shoulder.castShadow=true; body.add(shoulder);
 const rump=new T.Mesh(sphereGeo,p.coat); rump.scale.set(p.bodyHalfLen*0.32,p.bodyRY*0.96,p.bodyRZ*0.98);
 rump.position.set(-p.bodyHalfLen*0.80,0.02,0); rump.castShadow=true; body.add(rump);

 const neckPivot=new T.Group(); neckPivot.position.set(p.neckBaseX,p.neckBaseY,0); body.add(neckPivot);
 const segLen=p.neckLen/p.neckSeg;
 for(let i=0;i<p.neckSeg;i++){
  const rb=lerp(p.neckR0,p.neckR1,i/p.neckSeg);
  const rt=lerp(p.neckR0,p.neckR1,(i+1)/p.neckSeg);
  const seg=new T.Mesh(new T.CylinderGeometry(rt*1.05,rb*1.05,segLen*1.02,16),p.coat);
  seg.position.set(0,(i+0.5)*segLen,0); seg.castShadow=true; neckPivot.add(seg);
  if(i>0){ const joint=new T.Mesh(sphereGeo,p.coat); joint.scale.setScalar(rt*1.12); joint.position.set(0,i*segLen,0); neckPivot.add(joint); }
 }
 const headGroup=new T.Group(); headGroup.position.set(0,p.neckLen,0); headGroup.rotation.z=Math.PI/2; neckPivot.add(headGroup);
 const skull=new T.Mesh(sphereGeo,p.coat); skull.scale.set(p.headLen*0.5,p.headR,p.headR*0.9); skull.castShadow=true; headGroup.add(skull);
 const muzzle=new T.Mesh(sphereGeo,p.legMat); muzzle.scale.set(p.headLen*0.21,p.headR*0.72,p.headR*0.72); muzzle.position.set(p.headLen*0.44,-p.headR*0.10,0); headGroup.add(muzzle);
 const mouthTarget=new T.Object3D(); mouthTarget.position.set(p.headLen*0.52,-p.headR*0.12,0); headGroup.add(mouthTarget);
 for(const side of [-1,1]){
  const oss=new T.Mesh(new T.CylinderGeometry(p.headR*0.16,p.headR*0.20,p.ossH,10),p.coat);
  oss.position.set(-p.headLen*0.16,p.headR*0.85,side*p.headR*0.47); oss.castShadow=true; headGroup.add(oss);
  const tip=new T.Mesh(sphereGeo,matDark); tip.scale.setScalar(p.headR*0.19); tip.position.set(-p.headLen*0.16,p.headR*0.85+p.ossH*0.52,side*p.headR*0.47); headGroup.add(tip);
  const ear=new T.Mesh(sphereGeo,p.coat); ear.scale.set(p.headLen*0.20,p.headR*0.3,p.headR*0.10);
  ear.position.set(-p.headLen*0.34,p.headR*0.55,side*p.headR*1.05); ear.rotation.z=side*0.3; headGroup.add(ear);
  const eye=new T.Mesh(sphereGeo,matDark); eye.scale.setScalar(p.headR*0.18); eye.position.set(-p.headLen*0.10,p.headR*0.55,side*p.headR*0.78); headGroup.add(eye);
 }
 const tailPivot=new T.Group(); tailPivot.position.set(-p.bodyHalfLen*0.98,p.bodyRY*0.6,0); body.add(tailPivot);
 const tail=new T.Mesh(new T.CylinderGeometry(p.bodyRY*0.08,p.bodyRY*0.12,p.bodyHalfLen*0.75,10),p.legMat);
 tail.position.set(-p.bodyHalfLen*0.36,-p.bodyHalfLen*0.35,0); tail.rotation.z=-0.5; tail.castShadow=true; tailPivot.add(tail);
 const tuft=new T.Mesh(sphereGeo,matDark); tuft.scale.set(p.bodyRY*0.2,p.bodyRY*0.26,p.bodyRY*0.2);
 tuft.position.set(-p.bodyHalfLen*0.70,-p.bodyHalfLen*0.65,0); tailPivot.add(tuft);

 const feet=[];
 const configs=[
  {name:'FL',front:true,side:1,phase:0.00,bend:1},
  {name:'HR',front:false,side:-1,phase:0.25,bend:-1},
  {name:'FR',front:true,side:-1,phase:0.50,bend:1},
  {name:'HL',front:false,side:1,phase:0.75,bend:-1}
 ];
 for(const c of configs){
  const upper=new T.Mesh(p.upperGeo,p.legMat); upper.castShadow=true; scene.add(upper);
  const knee=new T.Mesh(sphereGeo,p.coat); knee.scale.setScalar(p.ankleH*0.95); knee.castShadow=true; scene.add(knee);
  const lower=new T.Mesh(p.lowerGeo,p.legMat); lower.castShadow=true; scene.add(lower);
  const hoof=new T.Mesh(p.hoofGeo,matHoof); hoof.scale.y=p.hoofH; hoof.castShadow=true; scene.add(hoof);
  feet.push({cfg:c,upper,knee,lower,hoof});
 }
 return {p,body,neckPivot,headGroup,mouthTarget,tailPivot,feet,heading:0};
}

const mother=makeAnimal('mother');
const calf=makeAnimal('calf');

const routePoints=[
 [-10,0.6,6.0],[-6.2,0.6,7.0],[-2.2,0.6,7.35],[2.0,0.6,7.2],[6.6,0.6,5.2],
 [9.8,0.6,0.2],[6.8,0.6,-6.0],[2.0,0.6,-7.3],[-4.2,0.6,-7.2],[-9.6,0.6,-4.8],[-12.5,0.6,0.2]
].map(a=>new T.Vector3(a[0],a[1],a[2]));
const route=new T.CatmullRomCurve3(routePoints,true,'catmullrom',0.42);
const ROUTE_LEN=route.getLength();
let drinkU=0.30, best=1e9;
for(let i=0;i<=600;i++){ const u=i/600; const pt=route.getPointAt(u); const d=Math.hypot(pt.x-0,pt.z-7.2); if(d<best){best=d;drinkU=u;} }
const DRINK_S=drinkU*ROUTE_LEN;
const T_PAUSE=3.5, T_WALK=LOOP-T_PAUSE;
const T1=T_WALK*drinkU, T2=T_WALK*(1-drinkU);
const GAP=4.2;
const DUTY=0.62;
const STUMBLE_T=T1+T_PAUSE+2.6;
const ease=u=>u-0.25*Math.sin(u*Math.PI*2)/(Math.PI*2);

function motherS(t){
 t=clamp(t,0,LOOP);
 if(t<T1) return DRINK_S*ease(t/T1);
 if(t<T1+T_PAUSE) return DRINK_S;
 return DRINK_S+(ROUTE_LEN-DRINK_S)*ease((t-T1-T_PAUSE)/T2);
}
function calfS(t){ let s=motherS(t)-GAP; return ((s%ROUTE_LEN)+ROUTE_LEN)%ROUTE_LEN; }
function routePoint(s){ return route.getPointAt(((s%ROUTE_LEN)+ROUTE_LEN)%ROUTE_LEN/ROUTE_LEN); }
function routeHeading(s){ const tan=route.getTangentAt(((s%ROUTE_LEN)+ROUTE_LEN)%ROUTE_LEN/ROUTE_LEN); return Math.atan2(-tan.z,tan.x); }
function drinkAmount(t){
 if(t<T1-0.8) return 0;
 if(t<T1+0.25) return smoothstep(T1-0.8,T1+0.25,t);
 if(t<T1+2.25) return 1;
 if(t<T1+T_PAUSE) return 1-smoothstep(T1+2.25,T1+T_PAUSE,t);
 return 0;
}
function drinkAmountAtS(s){ const d=Math.abs(((s%ROUTE_LEN)+ROUTE_LEN)%ROUTE_LEN-DRINK_S); return 1-smoothstep(0.5,2.5,d); }
function stumbleAmount(t){
 const d=t-STUMBLE_T;
 if(d<0 || d>1.25) return 0;
 return Math.sin(Math.PI*d/1.25)*(0.65+0.35*Math.sin(d*13));
}
let currentTime=0, nextRipple=0, nextDrip=0, lastTime=0;
const droplets=[];
const dripGeo=new T.SphereGeometry(1,8,6);
const dripMat=new T.MeshStandardMaterial({color:0x9fd8d0,roughness:0.25,metalness:0.05,transparent:true,opacity:0.8});
for(let i=0;i<36;i++){ const m=new T.Mesh(dripGeo,dripMat); m.visible=false; scene.add(m); droplets.push({mesh:m,v:new T.Vector3(),active:false}); }

function spawnDrip(pos){
 let d=droplets.find(x=>!x.active); if(!d) return;
 d.active=true; d.mesh.visible=true;
 d.mesh.position.copy(pos);
 d.mesh.scale.setScalar(0.032+Math.random()*0.02);
 d.v.set((Math.random()-0.5)*0.5,-0.2-Math.random()*0.3,(Math.random()-0.5)*0.5);
}
function updateDroplets(dt){
 for(const d of droplets){
  if(!d.active) continue;
  d.v.y-=9.8*dt;
  d.mesh.position.addScaledVector(d.v,dt);
  const p=d.mesh.position;
  if(p.y<=WATER_LEVEL+0.01){
   if(Math.hypot(p.x,p.z)<WATER_RADIUS) addRipple(p.x,p.z,0.6);
   d.active=false; d.mesh.visible=false;
  } else if(p.y<=terrainH(p.x,p.z)+0.01){ d.active=false; d.mesh.visible=false; }
 }
}

function contactPoint(a,s,cfg){
 const sC=((s%ROUTE_LEN)+ROUTE_LEN)%ROUTE_LEN;
 const pt=route.getPointAt(sC/ROUTE_LEN);
 const tan=route.getTangentAt(sC/ROUTE_LEN);
 const h=Math.atan2(-tan.z,tan.x);
 const fwd=new T.Vector3(Math.cos(h),0,Math.sin(h));
 const lat=new T.Vector3(-Math.sin(h),0,Math.cos(h));
 const splay=a.p.kind==='mother' ? 1+0.55*drinkAmountAtS(sC) : 1;
 const fx=a.p.bodyHalfLen*0.20 + cfg.front*0.05;
 const fz=a.p.lateral + cfg.side*a.p.bodyRZ*1.02*splay;
 const w=pt.clone().addScaledVector(fwd,fx).addScaledVector(lat,fz);
 w.y=terrainH(w.x,w.z)+a.p.ankleH;
 return w;
}
function align(mesh,a,b){
 const d=b.clone().sub(a); const len=d.length();
 mesh.position.copy(a).add(b).multiplyScalar(0.5);
 mesh.quaternion.setFromUnitVectors(UP,d.normalize());
 mesh.scale.y=len;
}
function solveKnee(H,F,L1,L2,bend,heading){
 const raw=F.clone().sub(H);
 let dist=clamp(raw.length(),Math.abs(L1-L2)+0.01,L1+L2-0.01);
 const dir=raw.clone().normalize();
 const aa=(L1*L1-L2*L2+dist*dist)/(2*dist);
 const hh=Math.sqrt(Math.max(0.0001,L1*L1-aa*aa));
 const fwd=new T.Vector3(Math.cos(heading),0,Math.sin(heading));
 const perp=fwd.clone().addScaledVector(dir,-fwd.dot(dir)).normalize();
 return H.clone().addScaledVector(dir,aa).addScaledVector(perp,hh*bend);
}

function updateAnimal(a,s,dip,tilt,stumble){
 const pt=routePoint(s);
 const tan=route.getTangentAt(((s%ROUTE_LEN)+ROUTE_LEN)%ROUTE_LEN/ROUTE_LEN);
 let heading=Math.atan2(-tan.z,tan.x);
 if(a.p.kind==='mother'){
  const d=drinkAmount(currentTime);
  const toCenter=new T.Vector3(-pt.x,0,-pt.z).normalize();
  const dh=Math.atan2(-toCenter.z,toCenter.x);
  heading=wrapAngle(lerp(heading,wrapAngle(dh),d));
 }
 const lat=new T.Vector3(-Math.sin(heading),0,Math.cos(heading));
 const bx=pt.x+lat.x*a.p.lateral, bz=pt.z+lat.z*a.p.lateral;
 const baseY=terrainH(bx,bz)+a.p.torsoH-dip;
 a.body.position.set(bx,baseY,bz);
 a.body.rotation.y=heading; a.body.rotation.z=tilt;
 a.body.updateMatrixWorld(true);
 let neckAngle=-0.25;
 if(a.p.kind==='mother'){
  const d=drinkAmount(currentTime);
  const nb=new T.Vector3(); a.neckPivot.getWorldPosition(nb);
  const span=a.p.neckLen+a.p.headLen*0.52;
  const cosT=clamp((WATER_LEVEL+0.055-nb.y)/span,-0.98,-0.12);
  const target=-Math.acos(cosT);
  neckAngle=lerp(-0.25,target,d);
 }
 a.neckPivot.rotation.z=neckAngle;
 a.tailPivot.rotation.z=Math.sin(currentTime*3.2+(a.p.kind==='calf'?1.1:0))*0.16;
 a.body.updateMatrixWorld(true);
 const muzzle=new T.Vector3(); a.mouthTarget.getWorldPosition(muzzle);

 for(const foot of a.feet){
  const cfg=foot.cfg, stride=a.p.stride;
  const cyc=(s-cfg.phase*stride)/stride;
  const n=Math.floor(cyc); const f=cyc-n;
  const sPrev=cfg.phase*stride+n*stride;
  const sNext=sPrev+stride;
  const prev=contactPoint(a,sPrev,cfg);
  const next=contactPoint(a,sNext,cfg);
  let target, lift=0;
  if(f<=DUTY){ target=prev; }
  else { const alpha=(f-DUTY)/(1-DUTY); target=prev.clone().lerp(next,alpha); lift=Math.sin(Math.PI*alpha)*a.p.liftH; }
  if(stumble>0 && cfg.name==='FL'){
   target=target.clone().addScaledVector(new T.Vector3(Math.cos(heading),0,Math.sin(heading)),stumble*0.16);
   lift+=stumble*0.30;
  }
  target.y+=lift;
  const hipLocal=new T.Vector3(a.p.hipX*(cfg.front?1:-1),a.p.hipY,cfg.side*a.p.hipZ);
  const H=a.body.localToWorld(hipLocal);
  const knee=solveKnee(H,target,a.p.ankleH*0+ (a.p.kind==='mother'?1.36:0.70),(a.p.kind==='mother'?1.34:0.70),cfg.bend,heading);
  align(foot.upper,H,knee);
  align(foot.lower,knee,target);
  foot.knee.position.copy(knee);
  foot.hoof.position.set(target.x,target.y-a.p.hoofH*0.5+lift*0.0,target.z);
 }
 return muzzle;
}

// scenery: rocks, grass, trees
function nearRoute(x,z){
 for(let i=0;i<12;i++){ const p=route.getPointAt(i/12); if(Math.hypot(x-p.x,z-p.z)<4.2) return true; }
 return false;
}
const rockMat=new T.MeshStandardMaterial({color:0x8d8775,roughness:1});
const rockGeo=new T.DodecahedronGeometry(1,0);
for(let i=0;i<45;i++){
 const x=(Math.random()-0.5)*60, z=(Math.random()-0.5)*60;
 const r=Math.hypot(x,z);
 if(r<7.5 || nearRoute(x,z)) continue;
 const m=new T.Mesh(rockGeo,rockMat);
 const sc=0.14+Math.random()*0.42;
 m.scale.set(sc,sc*0.65,sc*0.85);
 m.position.set(x,terrainH(x,z)+sc*0.3,z);
 m.rotation.set(Math.random()*0.6,Math.random()*3,Math.random()*0.6);
 m.castShadow=true; m.receiveShadow=true; scene.add(m);
}
const bladeGeo=new T.ConeGeometry(0.06,0.46,4);
const grass=new T.InstancedMesh(bladeGeo,new T.MeshStandardMaterial({color:0xffffff,roughness:1}),1400);
const dummy=new T.Object3D(); const gc=new T.Color();
for(let i=0;i<1400;i++){
 const x=(Math.random()-0.5)*72, z=(Math.random()-0.5)*72;
 const r=Math.hypot(x,z);
 const y=terrainH(x,z)+0.16;
 dummy.position.set(x,y,z);
 dummy.rotation.set(0,Math.random()*Math.PI*2,(Math.random()-0.5)*0.35);
 dummy.scale.set(0.6+Math.random()*0.8,0.55+Math.random()*0.9,0.6+Math.random()*0.8);
 dummy.updateMatrix(); grass.setMatrixAt(i,dummy.matrix);
 gc.setHSL(0.24+Math.random()*0.06,0.42+Math.random()*0.2,0.24+Math.random()*0.14);
 grass.setColorAt(i,gc);
}
grass.instanceMatrix.needsUpdate=true; scene.add(grass);

const trunkMat=new T.MeshStandardMaterial({color:0x5b4128,roughness:0.95});
const leafMat=new T.MeshStandardMaterial({color:0x4f7a3a,roughness:0.9});
const canopyGeo=new T.SphereGeometry(1,12,9);
for(let i=0;i<9;i++){
 const x=(Math.random()-0.5)*66, z=(Math.random()-0.5)*66;
 if(Math.hypot(x,z)<12 || nearRoute(x,z)) continue;
 const g=new T.Group();
 const h=2.6+Math.random()*1.9;
 const trunk=new T.Mesh(new T.CylinderGeometry(0.13,0.24,h,8),trunkMat);
 trunk.position.y=h/2; trunk.castShadow=true; g.add(trunk);
 for(let k=0;k<4;k++){
  const c=new T.Mesh(canopyGeo,leafMat);
  const a=k/4*Math.PI*2;
  c.position.set(Math.cos(a)*1.15,h+Math.sin(a)*0.3,Math.sin(a)*1.15);
  c.scale.set(1.35+Math.random()*0.5,0.36+Math.random()*0.18,1.3+Math.random()*0.5);
  c.castShadow=true; g.add(c);
 }
 g.position.set(x,terrainH(x,z),z); scene.add(g);
}

function tick(){
 const now=performance.now();
 let t=((now-start)/1000)%LOOP;
 if(t<lastTime){ nextRipple=0; nextDrip=0; }
 lastTime=t; currentTime=t;
 const dt=Math.min(0.04,Math.max(0.001,t-lastDtTime)); lastDtTime=t;
 const da=drinkAmount(t);
 const dipM=0.90*da;
 const st=stumbleAmount(t);
 const dipC=0.24*st;
 const muzzleM=updateAnimal(mother,motherS(t),dipM,0,0);
 const muzzleC=updateAnimal(calf,calfS(t),dipC,st*0.15*Math.sin(st*9),st);
 if(da>0.85 && t>=nextRipple && t<=T1+2.25){
   const r=Math.hypot(muzzleM.x,muzzleM.z);
   if(r<WATER_RADIUS-0.2) addRipple(muzzleM.x,muzzleM.z,0.85);
   nextRipple=t+0.48;
 }
 if(t>T1+2.25 && t<T1+T_PAUSE-0.15 && t>=nextDrip){
   spawnDrip(muzzleM.clone());
   nextDrip=t+0.17;
 }
 updateDroplets(dt);
 rippleData.slice();
 while(rippleData.length && currentTime-rippleData[0].t>2.65) rippleData.shift();
 for(let i=0;i<MAX_RIPPLES;i++){
  const r=rippleData[i]||{x:0,z:0,t:-100,amp:0};
  rippleUniform[i].set(r.x,r.z,r.t,r.amp);
 }
 waterUniforms.uRippleCount.value=Math.min(rippleData.length,MAX_RIPPLES);
 waterUniforms.uTime.value=t;
 renderer.render(scene,camera);
 requestAnimationFrame(tick);
}
let start=performance.now(), lastDtTime=0;
tick();
})();
