/* Savanna field study. All geometry and textures are generated locally.
   Three.js r160, classic script: deliberately compatible with file://. */
(() => {
'use strict';
const startTime = performance.now();
const $ = id => document.getElementById(id);
try {
if (!window.THREE) throw new Error('The local Three.js library could not be loaded. Keep the vendor folder beside index.html.');
const T = THREE, PI = Math.PI, TAU = PI * 2;
const clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp;
let seed = 72903;
function rand() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
function range(a,b) { return a + rand()*(b-a); }
const v3 = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
const scene = new T.Scene();
scene.background = new T.Color('#e6dabc');
scene.fog = new T.Fog('#e6dabc', 38, 155);
const renderer = new T.WebGLRenderer({canvas:$('scene'), antialias:true, alpha:false, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
$('scene').addEventListener('webglcontextlost',event=>{event.preventDefault();$('error').hidden=false;$('error-detail').textContent='The graphics context was interrupted. The scene will return when your browser restores it.';});
$('scene').addEventListener('webglcontextrestored',()=>{$('error').hidden=true;});
const camera = new T.PerspectiveCamera(38, innerWidth/innerHeight, .08, 350);
const hemi = new T.HemisphereLight('#f8ebcf','#7e7545',2.1); scene.add(hemi);
const sun = new T.DirectionalLight('#ffe1a7',3.5); scene.add(sun); scene.add(sun.target);
sun.castShadow=true; sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera, {left:-12,right:12,top:12,bottom:-12,near:1,far:65});
sun.shadow.bias=-.0003; sun.shadow.normalBias=.025; sun.shadow.radius=3;
const fill = new T.DirectionalLight('#e1e9db',.8); fill.position.set(-8,6,7); scene.add(fill);
const skyUniforms = { top:{value:new T.Color('#aebfc0')},bottom:{value:new T.Color('#eeddb7')} };
const sky = new T.Mesh(new T.SphereGeometry(250,32,16),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:skyUniforms,vertexShader:'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 p; uniform vec3 top;uniform vec3 bottom;void main(){float h=clamp(normalize(p).y,0.,1.);gl_FragColor=vec4(mix(bottom,top,pow(h,.55)),1.);#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'}));
// Preprocessor includes must begin on their own line.
sky.material.fragmentShader=sky.material.fragmentShader.replace(';#include',';\n#include');scene.add(sky);

function canvasTexture(canvas){const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);return t;}
function clipPoly(poly,nx,ny,d){const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length];const da=a[0]*nx+a[1]*ny-d,db=b[0]*nx+b[1]*ny-d;if(da<=0)out.push(a);if((da<0)!=(db<0)){let f=da/(da-db);out.push([mix(a[0],b[0],f),mix(a[1],b[1],f)]);}}return out;}
function makeCoat(n=9,light=false){
 const size=1024,c=document.createElement('canvas');c.width=c.height=size;const ctx=c.getContext('2d');
 const image=ctx.createImageData(size,size);
 for(let i=0;i<size*size;i++){const noise=range(-9,9);image.data[i*4]=228+noise;image.data[i*4+1]=204+noise;image.data[i*4+2]=153+noise;image.data[i*4+3]=255;}ctx.putImageData(image,0,0);
 const cells=[];for(let y=0;y<n;y++)for(let x=0;x<n;x++)cells.push({x:(x+range(.13,.87))*size/n,y:(y+range(.13,.87))*size/n,t:rand()});
 for(const cell of cells){for(let oy=-1;oy<=1;oy++)for(let ox=-1;ox<=1;ox++){
  const x=cell.x+ox*size,y=cell.y+oy*size;if(x< -size/n||x>size+size/n||y< -size/n||y>size+size/n)continue;
  let poly=[[x-200,y-200],[x+200,y-200],[x+200,y+200],[x-200,y+200]];
  for(const other of cells)for(let by=-1;by<=1;by++)for(let bx=-1;bx<=1;bx++){
   const qx=other.x+bx*size,qy=other.y+by*size,dx=qx-x,dy=qy-y;
   if((dx*dx+dy*dy)<1 || Math.abs(dx)>size/n*2.7||Math.abs(dy)>size/n*2.7)continue;
   poly=clipPoly(poly,dx,dy,(qx*qx+qy*qy-x*x-y*y)/2);if(!poly.length)break;
  }
  if(poly.length<3)continue;
  const shrink=light?range(.60,.80):range(.88,.94);
  poly=poly.map(p=>[mix(x,p[0],shrink),mix(y,p[1],shrink)]);
  ctx.beginPath();poly.forEach((p,i)=>{const q=poly[(i+1)%poly.length],dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy);if(!i)ctx.moveTo(...p);for(let j=1;j<=8;j++){const t=j/8,wave=Math.sin(t*PI)*Math.sin(t*TAU+cell.t*7)*1.25;ctx.lineTo(p[0]+dx*t-dy/len*wave,p[1]+dy*t+dx/len*wave);}});ctx.closePath();
  let hue=25+cell.t*7,sat=35+cell.t*12,lum=light?52+cell.t*10:28+cell.t*13;
  const grad=ctx.createRadialGradient(x-12,y-16,4,x,y,size/n*.8);
  grad.addColorStop(0,`hsl(${hue},${sat}%,${lum+2}%)`);grad.addColorStop(.65,`hsl(${hue},${sat}%,${lum}%)`);grad.addColorStop(1,`hsl(${hue},${sat-3}%,${lum-3}%)`);
  ctx.fillStyle=grad;ctx.fill();
 }}
 // Mottled pigment varies within patches rather than making each one a flat tile.
 ctx.save();ctx.globalCompositeOperation='soft-light';
 for(let i=0;i<14000;i++){let x=rand()*size,y=rand()*size,r=range(.5,5);ctx.fillStyle=rand()>.5?'rgba(245,226,189,.16)':'rgba(51,29,12,.13)';ctx.beginPath();ctx.ellipse(x,y,r,r*range(.4,1.2),0,0,TAU);ctx.fill();}ctx.restore();
 // Tiny individual hairs soften the polygon edges and give the hide a dry texture.
 for(let i=0;i<82000;i++){let x=rand()*size,y=rand()*size;ctx.strokeStyle=rand()>.5?'rgba(255,230,175,.065)':'rgba(57,29,11,.05)';ctx.lineWidth=.65;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+range(-.4,.4),y+range(1.5,3.5));ctx.stroke();}
 return canvasTexture(c);
}
const coat=makeCoat(9),smallCoat=makeCoat(11),legCoat=makeCoat(12,true);
const furCanvas=document.createElement('canvas');furCanvas.width=furCanvas.height=256;
const furCtx=furCanvas.getContext('2d'),furData=furCtx.createImageData(256,256);
for(let i=0;i<256*256;i++){let f=range(80,175);furData.data[i*4]=furData.data[i*4+1]=furData.data[i*4+2]=f;furData.data[i*4+3]=255;}furCtx.putImageData(furData,0,0);
const bump=new T.CanvasTexture(furCanvas);bump.wrapS=bump.wrapT=T.RepeatWrapping;bump.repeat.set(6,6);
const hide=new T.MeshPhysicalMaterial({map:coat,color:'#fff1d9',roughness:.91,bumpMap:bump,bumpScale:.006,sheen:.22,sheenColor:new T.Color('#cdb37a')});
const headHide=hide.clone();headHide.map=smallCoat;
const legHide=hide.clone();legHide.map=legCoat;legHide.color.set('#f4d496');
// Triplanar coat coordinates stay the same physical size on the neck, torso,
// and muscles, with no stretched seams or pinwheels at the ends of a loft.
function naturalMapping(material,scale=.70){
 material.onBeforeCompile=shader=>{
 shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 hidePosition;varying vec3 hideNormal;').replace('#include <begin_vertex>','#include <begin_vertex>\nhidePosition=position;hideNormal=normal;');
 shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 hidePosition;varying vec3 hideNormal;').replace('#include <map_fragment>',`vec3 w=pow(abs(normalize(hideNormal)),vec3(9.));w/=w.x+w.y+w.z;vec3 p=hidePosition*${scale.toFixed(3)};vec4 coatSample=texture2D(map,p.zy)*w.x+texture2D(map,p.xz)*w.y+texture2D(map,p.xy)*w.z;diffuseColor*=coatSample;`);
 };
 material.customProgramCacheKey=()=>`natural-coat-${scale}`;
}
naturalMapping(hide);naturalMapping(headHide,1.35);naturalMapping(legHide,.90);
const plainHide=new T.MeshStandardMaterial({color:'#c8a267',roughness:.92,bumpMap:bump,bumpScale:.004});
const muzzleMat=new T.MeshStandardMaterial({color:'#a3937d',roughness:.89,bumpMap:bump,bumpScale:.009});
const darkMat=new T.MeshStandardMaterial({color:'#3c2b1e',roughness:.92});
const hornMat=new T.MeshStandardMaterial({color:'#6d4c2e',roughness:1,bumpMap:bump,bumpScale:.015});
const hoofMat=new T.MeshStandardMaterial({color:'#4a4032',roughness:.87,bumpMap:bump,bumpScale:.016});
const innerEarMat=new T.MeshStandardMaterial({color:'#b59b79',roughness:.95,side:T.DoubleSide,bumpMap:bump,bumpScale:.015});
const eyeMat=new T.MeshPhysicalMaterial({color:'#140f09',roughness:.10,clearcoat:1,clearcoatRoughness:.08});
const irisMat=new T.MeshStandardMaterial({color:'#7b4f22',roughness:.48});
// A local, painted environment provides a real curved-sky reflection in the eyes.
const envCanvas=document.createElement('canvas');envCanvas.width=512;envCanvas.height=256;const ec=envCanvas.getContext('2d'),eg=ec.createLinearGradient(0,0,0,256);
eg.addColorStop(0,'#9badc6');eg.addColorStop(.38,'#e4e8df');eg.addColorStop(.5,'#f5e3bf');eg.addColorStop(.52,'#948768');eg.addColorStop(1,'#5b5543');ec.fillStyle=eg;ec.fillRect(0,0,512,256);ec.fillStyle='#fff7e7';ec.beginPath();ec.ellipse(90,75,14,14,0,0,TAU);ec.fill();
const envTexture=canvasTexture(envCanvas);envTexture.mapping=T.EquirectangularReflectionMapping;const pmrem=new T.PMREMGenerator(renderer);const eyeEnvironment=pmrem.fromEquirectangular(envTexture);eyeMat.envMap=eyeEnvironment.texture;eyeMat.envMapIntensity=1.3;pmrem.dispose();envTexture.dispose();
const sphereGeo=new T.SphereGeometry(1,28,20);
function ellipsoid(parent,pos,scale,mat,rot=0){const m=new T.Mesh(sphereGeo,mat);m.position.copy(pos);m.scale.copy(scale);m.rotation.z=rot;m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function tube(parent,points,r,mat,segments=24){const curve=new T.CatmullRomCurve3(points);const mesh=new T.Mesh(new T.TubeGeometry(curve,segments,r,6,false),mat);mesh.castShadow=true;parent.add(mesh);return mesh;}
// A continuous elliptical loft, with transported cross sections and physical UV scale.
function loft(parent,rings,mat,{sides=36,steps=60,uvScale=1.45,cap=true,sculpt=0}={}){
 const centers=rings.map(r=>v3(r[0],r[1],r[2]||0));const curve=new T.CatmullRomCurve3(centers,false,'centripetal');
 const radiusCurve=new T.CatmullRomCurve3(rings.map(r=>v3(r[3],r[4],0)),false,'catmullrom',.3);
 const positions=[],uvs=[],indices=[];let distance=0,prev=curve.getPoint(0);
 let avgRadius=rings.reduce((a,r)=>a+(r[3]+r[4])/2,0)/rings.length;
 for(let i=0;i<=steps;i++){
  const t=i/steps,p=curve.getPoint(t),tan=curve.getTangent(t).normalize(),r=radiusCurve.getPoint(t);distance+=p.distanceTo(prev);prev=p;
  const width=v3(0,0,1),normal=v3().crossVectors(width,tan).normalize();
  for(let j=0;j<=sides;j++){let a=j/sides*TAU;const bulge=1+sculpt*Math.sin(a*3+t*8)*Math.sin(PI*t);const pt=p.clone().addScaledVector(width,Math.cos(a)*Math.max(.002,r.x)*bulge).addScaledVector(normal,Math.sin(a)*Math.max(.002,r.y)*bulge);positions.push(pt.x,pt.y,pt.z);uvs.push(j/sides*TAU*avgRadius/uvScale,distance/uvScale);}
 }
 for(let i=0;i<steps;i++)for(let j=0;j<sides;j++){let a=i*(sides+1)+j,b=a+sides+1;indices.push(a,b,a+1,b,b+1,a+1);}
 if(cap){for(const end of [0,steps]){let p=curve.getPoint(end/steps),k=positions.length/3;positions.push(p.x,p.y,p.z);uvs.push(.5,end?distance/uvScale:0);for(let j=0;j<sides;j++){let a=end*(sides+1)+j;if(end)indices.push(k,a,a+1);else indices.push(k,a+1,a);}}}
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();
 const m=new T.Mesh(geo,mat);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
}
function taperedBetween(parent,a,b,r1,r2,mat,sides=12){const d=b.clone().sub(a);const m=new T.Mesh(new T.CylinderGeometry(r2,r1,d.length(),sides),mat);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(v3(0,1,0),d.normalize());m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
const animal=new T.Group();scene.add(animal);const torso=new T.Group();animal.add(torso);
loft(torso,[[-1.48,2.73,0,.04,.06],[-1.28,2.76,0,.34,.43],[-.93,2.80,0,.48,.55],[-.4,2.84,0,.53,.54],[.15,2.94,0,.53,.57],[.68,3.03,0,.48,.60],[1.03,3.01,0,.34,.48],[1.17,2.95,0,.12,.21],[1.20,2.94,0,.015,.04]],hide,{steps:80,sculpt:.012});
// Shoulder muscles and haunches merge into the torso, rather than hovering outside it.
for(const s of [-1,1]){
 ellipsoid(torso,v3(.66,2.91,s*.33),v3(.40,.57,.28),hide,-.17);
 ellipsoid(torso,v3(-1.01,2.66,s*.31),v3(.40,.52,.30),hide,.12);
}
loft(torso,[[.61,3.0,0,.34,.40],[.80,3.35,0,.31,.39],[1.02,3.76,0,.25,.32],[1.24,4.22,0,.205,.25],[1.42,4.72,0,.16,.205],[1.57,5.16,0,.145,.18],[1.66,5.43,0,.155,.19]],hide,{steps:90,uvScale:1.45,sculpt:.008});
// A small dewlap follows the underside of the neck.
loft(torso,[[.98,3.15,0,.11,.10],[1.22,3.61,0,.11,.14],[1.41,4.05,0,.075,.10],[1.53,4.55,0,.03,.04]],hide,{steps:36});
const head=new T.Group();head.position.set(1.64,5.36,0);torso.add(head);const eyeGroups=[];
loft(head,[[-.08,.08,0,.15,.19],[.06,.14,0,.22,.25],[.25,.10,0,.235,.235],[.44,.015,0,.18,.17],[.69,-.11,0,.16,.145],[.83,-.145,0,.165,.125]],headHide,{steps:48,uvScale:.95});
ellipsoid(head,v3(.52,-.132,0),v3(.33,.101,.159),headHide,-.10);
ellipsoid(head,v3(.83,-.137,0),v3(.18,.108,.157),muzzleMat,-.12);
ellipsoid(head,v3(.64,-.235,0),v3(.27,.06,.135),muzzleMat,-.04);
for(const s of [-1,1]){
 // Eyes sit laterally, beneath a raised brow and a soft, furred lid.
 ellipsoid(head,v3(.255,.12,s*.215),v3(.099,.085,.036),headHide,-.1);
 const eyeGroup=new T.Group();eyeGroup.position.set(.275,.115,s*.239);head.add(eyeGroup);eyeGroups.push(eyeGroup);
 ellipsoid(eyeGroup,v3(),v3(.065,.056,.021),irisMat);
 ellipsoid(eyeGroup,v3(.005,.002,s*.014),v3(.056,.049,.017),eyeMat);
 // No painted eye highlight: the glint comes from the environment reflection.
 tube(head,[v3(.19,.132,s*.241),v3(.22,.166,s*.253),v3(.29,.174,s*.259),v3(.35,.143,s*.240)],.011,plainHide,18);
 tube(head,[v3(.215,.090,s*.248),v3(.27,.064,s*.26),v3(.33,.09,s*.248)],.006,darkMat,14);
 for(let i=0;i<9;i++){let x=.215+i*.014,y=.161+Math.sin(i/8*PI)*.013; taperedBetween(head,v3(x,y,s*.252),v3(x-.014,y+range(.023,.040),s*.28),.002,.0005,darkMat,5);}
 const nostril=ellipsoid(head,v3(.858,-.103,s*.139),v3(.063,.021,.011),darkMat,-.30);nostril.rotation.y=-s*.48;
 tube(head,[v3(.808,-.11,s*.153),v3(.84,-.072,s*.15),v3(.89,-.082,s*.127)],.008,muzzleMat,12);
 tube(head,[v3(.91,-.184,s*.08),v3(.79,-.216,s*.149),v3(.59,-.218,s*.151),v3(.46,-.213,s*.142)],.0045,darkMat,20);
 for(let w=0;w<18;w++){const p=v3(range(.75,.94),range(-.18,-.105),s*range(.12,.151));tube(head,[p,p.clone().add(v3(range(.005,.025),range(-.015,.01),s*.022)),p.clone().add(v3(range(.015,.045),range(-.035,.015),s*range(.035,.06)))],.00065,plainHide,4);}
 // Leaf-shaped ears, with a concave inner pinna and a rounded furred rim.
 const ear=new T.Group();ear.position.set(.015,.23,s*.15);ear.rotation.x=s*.60;ear.rotation.z=.32;ear.scale.setScalar(.78);head.add(ear);
 const ep=[],eu=[],ei=[],rows=20,cols=12;
 for(let i=0;i<=rows;i++){let t=i/rows,w=Math.pow(Math.sin(PI*t),.7)*.145;for(let j=0;j<=cols;j++){let u=j/cols*2-1;ep.push(u*w,t*.46,-.047*(1-u*u)*Math.sin(PI*t));eu.push(j/cols,t*.4);}}
 for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){let a=i*(cols+1)+j,b=a+cols+1;ei.push(a,a+1,b,b,a+1,b+1);}
 let eg=new T.BufferGeometry();eg.setAttribute('position',new T.Float32BufferAttribute(ep,3));eg.setAttribute('uv',new T.Float32BufferAttribute(eu,2));eg.setIndex(ei);eg.computeVertexNormals();
 const em=new T.Mesh(eg,innerEarMat);em.castShadow=true;ear.add(em);
 const outerGeo=eg.clone(),outerP=outerGeo.attributes.position;for(let k=0;k<outerP.count;k++)outerP.setZ(k,outerP.getZ(k)-.012);
 const outerMat=headHide.clone();outerMat.side=T.DoubleSide;naturalMapping(outerMat,1.35);const outer=new T.Mesh(outerGeo,outerMat);outer.castShadow=true;ear.add(outer);
 const border=[];for(let i=0;i<=20;i++){let t=i/20; border.push(v3(Math.pow(Math.sin(PI*t),.7)*.145,t*.46,0));}for(let i=19;i>=0;i--){let t=i/20;border.push(v3(-Math.pow(Math.sin(PI*t),.7)*.145,t*.46,0));}
 tube(ear,border,.014,plainHide,54);
 for(let i=0;i<18;i++){let t=range(.1,.8),w=Math.pow(Math.sin(PI*t),.7)*.145;const x=range(-w,w);taperedBetween(ear,v3(x,t*.46,-.02),v3(x+range(-.012,.012),t*.46+.03,-.038),.0015,0,plainHide,4);}
 // Ossicones: skin-covered bone, with dark hair at the tips.
 const horn=new T.Group();horn.position.set(.09,.29,s*.12);head.add(horn);
 loft(horn,[[0,0,0,.062,.055],[-.015,.14,0,.045,.047],[-.04,.28,0,.037,.040],[-.047,.335,0,.048,.047]],legHide,{steps:20,sides:18,uvScale:.65});
 ellipsoid(horn,v3(-.047,.337,0),v3(.048,.043,.047),hornMat);
 for(let i=0;i<55;i++){let a=rand()*TAU,r=range(.012,.04),p=v3(-.047+Math.cos(a)*r,.355+range(-.020,.010),Math.sin(a)*r);taperedBetween(horn,p,p.clone().add(v3(range(-.014,.014),range(.015,.04),range(-.014,.014))),.002,0,darkMat,4);}
}
// Dorsal mane: many short, individually tapered strands, tilted toward the rump.
const manePath=new T.CatmullRomCurve3([v3(.32,3.48,0),v3(.53,3.75,0),v3(.79,4.20,0),v3(1.02,4.71,0),v3(1.23,5.13,0),v3(1.47,5.53,0)]);
for(let i=0;i<1000;i++){let t=i/999,p=manePath.getPoint(t);p.z=range(-.03,.03);let q=p.clone().add(v3(range(-.085,-.035),range(.025,.065),range(-.012,.012)));taperedBetween(torso,p,q,range(.0007,.0022),.0002,hornMat,4);}
// Tail bones and a brush of hairs, animated independently of the gait.
const tail=new T.Group();tail.position.set(-1.35,2.94,0);torso.add(tail);
loft(tail,[[0,0,0,.055,.055],[-.17,-.20,0,.033,.033],[-.25,-.52,0,.026,.026],[-.29,-.82,0,.021,.021],[-.33,-1.04,0,.025,.025]],plainHide,{steps:28,sides:12});
const tuft=new T.Group();tuft.position.set(-.33,-1.02,0);tail.add(tuft);
ellipsoid(tuft,v3(-.03,-.12,0),v3(.07,.19,.065),darkMat,.13);
for(let i=0;i<150;i++){let p=v3(range(-.04,.04),range(-.08,.04),range(-.04,.04));tube(tuft,[p,p.clone().add(v3(range(-.065,.03),-.18,range(-.055,.055))),p.clone().add(v3(range(-.08,.01),range(-.30,-.20),range(-.065,.065)))],range(.001,.0025),darkMat,5);}

function makeLimbGeometry(length,radii,mat){const group=new T.Group();loft(group,radii.map(r=>[r[2]||0,-r[0]*length,0,r[1],r[3]||r[1]]),mat,{steps:30,sides:24,uvScale:1.3});return group;}
const hoofShape=new T.Shape();hoofShape.moveTo(-.10,-.145);hoofShape.lineTo(-.09,-.025);hoofShape.quadraticCurveTo(-.025,.013,.06,-.025);hoofShape.quadraticCurveTo(.10,-.065,.139,-.12);hoofShape.quadraticCurveTo(.15,-.145,.122,-.15);hoofShape.lineTo(-.10,-.15);
const hoofGeo=new T.ExtrudeGeometry(hoofShape,{depth:.062,bevelEnabled:true,bevelSize:.006,bevelThickness:.006,bevelSegments:3,steps:1,curveSegments:10});
const legs=[];
for(const front of [true,false])for(const side of [-1,1]){
 const root=v3(front?.77:-1.02,front?2.87:2.66,side*(front?.375:.36));
 const leg=new T.Group();animal.add(leg);
 const upperLen=front?1.31:.84,lowerLen=front?1.46:1.05;
 const upper=makeLimbGeometry(upperLen,front?[[0,.185],[.16,.20],[.4,.14],[.72,.09],[1,.087]]:[[0,.235],[.18,.225],[.46,.19],[.78,.12],[1,.087]],hide);leg.add(upper);
 const lower=makeLimbGeometry(lowerLen,front?[[0,.089],[.10,.10],[.22,.063],[.55,.047],[.85,.05],[1,.062]]:[[0,.086],[.17,.09],[.38,.07],[.70,.052],[1,.068]],legHide);leg.add(lower);
 const cannon=front?null:makeLimbGeometry(.87,[[0,.064],[.16,.064],[.45,.039],[.81,.042],[1,.062]],legHide);if(cannon)leg.add(cannon);
 const joint=ellipsoid(leg,v3(),v3(.09,.105,.088),front?legHide:hide);
 const hock=front?null:ellipsoid(leg,v3(),v3(.071,.103,.07),legHide);
 const fetlock=ellipsoid(leg,v3(),v3(.075,.10,.065),plainHide);
 const hoof=new T.Group();leg.add(hoof);
 for(const s of [-1,1]){
  const toe=new T.Mesh(hoofGeo,hoofMat);toe.position.z=s*.039-.031;toe.castShadow=true;toe.receiveShadow=true;hoof.add(toe);
 }
 legs.push({front,side,root,upper,lower,cannon,joint,hock,fetlock,hoof,upperLen,lowerLen,phase:front?(side<0?.25:.75):(side<0?0:.5),lastSwing:false,contact:v3()});
}
const down=v3(0,-1,0);
function orientSegment(mesh,a,b){mesh.position.copy(a);mesh.quaternion.setFromUnitVectors(down,b.clone().sub(a).normalize());}
function twoBone(a,b,l1,l2,pole){const delta=b.clone().sub(a),d=clamp(delta.length(),.05,l1+l2-.001),direction=delta.normalize();let along=(l1*l1-l2*l2+d*d)/(2*d),height=Math.sqrt(Math.max(0,l1*l1-along*along));const perpendicular=v3(-direction.y,direction.x,0).multiplyScalar(pole);return a.clone().addScaledVector(direction,along).addScaledVector(perpendicular,height);}

// Savanna floor: subtle colour variation at several scales, with real receiving shadows.
const groundMat=new T.MeshStandardMaterial({color:'#b2a080',roughness:1});
groundMat.onBeforeCompile=shader=>{
 shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 groundPosition;').replace('#include <worldpos_vertex>','#include <worldpos_vertex>\ngroundPosition=(modelMatrix*vec4(transformed,1.0)).xyz;');
 shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 groundPosition;\nfloat noise2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\nfloat field(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(noise2(i),noise2(i+vec2(1,0)),f.x),mix(noise2(i+vec2(0,1)),noise2(i+vec2(1,1)),f.x),f.y);}')
 .replace('#include <color_fragment>','#include <color_fragment>\nfloat soilPatch=field(groundPosition.xz*.13)*.55+field(groundPosition.xz*.85)*.25+field(groundPosition.xz*9.)*.20;\ndiffuseColor.rgb*=mix(vec3(.77,.73,.57),vec3(1.15,1.12,.86),soilPatch);');
};
const ground=new T.Mesh(new T.PlaneGeometry(500,500),groundMat);ground.rotation.x=-PI/2;ground.receiveShadow=true;scene.add(ground);
const windTime={value:0};
const grassMat=new T.MeshStandardMaterial({color:'#a69b61',roughness:1,side:T.DoubleSide});
grassMat.onBeforeCompile=shader=>{shader.uniforms.windTime=windTime;shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float windTime;').replace('#include <begin_vertex>','#include <begin_vertex>\nvec4 wp=instanceMatrix*vec4(position,1.);\nfloat bend=sin(windTime*1.4+wp.x*.5+wp.z*.4)*.09+sin(windTime*2.+wp.z)*.028;\ntransformed.x+=bend*pow(position.y/.6,2.);');};
const grassPositions=[],grassColors=[];
for(let b=0;b<5;b++){
 let a=b/5*TAU+range(-.4,.4),dx=Math.cos(a),dz=Math.sin(a),h=range(.25,.66),w=range(.008,.018),bend=range(.07,.22);
 for(let seg=0;seg<3;seg++){
  let t=seg/3,u=(seg+1)/3,wt=w*(1-t),wu=w*(1-u),bt=bend*t*t,bu=bend*u*u;
  let l=[dx*bt-dz*wt,h*t,dz*bt+dx*wt],r=[dx*bt+dz*wt,h*t,dz*bt-dx*wt],ln=[dx*bu-dz*wu,h*u,dz*bu+dx*wu],rn=[dx*bu+dz*wu,h*u,dz*bu-dx*wu];
  grassPositions.push(...l,...r,...ln,...r,...rn,...ln);
 }
}
const grassGeo=new T.BufferGeometry();grassGeo.setAttribute('position',new T.Float32BufferAttribute(grassPositions,3));grassGeo.computeVertexNormals();
const grassCount=26000,grasses=new T.InstancedMesh(grassGeo,grassMat,grassCount);grasses.receiveShadow=true;grasses.frustumCulled=false;scene.add(grasses);
const dummy=new T.Object3D(),colour=new T.Color();
for(let i=0;i<grassCount;i++){
 let angle=rand()*TAU,r=Math.sqrt(rand())*112;let x=Math.cos(angle)*r,z=Math.sin(angle)*r+16;
 // Sparse short grass along the animal's wandering route.
 let routeDistance=Math.abs(Math.hypot(x,z-18)-18);let scale=routeDistance<1.0?range(.20,.55):range(.55,1.25);
 dummy.position.set(x,-.013,z);dummy.rotation.set(0,rand()*TAU,0);dummy.scale.set(scale,scale,scale);dummy.updateMatrix();grasses.setMatrixAt(i,dummy.matrix);
 colour.setHSL(range(.105,.17),range(.18,.33),range(.33,.52));grasses.setColorAt(i,colour);
}
// Smaller foreground clumps make the sparse field feel rooted and textured.
const nearGrass=new T.InstancedMesh(grassGeo,grassMat,2800);nearGrass.receiveShadow=true;scene.add(nearGrass);
for(let i=0;i<2800;i++){let x=range(-18,18),z=range(-12,24),s=range(.35,.85);if(Math.abs(Math.hypot(x,z-18)-18)<.8)s*=.3;dummy.position.set(x,-.01,z);dummy.rotation.y=rand()*TAU;dummy.scale.setScalar(s);dummy.updateMatrix();nearGrass.setMatrixAt(i,dummy.matrix);colour.setHSL(range(.11,.16),.26,range(.36,.48));nearGrass.setColorAt(i,colour);}
const barkMat=new T.MeshStandardMaterial({color:'#665b40',roughness:1,bumpMap:bump,bumpScale:.06});
const leafMat=new T.MeshStandardMaterial({color:'#5c6944',roughness:1});
const crownGeo=new T.SphereGeometry(1,20,14);const cp=crownGeo.attributes.position;
for(let i=0;i<cp.count;i++){let p=v3().fromBufferAttribute(cp,i),f=1+.08*Math.sin(p.x*13+p.y*7)*Math.cos(p.z*11);cp.setXYZ(i,p.x*f,p.y*f,p.z*f);}crownGeo.computeVertexNormals();
const foliageRecords=[];
function acacia(x,z,size){
 const tree=new T.Group();tree.position.set(x,0,z);tree.scale.setScalar(size);tree.rotation.y=rand()*TAU;scene.add(tree);
 const forks=[v3(-.20,2.1,.1),v3(-.6,3.4,.05),v3(.55,3.65,.2),v3(.10,4.25,-.8)];
 taperedBetween(tree,v3(0,0,0),forks[0],.20,.115,barkMat,9);
 for(let j=1;j<forks.length;j++){taperedBetween(tree,forks[0],forks[j],.10,.05,barkMat,8);
  for(let k=0;k<4;k++){let a=k/4*TAU+range(-.3,.3),end=forks[j].clone().add(v3(Math.cos(a)*range(.9,1.9),range(.35,.8),Math.sin(a)*range(.9,1.9)));taperedBetween(tree,forks[j],end,.04,.012,barkMat,6);
   for(let n=0;n<3;n++){const canopy=new T.Mesh(crownGeo,leafMat);canopy.position.copy(end).add(v3(range(-.65,.65),range(-.1,.16),range(-.65,.65)));canopy.scale.set(range(.8,1.45),range(.25,.43),range(.8,1.35));canopy.castShadow=true;canopy.receiveShadow=true;tree.add(canopy);
    for(let f=0;f<18;f++){let a=rand()*TAU,sy=range(-.3,.85),rad=Math.sqrt(1-sy*sy);const p=canopy.position.clone().add(v3(Math.cos(a)*canopy.scale.x*rad,sy*canopy.scale.y,Math.sin(a)*canopy.scale.z*rad));tree.updateMatrixWorld();p.applyMatrix4(tree.matrixWorld);foliageRecords.push({p,size:size*range(.26,.49),angle:rand()*TAU});}}
  }
 }
}
[[-13,16,1.1],[11,28,1.35],[-23,-8,.9],[30,-14,1.0],[35,31,1.3],[-35,40,1.4],[4,61,1.1],[53,62,1.1],[-47,69,1.2],[-62,22,1.0],[68,10,1.3]].forEach(p=>acacia(...p));
for(let i=0;i<25;i++){let a=rand()*TAU,r=range(75,135);acacia(Math.cos(a)*r,Math.sin(a)*r+20,range(.65,1.4));}
// Cut-out sprays of tiny leaves soften the silhouette of each acacia crown.
const leafCanvas=document.createElement('canvas');leafCanvas.width=leafCanvas.height=128;const lc=leafCanvas.getContext('2d');
for(let i=0;i<115;i++){let a=rand()*TAU,r=Math.sqrt(rand())*57,x=64+Math.cos(a)*r,y=64+Math.sin(a)*r;lc.fillStyle=`hsl(${range(65,85)},${range(18,30)}%,${range(28,48)}%)`;lc.beginPath();lc.ellipse(x,y,range(2,5),range(1.4,3),rand()*PI,0,TAU);lc.fill();}
const leafTexture=canvasTexture(leafCanvas);leafTexture.wrapS=leafTexture.wrapT=T.ClampToEdgeWrapping;
const foliageMat=new T.MeshStandardMaterial({map:leafTexture,alphaTest:.4,side:T.DoubleSide,roughness:1});
const leafPositions=[],leafUV=[];
for(let k=0;k<3;k++){let a=k/3*PI,dx=Math.cos(a)*.5,dz=Math.sin(a)*.5;leafPositions.push(-dx,-.5,-dz,dx,-.5,dz,-dx,.5,-dz,dx,-.5,dz,dx,.5,dz,-dx,.5,-dz);leafUV.push(0,0,1,0,0,1,1,0,1,1,0,1);}
const leafGeo=new T.BufferGeometry();leafGeo.setAttribute('position',new T.Float32BufferAttribute(leafPositions,3));leafGeo.setAttribute('uv',new T.Float32BufferAttribute(leafUV,2));leafGeo.computeVertexNormals();
const foliage=new T.InstancedMesh(leafGeo,foliageMat,foliageRecords.length);scene.add(foliage);foliage.receiveShadow=true;
foliageRecords.forEach((f,i)=>{dummy.position.copy(f.p);dummy.rotation.set(range(-.3,.3),f.angle,0);dummy.scale.setScalar(f.size);dummy.updateMatrix();foliage.setMatrixAt(i,dummy.matrix);});
// A distant, irregular ridge, softened by atmospheric perspective (not dome hills).
const hillMat=new T.MeshStandardMaterial({color:'#a7a78d',roughness:1});const ridgeP=[],ridgeI=[];
for(let i=0;i<=320;i++){let a=i/320*TAU,r=174+8*Math.sin(a*5),height=3+Math.pow(.5+.5*Math.sin(a*7+.4),2)*7+Math.sin(a*19)*.7;ridgeP.push(Math.cos(a)*r,-5,Math.sin(a)*r+18,Math.cos(a)*r,height,Math.sin(a)*r+18);if(i<320){let k=i*2;ridgeI.push(k,k+1,k+2,k+1,k+3,k+2);}}
const ridgeGeo=new T.BufferGeometry();ridgeGeo.setAttribute('position',new T.Float32BufferAttribute(ridgeP,3));ridgeGeo.setIndex(ridgeI);ridgeGeo.computeVertexNormals();const ridge=new T.Mesh(ridgeGeo,hillMat);hillMat.side=T.DoubleSide;scene.add(ridge);
// Weathered stones, not decorative rocks in the walking lane.
const rockGeo=new T.IcosahedronGeometry(1,1),rockMat=new T.MeshStandardMaterial({color:'#918777',roughness:1});
const rocks=new T.InstancedMesh(rockGeo,rockMat,110);rocks.castShadow=true;rocks.receiveShadow=true;scene.add(rocks);
for(let i=0;i<110;i++){let x=range(-70,70),z=range(-30,85),s=range(.04,.20);dummy.position.set(x,.01,z);dummy.rotation.set(rand()*TAU,rand()*TAU,rand()*TAU);dummy.scale.set(s*range(1,2),s*.5,s);dummy.updateMatrix();rocks.setMatrixAt(i,dummy.matrix);}
// Distant birds circle on thermals; each is a small bent-wing silhouette.
const birds=new T.Group();scene.add(birds);const birdMat=new T.LineBasicMaterial({color:'#6c6c58',transparent:true,opacity:.6});
for(let i=0;i<9;i++){let g=new T.BufferGeometry().setFromPoints([v3(-.22,0,0),v3(-.10,.05,0),v3(0,0,0),v3(.1,.05,0),v3(.22,0,0)]);const b=new T.Line(g,birdMat);b.userData={a:rand()*TAU,r:range(17,38),h:range(12,20)};birds.add(b);}
// A very soft dust puff only appears at a planted hoof, then fades away.
const dustC=document.createElement('canvas');dustC.width=dustC.height=64;const dctx=dustC.getContext('2d'),dg=dctx.createRadialGradient(32,32,0,32,32,32);dg.addColorStop(0,'rgba(210,185,137,.24)');dg.addColorStop(.5,'rgba(210,185,137,.12)');dg.addColorStop(1,'rgba(210,185,137,0)');dctx.fillStyle=dg;dctx.fillRect(0,0,64,64);const dustMap=canvasTexture(dustC);const dust=[];
for(let i=0;i<24;i++){const sprite=new T.Sprite(new T.SpriteMaterial({map:dustMap,transparent:true,depthWrite:false,opacity:0}));sprite.userData.age=10;scene.add(sprite);dust.push(sprite);}let dustIndex=0;
function puff(world){let d=dust[dustIndex++%dust.length];d.position.copy(world);d.position.y=.07;d.userData.age=0;d.userData.drift=range(-.1,.1);d.material.opacity=.32;}

// Batch static meshes by material. Hundreds of mane hairs and branches become
// a handful of draws, while animated joints retain independent transforms.
function batchStatic(group){
 for(const child of [...group.children])if(child.isGroup)batchStatic(child);
 const buckets=new Map();
 for(const child of group.children)if(child.isMesh&&!child.isInstancedMesh&&!Array.isArray(child.material)){
  if(!buckets.has(child.material))buckets.set(child.material,[]);buckets.get(child.material).push(child);
 }
 for(const [material,meshes] of buckets){
  if(meshes.length<2)continue;
  const p=[],n=[],uv=[],idx=[];let offset=0;
  for(const mesh of meshes){mesh.updateMatrix();const g=mesh.geometry.clone().applyMatrix4(mesh.matrix),pa=g.attributes.position,na=g.attributes.normal,ua=g.attributes.uv;
   p.push(...pa.array);if(na)n.push(...na.array);else for(let k=0;k<pa.count;k++)n.push(0,1,0);
   if(ua)uv.push(...ua.array);else for(let k=0;k<pa.count;k++)uv.push(0,0);
   if(g.index){for(const k of g.index.array)idx.push(k+offset);}else for(let k=0;k<pa.count;k++)idx.push(k+offset);
   offset+=pa.count;g.dispose();group.remove(mesh);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('normal',new T.Float32BufferAttribute(n,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);
  const merged=new T.Mesh(geo,material);merged.castShadow=meshes.some(m=>m.castShadow);merged.receiveShadow=meshes.some(m=>m.receiveShadow);group.add(merged);
 }
}
// Do not batch the animal root: its leg parts are individually animated.
batchStatic(torso);
for(const child of scene.children)if(child.isGroup&&child!==animal&&child!==birds)batchStatic(child);

// Interaction: inertial orbit and zoom, touch pinch, smoothly tracked subject.
const state={playing:!matchMedia('(prefers-reduced-motion: reduce)').matches,speed:1,follow:true,dusk:false,labels:false,view:'field'};
const orbit={theta:.48,phi:1.39,distance:13.4,wantedTheta:.48,wantedPhi:1.39,wantedDistance:13.4,target:v3(0,2.7,0),baseTarget:v3(0,2.7,0),heading:0};
let manualOrbit=false,simulation=0,lastHeading=0;
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();if(state.view==='field'){orbit.wantedDistance=innerWidth<700?19.5:13.4;}}
addEventListener('resize',resize);resize();
const pointers=new Map();let pinchDistance=0;
$('scene').addEventListener('pointerdown',e=>{if(e.button>0)return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});$('scene').setPointerCapture(e.pointerId);manualOrbit=true;if(pointers.size===2){const p=[...pointers.values()];pinchDistance=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);}});
$('scene').addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;const old=pointers.get(e.pointerId);if(pointers.size===1){orbit.wantedTheta-=(e.clientX-old.x)*.005;orbit.wantedPhi=clamp(orbit.wantedPhi-(e.clientY-old.y)*.004,.25,1.62);}pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2){const p=[...pointers.values()],d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);if(pinchDistance>0)orbit.wantedDistance=clamp(orbit.wantedDistance*pinchDistance/d,2.2,32);pinchDistance=d;}});
function release(e){pointers.delete(e.pointerId);pinchDistance=0;}
$('scene').addEventListener('pointerup',release);$('scene').addEventListener('pointercancel',release);
$('scene').addEventListener('wheel',e=>{e.preventDefault();orbit.wantedDistance=clamp(orbit.wantedDistance*Math.exp(e.deltaY*.001),2.2,35);},{passive:false});
function setPlay(){state.playing=!state.playing;updatePlay();}
function updatePlay(){$('pause-icon').toggleAttribute('hidden',!state.playing);$('play-icon').toggleAttribute('hidden',state.playing);$('play').setAttribute('aria-label',state.playing?'Pause animation':'Play animation');$('play').title=state.playing?'Pause (Space)':'Play (Space)';}
$('play').onclick=setPlay;updatePlay();
document.querySelectorAll('[data-speed]').forEach(button=>button.onclick=()=>{state.speed=+button.dataset.speed;document.querySelectorAll('[data-speed]').forEach(b=>b.classList.toggle('active',b===button));});
$('follow').onclick=()=>{state.follow=!state.follow;$('follow').classList.toggle('active',state.follow);$('follow').setAttribute('aria-pressed',String(state.follow));};
function setView(view){state.view=view;document.body.dataset.view=view;manualOrbit=false;document.querySelectorAll('button[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));orbit.wantedTheta=(view==='profile'?0:view==='portrait'?.55:.48)+orbit.heading;orbit.wantedPhi=view==='portrait'?1.46:1.39;orbit.wantedDistance=view==='portrait'?3.5:view==='profile'?12.5:innerWidth<700?19.5:13.4;if(!state.follow){state.follow=true;$('follow').classList.add('active');$('follow').setAttribute('aria-pressed','true');}}
document.querySelectorAll('button[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
$('home').onclick=e=>{e.preventDefault();simulation=0;animal.position.set(0,0,0);lastHeading=orbit.heading=0;setView('field');};
$('light').onclick=()=>{state.dusk=!state.dusk;$('light-label').textContent=state.dusk?'Blue hour':'Golden hour';$('light').setAttribute('aria-label',state.dusk?'Switch to golden-hour lighting':'Switch to dusk lighting');};
if(!document.documentElement.requestFullscreen)$('fullscreen').hidden=true;
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();}catch(e){console.warn('Fullscreen is unavailable:',e.message);}};
function toggleGuide(show){$('guide').hidden=!show;$('guide-toggle').setAttribute('aria-expanded',String(show));}
$('guide-toggle').onclick=()=>toggleGuide($('guide').hidden);$('guide-close').onclick=()=>toggleGuide(false);
const labelLeg=legs.find(l=>l.front&&l.side===1);
const labelData=[{name:'Ossicones',point:v3(.06,.64,.12),anchor:head},{name:'Reticulated coat',point:v3(-.20,3.15,.52),anchor:torso},{name:'Long tendons',point:v3(0,-labelLeg.lowerLen*.55,.065),anchor:labelLeg.lower},{name:'Split hooves',point:v3(.05,-.06,.075),anchor:labelLeg.hoof}];
labelData.forEach(l=>{l.element=document.createElement('div');l.element.className='anatomy-label';l.element.textContent=l.name;l.element.hidden=true;$('labels').append(l.element);});
$('anatomy-toggle').onclick=()=>{state.labels=!state.labels;$('anatomy-toggle').setAttribute('aria-pressed',String(state.labels));$('anatomy-toggle').innerHTML=(state.labels?'Hide anatomy labels':'Show anatomy labels')+' <span>'+(state.labels?'−':'＋')+'</span>';if(state.labels)toggleGuide(false);};
addEventListener('keydown',e=>{if(e.target.matches('button,input,a'))return;if(e.code==='Space'){e.preventDefault();setPlay();}if(e.key==='1')setView('field');if(e.key==='2')setView('profile');if(e.key==='3')setView('portrait');if(e.key.toLowerCase()==='r')setView('field');if(e.key==='Escape')toggleGuide(false);});

let previous=performance.now(),fpsTime=0,fpsFrames=0,qualityTime=0,qualityFrames=0,lighting=0;
const worldTarget=v3(),projected=v3(),lookTarget=v3();
function animate(now){
 requestAnimationFrame(animate);
 const realDt=(now-previous)/1000;let dt=Math.min(realDt,.05);previous=now;
 if(document.hidden)dt=0;
 if(state.playing)simulation+=dt*state.speed;
 windTime.value=simulation;
 const period=1.65,stride=1.2,stance=.65,velocity=stride/(period*stance),angle=simulation*velocity/18;
 animal.position.set(18*Math.sin(angle),0,18*(1-Math.cos(angle)));animal.rotation.y=-angle;
 const gait=simulation/period*TAU;
 const bob=.019*Math.cos(gait*2)+.009*Math.sin(gait);
 torso.position.y=bob;torso.rotation.x=.016*Math.sin(gait);torso.rotation.z=.008*Math.sin(gait+.8);
 head.rotation.z=.016*Math.sin(gait-.55);head.rotation.y=.025*Math.sin(simulation*.43)+.011*Math.sin(gait);
 const blinkPhase=(simulation+2.7)%5.8,blink=blinkPhase<.22?Math.sin(blinkPhase/.22*PI):0;
 eyeGroups.forEach(eye=>{eye.scale.y=1-blink*.94;});
 tail.rotation.x=.18*Math.sin(simulation*1.7);tail.rotation.z=.10*Math.sin(simulation*1.1)-.04;tuft.rotation.z=.12*Math.sin(simulation*2.1);
 for(const leg of legs){
  const cycles=simulation/period+leg.phase,phase=cycles%1,swing=phase>=stance;
  const stepStart=(Math.floor(cycles)-leg.phase)*period;
  // World-space contact anchors prevent skating, even when the route curves.
  function contactAt(t){const a=t*velocity/18,c=Math.cos(a),s=Math.sin(a),x=leg.root.x+stride*.5;return v3(18*s+c*x-s*leg.root.z,.165,18*(1-c)+s*x+c*leg.root.z);}
  const footWorld=contactAt(stepStart);
  if(swing){let t=(phase-stance)/(1-stance);footWorld.lerp(contactAt(stepStart+period),t*t*(3-2*t));footWorld.y+=Math.pow(Math.sin(PI*t),1.3)*.30;}
  const dx=footWorld.x-animal.position.x,dz=footWorld.z-animal.position.z,c=Math.cos(angle),s=Math.sin(angle);
  const root=leg.root.clone();root.y+=bob;root.x+=.012*Math.sin(gait);
  const foot=v3(c*dx+s*dz,footWorld.y,-s*dx+c*dz);
  const ankle=foot.clone().add(v3(-.015,.06,0));
  const target=leg.front?ankle:ankle.clone().add(v3(-.16,.86,0));
  const knee=twoBone(root,target,leg.upperLen,leg.lowerLen,leg.front?1:1);
  orientSegment(leg.upper,root,knee);orientSegment(leg.lower,knee,target);leg.joint.position.copy(knee);
  if(leg.cannon){orientSegment(leg.cannon,target,ankle);leg.hock.position.copy(target);}
  leg.fetlock.position.copy(ankle);leg.hoof.position.copy(foot);leg.hoof.rotation.z=swing?-.30*Math.sin((phase-stance)/(1-stance)*TAU):0;
  if(leg.lastSwing&&!swing&&state.playing)puff(footWorld);leg.lastSwing=swing;
 }
 for(const d of dust){d.userData.age+=state.playing?dt*state.speed:0;let a=d.userData.age;if(a<1.3){d.material.opacity=.32*(1-a/1.3);d.scale.setScalar(.22+a*.62);d.position.y=.08+a*.13;d.position.x+=d.userData.drift*dt;}else d.material.opacity=0;}
 birds.children.forEach((b,i)=>{let a=b.userData.a+simulation*.035;b.position.set(Math.cos(a)*b.userData.r, b.userData.h+Math.sin(simulation*.4+i)*.3, Math.sin(a)*b.userData.r+35);b.rotation.y=-a;b.rotation.z=Math.sin(simulation*.3+i)*.10;});
 let desiredHeading=-angle;
 let headingDelta=desiredHeading-lastHeading;lastHeading=desiredHeading;
 if(state.follow){orbit.heading+=headingDelta;if(!manualOrbit)orbit.wantedTheta+=headingDelta;}
 if(state.follow){
  lookTarget.copy(state.view==='portrait'?v3(1.64,5.23,0):v3(.12,2.88,0));
  animal.localToWorld(lookTarget);
  // An off-centre composition leaves room for the field notes on larger displays.
  if(state.view!=='portrait'){const offset=innerWidth<700?.0:-1.10;lookTarget.x+=Math.cos(orbit.wantedTheta)*offset;lookTarget.z-=Math.sin(orbit.wantedTheta)*offset;}
  orbit.baseTarget.copy(lookTarget);
 }
 const smooth=1-Math.exp(-dt*7);orbit.theta=mix(orbit.theta,orbit.wantedTheta,smooth);orbit.phi=mix(orbit.phi,orbit.wantedPhi,smooth);orbit.distance=mix(orbit.distance,orbit.wantedDistance,smooth);orbit.target.lerp(orbit.baseTarget,smooth);
 camera.position.set(orbit.target.x+orbit.distance*Math.sin(orbit.phi)*Math.sin(orbit.theta),orbit.target.y+orbit.distance*Math.cos(orbit.phi),orbit.target.z+orbit.distance*Math.sin(orbit.phi)*Math.cos(orbit.theta));
 camera.position.y=Math.max(.28,camera.position.y);camera.lookAt(orbit.target);camera.updateMatrixWorld();
 sun.position.copy(animal.position).add(v3(-8,13,9));sun.target.position.copy(animal.position).add(v3(0,2,0));
 lighting=mix(lighting,state.dusk?1:0,1-Math.exp(-dt*2));
 hemi.intensity=mix(2.1,1.6,lighting);sun.intensity=mix(3.5,.85,lighting);fill.intensity=mix(.8,1.1,lighting);
 sun.color.copy(new T.Color('#ffe1a7')).lerp(new T.Color('#f5b6a0'),lighting);hemi.color.copy(new T.Color('#f8ebcf')).lerp(new T.Color('#b6c7eb'),lighting);
 skyUniforms.top.value.copy(new T.Color('#aebfc0')).lerp(new T.Color('#687d9e'),lighting);skyUniforms.bottom.value.copy(new T.Color('#eeddb7')).lerp(new T.Color('#d2bcc0'),lighting);
 scene.fog.color.copy(new T.Color('#e6dabc')).lerp(new T.Color('#a7acb4'),lighting);
 for(const l of labelData){l.element.hidden=!state.labels;if(!state.labels)continue;projected.copy(l.point);l.anchor.localToWorld(projected);projected.project(camera);l.element.hidden=projected.z>1||Math.abs(projected.x)>1||Math.abs(projected.y)>1;l.element.style.transform=`translate(${(projected.x*.5+.5)*innerWidth+26}px,${(-projected.y*.5+.5)*innerHeight-14}px)`;}
 renderer.render(scene,camera);
 if(!document.hidden){
  fpsTime+=Math.min(realDt,.2);fpsFrames++;qualityTime+=Math.min(realDt,.2);qualityFrames++;
  if(fpsTime>.6){$('fps').textContent=Math.round(fpsFrames/fpsTime);fpsTime=0;fpsFrames=0;}
  // Preserve a smooth walk on high-DPI, lower-powered devices.
  if(qualityTime>3){if(qualityFrames/qualityTime<38&&renderer.getPixelRatio()>.85){renderer.setPixelRatio(Math.max(.85,renderer.getPixelRatio()*.80));renderer.setSize(innerWidth,innerHeight);}qualityTime=0;qualityFrames=0;}
 }
}
// Minimal inspection API, useful for verifying gait and rendering without a server.
window.savanna={scene,camera,renderer,animal,legs,state,setView,get time(){return simulation;},set time(t){simulation=Math.max(0,Number(t)||0);}};
renderer.compile(scene,camera);
requestAnimationFrame(animate);
setTimeout(()=>{$('loading').style.opacity='0';setTimeout(()=>{$('loading').hidden=true;},650);},350);
console.info(`Savanna ready. Three.js r${T.REVISION}; ${legs.length} articulated legs. Generated in ${Math.round(performance.now()-startTime)} ms.`);
} catch(error) {
console.error(error);$('loading').hidden=true;$('error').hidden=false;$('error-detail').textContent=error.message;
}
})();
