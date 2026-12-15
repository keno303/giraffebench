'use strict';

function coat(seed, columns, rows, young, fadeStart = 2, fadeEnd = 3) {
  const rng = random(seed), canvas = document.createElement('canvas');
  canvas.width = 768; canvas.height = 768;
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const base = ctx.createLinearGradient(0, 0, w, 0);
  base.addColorStop(0, young ? '#e2b477' : '#d6a566');
  base.addColorStop(1, young ? '#f2d4a0' : '#edd0a1');
  ctx.fillStyle = base; ctx.fillRect(0,0,w,h);
  const sites = [];
  for (let y = -2; y <= rows + 1; y++) for (let x = -1; x <= columns; x++) {
    sites.push({ x: (x + .5 + (rng() - .5) * .67) * w / columns, y: (y + .5 + (rng() - .5) * .69) * h / rows });
  }
  for (const c of sites) {
    let poly = [[-w,-h],[2*w,-h],[2*w,2*h],[-w,2*h]];
    for (const p of sites) {
      if (p === c || Math.abs(p.x-c.x) > 2.2*w/columns || Math.abs(p.y-c.y) > 2.2*h/rows) continue;
      const dx = p.x-c.x, dy = p.y-c.y, mx = (c.x+p.x)*.5, my = (c.y+p.y)*.5;
      const cut = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i+1)%poly.length];
        const da = dx*(a[0]-mx)+dy*(a[1]-my), db = dx*(b[0]-mx)+dy*(b[1]-my);
        if (da <= 0) cut.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) cut.push([mix(a[0],b[0],da/(da-db)),mix(a[1],b[1],da/(da-db))]);
      }
      poly = cut;
    }
    if (!poly.length) continue;
    const fade = smooth(fadeStart,fadeEnd,c.x/w);
    const shrink = mix(.946 - .083*rng(), .42, fade);
    if (fade > .985) continue;
    poly = poly.map(([x,y]) => [mix(c.x,x,shrink + (rng()-.5)*.08),mix(c.y,y,shrink + (rng()-.5)*.10)]);
    const tint = rng();
    ctx.globalAlpha = 1 - fade*.9;
    const shade = ctx.createRadialGradient(c.x,c.y,1,c.x,c.y, w/columns*.69);
    shade.addColorStop(0, `hsl(${mix(19,28,tint)}, ${mix(53,64,tint)}%, ${mix(21,35,tint)+(young?9:0)}%)`);
    shade.addColorStop(1, `hsl(${mix(20,31,tint)}, 60%, ${mix(29,40,tint)+(young?7:0)}%)`);
    ctx.fillStyle = shade; ctx.beginPath();
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i+1)%poly.length], d = poly[(i+2)%poly.length];
      const next = [mix(b[0],d[0],.14),mix(b[1],d[1],.14)];
      if (i === 0) ctx.moveTo(mix(a[0],b[0],.14),mix(a[1],b[1],.14));
      const middleX=mix(a[0],b[0],.55),middleY=mix(a[1],b[1],.55);
      ctx.quadraticCurveTo(mix(middleX,c.x,(rng()-.53)*.24),mix(middleY,c.y,(rng()-.47)*.24),mix(a[0],b[0],.85),mix(a[1],b[1],.85));
      ctx.quadraticCurveTo(b[0],b[1],next[0],next[1]);
    }
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 34500; i++) {
    ctx.strokeStyle = rng() < .55 ? 'rgba(255,223,172,.11)' : 'rgba(69,39,20,.11)';
    const x = rng()*w, y = rng()*h;
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+1+rng()*3,y+(rng()-.5)*2.3); ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: .84 });
}

const matte = (c, roughness = .85) => new THREE.MeshStandardMaterial({ color: c, roughness });
const unitBall = new THREE.SphereGeometry(1, 18, 12);
function ball(group, at, size, material) {
  const mesh = new THREE.Mesh(unitBall, material);
  mesh.position.copy(at); mesh.scale.set(...size);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh); return mesh;
}

// A continuous skinned surface through elliptical cross-sections, including the joints.
function loft(parent, material, rings, sides) {
  const g = new THREE.BufferGeometry(), uv = [], indices = [];
  const positions = new THREE.BufferAttribute(new Float32Array((rings+1)*(sides+1)*3),3);
  positions.setUsage(THREE.DynamicDrawUsage);
  for (let i=0; i<=rings; i++) for (let j=0; j<=sides; j++) {
    uv.push(i/rings,j/sides);
    if (i===rings || j===sides) continue;
    const a=i*(sides+1)+j, b=a+sides+1;
    indices.push(a,a+1,b,b,a+1,b+1);
  }
  g.setAttribute('position',positions); g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); g.setIndex(indices);
  const mesh = new THREE.Mesh(g,material);
  mesh.castShadow=mesh.receiveShadow=true; mesh.frustumCulled=false;
  parent.add(mesh);
  const p=V(), t=V(), b=V(), n=V(), axis=V(0,0,1), prev=V(), next=V();
  function sample(stations, f, target) {
    const step=clamp(f)*(stations.length-1), i=Math.min(stations.length-2,Math.floor(step)), u=step-i;
    const a=stations[Math.max(0,i-1)], c=stations[i], d=stations[i+1], e=stations[Math.min(stations.length-1,i+2)];
    const hermite=(p0,p1,p2,p3)=>p1+.5*u*(p2-p0+u*(2*p0-5*p1+4*p2-p3+u*(3*(p1-p2)+p3-p0)));
    target.set(hermite(a[0],c[0],d[0],e[0]),hermite(a[1],c[1],d[1],e[1]),hermite(a[2],c[2],d[2],e[2]));
    return [Math.max(.001,hermite(a[3],c[3],d[3],e[3])),Math.max(.001,hermite(a[4],c[4],d[4],e[4]))];
  }
  function update(stations) {
    for (let i=0; i<=rings; i++) {
      const f=i/rings, [r1,r2]=sample(stations,f,p);
      sample(stations,f-.005,prev); sample(stations,f+.005,next);
      t.subVectors(next,prev).normalize(); b.crossVectors(t,axis).normalize(); n.crossVectors(t,b);
      for (let j=0; j<=sides; j++) {
        const a=j/sides*TAU, k=r1*Math.cos(a), l=r2*Math.sin(a);
        positions.setXYZ(i*(sides+1)+j,p.x+b.x*k+n.x*l,p.y+b.y*k+n.y*l,p.z+b.z*k+n.z*l);
      }
    }
    positions.needsUpdate=true; g.computeVertexNormals();
    const normals=g.attributes.normal;
    for (let i=0; i<=rings; i++) {
      const a=i*(sides+1), b=a+sides;
      n.set(normals.getX(a)+normals.getX(b),normals.getY(a)+normals.getY(b),normals.getZ(a)+normals.getZ(b)).normalize();
      normals.setXYZ(a,n.x,n.y,n.z); normals.setXYZ(b,n.x,n.y,n.z);
    }
    normals.needsUpdate=true;
  }
  return { update, sample, mesh };
}

function makeHoof(root, material, s) {
  const hoof = new THREE.Group(); root.add(hoof);
  for (const side of [-1,1]) {
    const vertices=[], ix=[], count=16;
    for (const [y,cx,rx,rz] of [[0,.028,.122,.052],[.031,.034,.124,.054],[.101,.004,.088,.044],[.124,-.015,.067,.036]]) {
      for (let j=0;j<count;j++) {
        const a=j/count*TAU;
        vertices.push((cx+Math.cos(a)*rx)*s,y*s,(side*.057+Math.sin(a)*rz)*s);
      }
    }
    for (let i=0;i<3;i++) for(let j=0;j<count;j++) {
      const a=i*count+j,b=i*count+(j+1)%count;
      ix.push(a,a+count,b,b,a+count,b+count);
    }
    for(let j=1;j<count-1;j++) ix.push(0,j,j+1,3*count,3*count+j+1,3*count+j);
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(ix);g.computeVertexNormals();
    const mesh = new THREE.Mesh(g,material); mesh.castShadow=mesh.receiveShadow=true; hoof.add(mesh);
  }
  return hoof;
}

function giraffe(scene, young) {
  const root = new THREE.Group(), trunk = new THREE.Group();
  scene.add(root); root.add(trunk);
  const seed = young ? 5521 : 2519;
  const bodyCoat=coat(seed,young?7:9,young?8:10,young), neckCoat=coat(seed+1,young?8:12,young?5:7,young), faceCoat=coat(seed+2,5,6,young,.54,.94);
  const foreCoat=coat(seed+3,8,4,young,.40,.78), hindCoat=coat(seed+4,8,4,young,.41,.83);
  const cream=matte(young ? '#d8b087' : '#c49b75'), muzzle=matte('#9f8067'), lip=matte('#584236');
  const earRose=matte('#a77665'), eyeDark=matte('#1a110f',.28), iris=matte('#39241b',.22), glint=matte('#e5ccb0',.25);
  const hair=matte(young?'#583b26':'#4c3221'), horn=matte('#aa7447'), hoofMat=matte('#3f342b',.64);
  const strideSize=young?.65:1, hoofSize=young?.73:1;
  const bodyScale = young ? [.66,.66,.68] : [1,1,1];
  const body=loft(trunk,bodyCoat,36,30);
  body.update([
    [-1.20,-.077,0,.012,.024],[-1.04,-.006,0,.37,.31],[-.74,-.008,0,.48,.43],[-.40,-.026,0,.49,.43],
    [-.02,-.030,0,.54,.459],[.35,.015,0,.59,.48],[.70,.067,0,.57,.427],[.96,.115,0,.45,.315],[1.13,.14,0,.225,.207],[1.19,.17,0,.016,.035],
  ].map(([x,y,z,a,b])=>[x*bodyScale[0],y*bodyScale[1],z,a*bodyScale[1],b*bodyScale[2]]));
  const neck=loft(trunk,neckCoat,35,24);
  const head=new THREE.Group(); trunk.add(head); head.scale.setScalar(young?.735:1);
  const skull=loft(head,faceCoat,30,24);
  skull.update([[-.31,.018,0,.016,.042],[-.222,.057,0,.187,.129],[-.103,.085,0,.226,.206],
    [.065,.077,0,.184,.171],[.221,.014,0,.148,.131],[.365,-.026,0,.115,.116],[.523,-.044,0,.111,.14],[.617,-.054,0,.073,.116],[.648,-.065,0,.016,.031]]);
  ball(head,V(.134,-.090,0),[.316,.122,.135],cream).rotation.z=.11;
  ball(head,V(.513,-.079,0),[.125,.081,.129],muzzle);
  const mouth=V(.608,-.129,0);
  const ears=[];
  for (const side of [-1,1]) {
    ball(head,V(.017,.109,side*.174),[.092,.071,.041],lip).rotation.z=-.11;
    ball(head,V(.027,.111,side*.197),[.060,.050,.027],iris).rotation.z=-.1;
    ball(head,V(.043,.111,side*.218),[.033,.037,.009],eyeDark);
    ball(head,V(.044,.131,side*.225),[.010,.008,.005],glint);
    ball(head,V(.012,.159,side*.183),[.081,.019,.027],hair).rotation.z=-.11;
    ball(head,V(.561,-.024,side*.122),[.041,.020,.012],lip).rotation.z=-.23;
    ball(head,V(.534,-.113,side*.100),[.087,.009,.02],lip).rotation.z=-.06;
    const ear=new THREE.Group(); ear.position.set(-.17,.143,side*.143); head.add(ear); ears.push(ear);
    const earShape=loft(ear,cream,15,14);
    earShape.update([[0,0,0,.023,.022],[-.087,.040,side*.12,.066,.041],[-.159,.075,side*.243,.095,.041],[-.213,.097,side*.355,.059,.024],[-.244,.113,side*.419,.003,.003]]);
    const inner=loft(ear,earRose,13,12);
    inner.update([[.008,.014,side*.045,.008,.007],[-.043,.066,side*.125,.046,.021],[-.119,.103,side*.235,.060,.024],[-.179,.12,side*.328,.036,.013],[-.216,.129,side*.377,.003,.004]]);
    const ossicone=loft(head,horn,17,13);
    const h=young?.174:.279;
    ossicone.update([[-.131,.22,side*.104,.054,.049],[-.151,.28,side*.118,.045,.041],[-.176,.23+h*.58,side*.135,.039,.038],[-.203,.23+h,side*.156,.049,.048],[-.21,.26+h,side*.160,.005,.006]]);
    ball(head,V(-.202,.225+h,side*.154),[.059,.064,.053],hair).rotation.z=.3;
  }
  const maneGeometry=new THREE.BufferGeometry();
  const maneVertices=new THREE.BufferAttribute(new Float32Array(36*18),3);
  maneGeometry.setAttribute('position',maneVertices);
  const maneMaterial=matte(young?'#63442d':'#573722'); maneMaterial.side=THREE.DoubleSide;
  const mane=new THREE.Mesh(maneGeometry,maneMaterial); mane.frustumCulled=false; mane.castShadow=true; trunk.add(mane);
  const tail=loft(trunk,horn,20,10), tuft=loft(trunk,hair,12,12);

  const legs=[];
  for (const front of [true,false]) for (const side of [-1,1]) {
    const skin=loft(root,front?foreCoat:hindCoat,32,16);
    const hoof=makeHoof(root,hoofMat,hoofSize);
    legs.push({front,side,skin,hoof});
  }
  return { root,trunk,neck,head,mouth,ears,maneGeometry,maneVertices,tail,tuft,legs,young,strideSize,hoofSize };
}

function neckAndTail(animal, time, drink, oralY, stumble, gait) {
  const {neck,head,ears,maneGeometry,maneVertices,tail,tuft,young}=animal;
  const a=young?.65:1, length=young?1.36:2.62;
  const base=V(.70*a,.19*a,0);
  const alert=.035*Math.sin(time*8)+.055*gait;
  const up=V(.76*a+alert+stumble*.34,Math.sqrt(length**2-(.76*a)**2)-stumble*.48,0);
  const downY=oralY-base.y;
  const down=V(Math.sqrt(Math.max(.1,length**2-downY**2)),downY,0);
  const theta=mix(Math.atan2(up.y,up.x),Math.atan2(down.y,down.x),drink);
  const span=mix(up.length(),down.length(),drink);
  const dir=V(Math.cos(theta)*span,Math.sin(theta)*span,.043*Math.sin(time*16)*drink**5);
  const bend=mix(.14*a,-.16,drink)+stumble*.035;
  const out=V(dir.y,-dir.x,0).normalize();
  const proportions=[[0,.44,.312],[.15,.36,.265],[.32,.261,.201],[.53,.188,.157],[.74,.149,.127],[.91,.135,.114],[1,.155,.132]];
  const points=proportions.map(([f,r1,r2])=>{
    const p=base.clone().addScaledVector(dir,f).addScaledVector(out,Math.sin(f*Math.PI)*bend);
    if(f<.33) p.addScaledVector(out,-.115*a*(1-f/.33));
    return [p.x,p.y,p.z,r1*a,r2*a];
  });
  neck.update(points);
  head.position.copy(base).add(dir);
  head.rotation.z=mix(-.07+alert*.64-stumble*.38,-.86-animal.trunk.rotation.z,drink);
  for (let i=0;i<2;i++) {
    const side=i?1:-1;
    ears[i].rotation.x=side*(.16*Math.sin(time*7+i)+stumble*.57-drink*.13);
    ears[i].rotation.y=side*(.12*Math.sin(time*6+i)-stumble*.46);
  }
  const p=V(),q=V(),b=V(),n=V();
  function maneEdge(f,out) {
    const [r]=neck.sample(points,f,out);
    neck.sample(points,Math.min(1,f+.009),q); neck.sample(points,f-.009,b);
    n.set(q.y-b.y,b.x-q.x,0).normalize(); out.addScaledVector(n,-r*.955);
  }
  for(let i=0;i<36;i++) {
    const f=mix(.075,.956,i/36), next=mix(.075,.956,(i+1)/36);
    maneEdge(f,p); const left=p.clone(), tip=left.clone().addScaledVector(n,-a*(.036+.052*Math.sin(f*Math.PI)+.016*Math.sin(i*4.2)));
    maneEdge(next,p); const right=p.clone(), start=i*6;
    maneVertices.setXYZ(start,left.x,left.y,-.038*a);
    maneVertices.setXYZ(start+1,tip.x,tip.y,0);
    maneVertices.setXYZ(start+2,right.x,right.y,-.032*a);
    maneVertices.setXYZ(start+3,left.x,left.y,.040*a);
    maneVertices.setXYZ(start+4,right.x,right.y,.033*a);
    maneVertices.setXYZ(start+5,tip.x,tip.y,0);
  }
  maneVertices.needsUpdate=true; maneGeometry.computeVertexNormals();
  const swish=(.22*Math.sin(time*7)+.16*Math.sin(time*3)+stumble*.41)*a;
  tail.update([[-1.06*a,.09*a,0,.092*a,.076*a],[-1.28*a,-.12*a,.02,.067*a,.058*a],[-1.42*a,-.43*a,swish*.32,.039*a,.037*a],[-1.47*a,-.74*a,swish*.73,.028*a,.031*a],[-1.45*a,-1.06*a,swish,.032*a,.030*a]]);
  tuft.update([[-1.45*a,-.97*a,swish*.93,.029*a,.028*a],[-1.45*a,-1.12*a,swish*1.02,.060*a,.057*a],[-1.44*a,-1.27*a,swish*1.1,.049*a,.042*a],[-1.46*a,-1.37*a,swish*1.16,.003,.004]]);
}

function bendLeg(animal, leg, foot, yaw) {
  const {root,trunk,strideSize:s,hoofSize}=animal;
  const {front,side,hoof,skin}=leg;
  const x=foot.x,z=foot.z;
  const dx=(ground(x+.04,z)-ground(x-.04,z))/.08, dz=(ground(x,z+.04)-ground(x,z-.04))/.08;
  const normal=V(-dx,1,-dz).normalize(), forward=V(Math.cos(yaw),0,-Math.sin(yaw));
  forward.addScaledVector(normal,-forward.dot(normal)).normalize();
  const across=V().crossVectors(forward,normal).normalize();
  const orient=new THREE.Matrix4().makeBasis(forward,normal,across);
  const worldQ=new THREE.Quaternion().setFromRotationMatrix(orient);
  const inverse=root.quaternion.clone().invert();
  const sole=V();
  const planeHeight=ground(x,z);
  let correction=-Infinity;
  for(const toe of hoof.children) {
    const vertices=toe.geometry.attributes.position;
    for(let j=0;j<16;j++) {
      sole.fromBufferAttribute(vertices,j).applyQuaternion(worldQ);
      correction=Math.max(correction,surfaceHeight(x+sole.x,z+sole.z)-planeHeight-sole.y);
    }
  }
  hoof.position.copy(foot);
  hoof.position.y+=correction+.0015;
  hoof.position.sub(root.position).applyQuaternion(inverse);
  hoof.quaternion.copy(inverse).multiply(worldQ);
  const coronet=V(-.018,.107,0).multiplyScalar(hoofSize).applyQuaternion(hoof.quaternion).add(hoof.position);
  const fetlock=V(-.049,.235,0).multiplyScalar(s).applyQuaternion(hoof.quaternion).add(hoof.position);
  const anchor=V((front?.69:-.75)*s,front?.00:-.035,side*(front?.326:.309)*s).applyQuaternion(trunk.quaternion).add(trunk.position);
  const bulge=V((front?.715:-.778)*s,.22*s,side*.29*s).applyQuaternion(trunk.quaternion).add(trunk.position);
  const upper=anchor.clone().add(V((front?-.108:.26)*s,-(front?.52:.59)*s,0));
  const dir=fetlock.clone().sub(upper), d=dir.length(); dir.normalize();
  const length1=(front?.84:.735)*s,length2=(front?.92:.973)*s;
  const reach=clamp(d,.16*s,length1+length2-.004*s);
  const along=(length1**2-length2**2+reach**2)/(2*reach);
  const lift=Math.sqrt(Math.max(0,length1**2-along**2));
  const sideBend=V(front?1:-1,0,0); sideBend.addScaledVector(dir,-sideBend.dot(dir)).normalize();
  const joint=upper.clone().addScaledVector(dir,along+Math.max(0,d-reach)*.48).addScaledVector(sideBend,lift*(front?.75:.79));
  const rearCalf = upper.clone().lerp(joint,.40);
  const cannon=joint.clone().lerp(fetlock,.50);
  const point=(p,a,b)=>[p.x,p.y,p.z,a*s,b*s];
  skin.update([point(bulge,.198,.137),point(anchor,front?.222:.264,front?.175:.21),point(upper,front?.128:.174,front?.109:.135),
    point(rearCalf,front?.096:.121,front?.083:.086),point(joint,front?.091:.094,front?.079:.077),point(cannon,.052,.055),point(fetlock,.063,.064),point(coronet,.072,.075)]);
}
