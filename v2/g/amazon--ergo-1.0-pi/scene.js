(function(){
'use strict';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const easeRange=(a,b,t)=>ease((t-a)/(b-a));
function mulberry32(seed){
  return function(){
    let t=seed+=0x6D2B79F5;
    t=Math.imul(t^t>>>15,t|1);
    t^=t+Math.imul(t^t>>>7,t|61);
    return ((t^t>>>14)>>>0)/4294967296;
  };
}

const scene=new THREE.Scene();
scene.fog=new THREE.Fog(0xc2d0cf,24,68);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.setSize(window.innerWidth,window.innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputEncoding=THREE.sRGBEncoding;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=.92;
document.body.appendChild(renderer.domElement);

const camera=new THREE.PerspectiveCamera(42,window.innerWidth/window.innerHeight,0.08,160);
const orbit={theta:0.72,phi:1.10,radius:13.8,target:new THREE.Vector3(-0.8,2.25,0)};
function updateCamera(){
  const sp=Math.sin(orbit.phi);
  camera.position.set(
    orbit.target.x+orbit.radius*sp*Math.sin(orbit.theta),
    orbit.target.y+orbit.radius*Math.cos(orbit.phi),
    orbit.target.z+orbit.radius*sp*Math.cos(orbit.theta)
  );
  camera.lookAt(orbit.target);
}
updateCamera();

let dragging=false,lastX=0,lastY=0,dragButton=0;
const canvas=renderer.domElement;
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{
  dragging=true;lastX=e.clientX;lastY=e.clientY;dragButton=e.button;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove',e=>{
  if(!dragging)return;
  const dx=e.clientX-lastX,dy=e.clientY-lastY;
  lastX=e.clientX;lastY=e.clientY;
  if(dragButton===2){
    const pan=orbit.radius*0.0012;
    const right=new THREE.Vector3().setFromMatrixColumn(camera.matrix,0);
    const up=new THREE.Vector3().setFromMatrixColumn(camera.matrix,1);
    orbit.target.addScaledVector(right,-dx*pan).addScaledVector(up,dy*pan);
    orbit.target.y=clamp(orbit.target.y,0.4,6);
  }else{
    orbit.theta-=dx*0.0055;
    orbit.phi=clamp(orbit.phi-dy*0.005,0.28,1.48);
  }
  updateCamera();
});
canvas.addEventListener('pointerup',e=>{dragging=false;try{canvas.releasePointerCapture(e.pointerId);}catch(_){}});
canvas.addEventListener('pointercancel',()=>dragging=false);
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  orbit.radius=clamp(orbit.radius*Math.exp(e.deltaY*0.001),4.8,29);
  updateCamera();
},{passive:false});

window.addEventListener('resize',()=>{
  camera.aspect=window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth,window.innerHeight);
});

const hemi=new THREE.HemisphereLight(0xdcecff,0x7b6745,.68);
scene.add(hemi);
const sun=new THREE.DirectionalLight(0xfff1d2,.95);
sun.position.set(-8,14,7);
sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024);
sun.shadow.camera.left=-15;sun.shadow.camera.right=15;
sun.shadow.camera.top=15;sun.shadow.camera.bottom=-15;
sun.shadow.camera.near=1;sun.shadow.camera.far=40;
sun.shadow.bias=-0.00025;
sun.shadow.normalBias=0.025;
scene.add(sun);
const fill=new THREE.DirectionalLight(0xbfd8ed,0.32);
fill.position.set(8,7,-10);
scene.add(fill);

const sky=new THREE.Mesh(
  new THREE.SphereGeometry(90,32,18),
  new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    uniforms:{sunDir:{value:new THREE.Vector3(-0.42,0.72,0.35).normalize()}},
    vertexShader:`varying vec3 vDir;void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec3 vDir;uniform vec3 sunDir;
      void main(){
        float h=clamp(vDir.y*.5+.5,0.,1.);
        vec3 horizon=vec3(.68,.77,.81);
        vec3 zenith=vec3(.20,.42,.64);
        vec3 col=mix(horizon,zenith,pow(h,1.35));
        float sd=max(dot(normalize(vDir),normalize(sunDir)),0.);
        col+=vec3(1.,.78,.43)*pow(sd,180.)*1.5;
        col+=vec3(1.,.85,.61)*pow(sd,16.)*.14;
        gl_FragColor=vec4(col,1.);
      }`
  })
);
scene.add(sky);

function terrainHeight(x,z){
  const r=Math.hypot(x,z);
  let h=0.34+0.15*Math.sin(x*0.55+1.2)*Math.cos(z*0.43-0.4)+0.065*Math.sin(x*1.63+z*0.81);
  h+=-1.15*Math.exp(-(r*r)/5.2);
  h+=0.24*Math.exp(-Math.pow((r-3.0)/0.65,2));
  return h;
}
function terrainNormal(x,z){
  const e=0.08;
  const dx=terrainHeight(x+e,z)-terrainHeight(x-e,z);
  const dz=terrainHeight(x,z+e)-terrainHeight(x,z-e);
  return new THREE.Vector3(-dx,2*e,-dz).normalize();
}

const terrainGeo=new THREE.PlaneGeometry(64,64,140,140);
terrainGeo.rotateX(-Math.PI/2);
{
  const pos=terrainGeo.attributes.position;
  const colors=[];
  const c=new THREE.Color();
  const grass=new THREE.Color(0x768052);
  const dry=new THREE.Color(0xa89561);
  const sand=new THREE.Color(0xb59a69);
  const basin=new THREE.Color(0x736d4d);
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),y=terrainHeight(x,z),r=Math.hypot(x,z);
    pos.setY(i,y);
    const n=0.5+0.5*Math.sin(x*3.17+z*1.71)*Math.sin(z*2.3-x*.7);
    if(r<2.45)c.copy(basin).lerp(sand,clamp((y+0.65)/0.8,0,1));
    else if(r<3.4)c.copy(sand).lerp(dry,n*.35);
    else c.copy(dry).lerp(grass,.46+.34*n);
    c.multiplyScalar((.91+n*.13)*.54);
    colors.push(c.r,c.g,c.b);
  }
  terrainGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  terrainGeo.computeVertexNormals();
}
const terrain=new THREE.Mesh(terrainGeo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0}));
terrain.receiveShadow=true;
scene.add(terrain);

function makeCoat(seed,calf){
  const size=512;
  const cv=document.createElement('canvas');cv.width=cv.height=size;
  const ctx=cv.getContext('2d');
  const img=ctx.createImageData(size,size);
  const rand=mulberry32(seed);
  const cols=calf?7:8,rows=calf?9:11;
  const sites=[];
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    sites.push({
      x:(x+.16+rand()*.68)*size/cols,
      y:(y+.16+rand()*.68)*size/rows,
      shade:(rand()-.5)*28,
      warm:(rand()-.5)*12
    });
  }
  const cream=calf?[224,192,137]:[218,183,119];
  const patch=calf?[145,86,40]:[105,56,25];
  const data=img.data;
  for(let py=0;py<size;py++){
    for(let px=0;px<size;px++){
      let d1=1e9,d2=1e9,nearest=0;
      for(let i=0;i<sites.length;i++){
        const dx=px-sites[i].x,dy=py-sites[i].y;
        const d=dx*dx+dy*dy;
        if(d<d1){d2=d1;d1=d;nearest=i;}
        else if(d<d2)d2=d;
      }
      const edge=Math.sqrt(d2)-Math.sqrt(d1);
      const s=sites[nearest];
      const grain=(rand()-.5)*7;
      let r,g,b;
      if(edge<3.1){
        const f=clamp(edge/3.1,0,1);
        r=cream[0]+grain-f*5;g=cream[1]+grain-f*4;b=cream[2]+grain-f*2;
      }else{
        const f=clamp((edge-3.1)/8,0,1);
        r=patch[0]+s.shade+s.warm+grain+f*9;
        g=patch[1]+s.shade*.65+grain+f*6;
        b=patch[2]+s.shade*.35+grain+f*3;
      }
      const k=(py*size+px)*4;
      data[k]=clamp(r,0,255);data[k+1]=clamp(g,0,255);data[k+2]=clamp(b,0,255);data[k+3]=255;
    }
  }
  ctx.putImageData(img,0,0);
  const tex=new THREE.CanvasTexture(cv);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.encoding=THREE.sRGBEncoding;
  tex.anisotropy=renderer.capabilities.getMaxAnisotropy();
  return tex;
}

function standardSkin(tex,calf){
  return new THREE.MeshStandardMaterial({
    map:tex,bumpMap:tex,bumpScale:calf?0.009:0.014,roughness:.91,metalness:0
  });
}

function ellipsoid(mat,sx,sy,sz,segments){
  const m=new THREE.Mesh(new THREE.SphereGeometry(1,segments||28,Math.max(12,(segments||28)*3/4|0)),mat);
  m.scale.set(sx,sy,sz);m.castShadow=true;m.receiveShadow=true;
  return m;
}
function limbMesh(rTop,rBottom,length,mat){
  const g=new THREE.CylinderGeometry(rTop,rBottom,length,12,5,false);
  g.translate(0,-length/2,0);
  const m=new THREE.Mesh(g,mat);m.castShadow=true;m.receiveShadow=true;
  return m;
}
function branchBetween(a,b,r,mat){
  const d=new THREE.Vector3().subVectors(b,a);
  const m=new THREE.Mesh(new THREE.CylinderGeometry(r*.68,r,d.length(),9,2),mat);
  m.position.copy(a).add(b).multiplyScalar(.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize());
  m.castShadow=true;m.receiveShadow=true;
  return m;
}

function makeTorso(p){
  const rings=42,sides=32,pos=[],uv=[],idx=[];
  for(let i=0;i<=rings;i++){
    const z=-p.bodyLength/2+p.bodyLength*i/rings;
    const q=z/(p.bodyLength/2);
    const envelope=Math.sqrt(Math.max(0,1-q*q));
    const front=clamp(q*.5+.5,0,1);
    const rx=p.bodyWidth*.5*envelope*(.88+.17*front);
    const ry=p.bodyHeight*.5*envelope*(.87+.17*Math.sin(front*Math.PI*.75));
    const cy=.09*q+.08*front;
    for(let j=0;j<=sides;j++){
      const a=j/sides*Math.PI*2;
      const cs=Math.cos(a),sn=Math.sin(a);
      const x=rx*Math.sign(cs)*Math.pow(Math.abs(cs),.84);
      const y=cy+ry*Math.sign(sn)*Math.pow(Math.abs(sn),.90);
      pos.push(x,y,z);uv.push(j/sides,i/rings);
    }
  }
  for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
    const a=i*(sides+1)+j,b=a+sides+1;
    idx.push(a,b,a+1,b,b+1,a+1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeVertexNormals();
  const m=new THREE.Mesh(g,p.skin);m.castShadow=true;m.receiveShadow=true;
  return m;
}

function makeNeck(p){
  const rings=30,sides=24,pos=[],uv=[],idx=[];
  for(let i=0;i<=rings;i++){
    const v=i/rings,y=v*p.neckLength;
    const r=lerp(p.neckBottom,p.neckTop,Math.pow(v,.82));
    const cz=.075*Math.sin(v*Math.PI);
    for(let j=0;j<=sides;j++){
      const a=j/sides*Math.PI*2;
      pos.push(Math.cos(a)*r,y,cz+Math.sin(a)*r*.78);
      uv.push(j/sides,v*1.7);
    }
  }
  for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
    const a=i*(sides+1)+j,b=a+sides+1;
    idx.push(a,b,a+1,b,b+1,a+1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeVertexNormals();
  const m=new THREE.Mesh(g,p.skin);m.castShadow=true;m.receiveShadow=true;
  return m;
}

const hoofGeo=new THREE.SphereGeometry(1,12,8);
const DOWN=new THREE.Vector3(0,-1,0);

class Giraffe{
  constructor(p,seed){
    this.p=p;
    this.root=new THREE.Group();
    this.bodyRig=new THREE.Group();
    this.root.add(this.bodyRig);
    this.bodyPivot=new THREE.Group();
    this.bodyPivot.position.y=p.bodyY;
    this.bodyRig.add(this.bodyPivot);

    const coat=makeCoat(seed,p.calf);
    const legTex=coat.clone();legTex.needsUpdate=true;legTex.repeat.set(1,1.65);
    p.skin=standardSkin(coat,p.calf);
    p.legSkin=standardSkin(legTex,p.calf);
    p.maneMat=new THREE.MeshStandardMaterial({color:p.calf?0x6f4528:0x4c301d,roughness:1});
    p.muzzleMat=new THREE.MeshStandardMaterial({color:p.calf?0x9b7250:0x71543d,roughness:1});
    p.darkMat=new THREE.MeshStandardMaterial({color:0x241b15,roughness:.8});
    p.hoofMat=new THREE.MeshStandardMaterial({color:0x292826,roughness:.78});

    this.bodyPivot.add(makeTorso(p));
    const chest=ellipsoid(p.skin,p.bodyWidth*.47,p.bodyHeight*.48,p.bodyLength*.28,30);
    chest.position.set(0,.03,p.bodyLength*.32);
    this.bodyPivot.add(chest);
    const rump=ellipsoid(p.skin,p.bodyWidth*.44,p.bodyHeight*.43,p.bodyLength*.25,28);
    rump.position.set(0,.02,-p.bodyLength*.34);
    this.bodyPivot.add(rump);

    this.neck=new THREE.Group();
    this.neck.position.set(0,p.neckBaseY-p.bodyY,p.neckBaseZ);
    this.bodyPivot.add(this.neck);
    this.neck.add(makeNeck(p));

    const maneCount=p.calf?12:20;
    for(let i=0;i<maneCount;i++){
      const v=(i+.4)/maneCount;
      const mane=new THREE.Mesh(new THREE.ConeGeometry(p.calf?.045:.065,p.calf?.15:.22,5),p.maneMat);
      mane.position.set(0,v*p.neckLength,-lerp(p.neckBottom,p.neckTop,v)*.79-.025);
      mane.rotation.x=-0.22;
      mane.castShadow=true;
      this.neck.add(mane);
    }

    this.head=new THREE.Group();
    this.head.position.set(0,p.neckLength,0);
    this.neck.add(this.head);
    const h=p.headScale;
    const skull=ellipsoid(p.skin,.24*h,.25*h,.43*h,28);
    skull.position.set(0,0,.23*h);this.head.add(skull);
    const muzzle=ellipsoid(p.muzzleMat,.24*h,.18*h,.30*h,26);
    muzzle.position.set(0,-.07*h,.57*h);this.head.add(muzzle);
    const chin=ellipsoid(p.muzzleMat,.19*h,.10*h,.22*h,20);
    chin.position.set(0,-.19*h,.53*h);this.head.add(chin);

    const eyeMat=new THREE.MeshStandardMaterial({color:0x100d09,roughness:.12,metalness:.15});
    const eyeShine=new THREE.MeshBasicMaterial({color:0xffffff});
    for(const side of [-1,1]){
      const eye=ellipsoid(eyeMat,.043*h,.047*h,.032*h,16);
      eye.position.set(side*.215*h,.055*h,.38*h);this.head.add(eye);
      const shine=ellipsoid(eyeShine,.010*h,.010*h,.008*h,10);
      shine.position.set(side*.242*h,.073*h,.398*h);this.head.add(shine);
      const nostril=ellipsoid(p.darkMat,.027*h,.018*h,.014*h,12);
      nostril.position.set(side*.115*h,-.045*h,.845*h);this.head.add(nostril);

      const oss=new THREE.Group();
      oss.position.set(side*.115*h,.22*h,.04*h);
      const horn=new THREE.Mesh(new THREE.CylinderGeometry(.035*h,.047*h,.25*h,10),p.skin);
      horn.position.y=.12*h;horn.castShadow=true;oss.add(horn);
      const tip=ellipsoid(p.darkMat,.047*h,.052*h,.047*h,12);
      tip.position.y=.255*h;oss.add(tip);
      this.head.add(oss);

      const ear=new THREE.Group();
      ear.position.set(side*.23*h,.12*h,.03*h);
      const earMesh=ellipsoid(p.skin,.17*h,.065*h,.105*h,18);
      earMesh.rotation.z=side*.35;
      earMesh.position.x=side*.10*h;
      ear.add(earMesh);
      const inner=ellipsoid(p.muzzleMat,.105*h,.025*h,.063*h,14);
      inner.position.set(side*.11*h,.012*h,.02*h);
      inner.rotation.z=side*.35;ear.add(inner);
      ear.rotation.y=side*.45;
      this.head.add(ear);
      if(side<0)this.earL=ear;else this.earR=ear;
    }
    this.mouth=new THREE.Object3D();
    this.mouth.position.set(0,-.15*h,.85*h);
    this.head.add(this.mouth);

    this.tail=new THREE.Group();
    this.tail.position.set(0,.28,-p.bodyLength*.43);
    this.bodyPivot.add(this.tail);
    const tailLen=p.calf?.47:.96;
    const tailMesh=limbMesh(p.calf?.027:.041,p.calf?.020:.026,tailLen,p.skin);
    this.tail.add(tailMesh);
    const tuft=ellipsoid(p.maneMat,p.calf?.07:.10,p.calf?.15:.23,p.calf?.065:.09,14);
    tuft.position.y=-tailLen-.08;this.tail.add(tuft);
    this.tail.rotation.x=.34;

    const x=p.bodyWidth*.34,frontZ=p.bodyLength*.29,hindZ=-p.bodyLength*.30;
    this.legs=[
      {name:'LH',x:-x,z:hindZ,hipY:p.bodyY+.08,front:false,phase:0},
      {name:'LF',x:-x,z:frontZ,hipY:p.bodyY+.18,front:true,phase:.25},
      {name:'RH',x:x,z:hindZ,hipY:p.bodyY+.08,front:false,phase:.5},
      {name:'RF',x:x,z:frontZ,hipY:p.bodyY+.18,front:true,phase:.75}
    ];
    for(const leg of this.legs){
      leg.upper=new THREE.Group();this.root.add(leg.upper);
      const upper=limbMesh(p.legTop,p.legTop*.68,p.legL1,p.legSkin);
      leg.upper.add(upper);
      const joint=ellipsoid(p.legSkin,p.legTop*.83,p.legTop*.83,p.legTop*.83,16);
      joint.position.y=-p.legL1;leg.upper.add(joint);
      leg.lower=new THREE.Group();leg.lower.position.y=-p.legL1;leg.upper.add(leg.lower);
      leg.lower.add(limbMesh(p.legTop*.66,p.legBottom,p.legL2,p.legSkin));
      const ankle=ellipsoid(p.legSkin,p.legBottom*1.16,p.legBottom*1.16,p.legBottom*1.16,14);
      ankle.position.y=-p.legL2;leg.lower.add(ankle);

      leg.hoof=new THREE.Group();this.root.add(leg.hoof);
      const hw=p.hoofH;
      for(const side of [-1,1]){
        const toe=new THREE.Mesh(hoofGeo,p.hoofMat);
        toe.scale.set(hw*.47,hw*.46,hw*.72);
        toe.position.set(side*hw*.25,hw*.43,hw*.10);
        toe.castShadow=true;toe.receiveShadow=true;
        leg.hoof.add(toe);
      }
      leg.mode='stance';leg.anchor=null;leg.foot=null;leg.swingStart=null;
    }
    this.yaw=0;
    this.gaitPhaseVisual=0;
    scene.add(this.root);
  }

  homeWorld(leg){
    const c=Math.cos(this.yaw),s=Math.sin(this.yaw);
    const spread=this.p.calf?.10:.24;
    const x=leg.x+Math.sign(leg.x)*spread*this.currentLower;
    const stride=(leg.front?(this.p.calf?.08:.50):(this.p.calf?-.06:-.30));
    const z=leg.z+stride*this.currentLower;
    return {
      x:this.root.position.x+c*x+s*z,
      z:this.root.position.z-s*x+c*z,
      y:0
    };
  }

  resetFeet(){
    for(const leg of this.legs){
      leg.phase=leg.phase-.0;
      leg.mode='stance';leg.anchor=null;leg.foot=null;leg.swingStart=null;
    }
  }

  applyPose(t,dt,pose,velocity){
    const p=this.p;
    this.yaw=pose.yaw;
    this.currentLower=pose.lower;
    this.root.position.set(pose.x,terrainHeight(pose.x,pose.z),pose.z);
    this.root.rotation.y=pose.yaw;
    const speed=Math.hypot(velocity.x,velocity.z);
    this.gaitPhaseVisual+=dt*speed;
    const bob=speed>.03?Math.sin(this.gaitPhaseVisual*8.5)*(p.calf?.018:.030)*clamp(speed,0,1):0;
    const stumble=pose.stumble||0;
    this.bodyPivot.position.set(0,p.bodyY+bob-pose.crouch-.22*stumble,0);
    this.bodyPivot.rotation.set(pose.pitch||0,0,pose.roll||0);

    const neckAngle=lerp(p.restNeck,p.drinkNeck,pose.lower)+.022*Math.sin(t*7.3)*pose.lower+.30*stumble;
    this.neck.rotation.x=neckAngle;
    this.neck.rotation.z=pose.neckRoll||0;
    const restHead=-0.17;
    const drinkHead=Math.PI/2-p.drinkNeck+.02*Math.sin(t*9.1);
    this.head.rotation.x=lerp(restHead,drinkHead,pose.lower)+.28*stumble;
    this.head.rotation.z=-pose.roll*.45;
    this.tail.rotation.x=.34+.06*Math.sin(Math.PI*2*6*t/18)+.08*pose.lower;
    this.tail.rotation.z=.10*Math.sin(Math.PI*2*4*t/18)+.06*Math.sin(Math.PI*2*12*t/18);
    this.earL.rotation.x=.09*Math.sin(Math.PI*2*8*t/18);
    this.earR.rotation.x=.09*Math.sin(Math.PI*2*8*t/18+1.3);
    this.earL.rotation.z=-.08*Math.sin(Math.PI*2*5*t/18);
    this.earR.rotation.z=.08*Math.sin(Math.PI*2*5*t/18);

    this.updateLegs(dt,velocity,stumble,pose.shifting);
  }

  updateLegs(dt,velocity,stumble,shifting){
    const p=this.p,speed=Math.hypot(velocity.x,velocity.z);
    const moving=speed>.045||Math.abs(velocity.turn||0)>.08||!!shifting;
    for(const leg of this.legs){
      let home=this.homeWorld(leg);
      home.y=terrainHeight(home.x,home.z);
      if(!leg.anchor){leg.anchor={...home};leg.foot={...home};leg.phase=leg.phase;}
      if(moving)leg.phase+=dt/p.strideDuration;
      else if(leg.mode==='swing')leg.phase+=dt/p.strideDuration;

      if(leg.mode==='stance'){
        if(moving&&leg.phase>=p.duty){
          leg.mode='swing';
          leg.swingStart={...leg.anchor};
        }else{
          leg.foot={...leg.anchor};
        }
      }
      if(leg.mode==='swing'){
        if(leg.phase>=1){
          leg.phase-=1;
          leg.mode='stance';
          leg.anchor={...home};
          leg.foot={...home};
        }else{
          const u=clamp((leg.phase-p.duty)/(1-p.duty),0,1);
          const ue=ease(u);
          const remain=(1-u)*p.strideDuration*(1-p.duty);
          const tx=home.x+velocity.x*remain*.62;
          const tz=home.z+velocity.z*remain*.62;
          const ty=terrainHeight(tx,tz);
          const lift=Math.sin(Math.PI*u)*p.stepHeight*clamp(.45+speed*.55,0,1);
          leg.foot={
            x:lerp(leg.swingStart.x,tx,ue),
            z:lerp(leg.swingStart.z,tz,ue),
            y:lerp(leg.swingStart.y,ty,ue)+lift
          };
        }
      }
    }

    for(const leg of this.legs){
      const base=new THREE.Vector3(leg.x,leg.hipY-p.bodyY,leg.z);
      base.applyEuler(this.bodyPivot.rotation).add(this.bodyPivot.position);
      const f=this.worldToRoot(leg.foot.x,leg.foot.y,leg.foot.z);
      if(stumble>0&&leg.name==='RF'){
        f.y+=.38*stumble;
        f.z+=.25*stumble;
      }
      this.solveLeg(leg,base,new THREE.Vector3(f.x,f.y+p.hoofH,f.z));
      leg.hoof.position.set(f.x,f.y,f.z);
      const n=terrainNormal(leg.foot.x,leg.foot.z);
      const c=Math.cos(this.yaw),s=Math.sin(this.yaw);
      const nl=new THREE.Vector3(c*n.x-s*n.z,n.y,s*n.x+c*n.z).normalize();
      leg.hoof.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),nl);
    }
  }

  worldToRoot(x,y,z){
    const dx=x-this.root.position.x,dz=z-this.root.position.z;
    const c=Math.cos(this.yaw),s=Math.sin(this.yaw);
    return {x:c*dx-s*dz,y:y-this.root.position.y,z:s*dx+c*dz};
  }

  solveLeg(leg,hip,foot){
    const p=this.p;
    const delta=new THREE.Vector3().subVectors(foot,hip);
    let dist=delta.length();
    dist=clamp(dist,Math.abs(p.legL1-p.legL2)+.005,p.legL1+p.legL2-.005);
    const dir=delta.normalize();
    const bend=new THREE.Vector3(0,0,leg.front?1:-1);
    bend.addScaledVector(dir,-bend.dot(dir));
    if(bend.lengthSq()<.001)bend.set(leg.front?-1:1,0,0);
    bend.normalize();
    const a=(p.legL1*p.legL1-p.legL2*p.legL2+dist*dist)/(2*dist);
    const h=Math.sqrt(Math.max(0,p.legL1*p.legL1-a*a));
    const knee=new THREE.Vector3().copy(hip).addScaledVector(dir,a).addScaledVector(bend,h);
    const upperDir=new THREE.Vector3().subVectors(knee,hip).normalize();
    const lowerDir=new THREE.Vector3().subVectors(foot,knee).normalize();
    const q1=new THREE.Quaternion().setFromUnitVectors(DOWN,upperDir);
    const q2=new THREE.Quaternion().setFromUnitVectors(DOWN,lowerDir);
    leg.upper.position.copy(hip);
    leg.upper.quaternion.copy(q1);
    leg.lower.quaternion.copy(q1.clone().invert().multiply(q2));
  }
}

const adult={
  calf:false,bodyLength:2.65,bodyWidth:1.0,bodyHeight:1.30,bodyY:3.25,
  neckBaseY:3.72,neckBaseZ:.83,neckLength:2.25,neckBottom:.34,neckTop:.19,
  headScale:1,legL1:1.88,legL2:1.95,legTop:.145,legBottom:.078,hoofH:.22,
  restNeck:.30,drinkNeck:2.84,strideDuration:1.58,stepHeight:.22,duty:.68
};
const calf={
  calf:true,bodyLength:1.48,bodyWidth:.64,bodyHeight:.78,bodyY:1.52,
  neckBaseY:1.83,neckBaseZ:.46,neckLength:.94,neckBottom:.20,neckTop:.13,
  headScale:.72,legL1:1.0,legL2:1.04,legTop:.094,legBottom:.051,hoofH:.14,
  restNeck:.38,drinkNeck:2.74,strideDuration:1.08,stepHeight:.14,duty:.67
};
const mother=new Giraffe(adult,7319);
const baby=new Giraffe(calf,99173);

function motherPose(t){
  let x=-6,z=-1.3,yaw=Math.PI/2,lower=0;
  if(t>.8&&t<5)x=lerp(-6,-3.35,easeRange(.8,5,t));
  else if(t>=5)x=-3.35;
  if(t>=10.5&&t<11.7)yaw=Math.PI/2+Math.PI*easeRange(10.5,11.7,t);
  else if(t>=11.7&&t<16.5){yaw=Math.PI*1.5;x=lerp(-3.35,-6,easeRange(11.7,16.5,t));}
  else if(t>=16.5){yaw=Math.PI*1.5-Math.PI*easeRange(16.5,18,t);x=-6;}
  if(t>=5&&t<6)lower=easeRange(5,6,t);
  else if(t>=6&&t<9)lower=1;
  else if(t>=9&&t<10.5)lower=1-easeRange(9,10.5,t);
  const drink=lower;
  const shifting=(t>=5&&t<6)||(t>=9&&t<10.5);
  return {x,z,yaw,lower,crouch:.95*lower,pitch:.015*Math.sin(t*1.7)*drink,roll:0,shifting};
}
function calfPose(t){
  let x=-8.2,z=1.35,yaw=Math.PI/2,lower=0;
  if(t>1.3&&t<5.8)x=lerp(-8.2,-2.75,easeRange(1.3,5.8,t));
  else if(t>=5.8)x=-2.75;
  if(t>=11&&t<12.2)yaw=Math.PI/2+Math.PI*easeRange(11,12.2,t);
  else if(t>=12.2&&t<17){yaw=Math.PI*1.5;x=lerp(-2.75,-8.2,easeRange(12.2,17,t));}
  else if(t>=17){yaw=Math.PI*1.5-Math.PI*easeRange(17,18,t);x=-8.2;}
  if(t>=6.1&&t<6.9)lower=easeRange(6.1,6.9,t);
  else if(t>=6.9&&t<8.8)lower=1;
  else if(t>=8.8&&t<9.8)lower=1-easeRange(8.8,9.8,t);
  const stumble=easeRange(3.5,3.88,t)*(1-easeRange(4.45,5.3,t));
  const recover=easeRange(4.15,4.5,t)*(1-easeRange(4.5,5.35,t));
  return {
    x,z,yaw,lower,crouch:(.58*lower+.14*stumble),
    pitch:.25*stumble-.085*Math.sin(recover*Math.PI*2.3)*recover,
    roll:.26*stumble+.075*Math.sin(recover*Math.PI*2.3)*recover,
    neckRoll:.14*stumble,
    stumble,
    shifting:(t>=6.1&&t<6.9)||(t>=8.8&&t<9.8)
  };
}

function poseVelocity(fn,t,pose){
  const e=.035;
  const a=fn(Math.max(0,t-e)),b=fn(Math.min(18,t+e));
  const dt=Math.min(18,t+e)-Math.max(0,t-e)||e;
  let dyaw=b.yaw-a.yaw;
  dyaw=Math.atan2(Math.sin(dyaw),Math.cos(dyaw));
  return {x:(b.x-a.x)/dt,z:(b.z-a.z)/dt,yaw:pose.yaw,turn:dyaw/dt};
}

// Procedural water with expanding contact ripples.
const MAX_RIPPLES=18;
const rippleData=Array.from({length:MAX_RIPPLES},()=>new THREE.Vector4(-100,-100,-100,0));
let rippleCursor=0;
function addRipple(x,z,t,strength){
  const r=rippleData[rippleCursor];
  r.set(x,z,t,strength||1);
  rippleCursor=(rippleCursor+1)%MAX_RIPPLES;
}
const waterUniforms={
  uTime:{value:0},
  uRipples:{value:rippleData}
};
const waterMat=new THREE.ShaderMaterial({
  uniforms:waterUniforms,
  transparent:true,depthWrite:false,side:THREE.DoubleSide,
  extensions:{derivatives:true},
  vertexShader:`
    uniform float uTime;
    uniform vec4 uRipples[${MAX_RIPPLES}];
    varying vec3 vWorld;
    varying vec2 vLocal;
    varying float vWave;
    void main(){
      vLocal=position.xy;
      vec4 wp=modelMatrix*vec4(position,1.);
      vec2 xz=wp.xz;
      float h=0.;
      for(int i=0;i<${MAX_RIPPLES};i++){
        vec4 r=uRipples[i];
        float age=uTime-r.z;
        if(age>0.&&age<4.5&&r.w>.001){
          float d=distance(xz,r.xy);
          float front=age*1.12;
          float envelope=exp(-pow((d-front)*2.1,2.))*exp(-age*.72);
          float capillary=sin(d*20.-age*9.)*.5+.5;
          h+=r.w*envelope*(.022*sin(d*17.-age*8.)+.010*capillary);
        }
      }
      h+=.006*sin(xz.x*3.2+uTime*1.04719755)*sin(xz.y*2.7-uTime*.6981317);
      vec3 p=position;p.z+=h;
      vWave=h;
      vec4 world=modelMatrix*vec4(p,1.);
      vWorld=world.xyz;
      gl_Position=projectionMatrix*viewMatrix*world;
    }`,
  fragmentShader:`
    uniform float uTime;
    varying vec3 vWorld;
    varying vec2 vLocal;
    varying float vWave;
    void main(){
      float r=length(vLocal);
      float edge=2.46+.035*sin(atan(vLocal.y,vLocal.x)*13.);
      if(r>edge)discard;
      vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
      if(n.y<0.)n=-n;
      vec3 viewDir=normalize(cameraPosition-vWorld);
      float fres=pow(1.-max(dot(n,viewDir),0.),3.);
      vec3 deep=vec3(.10,.25,.25);
      vec3 shallow=vec3(.30,.43,.34);
      vec3 col=mix(deep,shallow,clamp(.6+vWave*8.,0.,1.));
      col=mix(col,vec3(.64,.75,.72),fres*.62);
      vec3 lightDir=normalize(vec3(-.45,.8,.3));
      float spec=pow(max(dot(reflect(-lightDir,n),viewDir),0.),90.);
      col+=vec3(1.,.89,.62)*spec*.9;
      float rim=smoothstep(edge-.12,edge,r);
      col=mix(col,vec3(.47,.43,.28),rim*.45);
      gl_FragColor=vec4(col,.80);
    }`
});
const water=new THREE.Mesh(new THREE.PlaneGeometry(5.4,5.4,88,88),waterMat);
water.rotation.x=-Math.PI/2;
water.position.y=.055;
water.renderOrder=2;
scene.add(water);

// Drips are small ballistic meshes; hits create the same water ripples.
const dropGeo=new THREE.SphereGeometry(1,8,6);
const dropMat=new THREE.MeshPhysicalMaterial({color:0xa9d4d5,transparent:true,opacity:.72,roughness:.08,metalness:0});
const drops=[];
for(let i=0;i<34;i++){
  const m=new THREE.Mesh(dropGeo,dropMat);
  m.visible=false;scene.add(m);
  drops.push({mesh:m,vel:new THREE.Vector3(),active:false});
}
let dropCursor=0;
function spawnDrop(pos,t){
  const d=drops[dropCursor];dropCursor=(dropCursor+1)%drops.length;
  d.active=true;d.mesh.visible=true;d.mesh.position.copy(pos);
  const rnd=mulberry32((t*10000+dropCursor*71)|0);
  const sz=mother.p.calf?.02:.035;
  d.mesh.scale.set(sz*(.7+rnd()*.4),sz*(1.1+rnd()*.7),sz*(.7+rnd()*.4));
  d.vel.set((rnd()-.42)*.18,(rnd()-.5)*.08+.06,(rnd()-.5)*.18);
}
function resetDrops(){for(const d of drops){d.active=false;d.mesh.visible=false;}}
function updateDrops(dt,t){
  for(const d of drops){
    if(!d.active)continue;
    d.vel.y-=9.81*dt;
    d.mesh.position.addScaledVector(d.vel,dt);
    const p=d.mesh.position,r=Math.hypot(p.x,p.z);
    if(p.y<=.07&&r<2.5){addRipple(p.x,p.z,t,.7);d.active=false;d.mesh.visible=false;}
    else if(p.y<terrainHeight(p.x,p.z)+.015||p.y<-2){d.active=false;d.mesh.visible=false;}
  }
}

const dust=[];
for(let i=0;i<20;i++){
  const mat=new THREE.MeshLambertMaterial({color:0xb6a076,transparent:true,opacity:0,depthWrite:false});
  const m=new THREE.Mesh(dropGeo,mat);m.visible=false;scene.add(m);
  dust.push({mesh:m,vel:new THREE.Vector3(),age:0,life:1,active:false});
}
let dustCursor=0;
function spawnDust(pos){
  const rnd=mulberry32(4401+dustCursor*19);
  for(let k=0;k<7;k++){
    const d=dust[dustCursor];dustCursor=(dustCursor+1)%dust.length;
    d.active=true;d.age=0;d.life=.65+rnd()*.55;d.mesh.visible=true;
    d.mesh.position.copy(pos);
    d.mesh.position.x+=(rnd()-.5)*.18;d.mesh.position.z+=(rnd()-.5)*.18;
    const s=.05+rnd()*.09;d.mesh.scale.set(s,s*.65,s);
    d.vel.set((rnd()-.5)*.32,.12+rnd()*.23,(rnd()-.5)*.32);
    d.mesh.material.opacity=.24;
  }
}
function updateDust(dt){
  for(const d of dust){
    if(!d.active)continue;
    d.age+=dt;
    if(d.age>=d.life){d.active=false;d.mesh.visible=false;continue;}
    d.vel.y+=.035*dt;
    d.mesh.position.addScaledVector(d.vel,dt);
    d.mesh.scale.multiplyScalar(1+dt*.7);
    d.mesh.material.opacity=.24*Math.pow(1-d.age/d.life,1.5);
  }
}
function resetDust(){for(const d of dust){d.active=false;d.mesh.visible=false;}}

// Sparse savanna details, all generated from primitives.
const rng=mulberry32(20261215);
const trunkMat=new THREE.MeshStandardMaterial({color:0x6c5435,roughness:1});
const leafMats=[0x52613b,0x647044,0x475a35].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:1}));
function acacia(x,z,s){
  const g=new THREE.Group();g.position.set(x,terrainHeight(x,z),z);
  const h=2.8*s;
  const trunk=branchBetween(new THREE.Vector3(0,0,0),new THREE.Vector3(.18*s,h*.55,-.1*s),.22*s,trunkMat);
  g.add(trunk);
  const top=new THREE.Vector3(.18*s,h*.55,-.1*s);
  const ends=[new THREE.Vector3(-1.25*s,h, .15*s),new THREE.Vector3(.3*s,h*1.06,.65*s),new THREE.Vector3(1.35*s,h*.92,-.25*s),new THREE.Vector3(.1*s,h*.94,-1.05*s)];
  for(let i=0;i<ends.length;i++){
    g.add(branchBetween(top,ends[i],.10*s,trunkMat));
    const crown=ellipsoid(leafMats[i%leafMats.length],1.25*s,.34*s,.92*s,16);
    crown.position.copy(ends[i]);crown.position.y+=.15*s;crown.rotation.y=i*.8;
    g.add(crown);
  }
  scene.add(g);
}
acacia(-8,-5.5,1.2);acacia(6.5,-6.2,1.0);acacia(8.5,4.8,.92);acacia(-8.5,6.2,.82);acacia(2.8,-10.5,.72);

const rockGeo=new THREE.DodecahedronGeometry(1,0);
const rockMat=new THREE.MeshStandardMaterial({color:0x7d7460,roughness:1});
for(let i=0;i<24;i++){
  const a=rng()*Math.PI*2,r=3.2+rng()*15;
  const x=Math.cos(a)*r,z=Math.sin(a)*r;
  const m=new THREE.Mesh(rockGeo,rockMat);
  const s=.10+rng()*.32;
  m.position.set(x,terrainHeight(x,z)+s*.35,z);
  m.scale.set(s*(1+rng()),s*.6,s*(.8+rng()*.6));
  m.rotation.set(rng(),rng()*6.28,rng());m.castShadow=true;m.receiveShadow=true;
  scene.add(m);
}
const grassGeo=new THREE.ConeGeometry(.045,.55,3);
grassGeo.translate(0,.275,0);
const grassMat=new THREE.MeshStandardMaterial({color:0x7c7c45,roughness:1});
const grass=new THREE.InstancedMesh(grassGeo,grassMat,720);
{
  const dummy=new THREE.Object3D();
  for(let i=0;i<720;i++){
    const a=rng()*Math.PI*2,r=3.0+Math.sqrt(rng())*20;
    const x=Math.cos(a)*r,z=Math.sin(a)*r;
    dummy.position.set(x,terrainHeight(x,z),z);
    dummy.rotation.set((rng()-.5)*.22,rng()*Math.PI*2,(rng()-.5)*.22);
    const s=.55+rng()*.9;dummy.scale.set(s,s,s);
    dummy.updateMatrix();grass.setMatrixAt(i,dummy.matrix);
  }
}
grass.receiveShadow=true;scene.add(grass);
const reedMat=new THREE.MeshStandardMaterial({color:0x71633a,roughness:1});
for(let i=0;i<58;i++){
  const a=rng()*Math.PI*2,r=2.35+rng()*.40;
  const x=Math.cos(a)*r,z=Math.sin(a)*r;
  const h=.35+rng()*.55;
  const reed=new THREE.Mesh(new THREE.CylinderGeometry(.012,.022,h,5),reedMat);
  reed.position.set(x,terrainHeight(x,z)+h/2,z);
  reed.rotation.z=(rng()-.5)*.18;reed.castShadow=true;
  scene.add(reed);
}

let lastT=0,previousAnimT=0,nextMotherRipple=0,nextCalfRipple=0,dripTimer=0;
const clock=new THREE.Clock();
const tmpMouth=new THREE.Vector3();
const tmpCalfMouth=new THREE.Vector3();
const duration=18;

function resetLoop(){
  for(const r of rippleData)r.set(-100,-100,-100,0);
  rippleCursor=0;resetDrops();resetDust();
  nextMotherRipple=0;nextCalfRipple=0;dripTimer=0;
}

function animate(){
  requestAnimationFrame(animate);
  clock.getDelta();
  const elapsed=clock.elapsedTime;
  const t=elapsed%duration;
  if(t<lastT)resetLoop();
  const frameStartT=previousAnimT;
  let dt=t-previousAnimT;
  if(dt<0)dt+=duration;
  dt=Math.min(dt,1);
  previousAnimT=t;
  lastT=t;

  const mp=motherPose(t),cp=calfPose(t);
  const mv=poseVelocity(motherPose,t,mp),cv=poseVelocity(calfPose,t,cp);
  mother.applyPose(t,dt,mp,mv);
  baby.applyPose(t,dt,cp,cv);
  scene.updateMatrixWorld(true);

  mother.mouth.getWorldPosition(tmpMouth);
  baby.mouth.getWorldPosition(tmpCalfMouth);
  if(frameStartT<3.86&&t>=3.86||frameStartT<4.43&&t>=4.43){
    const hoof=baby.legs[3].hoof;
    const p=hoof.localToWorld(new THREE.Vector3(0,0,0));
    spawnDust(p);
  }
  updateDust(dt);
  if(t>6&&t<9.15&&mp.lower>.92&&tmpMouth.y<.48&&t>=nextMotherRipple){
    addRipple(tmpMouth.x,tmpMouth.z,t,1);
    nextMotherRipple=t+.30;
  }
  if(t>6.9&&t<8.8&&cp.lower>.94&&tmpCalfMouth.y<.4&&Math.hypot(tmpCalfMouth.x,tmpCalfMouth.z)<2.55&&t>=nextCalfRipple){
    addRipple(tmpCalfMouth.x,tmpCalfMouth.z,t,.65);
    nextCalfRipple=t+.42;
  }
  for(const animal of [mother,baby]){
    for(const leg of animal.legs){
      const wet=Math.hypot(leg.foot.x,leg.foot.z)<2.44&&leg.foot.y<.07;
      if(wet&&leg.mode==='stance'){
        if(!leg.splash){addRipple(leg.foot.x,leg.foot.z,t,.48);leg.splash=true;}
      }else if(leg.mode==='swing')leg.splash=false;
    }
  }
  if(t>9.0&&t<10.05&&tmpMouth.y<2.2){
    dripTimer-=dt;
    if(dripTimer<=0){spawnDrop(tmpMouth,t);dripTimer=.115;}
  }else dripTimer=Math.min(dripTimer,0);
  updateDrops(dt,t);
  waterUniforms.uTime.value=t;
  renderer.render(scene,camera);
}
resetLoop();
animate();
})();