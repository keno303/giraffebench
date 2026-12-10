'use strict';
/* Walking giraffe — procedural Three.js model.
   Runs from a single index.html opened via file:// (Three.js r128 inlined by build.py).
   Giraffe walk = pacing gait: left fore+hind swing together, right pair opposite. */

// ---------- utils ----------
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const smoothstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
let _seed=20261210>>>0;
function rnd(){_seed|=0;_seed=_seed+0x6D2B79F5|0;let t=Math.imul(_seed^_seed>>>15,1|_seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;}
function rr(a,b){return a+rnd()*(b-a);}

// ---------- renderer / scene ----------
const container=document.getElementById('app');
const errBox=document.getElementById('err');
let renderer;
try{
  renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
}catch(e){
  errBox.style.display='block';
  errBox.textContent='WebGL is not available in this browser, so the giraffe cannot be rendered. Please try a modern browser with hardware acceleration enabled.';
  document.getElementById('loading').style.display='none';
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.setSize(window.innerWidth,window.innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputEncoding=THREE.sRGBEncoding;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.12;
container.appendChild(renderer.domElement);
renderer.domElement.setAttribute('role','img');
renderer.domElement.setAttribute('aria-label','Animated 3D giraffe walking across a savanna. Drag to orbit the camera.');

const scene=new THREE.Scene();
scene.fog=new THREE.Fog(0xe3d3ab,32,108);
const camera=new THREE.PerspectiveCamera(42,window.innerWidth/window.innerHeight,0.1,700);

// URL params (useful for previewing / screenshots): ?view=side&phase=0.3&still=1&speed=0.7
const urlParams=new URLSearchParams(location.search);

// ---------- lights ----------
const hemi=new THREE.HemisphereLight(0xcfe4ff,0xb59a68,0.55);
scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffe2b0,1.3);
sun.position.set(14,21,9);
sun.castShadow=urlParams.get('noshadow')!=='1';
sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left=-16;sun.shadow.camera.right=16;
sun.shadow.camera.top=16;sun.shadow.camera.bottom=-10;
sun.shadow.camera.near=4;sun.shadow.camera.far=70;
sun.shadow.bias=-0.0004;sun.shadow.normalBias=0.03;
scene.add(sun);scene.add(sun.target);
const fill=new THREE.DirectionalLight(0xbcd2ff,0.18);
fill.position.set(-12,8,-10);scene.add(fill);

// ---------- canvas texture helpers ----------
function makeCanvas(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);return c;}
function blobPath(ctx,cx,cy,rad,n){
  const pts=[];
  for(let i=0;i<n;i++){const a=i/n*Math.PI*2;const r=rad*rr(0.72,1.02);pts.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r]);}
  ctx.beginPath();
  for(let i=0;i<n;i++){const p=pts[i],q=pts[(i+1)%n];const mx=(p[0]+q[0])/2,my=(p[1]+q[1])/2;
    if(i===0)ctx.moveTo(mx,my);else ctx.quadraticCurveTo(p[0],p[1],mx,my);}
  ctx.closePath();
}
// Reticulated coat: irregular Voronoi polygons tiling a cream network.
// Seeds on a jittered grid; each cell is clipped by the perpendicular
// bisectors of its neighbours, then shrunk slightly so an even cream
// line separates the patches. Drawn with wrap offsets for seamless tiling.
const coatCanvas=makeCanvas(1024,1024,(ctx,S)=>{
  const grd=ctx.createLinearGradient(0,0,0,S);
  grd.addColorStop(0,'#efdcab');grd.addColorStop(1,'#e9d5a4');
  ctx.fillStyle=grd;ctx.fillRect(0,0,S,S);
  const palette=['#7c3f16','#8a4d1a','#6f360f','#93521f','#7f471a','#8f5722','#753a13','#9a5f28'];
  const cols=10,rows=10,cw=S/cols,ch=S/rows;
  const seeds=[];
  for(let j=0;j<rows;j++){seeds.push([]);for(let i=0;i<cols;i++){
    seeds[j].push([(i+0.5)*cw+(rnd()-0.5)*cw*0.72,(j+0.5)*ch+(rnd()-0.5)*ch*0.72]);
  }}
  function clipHalf(poly,seed,other){
    // keep the side of the perpendicular bisector closer to `seed`
    const mx=(seed[0]+other[0])/2,my=(seed[1]+other[1])/2;
    const dx=other[0]-seed[0],dy=other[1]-seed[1];
    const out=[];
    for(let k=0;k<poly.length;k++){
      const cur=poly[k],nxt=poly[(k+1)%poly.length];
      const dc=(cur[0]-mx)*dx+(cur[1]-my)*dy;
      const dn=(nxt[0]-mx)*dx+(nxt[1]-my)*dy;
      if(dc<=0)out.push(cur);
      if((dc<=0)!==(dn<=0)){
        const t=dc/(dc-dn);
        out.push([cur[0]+(nxt[0]-cur[0])*t,cur[1]+(nxt[1]-cur[1])*t]);
      }
    }
    return out;
  }
  function patchPath(poly,seed,shrink,ox,oy){
    ctx.beginPath();
    poly.forEach((p,k)=>{
      const x=ox+seed[0]+(p[0]-seed[0])*shrink;
      const y=oy+seed[1]+(p[1]-seed[1])*shrink;
      if(k===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    });
    ctx.closePath();
  }
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const seed=seeds[j][i];
    let poly=[[seed[0]-cw*0.85,seed[1]-ch*0.85],[seed[0]+cw*0.85,seed[1]-ch*0.85],
              [seed[0]+cw*0.85,seed[1]+ch*0.85],[seed[0]-cw*0.85,seed[1]+ch*0.85]];
    for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){
      if(di===0&&dj===0)continue;
      const nj=(j+dj+rows)%rows,ni=(i+di+cols)%cols;
      const ns=seeds[nj][ni];
      for(const ox of[-S,0,S])for(const oy of[-S,0,S]){
        poly=clipHalf(poly,seed,[ns[0]+ox,ns[1]+oy]);
        if(poly.length===0)break;
      }
      if(poly.length===0)break;
    }
    if(poly.length<3)continue;
    const shrink=rr(0.87,0.92);
    const col=palette[Math.floor(rnd()*palette.length)];
    ctx.strokeStyle='rgba(92,48,14,0.18)';ctx.lineWidth=2;
    for(const ox of[-S,0,S])for(const oy of[-S,0,S]){
      ctx.fillStyle=col;
      patchPath(poly,seed,shrink,ox,oy);ctx.fill();ctx.stroke();
      ctx.globalAlpha=0.07;ctx.fillStyle='#3c1c07';
      patchPath(poly,seed,shrink*0.80,ox,oy+3);ctx.fill();
      ctx.globalAlpha=1;
    }
  }
  // short fur streaks along the hide
  ctx.lineWidth=1.2;
  for(let k=0;k<2600;k++){
    const x=rnd()*S,y=rnd()*S,l=rr(4,10);
    ctx.strokeStyle=rnd()<0.5?'rgba(255,240,200,0.07)':'rgba(60,30,8,0.07)';
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+rr(-1.5,1.5),y+l);ctx.stroke();
  }
  for(let k=0;k<5200;k++){ctx.fillStyle=rnd()<0.5?'rgba(255,240,200,0.10)':'rgba(70,38,10,0.10)';ctx.fillRect(rnd()*S,rnd()*S,rr(1,3),rr(1,3));}
});
const paleCoatCanvas=makeCanvas(512,512,(ctx,S)=>{
  ctx.fillStyle='#e7d6ab';ctx.fillRect(0,0,S,S);
  const cells=9,cell=S/cells;
  for(let gy=-1;gy<=cells;gy++)for(let gx=-1;gx<=cells;gx++){
    if(rnd()<0.45)continue;
    const cx=(gx+0.5)*cell,cy=(gy+0.5)*cell,rad=cell*rr(0.25,0.4);
    ctx.fillStyle='rgba(146,90,36,0.30)';
    for(const ox of[-S,0,S])for(const oy of[-S,0,S]){blobPath(ctx,cx+ox,cy+oy,rad,8);ctx.fill();}
  }
  for(let i=0;i<2200;i++){ctx.fillStyle=rnd()<0.5?'rgba(255,246,220,0.14)':'rgba(140,105,55,0.10)';ctx.fillRect(rnd()*S,rnd()*S,2,2);}
});
const muzzleCanvas=makeCanvas(256,256,(ctx,S)=>{
  ctx.fillStyle='#cfa87e';ctx.fillRect(0,0,S,S);
  for(let i=0;i<1400;i++){ctx.fillStyle=rnd()<0.5?'rgba(120,80,40,0.12)':'rgba(255,230,190,0.14)';ctx.fillRect(rnd()*S,rnd()*S,rr(1,3),rr(1,3));}
  const cells=5,cell=S/cells;
  for(let gy=0;gy<cells;gy++)for(let gx=0;gx<cells;gx++){if(rnd()<0.5)continue;ctx.fillStyle='rgba(125,76,32,0.16)';blobPath(ctx,(gx+.5)*cell,(gy+.5)*cell,cell*0.32,7);ctx.fill();}
});
function canvasTex(canvas,rx,ry){
  const t=new THREE.CanvasTexture(canvas);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry);
  t.encoding=THREE.sRGBEncoding;t.anisotropy=4;return t;
}

// ---------- materials ----------
// Texture repeats are tuned per body part so patches stay ~12-20 cm everywhere
// (a single repeat on a neck, leg and barrel would shrink/stretch them wildly).
function coatMat(rx,ry,ox,oy,rough){
  const t=canvasTex(coatCanvas,rx,ry);t.offset.set(ox||0,oy||0);
  return new THREE.MeshStandardMaterial({map:t,bumpMap:t,bumpScale:0.35,roughness:rough||0.84});
}
const matCoatBody =coatMat(2,2,0,0,0.82);
const matCoatNeck =coatMat(0.55,0.55,0.13,0.31,0.82);
const matCoatHead =coatMat(2.2,2.2,0.37,0.07,0.85);
const matOssicone =coatMat(0.35,0.5,0.41,0.23,0.8); // mottled fur, patch scale suits the thin shaft
const legCoatMats=[0,1,2,3].map(i=>coatMat(0.55,0.7,i*0.27,i*0.19,0.85));
const matPaleLeg  =new THREE.MeshStandardMaterial({map:canvasTex(paleCoatCanvas,0.7,0.7),color:0xe0cfa1,roughness:0.88});
const matMuzzle   =new THREE.MeshStandardMaterial({map:canvasTex(muzzleCanvas,1,1),roughness:0.78});
const matMane     =new THREE.MeshStandardMaterial({color:0x2b180b,roughness:1.0});
const matHoof     =new THREE.MeshStandardMaterial({color:0x3d2f24,roughness:0.45,metalness:0.05});
const matDark     =new THREE.MeshStandardMaterial({color:0x201209,roughness:0.85});
const matEye      =new THREE.MeshStandardMaterial({color:0x140d07,roughness:0.12,metalness:0.15});
const matInnerEar =new THREE.MeshStandardMaterial({color:0xb0825c,roughness:0.9});

// ---------- small geometry helpers ----------
const unitSphere=new THREE.SphereGeometry(1,28,20);
const unitSphereZ=new THREE.SphereGeometry(1,36,24);unitSphereZ.rotateX(Math.PI/2); // poles along Z (no pinch on top/sides)
function ball(parent,mat,x,y,z,sx,sy,sz,rx,ry,rz){
  const m=new THREE.Mesh(unitSphere,mat);
  m.position.set(x,y,z);m.scale.set(sx,sy,sz);
  if(rx||ry||rz)m.rotation.set(rx||0,ry||0,rz||0);
  parent.add(m);return m;
}
function ballZ(parent,mat,x,y,z,sx,sy,sz,rx,ry,rz){
  const m=new THREE.Mesh(unitSphereZ,mat);
  m.position.set(x,y,z);m.scale.set(sx,sy,sz);
  if(rx||ry||rz)m.rotation.set(rx||0,ry||0,rz||0);
  parent.add(m);return m;
}
function limbBetween(parent,p1,p2,r1,r2,mat){
  const dir=new THREE.Vector3().subVectors(p2,p1);
  const len=dir.length();
  const geo=new THREE.CylinderGeometry(r2,r1,len,8);
  const m=new THREE.Mesh(geo,mat);
  m.position.copy(p1).addScaledVector(dir,0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());
  parent.add(m);return m;
}

// tapered limb segment (pivot at top, extends down local -Y)
function limbGeometry(L,rTop,rMid,rBot){
  const pts=[
    new THREE.Vector2(Math.max(rBot*0.35,0.004),-L),
    new THREE.Vector2(rBot,-L*0.985),
    new THREE.Vector2(rBot*1.08,-L*0.87),
    new THREE.Vector2(rMid,-L*0.55),
    new THREE.Vector2(lerp(rMid,rTop,0.72),-L*0.26),
    new THREE.Vector2(rTop,-L*0.03),
    new THREE.Vector2(rTop*0.78,0.012),
  ];
  return new THREE.LatheGeometry(pts,22);
}
// tapered tube along a curve (for neck / tail). Curve lies in the YZ plane.
function taperedTube(points,r0,r1,radial,tubular,flatX,bulge){
  const curve=new THREE.CatmullRomCurve3(points);
  const pos=[],uv=[],idx=[];
  const c=new THREE.Vector3(),tan=new THREE.Vector3(),n1=new THREE.Vector3(),n2=new THREE.Vector3();
  for(let i=0;i<=tubular;i++){
    const t=i/tubular;
    curve.getPoint(t,c);curve.getTangent(t,tan);
    n1.set(1,0,0);
    n2.crossVectors(tan,n1).normalize();
    n1.crossVectors(n2,tan).normalize();
    let r=lerp(r0,r1,Math.pow(t,0.85));
    if(bulge)r*=1+bulge*Math.exp(-Math.pow((t-0.18)/0.20,2));
    for(let j=0;j<=radial;j++){
      const a=j/radial*Math.PI*2;
      const dx=Math.cos(a)*r*flatX;   // along side axis (n1 ~ X)
      const dy=Math.sin(a)*r;         // along front/back axis (n2, in YZ plane)
      pos.push(c.x+n1.x*dx+n2.x*dy, c.y+n1.y*dx+n2.y*dy, c.z+n1.z*dx+n2.z*dy);
      uv.push(j/radial*2,t*3);
    }
  }
  for(let i=0;i<tubular;i++)for(let j=0;j<radial;j++){
    const a=i*(radial+1)+j,b=a+radial+1;
    idx.push(a,b,a+1,b,b+1,a+1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeVertexNormals();
  return {geometry:g,curve:curve};
}

// ---------- giraffe ----------
const BODY_Y=2.52;               // torso centre height (bodyGroup origin)
const giraffe=new THREE.Group(); // root at ground, identity transform
scene.add(giraffe);
const bodyGroup=new THREE.Group();
bodyGroup.position.set(0,BODY_Y,0);
giraffe.add(bodyGroup);

// Torso: deformed sphere. Poles rotated to front/back so the coat texture
// does not pinch along the spine/belly. Long axis = Z, head toward +Z.
function torsoGeometry(){
  const g=new THREE.SphereGeometry(1,64,48);
  g.rotateX(0.585); // poles toward withers (hidden by neck base) / back-under
  const p=g.attributes.position;
  const v=new THREE.Vector3();
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    const lon=v.z, ny=v.y;
    let x=v.x*0.56*(1-0.13*Math.pow(Math.max(0,-lon),1.4))*(1-0.05*Math.pow(Math.max(0,lon),2));
    let y=v.y*0.74;
    let z=v.z*1.58;
    // sloping back: shoulder/withers peak, dip, lower croup
    const topness=Math.pow(Math.max(ny,0),1.5);
    const backRaise=0.26*Math.exp(-Math.pow((lon-0.52)/0.38,2))
                   -0.20*Math.exp(-Math.pow((lon+0.75)/0.55,2))
                   -0.05*Math.exp(-Math.pow((lon-0.05)/0.40,2));
    y+=backRaise*topness;
    // belly sag
    if(ny<0)y-=0.085*Math.exp(-Math.pow((lon+0.05)/0.55,2))*Math.pow(-ny,1.5);
    // rear flank tuck-up behind the belly
    if(ny<0)y+=0.055*Math.exp(-Math.pow((lon+0.82)/0.34,2))*(-ny);
    // chest fullness at front-bottom
    if(ny<0)y-=0.05*Math.exp(-Math.pow((lon-0.75)/0.35,2))*(-ny);
    // slightly flattened sides low on the barrel
    x*=1-0.06*Math.abs(ny);
    p.setXYZ(i,x,y,z);
  }
  g.computeVertexNormals();
  return g;
}
const torsoMesh=new THREE.Mesh(torsoGeometry(),matCoatBody);
bodyGroup.add(torsoMesh);
// (Shoulder/hindquarter volume comes from the deformed barrel itself plus
//  the upper-leg muscle bulges, which avoids visible "plate" seams.)

// spine mane (short dark ridge withers -> tail head)
const maneConeGeo=new THREE.ConeGeometry(0.055,1,7); maneConeGeo.translate(0,0.5,0);
function maneTuft(parent,x,y,z,len,dirX,dirY,dirZ,thick,thickZ){
  const m=new THREE.Mesh(maneConeGeo,matMane);
  m.position.set(x,y,z);m.scale.set(thick||0.4,len,thickZ===undefined?1:thickZ);
  const d=new THREE.Vector3(dirX,dirY,dirZ).normalize();
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d);
  parent.add(m);return m;
}
const spinePts=[[1.30,0.42],[1.05,0.68],[0.72,0.86],[0.35,0.84],[-0.05,0.72],[-0.45,0.60],[-0.85,0.48],[-1.18,0.38],[-1.38,0.28]];
{ // continuous dark ridge + short hair lying back along the spine
  const ridgeCurve=new THREE.CatmullRomCurve3(spinePts.map(p=>new THREE.Vector3(0,p[1]-0.015,p[0])));
  const ridge=new THREE.Mesh(new THREE.TubeGeometry(ridgeCurve,32,0.027,8),matMane);
  ridge.scale.x=0.42;bodyGroup.add(ridge);
  const c=new THREE.Vector3();
  for(let i=0;i<=24;i++){
    ridgeCurve.getPoint(i/24,c);
    maneTuft(bodyGroup,c.x,c.y+0.01,c.z,0.075,0,0.30,-1,0.38,0.8);
  }
}

// ----- neck -----
const neckGroup=new THREE.Group();
neckGroup.position.set(0,0.42,1.08); // world ~(0,2.94,1.08) inside withers
bodyGroup.add(neckGroup);
const neckCurvePts=[
  new THREE.Vector3(0,-0.40,-0.34),
  new THREE.Vector3(0,0.02,-0.08),
  new THREE.Vector3(0,0.52,0.28),
  new THREE.Vector3(0,1.12,0.68),
  new THREE.Vector3(0,1.68,1.04),
  new THREE.Vector3(0,2.02,1.28),
];
const neckBuilt=taperedTube(neckCurvePts,0.40,0.185,20,36,0.82,0.12);
const neckMesh=new THREE.Mesh(neckBuilt.geometry,matCoatNeck);
neckGroup.add(neckMesh);
ballZ(neckGroup,matCoatNeck,0,-0.08,-0.08,0.34,0.48,0.42,-0.4,0,0); // neck base blend
ballZ(neckGroup,matCoatNeck,0,1.02,0.82,0.09,0.13,0.62,-1.03,0,0); // throat dewlap fold (long axis along neck)
// mane: continuous flattened ridge on the posterior edge + short hair
// lying back along the neck (tips angled out, not fin-like)
{
  const curve=neckBuilt.curve,c=new THREE.Vector3(),tan=new THREE.Vector3();
  const ridgePts=[];
  for(let i=0;i<=10;i++){
    const t=0.05+0.93*(i/10);
    curve.getPoint(t,c);curve.getTangent(t,tan);
    const post=new THREE.Vector3(0,tan.z,-tan.y).normalize();
    const r=lerp(0.40,0.185,Math.pow(t,0.85));
    ridgePts.push(new THREE.Vector3(c.x,c.y+post.y*r*0.98,c.z+post.z*r*0.98));
  }
  const ridgeCurve=new THREE.CatmullRomCurve3(ridgePts);
  const ridge=new THREE.Mesh(new THREE.TubeGeometry(ridgeCurve,40,0.032,8),matMane);
  ridge.scale.x=0.4;neckGroup.add(ridge);
  for(let i=0;i<=28;i++){
    const t=0.07+0.91*(i/28);
    curve.getPoint(t,c);curve.getTangent(t,tan);
    const post=new THREE.Vector3(0,tan.z,-tan.y).normalize();
    const r=lerp(0.40,0.185,Math.pow(t,0.85));
    const px=c.x+post.x*r*0.97,py=c.y+post.y*r*0.97,pz=c.z+post.z*r*0.97;
    const len=0.09+0.035*Math.sin(Math.PI*clamp((t-0.05)/0.9,0,1));
    const dir=new THREE.Vector3(0,post.y*0.35-tan.y*0.95,post.z*0.35-tan.z*0.95);
    maneTuft(neckGroup,px,py,pz,len,dir.x,dir.y,dir.z,0.36,0.75);
  }
}

// ----- head -----
const HEAD_PITCH=0.42; // muzzle pitched down from horizontal
const headGroup=new THREE.Group();
headGroup.position.set(0,2.04,1.30);
headGroup.rotation.x=HEAD_PITCH;
neckGroup.add(headGroup);
// Single-piece skull: deformed sphere — wide cheeks at the back tapering to a
// blunt muzzle at the front, forehead sloping down, jaw flattened.
function headGeometry(){
  const g=new THREE.SphereGeometry(1,44,30);
  g.rotateX(Math.PI/2); // poles -> +/-Z (muzzle/back)
  const p=g.attributes.position,v=new THREE.Vector3();
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    const lon=v.z;
    const taperX=1-0.42*smoothstep(-0.1,0.95,lon);
    const taperY=1-0.28*smoothstep(-0.2,0.95,lon);
    let x=v.x*0.20*taperX;
    let y=v.y*0.215*taperY;
    y-=0.06*smoothstep(0,1,lon);                       // muzzle drops below the forehead line
    if(y<-0.115)y=-0.115+(y+0.115)*0.55;               // flatter jaw underside
    if(v.y>0&&lon<0)y+=0.018*(-lon)*v.y;               // slight poll rise at the back
    p.setXYZ(i,x,y,v.z*0.37);
  }
  g.computeVertexNormals();
  return g;
}
headGroup.add(new THREE.Mesh(headGeometry(),matCoatHead));
ballZ(headGroup,matCoatNeck,0,-0.06,-0.20,0.165,0.185,0.17);       // neck-to-skull junction
ballZ(headGroup,matCoatHead,0,-0.125,0.0,0.145,0.09,0.26);         // jaw
ball(headGroup,matCoatHead,0,0.19,-0.01,0.040,0.035,0.05);         // male median knob
ballZ(headGroup,matMuzzle,0,-0.055,0.20,0.115,0.095,0.15);         // pale muzzle front (flush with head tip)
// mouth line + nostrils
{
  const mouth=new THREE.Mesh(new THREE.TorusGeometry(0.052,0.006,8,20,Math.PI),matDark);
  mouth.position.set(0,-0.098,0.335);mouth.rotation.z=Math.PI;mouth.scale.set(1.25,0.5,1);
  headGroup.add(mouth);
  for(const s of[-1,1]){
    const n=ball(headGroup,matDark,s*0.050,-0.02,0.342,0.022,0.014,0.008);
    n.rotation.y=s*0.5;
  }
}
// ossicones (skin-covered, dark knobs, slight tuft)
for(const s of[-1,1]){
  const og=new THREE.Group();
  og.position.set(s*0.092,0.19,-0.04);
  og.rotation.set(-0.28,0,-s*0.13);
  headGroup.add(og);
  const shaft=new THREE.Mesh(new THREE.CylinderGeometry(0.030,0.042,0.13,10),matOssicone);
  shaft.position.y=0.065;og.add(shaft);
  ball(og,matOssicone,0,0.005,0,0.045,0.030,0.045); // ossicone base
  ball(og,matMane,0,0.135,0,0.040,0.048,0.040);
}
// ears (pivot at base for flicks)
const ears=[];
for(const s of[-1,1]){
  const eg=new THREE.Group();
  eg.position.set(s*0.165,0.10,-0.12);
  eg.rotation.y=s*0.62;
  headGroup.add(eg);
  ball(eg,matCoatHead,s*0.13,-0.01,-0.01,0.15,0.055,0.095);
  const tip=new THREE.Mesh(new THREE.ConeGeometry(0.055,0.16,10),matCoatHead);
  tip.position.set(s*0.26,-0.02,-0.01);tip.rotation.z=s*-Math.PI/2;tip.scale.set(1,1,0.60);
  eg.add(tip);
  ball(eg,matInnerEar,s*0.125,0.002,0.045,0.070,0.018,0.035);
  eg.userData.side=s;
  eg.userData.baseZ=-s*0.68;
  eg.rotation.z=eg.userData.baseZ;
  ears.push(eg);
}
// eyes with brow ridge + highlight; group scaled Y to blink
const eyeGroups=[];
for(const s of[-1,1]){
  const eg=new THREE.Group();
  eg.position.set(s*0.155,0.055,0.13);
  headGroup.add(eg);
  ball(eg,matEye,0,0,0,0.026,0.035,0.042);
  const rim=new THREE.Mesh(new THREE.TorusGeometry(0.043,0.0065,8,24),matCoatHead);
  rim.position.set(-s*0.012,0,0);rim.rotation.y=Math.PI/2;rim.scale.set(1.12,0.85,1);
  eg.add(rim);
  const hl=new THREE.Mesh(new THREE.SphereGeometry(0.0062,8,6),new THREE.MeshBasicMaterial({color:0xe8f0f2}));
  hl.position.set(s*0.018,0.014,0.025);eg.add(hl);
  eyeGroups.push(eg);
  ball(headGroup,matCoatHead,s*0.155,0.115,0.12,0.030,0.018,0.050); // brow / eyelid ridge
}

// ----- tail -----
const tailGroup=new THREE.Group();
tailGroup.position.set(0,0.48,-1.16); // local to bodyGroup (~world y 3.00, on the rump)
bodyGroup.add(tailGroup);
{
  const pts=[new THREE.Vector3(0,0.06,0.02),new THREE.Vector3(0,-0.5,-0.10),new THREE.Vector3(0,-1.12,-0.17),new THREE.Vector3(0,-1.72,-0.10)];
  const tb=taperedTube(pts,0.036,0.020,10,20,1,0);
  tailGroup.add(new THREE.Mesh(tb.geometry,matPaleLeg));
  const tuft=new THREE.Group();tuft.position.set(0,-1.78,-0.09);tailGroup.add(tuft);
  ball(tuft,matMane,0,-0.04,0,0.048,0.13,0.048);
  for(let i=0;i<6;i++){
    const a=i/6*Math.PI*2;
    maneTuft(tuft,Math.cos(a)*0.022,-0.08,Math.sin(a)*0.022,0.27,Math.cos(a)*0.3,-1,Math.sin(a)*0.3,0.4);
  }
}

// ----- legs -----
// Hierarchy (root-space, aimed each frame): upperGroup at hip -> knee/hock,
// lowerGroup at knee -> fetlock, hoofGroup at fetlock with its own pitch.
// 2-bone IK in the sagittal plane; front knee bends forward, hind hock back.
const legConfigs=[];
function buildLeg(side,isHind,matIdx){
  const legMat=legCoatMats[matIdx%legCoatMats.length];
  const upperGroup=new THREE.Group(),lowerGroup=new THREE.Group(),hoofGroup=new THREE.Group();
  giraffe.add(upperGroup);giraffe.add(lowerGroup);giraffe.add(hoofGroup);
  const L1=isHind?1.00:0.92, L2=isHind?0.98:0.94;
  const cfg={
    side:side,isHind:isHind,upperGroup:upperGroup,lowerGroup:lowerGroup,hoofGroup:hoofGroup,L1:L1,L2:L2,
    hipLocal:new THREE.Vector3(side*(isHind?0.36:0.34), isHind?-0.44:-0.57, isHind?-0.98:0.92),
    laneX:side*(isHind?0.38:0.35), baseZ:isHind?-0.98:0.92, fetlockY:0.24,
    bend:isHind?-1:1, lift:isHind?0.40:0.30,
    phase:(side<0?0.5:0)+(isHind?0.055:0), // pacing: same-side pair together (hind a touch ahead)
    wasStance:true, hoofPos:new THREE.Vector3(), hipW:new THREE.Vector3(),
    knee:new THREE.Vector3(), _d1:new THREE.Vector3(),_d2:new THREE.Vector3(),
  };
  // upper segment (shoulder->carpus / hip->hock)
  const upMesh=new THREE.Mesh(limbGeometry(L1,isHind?0.22:0.23,isHind?0.19:0.175,isHind?0.115:0.105),legMat);
  upMesh.scale.set(0.82,1,1.14);upperGroup.add(upMesh);
  if(!isHind){ // elbow / forearm bulge behind the straight line
    ball(upperGroup,legMat,0,-L1*0.30,-0.085,0.11,0.22,0.135);
    ball(upperGroup,legMat,0,-L1*0.10,0.01,0.16,0.23,0.20);
  }else{      // thigh mass in front of the gaskin
    ball(upperGroup,legMat,0,-L1*0.30,0.10,0.175,0.31,0.21);
  }
  ball(upperGroup,legMat,0,-L1,0,0.105,0.125,0.125); // knee / hock joint
  if(!isHind)ball(upperGroup,matHoof,0,-L1,0.098,0.062,0.085,0.034); // dark front-knee callus pad
  // lower segment (cannon) — pale "sock" of a reticulated giraffe
  const lowMesh=new THREE.Mesh(limbGeometry(L2,isHind?0.095:0.09,0.068,0.064),matPaleLeg);
  lowMesh.scale.set(0.86,1,1.06);lowerGroup.add(lowMesh);
  ball(lowerGroup,matPaleLeg,0,-L2,0,0.075,0.085,0.085); // fetlock
  // hoof: two cloven toes + pastern + dewclaws
  ball(hoofGroup,matPaleLeg,0,-0.035,-0.005,0.065,0.09,0.075);
  for(const ts of[-1,1]){
    const toe=new THREE.Mesh(new THREE.CylinderGeometry(0.040,0.050,0.18,12),matHoof);
    toe.position.set(ts*0.041,-0.14,0.030);toe.scale.set(1,1,1.45);toe.rotation.x=0.10;
    hoofGroup.add(toe);
    ball(hoofGroup,matHoof,ts*0.041,-0.19,0.066,0.042,0.056,0.056);
    const dew=new THREE.Mesh(new THREE.ConeGeometry(0.016,0.055,8),matHoof);
    dew.position.set(ts*0.030,-0.075,-0.062);dew.rotation.x=Math.PI+0.35;
    hoofGroup.add(dew);
  }
  legConfigs.push(cfg);
  return cfg;
}
buildLeg( 1,false,0);buildLeg(-1,false,1);buildLeg( 1,true,2);buildLeg(-1,true,3);

// shadows for the whole animal
giraffe.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});

// ---------- sky, ground, scenery ----------
let skyMat=null;
{ // gradient sky dome (vertex colours)
  const g=new THREE.SphereGeometry(320,32,16);
  const cols=[],p=g.attributes.position,v=new THREE.Vector3();
  const top=new THREE.Color(0x6fa5dc),hor=new THREE.Color(0xe9d9ae),low=new THREE.Color(0xcbb27f),c=new THREE.Color();
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i).normalize();
    if(v.y>0)c.copy(hor).lerp(top,Math.pow(clamp(v.y*1.7,0,1),0.7));
    else c.copy(hor).lerp(low,clamp(-v.y*3,0,1));
    cols.push(c.r,c.g,c.b);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
  skyMat=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide,fog:false,depthWrite:false});
  const sky=new THREE.Mesh(g,skyMat);
  sky.renderOrder=-1;scene.add(sky);
}
const groundCanvas=makeCanvas(1024,1024,(ctx,S)=>{
  ctx.fillStyle='#b3985e';ctx.fillRect(0,0,S,S);
  const cols=['#9a7c46','#bfa26a','#8a8148','#a8874f','#c2a66f','#7d7440'];
  for(let i=0;i<420;i++){
    const x=rnd()*S,y=rnd()*S,rad=rr(18,150);
    ctx.fillStyle=cols[Math.floor(rnd()*cols.length)];ctx.globalAlpha=rr(0.10,0.22);
    for(const ox of[-S,0,S])for(const oy of[-S,0,S]){
      ctx.beginPath();ctx.ellipse(x+ox,y+oy,rad,rad*rr(0.4,0.8),rnd()*3,0,7);ctx.fill();
    }
  }
  ctx.globalAlpha=1;
  for(let i=0;i<9000;i++){
    const x=rnd()*S,y=rnd()*S,a=rnd()*Math.PI*2,l=rr(3,11);
    ctx.strokeStyle=['#7d6c36','#c9b078','#6d6c38','#d3ba84'][Math.floor(rnd()*4)];
    ctx.globalAlpha=rr(0.4,0.85);ctx.lineWidth=rr(1,2.2);
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l);ctx.stroke();
  }
  ctx.globalAlpha=1;
  for(let i=0;i<900;i++){ctx.fillStyle=rnd()<0.5?'rgba(90,75,50,0.5)':'rgba(230,215,170,0.5)';ctx.beginPath();ctx.arc(rnd()*S,rnd()*S,rr(0.8,2.4),0,7);ctx.fill();}
});
const groundTex=canvasTex(groundCanvas,20,20);
const GROUND_SIZE=260,TILE_WORLD=GROUND_SIZE/20;
const ground=new THREE.Mesh(new THREE.CircleGeometry(GROUND_SIZE/2,48),
  new THREE.MeshStandardMaterial({map:groundTex,roughness:1}));
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
// subtly trampled earth where the giraffe walks (grounds the feet)
{
  const c=makeCanvas(256,256,(ctx,S)=>{
    const g=ctx.createRadialGradient(S/2,S/2,0,S/2,S/2,S/2);
    g.addColorStop(0,'rgba(96,74,45,0.42)');g.addColorStop(0.55,'rgba(96,74,45,0.28)');g.addColorStop(1,'rgba(96,74,45,0)');
    ctx.fillStyle=g;ctx.fillRect(0,0,S,S);
    for(let i=0;i<700;i++){const a=rnd()*6.28,d=Math.sqrt(rnd())*S*0.42;ctx.fillStyle='rgba(80,60,35,0.25)';ctx.fillRect(S/2+Math.cos(a)*d,S/2+Math.sin(a)*d,2,2);}
  });
  const patch=new THREE.Mesh(new THREE.CircleGeometry(3.4,36),
    new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));
  patch.rotation.x=-Math.PI/2;patch.position.y=0.015;patch.renderOrder=1;scene.add(patch);
}

// distant hills (static, heavy fog does the rest)
{
  const hillMat=new THREE.MeshStandardMaterial({color:0x8f815f,roughness:1,flatShading:false});
  for(let i=0;i<11;i++){
    const a=i/11*Math.PI*2+rr(-0.15,0.15),dist=rr(105,130),rad=rr(18,38);
    const geo=jittered(new THREE.SphereGeometry(rad,20,12),0.10);
    const h=new THREE.Mesh(geo,hillMat);
    h.scale.set(1.5,0.30,1);h.position.set(Math.cos(a)*dist,-rad*0.06,Math.sin(a)*dist);h.rotation.y=rnd()*3;
    scene.add(h);
  }
}
// clouds
const clouds=[];
{
  const cm=new THREE.MeshBasicMaterial({color:0xf7f9fb,transparent:true,opacity:0.85,fog:false});
  for(let i=0;i<8;i++){
    const g=new THREE.Group();
    const n=3+Math.floor(rnd()*3);
    for(let j=0;j<n;j++){
      const b=new THREE.Mesh(new THREE.IcosahedronGeometry(rr(2.5,5),1),cm);
      b.position.set(j*rr(2,3.5)-n*1.4,rr(-0.5,0.5),rr(-1.5,1.5));b.scale.y=0.45;g.add(b);
    }
    const ca=rnd()*Math.PI*2,cd=rr(55,115);
    g.position.set(Math.cos(ca)*cd,rr(26,44),Math.sin(ca)*cd);
    scene.add(g);clouds.push(g);
  }
}
// sun glow sprite
{
  const c=makeCanvas(128,128,(ctx,S)=>{
    const g=ctx.createRadialGradient(S/2,S/2,0,S/2,S/2,S/2);
    g.addColorStop(0,'rgba(255,246,210,0.95)');g.addColorStop(0.25,'rgba(255,236,180,0.55)');g.addColorStop(1,'rgba(255,236,180,0)');
    ctx.fillStyle=g;ctx.fillRect(0,0,S,S);
  });
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false,fog:false}));
  sp.position.copy(sun.position).normalize().multiplyScalar(240);sp.scale.set(70,70,1);
  scene.add(sp);
}

// --- treadmill scenery: items drift -Z (giraffe faces +Z) and recycle ahead ---
const grassBladeCanvas=makeCanvas(256,256,(ctx,S)=>{
  ctx.clearRect(0,0,S,S);
  const cols=['#8a7a3c','#a8945a','#75803a','#c2aa6a','#6d7a36','#9a8a4e'];
  for(let i=0;i<44;i++){
    const bx=S/2+rr(-46,46),len=rr(95,235),bend=rr(-58,58),w=rr(4.5,9);
    ctx.fillStyle=cols[Math.floor(rnd()*cols.length)];
    ctx.beginPath();
    ctx.moveTo(bx-w/2,S);
    ctx.quadraticCurveTo(bx-w*0.2,S-len*0.6,bx+bend,S-len);
    ctx.quadraticCurveTo(bx+w*0.2,S-len*0.6,bx+w/2,S);
    ctx.fill();
  }
});
const grassTex=new THREE.CanvasTexture(grassBladeCanvas);grassTex.encoding=THREE.sRGBEncoding;
const grassMat=new THREE.MeshStandardMaterial({map:grassTex,alphaTest:0.25,side:THREE.DoubleSide,roughness:1});
const grassGeo=new THREE.PlaneGeometry(0.88,0.64);grassGeo.translate(0,0.32,0);
const GRASS_N=420;
const grassA=new THREE.InstancedMesh(grassGeo,grassMat,GRASS_N);
const grassB=new THREE.InstancedMesh(grassGeo,grassMat,GRASS_N);
grassA.instanceMatrix.setUsage(THREE.DynamicDrawUsage);grassB.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(grassA);scene.add(grassB);
const grassItems=[];
function scatterX(minAbs){let x=rr(-32,32);if(Math.abs(x)<minAbs)x=(x<0?-1:1)*(minAbs+rnd()*3);return x;}
{ // grass grows in patches, not a uniform lawn
  const centers=[];
  for(let i=0;i<80;i++)centers.push({x:scatterX(1.5),z:rr(-34,48)});
  const gauss=()=>(rnd()+rnd()+rnd()-1.5)/1.5;
  for(let i=0;i<GRASS_N;i++){
    const c=centers[Math.floor(rnd()*centers.length)];
    let x=c.x+gauss()*2.4;if(Math.abs(x)<1.35)x=(x<0?-1:1)*1.35;
    grassItems.push({x:x,z:c.z+gauss()*2.4,s:rr(0.55,1.3),rot:rnd()*Math.PI,tilt:rr(-0.08,0.08)});
  }
  if(grassA.setColorAt){ // dry-to-green variation between tufts
    const c=new THREE.Color();
    for(let i=0;i<GRASS_N;i++){
      c.setHSL(rr(0.11,0.19),rr(0.25,0.5),rr(0.55,0.85));
      grassA.setColorAt(i,c);grassB.setColorAt(i,c);
    }
    grassA.instanceColor.needsUpdate=true;grassB.instanceColor.needsUpdate=true;
  }
}

function jittered(geo,amt){
  const p=geo.attributes.position,v=new THREE.Vector3();
  for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const d=v.length();const f=1+amt*Math.sin(v.x*12.9+v.y*7.7+v.z*9.3);v.multiplyScalar(f);p.setXYZ(i,v.x,v.y,v.z);}
  geo.computeVertexNormals();return geo;
}
const rockGeo=jittered(new THREE.IcosahedronGeometry(1,0),0.22);
const rockMesh=new THREE.InstancedMesh(rockGeo,new THREE.MeshStandardMaterial({color:0x9a8b74,roughness:1,flatShading:true}),150);
rockMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(rockMesh);
const rockItems=[];
for(let i=0;i<150;i++)rockItems.push({x:scatterX(1.6),z:rr(-32,44),s:rr(0.06,0.28),rot:rnd()*3,sy:rr(0.45,0.7)});
if(rockMesh.setColorAt){const c=new THREE.Color();for(let i=0;i<150;i++){c.setHSL(0.09,rr(0.1,0.25),rr(0.42,0.62));rockMesh.setColorAt(i,c);}rockMesh.instanceColor.needsUpdate=true;}

const leafCanvas=makeCanvas(256,256,(ctx,S)=>{
  ctx.fillStyle='#46552c';ctx.fillRect(0,0,S,S);
  const cols=['#2f3f1c','#57682f','#87964c','#3b4c22','#6d7f3a','#93a354'];
  for(let i=0;i<420;i++){
    ctx.fillStyle=cols[Math.floor(rnd()*cols.length)];ctx.globalAlpha=rr(0.45,0.9);
    ctx.beginPath();ctx.ellipse(rnd()*S,rnd()*S,rr(4,18),rr(3,10),rnd()*3,0,7);ctx.fill();
  }
  ctx.globalAlpha=1;
});
function mergedGeo(parts){ // parts: [{geo,matrix}] -> one non-indexed geometry
  const pos=[],nor=[],uv=[];
  for(const part of parts){
    let g=part.geo.clone();g.applyMatrix4(part.matrix);
    if(g.index)g=g.toNonIndexed();
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    if(g.attributes.uv)uv.push(...g.attributes.uv.array);
  }
  const out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  out.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  if(uv.length)out.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  out.computeVertexNormals();
  return out;
}
const bushGeo=mergedGeo([
  {geo:jittered(new THREE.SphereGeometry(1,12,9),0.24),matrix:new THREE.Matrix4().makeScale(1.0,0.68,0.9)},
  {geo:jittered(new THREE.SphereGeometry(1,10,8),0.24),matrix:new THREE.Matrix4().makeTranslation(-0.62,0.10,0.18).multiply(new THREE.Matrix4().makeScale(0.62,0.48,0.58))},
  {geo:jittered(new THREE.SphereGeometry(1,10,8),0.24),matrix:new THREE.Matrix4().makeTranslation(0.62,0.06,-0.14).multiply(new THREE.Matrix4().makeScale(0.68,0.52,0.62))},
  {geo:jittered(new THREE.SphereGeometry(1,10,8),0.24),matrix:new THREE.Matrix4().makeTranslation(-0.08,0.34,-0.04).multiply(new THREE.Matrix4().makeScale(0.58,0.44,0.54))},
]);
const bushMesh=new THREE.InstancedMesh(bushGeo,new THREE.MeshStandardMaterial({map:canvasTex(leafCanvas,2,2),color:0xb4c09a,roughness:1,flatShading:true}),80);
bushMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(bushMesh);
const bushItems=[];
for(let i=0;i<80;i++)bushItems.push({x:scatterX(2.6),z:rr(-38,52),s:rr(0.30,0.85),rot:rnd()*3});
if(bushMesh.setColorAt){const c=new THREE.Color();for(let i=0;i<80;i++){c.setHSL(rr(0.16,0.22),rr(0.25,0.4),rr(0.5,0.72));bushMesh.setColorAt(i,c);}bushMesh.instanceColor.needsUpdate=true;}

// acacia trees: thick forked trunk + umbrella canopy of many leaf clusters
const trunkMat=new THREE.MeshStandardMaterial({color:0x33200f,roughness:1,flatShading:true});
const canopyMats=[0xd6dec0,0xbfce9f,0xe4ead0].map(col=>new THREE.MeshStandardMaterial({map:canvasTex(leafCanvas,3,3),color:col,roughness:1,flatShading:false}));
const canopyGeo=jittered(new THREE.SphereGeometry(1,14,10),0.15);
function makeAcacia(bare){
  const g=new THREE.Group();
  const barkMat=bare?new THREE.MeshStandardMaterial({color:0x4a3a28,roughness:1,flatShading:true}):trunkMat;
  limbBetween(g,new THREE.Vector3(0,0,0),new THREE.Vector3(rr(-0.15,0.15),2.3,rr(-0.15,0.15)),0.18,0.09,barkMat);
  const tops=[];
  const nb=3+Math.floor(rnd()*3);
  for(let i=0;i<nb;i++){
    const spread=bare?1.25:1.9;
    const top=new THREE.Vector3(rr(-spread,spread),rr(2.9,3.5),rr(-spread,spread));
    limbBetween(g,new THREE.Vector3(0,2.15,0),top,0.075,0.032,barkMat);
    tops.push(top);
    if(bare)for(let k=0;k<3;k++){ // short bare twigs, some drooping
      const tw=new THREE.Vector3(top.x+rr(-0.45,0.45),top.y+rr(-0.05,0.5),top.z+rr(-0.45,0.45));
      limbBetween(g,top,tw,0.024,0.007,barkMat);
    }
  }
  if(!bare){ // leaf clusters merged into one geometry per material (few draw calls)
    const parts=[[],[],[]];
    function leafCluster(cx,cy,cz,spread){
      for(let i=0;i<6;i++){
        const mi=Math.floor(rnd()*3);
        const m=new THREE.Matrix4().makeTranslation(cx+rr(-spread,spread),cy+rr(-0.22,0.22),cz+rr(-spread,spread))
          .multiply(new THREE.Matrix4().makeRotationY(rnd()*3))
          .multiply(new THREE.Matrix4().makeScale(rr(0.55,1.0),rr(0.42,0.62),rr(0.55,1.0)));
        parts[mi].push({geo:canopyGeo,matrix:m});
      }
    }
    for(const tp of tops)leafCluster(tp.x,tp.y+0.22,tp.z,1.15);
    leafCluster(0,3.45,0,1.5);
    parts.forEach((list,mi)=>{if(list.length)g.add(new THREE.Mesh(mergedGeo(list),canopyMats[mi]));});
  }
  return g;
}
const trees=[];
for(let i=0;i<9;i++){
  const t=makeAcacia(i===3||i===7);
  const side=rnd()<0.5?-1:1;
  t.position.set(side*rr(7,34),0,rr(-42,58));
  const s=rr(0.85,1.55);t.scale.set(s,s,s);t.rotation.y=rnd()*3;
  scene.add(t);trees.push(t);
}

// termite mounds (recycled with the trees)
const mounds=[];
{
  const moundMat=new THREE.MeshStandardMaterial({map:canvasTex(groundCanvas,2,1),color:0x9c8468,roughness:1});
  const moundPts=[[0.95,0],[0.82,0.35],[0.58,0.8],[0.34,1.25],[0.13,1.55],[0.001,1.7]].map(p=>new THREE.Vector2(p[0],p[1]));
  for(let i=0;i<4;i++){
    const m=new THREE.Mesh(jittered(new THREE.LatheGeometry(moundPts,14),0.20),moundMat);
    const side=rnd()<0.5?-1:1;
    m.position.set(side*rr(4.5,15),0,rr(-40,55));
    m.scale.set(rr(0.8,1.3),rr(0.8,1.5),rr(0.8,1.3));m.rotation.y=rnd()*3;
    scene.add(m);mounds.push(m);
  }
  for(let i=0;i<3;i++){ // fallen deadwood, recycled the same way
    const log=new THREE.Group();
    const p0=new THREE.Vector3(0,0.13,0),p1=new THREE.Vector3(rr(0.8,1.2),0.10,rr(-0.3,0.3)),p2=new THREE.Vector3(p1.x+rr(0.7,1.1),0.15,p1.z+rr(-0.4,0.4));
    limbBetween(log,p0,p1,0.09,0.07,trunkMat);
    limbBetween(log,p1,p2,0.07,0.045,trunkMat);
    limbBetween(log,p1,new THREE.Vector3(p1.x+rr(-0.2,0.5),0.5,p1.z+rr(0.3,0.6)),0.04,0.015,trunkMat);
    const side=rnd()<0.5?-1:1;
    log.position.set(side*rr(3.5,12),0,rr(-38,52));log.rotation.y=rnd()*6.28;
    scene.add(log);mounds.push(log);
  }
}
// distant bird flock (simple flapping silhouettes)
const flock=new THREE.Group();
const flockWings=[];
{
  const birdMat=new THREE.MeshBasicMaterial({color:0x3a332a,side:THREE.DoubleSide,fog:false});
  const wingGeo=new THREE.PlaneGeometry(0.34,1.05);wingGeo.translate(0,0.52,0);
  for(let i=0;i<7;i++){
    const bird=new THREE.Group();
    const body=new THREE.Mesh(new THREE.ConeGeometry(0.07,0.55,6),birdMat);
    body.rotation.z=-Math.PI/2;bird.add(body);
    const wl=new THREE.Group(),wr=new THREE.Group();
    const ml=new THREE.Mesh(wingGeo,birdMat);ml.rotation.x=Math.PI/2;wl.add(ml);
    const mr=new THREE.Mesh(wingGeo,birdMat);mr.rotation.x=-Math.PI/2;wr.add(mr);
    bird.add(wl);bird.add(wr);
    bird.userData={wl:wl,wr:wr,ph:rnd()*6};
    const rank=Math.ceil(i/2),side=i%2===0?1:-1;
    bird.position.set(-rank*1.6,rr(-0.4,0.4),side*rank*1.5);
    flock.add(bird);flockWings.push(bird);
  }
  flock.position.set(-75,21,-58);
  scene.add(flock);
}

// dust puffs at hoof-strike
const dustCanvas=makeCanvas(128,128,(ctx,S)=>{
  const g=ctx.createRadialGradient(S/2,S/2,0,S/2,S/2,S/2);
  g.addColorStop(0,'rgba(255,255,255,0.85)');g.addColorStop(0.55,'rgba(255,255,255,0.35)');g.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=g;ctx.fillRect(0,0,S,S);
});
const dustPool=[];
for(let i=0;i<36;i++){
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(dustCanvas),color:0xd8bd8e,transparent:true,opacity:0,depthWrite:false}));
  sp.visible=false;scene.add(sp);
  dustPool.push({sp:sp,life:0,max:1,vx:0,vz:0});
}
function spawnDust(x,y,z,big){
  const n=big?4:3;
  for(let i=0;i<n;i++){
    const d=dustPool.find(p=>p.life<=0);if(!d)return;
    d.life=d.max=rr(0.45,0.8);
    d.sp.visible=true;
    d.sp.position.set(x+rr(-0.09,0.09),y+rr(0.02,0.09),z+rr(-0.09,0.09));
    const s=rr(0.16,0.3);d.sp.scale.set(s,s,1);
    d.vx=rr(-0.25,0.25);d.vz=rr(-0.5,-0.1);
    d.sp.material.opacity=0.34;
  }
}

// ---------- camera (custom orbit: drag / wheel / pinch / right-drag pan) ----------
const views={
  hero:{az:0.98,pol:1.40,r:10.6,tgt:new THREE.Vector3(0,2.72,0.35)},
  side:{az:Math.PI/2,pol:1.44,r:11.6,tgt:new THREE.Vector3(0,2.55,0.3)},
  front:{az:0.22,pol:1.34,r:7.6,tgt:new THREE.Vector3(0,3.0,0.6)},
  head:{az:0.85,pol:1.42,r:3.0,tgt:new THREE.Vector3(0,4.95,2.40)},
};
const camGoal={az:views.hero.az,pol:views.hero.pol,r:views.hero.r,tgt:views.hero.tgt.clone()};
const camCur={az:camGoal.az,pol:camGoal.pol,r:camGoal.r,tgt:camGoal.tgt.clone()};
let lastInteract=performance.now();
let autoOrbit=urlParams.get('still')!=='1';
function applyView(name){
  const v=views[name];if(!v)return;
  camGoal.az=v.az;camGoal.pol=v.pol;camGoal.r=v.r;camGoal.tgt.copy(v.tgt);
  document.querySelectorAll('.viewBtn').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
}
const dom=renderer.domElement;
const pointers=new Map();
let pinchDist=0;
dom.addEventListener('pointerdown',e=>{
  dom.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,btn:e.button});
  dom.classList.add('dragging');lastInteract=performance.now();
  if(pointers.size===2){
    const pts=[...pointers.values()];
    pinchDist=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
  }
});
dom.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;
  const prev=pointers.get(e.pointerId);
  const dx=e.clientX-prev.x,dy=e.clientY-prev.y;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,btn:prev.btn});
  lastInteract=performance.now();
  if(pointers.size===2){
    const pts=[...pointers.values()];
    const d=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
    if(pinchDist>0)camGoal.r=clamp(camGoal.r*pinchDist/Math.max(d,1),2.2,26);
    pinchDist=d;return;
  }
  if(prev.btn===2||e.ctrlKey){ // pan
    const s=camGoal.r*0.0016;
    const right=new THREE.Vector3(Math.cos(camGoal.az),0,-Math.sin(camGoal.az));
    camGoal.tgt.addScaledVector(right,-dx*s);
    camGoal.tgt.y=clamp(camGoal.tgt.y+dy*s,0.3,6.5);
    camGoal.tgt.x=clamp(camGoal.tgt.x,-12,12);camGoal.tgt.z=clamp(camGoal.tgt.z,-12,12);
    return;
  }
  camGoal.az-=dx*0.0052;
  camGoal.pol=clamp(camGoal.pol-dy*0.0052,0.18,1.53);
  document.querySelectorAll('.viewBtn').forEach(b=>b.classList.remove('active'));
});
function endPointer(e){
  pointers.delete(e.pointerId);pinchDist=0;
  if(pointers.size===0)dom.classList.remove('dragging');
}
dom.addEventListener('pointerup',endPointer);
dom.addEventListener('pointercancel',endPointer);
dom.addEventListener('contextmenu',e=>e.preventDefault());
dom.addEventListener('wheel',e=>{
  e.preventDefault();lastInteract=performance.now();
  camGoal.r=clamp(camGoal.r*Math.exp(e.deltaY*0.0011),2.2,26);
},{passive:false});

// ---------- UI ----------
let paused=false,speedFactor=parseFloat(urlParams.get('speed'))||1;
if(urlParams.get('still')==='1')paused=true;
const pauseBtn=document.getElementById('pauseBtn');
function refreshPause(){
  pauseBtn.textContent=paused?'▶ Walk':'❚❚ Pause gait';
  pauseBtn.classList.toggle('active',paused);
}
pauseBtn.addEventListener('click',()=>{paused=!paused;refreshPause();});
const speedInput=document.getElementById('speed');
const speedVal=document.getElementById('speedVal');
speedInput.value=Math.round(clamp(speedFactor,0.3,1.8)*100);
function refreshSpeed(){
  speedFactor=clamp(parseInt(speedInput.value,10)/100,0.3,1.8);
  speedVal.textContent=speedFactor.toFixed(2)+'× · '+(1.45*speedFactor).toFixed(1)+' m/s';
}
speedInput.addEventListener('input',refreshSpeed);refreshSpeed();
const orbitBtn=document.getElementById('orbitBtn');
orbitBtn.classList.toggle('active',autoOrbit);
orbitBtn.addEventListener('click',()=>{autoOrbit=!autoOrbit;orbitBtn.classList.toggle('active',autoOrbit);});
// ---- day / golden-hour lighting blend ----
const LIGHT_DAY ={sun:new THREE.Color(0xffe2b0),sunI:1.30,hemiI:0.55,hemiSky:new THREE.Color(0xcfe4ff),hemiGnd:new THREE.Color(0xb59a68),fog:new THREE.Color(0xe3d3ab),fogNear:32,fogFar:108,sky:new THREE.Color(0xffffff),exp:1.12,fillI:0.18};
const LIGHT_GOLD={sun:new THREE.Color(0xff9e4a),sunI:1.18,hemiI:0.34,hemiSky:new THREE.Color(0xffd2a0),hemiGnd:new THREE.Color(0x9a6a44),fog:new THREE.Color(0xeab57e),fogNear:26,fogFar:88,sky:new THREE.Color(0xffbe82),exp:1.04,fillI:0.10};
let lightTarget=urlParams.get('light')==='golden'?0:1;
let dayMix=lightTarget;
function applyLight(m){ // m: 1 = midday, 0 = golden hour
  sun.color.lerpColors(LIGHT_GOLD.sun,LIGHT_DAY.sun,m);
  sun.intensity=lerp(LIGHT_GOLD.sunI,LIGHT_DAY.sunI,m);
  hemi.color.lerpColors(LIGHT_GOLD.hemiSky,LIGHT_DAY.hemiSky,m);
  hemi.groundColor.lerpColors(LIGHT_GOLD.hemiGnd,LIGHT_DAY.hemiGnd,m);
  hemi.intensity=lerp(LIGHT_GOLD.hemiI,LIGHT_DAY.hemiI,m);
  scene.fog.color.lerpColors(LIGHT_GOLD.fog,LIGHT_DAY.fog,m);
  scene.fog.near=lerp(LIGHT_GOLD.fogNear,LIGHT_DAY.fogNear,m);
  scene.fog.far=lerp(LIGHT_GOLD.fogFar,LIGHT_DAY.fogFar,m);
  if(skyMat)skyMat.color.lerpColors(LIGHT_GOLD.sky,LIGHT_DAY.sky,m);
  fill.intensity=lerp(LIGHT_GOLD.fillI,LIGHT_DAY.fillI,m);
  renderer.toneMappingExposure=lerp(LIGHT_GOLD.exp,LIGHT_DAY.exp,m);
}
applyLight(dayMix);
const lightBtn=document.getElementById('lightBtn');
lightBtn.classList.toggle('active',lightTarget===0);
lightBtn.addEventListener('click',()=>{
  lightTarget=lightTarget===1?0:1;
  lightBtn.classList.toggle('active',lightTarget===0);
});
document.querySelectorAll('.viewBtn').forEach(b=>b.addEventListener('click',()=>applyView(b.dataset.view)));
// keyboard: Space = pause, 1-4 = views, arrows = orbit, +/- = zoom
window.addEventListener('keydown',e=>{
  if(e.target&&/INPUT|TEXTAREA/.test(e.target.tagName))return;
  if(e.key===' '){e.preventDefault();paused=!paused;refreshPause();}
  else if(e.key==='1')applyView('hero');
  else if(e.key==='2')applyView('side');
  else if(e.key==='3')applyView('front');
  else if(e.key==='4')applyView('head');
  else if(e.key==='ArrowLeft'){camGoal.az+=0.18;lastInteract=performance.now();}
  else if(e.key==='ArrowRight'){camGoal.az-=0.18;lastInteract=performance.now();}
  else if(e.key==='ArrowUp'){camGoal.pol=clamp(camGoal.pol-0.09,0.18,1.53);lastInteract=performance.now();}
  else if(e.key==='ArrowDown'){camGoal.pol=clamp(camGoal.pol+0.09,0.18,1.53);lastInteract=performance.now();}
  else if(e.key==='+'||e.key==='='){camGoal.r=clamp(camGoal.r*0.88,2.2,26);}
  else if(e.key==='-'||e.key==='_'){camGoal.r=clamp(camGoal.r*1.14,2.2,26);}
});
// honour reduced-motion: start paused with no auto-orbit
if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches&&urlParams.get('still')!=='1'){
  paused=true;autoOrbit=false;orbitBtn.classList.remove('active');
}
const initView=urlParams.get('view');
if(initView&&views[initView])applyView(initView);
{ // explicit camera override, e.g. ?az=3.6&pol=1.3&r=9 (rear three-quarter)
  const az=parseFloat(urlParams.get('az')),pol=parseFloat(urlParams.get('pol')),r=parseFloat(urlParams.get('r'));
  if(!isNaN(az))camGoal.az=az;
  if(!isNaN(pol))camGoal.pol=clamp(pol,0.18,1.53);
  if(!isNaN(r))camGoal.r=clamp(r,2.2,26);
}
refreshPause();
if(urlParams.get('still')==='1'){ // snap camera for deterministic stills
  camCur.az=camGoal.az;camCur.pol=camGoal.pol;camCur.r=camGoal.r;camCur.tgt.copy(camGoal.tgt);
}

// ---------- gait ----------
const STRIDE=1.18,DUTY=0.62,HALF_STRIDE=STRIDE/2;
let gaitPhase=parseFloat(urlParams.get('phase'));
if(isNaN(gaitPhase))gaitPhase=0.10;
let animTime=0;
const DOWN=new THREE.Vector3(0,-1,0);
const _hip=new THREE.Vector3(),_foot=new THREE.Vector3(),_knee=new THREE.Vector3(),_dir=new THREE.Vector3();

function footTrajectory(leg,phase,out){
  const p=((phase+leg.phase)%1+1)%1;
  let y,hoofPitch,stancing;
  if(p<DUTY){
    const s=p/DUTY;
    out.z=leg.baseZ+HALF_STRIDE-STRIDE*s;
    y=leg.fetlockY;
    hoofPitch=0.06+0.42*smoothstep(0.70,1,s); // heel-off at push-off
    stancing=true;
  }else{
    const s=(p-DUTY)/(1-DUTY);
    // cubic Hermite swing whose end velocities match the stance velocity,
    // so the foot neither pauses nor snatches at touchdown/liftoff.
    const m=-STRIDE*(1-DUTY)/DUTY, s2=s*s, s3=s2*s;
    out.z=leg.baseZ+(2*s3-3*s2+1)*(-HALF_STRIDE)+(s3-2*s2+s)*m+(-2*s3+3*s2)*HALF_STRIDE+(s3-s2)*m;
    y=leg.fetlockY+leg.lift*Math.pow(Math.sin(Math.PI*s),0.85);
    hoofPitch=0.08+0.52*Math.sin(Math.PI*s); // fetlock folds in swing
    stancing=false;
  }
  out.x=leg.laneX;
  out.y=y;
  return {stancing:stancing,hoofPitch:hoofPitch,p:p};
}

function solveLeg(leg,foot,hoofPitch){
  // hip world position from current body transform
  _hip.copy(leg.hipLocal);
  bodyGroup.localToWorld(_hip);
  leg.hipW.copy(_hip);
  // sagittal (Z,Y) two-bone solution
  const dz=foot.z-_hip.z,dy=foot.y-_hip.y;
  let dist=Math.hypot(dz,dy);
  const maxD=(leg.L1+leg.L2)*0.998,minD=Math.abs(leg.L1-leg.L2)+0.05;
  dist=clamp(dist,minD,maxD);
  const uz=dz/Math.hypot(dz,dy),uy=dy/Math.hypot(dz,dy);
  const a=(leg.L1*leg.L1-leg.L2*leg.L2+dist*dist)/(2*dist);
  const h=Math.sqrt(Math.max(leg.L1*leg.L1-a*a,0));
  // perpendicular in (z,y): (-uy,uz) has +z component (foot is below hip) -> forward knee;
  // hind multiplies by -1 so the hock points backward.
  const pz=-uy*leg.bend,py=uz*leg.bend;
  const kz=_hip.z+uz*a+pz*h, ky=_hip.y+uy*a+py*h;
  const kx=lerp(_hip.x,foot.x,a/dist);
  _knee.set(kx,ky,kz);
  leg.knee.copy(_knee);
  // actual fetlock (respects clamped reach)
  _dir.set(foot.x-kx,foot.y-ky,foot.z-kz).normalize();
  const actual=_foot.copy(_knee).addScaledVector(_dir,leg.L2);
  actual.x=foot.x;
  // aim segment groups (-Y along bone)
  leg.upperGroup.position.copy(_hip);
  leg.upperGroup.quaternion.setFromUnitVectors(DOWN,leg._d1.subVectors(_knee,_hip).normalize());
  leg.lowerGroup.position.copy(_knee);
  leg.lowerGroup.quaternion.setFromUnitVectors(DOWN,leg._d2.subVectors(actual,_knee).normalize());
  leg.hoofGroup.position.copy(actual);
  leg.hoofGroup.rotation.set(hoofPitch,0,0);
  leg.hoofPos.copy(actual);
}

// blink / ear-flick / tail-swish scheduling
let nextBlink=2.4,blinkStart=-9;
let nextFlick=[1.2,3.8],flickStart=[-9,-9];
let nextSwish=5,swishStart=-9;

// ---------- scenery update (treadmill) ----------
const dummy=new THREE.Object3D();
function updateScenery(dt,worldSpeed){
  groundTex.offset.y-=worldSpeed*dt/TILE_WORLD;
  for(let i=0;i<GRASS_N;i++){
    const g=grassItems[i];
    g.z-=worldSpeed*dt;
    if(g.z<-34){g.z+=80;g.x=scatterX(1.35);g.rot=rnd()*Math.PI;}
    dummy.position.set(g.x,0,g.z);dummy.scale.set(g.s,g.s,g.s);
    dummy.rotation.set(g.tilt,g.rot,0);dummy.updateMatrix();
    grassA.setMatrixAt(i,dummy.matrix);
    dummy.rotation.set(g.tilt,g.rot+Math.PI/2,0);dummy.updateMatrix();
    grassB.setMatrixAt(i,dummy.matrix);
  }
  grassA.instanceMatrix.needsUpdate=true;grassB.instanceMatrix.needsUpdate=true;
  for(let i=0;i<rockItems.length;i++){
    const r=rockItems[i];r.z-=worldSpeed*dt;
    if(r.z<-32){r.z+=76;r.x=scatterX(1.6);}
    dummy.position.set(r.x,r.s*0.28,r.z);dummy.scale.set(r.s,r.s*r.sy,r.s);
    dummy.rotation.set(0,r.rot,0);dummy.updateMatrix();rockMesh.setMatrixAt(i,dummy.matrix);
  }
  rockMesh.instanceMatrix.needsUpdate=true;
  for(let i=0;i<bushItems.length;i++){
    const b=bushItems[i];b.z-=worldSpeed*dt;
    if(b.z<-38){b.z+=92;b.x=scatterX(2.6);}
    dummy.position.set(b.x,b.s*0.42,b.z);dummy.scale.set(b.s,b.s,b.s);
    dummy.rotation.set(0,b.rot,0);dummy.updateMatrix();bushMesh.setMatrixAt(i,dummy.matrix);
  }
  bushMesh.instanceMatrix.needsUpdate=true;
  for(const t of trees){
    t.position.z-=worldSpeed*dt;
    if(t.position.z<-46){
      t.position.z+=104;
      const side=rnd()<0.5?-1:1;
      t.position.x=side*rr(7,34);
    }
  }
  for(const m of mounds){
    m.position.z-=worldSpeed*dt;
    if(m.position.z<-42){
      m.position.z+=100;
      m.position.x=(rnd()<0.5?-1:1)*rr(4.5,15);
    }
  }
  flock.position.x+=dt*2.3;
  if(flock.position.x>95){flock.position.x=-95;flock.position.y=rr(17,26);flock.position.z=rr(-75,-40);}
  for(const c of clouds){
    c.position.x+=dt*0.55;
    if(c.position.x>130)c.position.x=-130;
  }
}

updateScenery(0,0); // initialise instance matrices (visible even when paused)

// ---------- main loop ----------
const clock=new THREE.Clock();
let firstFrame=true;
function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),0.05);
  const worldSpeed=1.45*speedFactor;
  if(!paused){
    animTime+=dt;
    gaitPhase=(gaitPhase+dt*(DUTY*worldSpeed/STRIDE))%1;
    updateScenery(dt,worldSpeed);
  }
  const p=gaitPhase;
  const twoPi=Math.PI*2;
  // body: pacing roll (once per cycle), pitch + bob (twice per cycle)
  const roll=-0.042*Math.sin(twoPi*p); // drop toward the supporting (stance) side
  const pitch=0.016*Math.sin(2*twoPi*p+0.7);
  const bob=0.027*Math.sin(2*twoPi*p+0.4)+0.008*Math.sin(twoPi*p);
  bodyGroup.position.set(0.030*Math.sin(twoPi*p),BODY_Y+bob,0);
  bodyGroup.rotation.set(pitch,0,roll);
  bodyGroup.updateMatrixWorld(true);
  // breathing
  const br=Math.sin(animTime*0.9);
  torsoMesh.scale.set(1+br*0.013,1+br*0.007,1);
  // neck + head counter-motion (head stays level, bobs against the pace)
  neckGroup.rotation.x=0.032*Math.sin(2*twoPi*p+1.1);
  neckGroup.rotation.z=-roll*0.7+0.012*Math.sin(animTime*0.5);
  neckGroup.rotation.y=0.02*Math.sin(animTime*0.31);
  headGroup.rotation.x=HEAD_PITCH-neckGroup.rotation.x*0.75+0.022*Math.sin(2*twoPi*p+2.0);
  headGroup.rotation.y=0.10*Math.sin(animTime*0.19)+0.04*Math.sin(animTime*0.53+1.3);
  headGroup.rotation.z=-neckGroup.rotation.z*0.65;
  // ears: base droop + occasional flicks
  ears.forEach((eg,i)=>{
    let extra=0;
    if(!paused&&animTime>nextFlick[i]){flickStart[i]=animTime;nextFlick[i]=animTime+rr(2.5,7);}
    const fp=(animTime-flickStart[i])/0.22;
    if(fp>=0&&fp<1)extra=Math.sin(fp*Math.PI)*-eg.userData.side*0.45;
    eg.rotation.z=eg.userData.baseZ+extra;
  });
  // blink
  if(!paused&&animTime>nextBlink){blinkStart=animTime;nextBlink=animTime+rr(2.2,5.2);}
  const bp=(animTime-blinkStart)/0.16;
  const lid=(bp>=0&&bp<1)?Math.sin(bp*Math.PI):0;
  for(const eg of eyeGroups)eg.scale.y=1-lid*0.85;
  // tail: pendulum sway + occasional swish burst
  let swish=0;
  if(!paused&&animTime>nextSwish){swishStart=animTime;nextSwish=animTime+rr(4,9);}
  const sp2=(animTime-swishStart)/1.3;
  if(sp2>=0&&sp2<1)swish=Math.sin(sp2*Math.PI)*Math.sin((animTime-swishStart)*11)*0.38;
  tailGroup.rotation.z=0.26*Math.sin(animTime*1.65)+swish;
  tailGroup.rotation.x=0.08*Math.sin(animTime*1.3+1.0)+swish*0.3;
  // distant birds flap (frozen when paused, like everything else)
  for(const b of flockWings){
    const flap=Math.sin(animTime*7+b.userData.ph)*0.55;
    b.userData.wl.rotation.x=flap;b.userData.wr.rotation.x=-flap;
  }
  // legs
  for(const leg of legConfigs){
    const ft=leg._ft||(leg._ft={x:0,y:0,z:0});
    const solved=footTrajectory(leg,p,ft);
    solveLeg(leg,ft,solved.hoofPitch);
    if(solved.stancing&&!leg.wasStance)spawnDust(leg.hoofPos.x,0.05,leg.hoofPos.z,false);
    leg.wasStance=solved.stancing;
  }
  // dust
  if(!paused)for(const d of dustPool){
    if(d.life<=0)continue;
    d.life-=dt;
    if(d.life<=0){d.sp.visible=false;d.sp.material.opacity=0;continue;}
    const k=1-d.life/d.max;
    d.sp.position.x+=d.vx*dt;d.sp.position.z+=(d.vz-worldSpeed*0.55)*dt;
    d.sp.position.y+=dt*0.12;
    const s=d.sp.scale.x+dt*0.5;d.sp.scale.set(s,s,1);
    d.sp.material.opacity=0.34*(1-k);
  }
  // camera smoothing + gentle auto-orbit when idle
  if(autoOrbit&&performance.now()-lastInteract>3500)camGoal.az+=dt*0.045;
  const kf=1-Math.exp(-dt*5.5);
  camCur.az+=(camGoal.az-camCur.az)*kf;
  camCur.pol+=(camGoal.pol-camCur.pol)*kf;
  camCur.r+=(camGoal.r-camCur.r)*kf;
  camCur.tgt.lerp(camGoal.tgt,kf);
  const st=Math.sin(camCur.pol);
  const distScale=camera.aspect<1?clamp(0.95/camera.aspect,1,2.6):1; // fit the giraffe in portrait
  const dist=camCur.r*distScale;
  camera.position.set(
    camCur.tgt.x+dist*st*Math.sin(camCur.az),
    camCur.tgt.y+dist*Math.cos(camCur.pol),
    camCur.tgt.z+dist*st*Math.cos(camCur.az));
  camera.lookAt(camCur.tgt);
  if(dayMix!==lightTarget){ // smooth day <-> golden-hour transition
    dayMix+=(lightTarget-dayMix)*(1-Math.exp(-dt*2.2));
    if(Math.abs(lightTarget-dayMix)<0.002)dayMix=lightTarget;
    applyLight(dayMix);
  }
  renderer.render(scene,camera);
  if(firstFrame){
    firstFrame=false;
    const ld=document.getElementById('loading');
    ld.classList.add('done');
    if(urlParams.get('still')==='1')ld.style.display='none';
  }
}
animate();

window.addEventListener('resize',()=>{
  camera.aspect=window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth,window.innerHeight);
});
