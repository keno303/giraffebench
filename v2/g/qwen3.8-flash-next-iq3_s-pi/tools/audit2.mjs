import fs from 'fs'; import vm from 'vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const appSrc=html.match(/\/\*__APP_START__\*\/([\s\S]*?)\/\*__APP_END__\*\//)[1];
const threeSrc=fs.readFileSync(new URL('../three.min.js',import.meta.url),'utf8');
const sandbox={console,performance,Math,Date,Float64Array,Float32Array,Uint8ClampedArray,window:{__GIRAFFE_TEST__:true,devicePixelRatio:1,innerWidth:1280,innerHeight:800,addEventListener(){}}};
const ctx=vm.createContext(sandbox);
vm.runInContext(threeSrc,ctx,{filename:'three.min.js'});
vm.runInContext(appSrc,ctx,{filename:'app.js'});
const SIM=ctx.__SIM__; SIM.init();
const THREE=ctx.THREE;
// NaN scan + counts
let nan=0, meshes=0, tris=0;
const scene=SIM.scene;
scene.updateMatrixWorld(true);
scene.traverse(o=>{
  if(o.isMesh){ meshes++; const g=o.geometry; tris+=(g.index?g.index.count:g.attributes.position.count)/3;
    for(const k in g.attributes){ const a=g.attributes[k]; let bad=0;
      for(let i=0;i<a.array.length;i++) if(!Number.isFinite(a.array[i])) bad++;
      if(bad){ nan+=bad; console.log('  NaN in', o.name||o.type, 'attr', k, bad, '/', a.array.length, 'parent', o.parent&&o.parent.name||'', o.geometry.type, JSON.stringify(o.userData||{}).slice(0,60)); } }
    const p=o.getWorldPosition(new THREE.Vector3());
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(p.z)){ nan++; console.log('NaN transform',o.name||o.type); }
  }
});
console.log('meshes',meshes,'triangles',Math.round(tris),'NaN attrs',nan);
// camera framing over the loop
const cam={az:2.66,el:0.245,dist:15.4,tx:0.15,ty:1.55,tz:-0.10};
function camPos(){return new THREE.Vector3(cam.tx+cam.dist*Math.cos(cam.el)*Math.sin(cam.az), cam.ty+cam.dist*Math.sin(cam.el), cam.tz+cam.dist*Math.cos(cam.el)*Math.cos(cam.az));}
const cp=camPos();
const pcam=new THREE.PerspectiveCamera(42,1280/800,0.12,600);
pcam.position.copy(cp);
pcam.lookAt(new THREE.Vector3(cam.tx,cam.ty,cam.tz));
pcam.updateMatrixWorld(true);
pcam.updateProjectionMatrix();
const frustum=new THREE.Frustum();
frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(pcam.projectionMatrix,pcam.matrixWorldInverse));
const dt=1/60; let el=0, outCount=0, samples=0;
while(el<2*SIM.LOOP){
  const tl=el%SIM.LOOP; SIM.simulate(tl,dt,Math.floor(el/SIM.LOOP));
  if(el>18.5&&el<19.6){ // mother drinking earlier; sample whole loop
  }
  if(Math.floor(el*6)%6===0){
    samples++;
    for(const A of [SIM.M,SIM.C]){
      A.root.updateMatrixWorld(true);
      const b=new THREE.Box3().setFromObject(A.root);
      if(!frustum.intersectsBox(b)) outCount++;
    }
  }
  el+=dt;
}
console.log('frustum samples',samples,'samples with an animal out of view',outCount);
// sun / lights
let lights=0; scene.traverse(o=>{if(o.isLight)lights++;});
console.log('lights',lights,'shadow casters',( ()=>{let n=0;scene.traverse(o=>{if(o.isMesh&&o.castShadow)n++;});return n;})());
console.log('scene children',scene.children.length,'fog',!!scene.fog);
