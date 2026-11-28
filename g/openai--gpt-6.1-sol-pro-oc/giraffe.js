/* Long Strides — procedural anatomy, coat, and four-beat locomotion.
 * Runs as a classic script under file://. Three.js is bundled locally.
 */
(() => {
  'use strict';
  const start = performance.now();
  const canvas = document.getElementById('scene');
  const fail = error => {
    document.getElementById('loading').style.display = 'none';
    document.getElementById('error').hidden = false;
    document.getElementById('error-detail').textContent = error.message || String(error);
  };
  try {
    if (!window.THREE) throw new Error('The local three.min.js library is missing. Keep all project files together.');
    const T = THREE;
    let seed = 71263;
    const random = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
    const mix = (a, b, t) => a + (b - a) * t;
    const clamp = T.MathUtils.clamp;
    const smooth = t => t * t * (3 - 2 * t);
    const vec = (x, y, z) => new T.Vector3(x, y, z);
    const scene = new T.Scene();
    scene.background = new T.Color('#e8e0cb');
    scene.fog = new T.FogExp2('#e8e0cb', .012);
    const renderer = new T.WebGLRenderer({canvas, antialias: true, alpha: false, powerPreference: 'high-performance'});
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    const camera = new T.PerspectiveCamera(36, 1, .1, 220);
    const hemi = new T.HemisphereLight('#fff4dc', '#8b7851', 1.65);
    scene.add(hemi);
    const sun = new T.DirectionalLight('#fff1ce', 3.1);
    sun.position.set(-9, 14, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, {left:-10, right:10, top:10, bottom:-10, near:1, far:40});
    sun.shadow.bias = -.00018;
    sun.shadow.normalBias = .025;
    sun.shadow.radius = 3;
    sun.target.position.set(0, 2.2, 0);
    scene.add(sun, sun.target);
    const fill = new T.DirectionalLight('#e6e9d4', .75);
    fill.position.set(4, 7, -8);
    scene.add(fill);

    // A periodic Voronoi pattern, with softened corners and uneven cream channels.
    function coatTexture(columns, rows, light = false, fade = false, ventrum = false) {
      const c = document.createElement('canvas'); c.width = c.height = 1024;
      const ctx = c.getContext('2d');
      ctx.fillStyle = light ? '#cdb992' : '#c6ad7d'; ctx.fillRect(0, 0, 1024, 1024);
      const cells = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
        cells.push({x:(i + .5 + (random()-.5)*.73)/columns, y:(j+.5+(random()-.5)*.73)/rows, shade:random()});
      }
      const clip = (poly, nx, ny, d) => {
        const result = [];
        for (let i=0;i<poly.length;i++) {
          const a=poly[i], b=poly[(i+1)%poly.length];
          const da=a[0]*nx+a[1]*ny-d, db=b[0]*nx+b[1]*ny-d;
          if (da<=0) result.push(a);
          if ((da<0)!==(db<0)) { const f=da/(da-db); result.push([mix(a[0],b[0],f),mix(a[1],b[1],f)]); }
        }
        return result;
      };
      for (let j=-1;j<=rows;j++) for (let i=-1;i<=columns;i++) {
        const base=cells[((j+rows)%rows)*columns+(i+columns)%columns];
        const x=base.x+Math.floor(i/columns), y=base.y+Math.floor(j/rows);
        let poly=[[x-2/columns,y-2/rows],[x+2/columns,y-2/rows],[x+2/columns,y+2/rows],[x-2/columns,y+2/rows]];
        for (let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) {
          if(!dx&&!dy)continue;
          const ni=i+dx,nj=j+dy;
          const other=cells[((nj%rows+rows)%rows)*columns+((ni%columns+columns)%columns)];
          const ox=other.x+Math.floor(ni/columns),oy=other.y+Math.floor(nj/rows);
          poly=clip(poly, ox-x,oy-y,(ox*ox+oy*oy-x*x-y*y)/2);
        }
        if(poly.length<3)continue;
        const shrink=light?.77:.87;
        poly=poly.map(p=>{const uneven=shrink+(random()-.5)*.055;return [(x+(p[0]-x)*uneven)*1024,(y+(p[1]-y)*uneven)*1024];});
        ctx.beginPath();
        const last=poly[poly.length-1];
        ctx.moveTo((last[0]+poly[0][0])/2,(last[1]+poly[0][1])/2);
        for(let k=0;k<poly.length;k++){
          const p=poly[k],q=poly[(k+1)%poly.length];
          // Almost angular, but never mathematically perfect hexagons.
          ctx.lineTo(mix(p[0],q[0],.07),mix(p[1],q[1],.07));
          ctx.quadraticCurveTo(q[0],q[1],mix(q[0],poly[(k+2)%poly.length][0],.07),mix(q[1],poly[(k+2)%poly.length][1],.07));
        }
        ctx.closePath();
        const s=base.shade;
        const gradient=ctx.createLinearGradient(x*1024-25,y*1024-35,x*1024+25,y*1024+35);
        gradient.addColorStop(0,`rgb(${Math.round(103+s*31)},${Math.round(68+s*23)},${Math.round(38+s*15)})`);
        gradient.addColorStop(1,`rgb(${Math.round(83+s*30)},${Math.round(54+s*23)},${Math.round(31+s*12)})`);
        ctx.fillStyle=gradient;ctx.fill();
      }
      if(fade){
        const wash=ctx.createLinearGradient(0,0,1024,0);
        wash.addColorStop(0,'rgba(205,185,146,.23)');wash.addColorStop(.48,'rgba(205,185,146,.70)');wash.addColorStop(1,'rgba(205,185,146,.97)');
        ctx.fillStyle=wash;ctx.fillRect(0,0,1024,1024);
      }
      if(ventrum){
        const wash=ctx.createLinearGradient(0,370,0,655);
        wash.addColorStop(0,'rgba(205,185,146,0)');wash.addColorStop(.35,'rgba(205,185,146,.80)');wash.addColorStop(.65,'rgba(205,185,146,.80)');wash.addColorStop(1,'rgba(205,185,146,0)');
        ctx.fillStyle=wash;ctx.fillRect(0,370,1024,285);
      }
      // Fine hair-like mottling rather than a flat painted surface.
      ctx.globalAlpha=.13;
      for(let i=0;i<80000;i++){
        ctx.fillStyle=random()>.5?'#fff6ce':'#3e2713';
        ctx.fillRect(random()*1024,random()*1024,1,1+random()*2);
      }
      ctx.globalAlpha=1;
      const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
      texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
      return texture;
    }
    const bodyMap=coatTexture(13,15,false,false,true),neckMap=coatTexture(13,7),legMap=coatTexture(9,4,true),headMap=coatTexture(12,13,true),lowerMap=coatTexture(17,5,true,true);
    const skin = map => new T.MeshStandardMaterial({map,roughness:.86,bumpMap:map,bumpScale:.009});
    const bodyMat=skin(bodyMap),neckMat=skin(neckMap),legMat=skin(legMap),headMat=skin(headMap),lowerMat=skin(lowerMap);
    const creamMat=new T.MeshStandardMaterial({color:'#c6b18a',roughness:.95});
    const earCanvas=document.createElement('canvas');earCanvas.width=earCanvas.height=256;
    const ec=earCanvas.getContext('2d'),earGradient=ec.createLinearGradient(0,0,256,0);
    earGradient.addColorStop(0,'#715a3f');earGradient.addColorStop(.5,'#a58c67');earGradient.addColorStop(1,'#c7b18a');
    ec.fillStyle=earGradient;ec.fillRect(0,0,256,256);ec.strokeStyle='#e1cea7';ec.globalAlpha=.16;
    for(let i=0;i<1600;i++){const x=random()*256,y=random()*256;ec.beginPath();ec.moveTo(x,y);ec.lineTo(x+2+random()*7,y+(random()-.5)*4);ec.stroke();}
    const earMap=new T.CanvasTexture(earCanvas);earMap.colorSpace=T.SRGBColorSpace;
    const innerEarMat=new T.MeshStandardMaterial({map:earMap,bumpMap:earMap,bumpScale:.008,roughness:1,side:T.DoubleSide});
    const darkMat=new T.MeshStandardMaterial({color:'#3b2a1d',roughness:.87});
    const hoofMat=new T.MeshStandardMaterial({color:'#504536',roughness:.64});
    const eyeMat=new T.MeshPhysicalMaterial({color:'#211b11',roughness:.2,clearcoat:1,clearcoatRoughness:.12});
    const noseMat=new T.MeshStandardMaterial({color:'#887452',roughness:.86});
    const giraffe=new T.Group();scene.add(giraffe);
    const sphereGeo=new T.SphereGeometry(1,32,24);
    function ellipsoid(parent,position,scale,material) {
      const m=new T.Mesh(sphereGeo,material);m.position.copy(position);m.scale.set(...scale);
      m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
    }
    // Smooth elliptical lofts give the torso and neck continuous anatomical contours.
    function loft(points,radii,material,steps=56,sides=32) {
      const curve=new T.CatmullRomCurve3(points.map(p=>vec(...p)),false,'catmullrom',.35);
      const radiusCurve=new T.CatmullRomCurve3(radii.map(r=>vec(r[0],r[1],0)),false,'catmullrom',.2);
      const vertices=[],uvs=[],indices=[];
      for(let i=0;i<=steps;i++){
        const t=i/steps,p=curve.getPoint(t),tangent=curve.getTangent(t).normalize();
        const n=vec(0,0,1).cross(tangent).normalize(),b=tangent.clone().cross(n).normalize();
        const r=radiusCurve.getPoint(t);
        for(let j=0;j<=sides;j++){
          const angle=j/sides*Math.PI*2;
          const q=p.clone().addScaledVector(n,Math.cos(angle)*Math.max(.001,r.x)).addScaledVector(b,Math.sin(angle)*Math.max(.001,r.y));
          vertices.push(q.x,q.y,q.z);uvs.push(t,j/sides);
          if(i<steps&&j<sides){const a=i*(sides+1)+j;indices.push(a,a+1,a+sides+1,a+1,a+sides+2,a+sides+1);}
        }
      }
      const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeVertexNormals();
      const mesh=new T.Mesh(geometry,material);mesh.castShadow=true;mesh.receiveShadow=true;return mesh;
    }
    const torso=loft([[-1.53,2.97,0],[-1.27,3.02,0],[-.85,3.03,0],[-.25,3.10,0],[.35,3.18,0],[.87,3.27,0],[1.13,3.29,0]],[[.01,.01],[.43,.38],[.60,.52],[.65,.55],[.69,.56],[.57,.43],[.03,.03]],bodyMat,80,48);
    giraffe.add(torso);
    const neck=new T.Group();neck.position.set(.71,3.30,0);giraffe.add(neck);
    neck.add(loft([[-.03,-.27,0],[.05,.15,0],[.28,.84,0],[.52,1.52,0],[.71,2.07,0],[.84,2.44,0]],[[.42,.35],[.44,.34],[.33,.27],[.255,.22],[.205,.18],[.185,.175]],neckMat,84,40));
    // A short, upright mane follows the back of the neck, not the front.
    const mane=new T.Group();neck.add(mane);
    const maneMat=new T.MeshStandardMaterial({color:'#513723',roughness:1,side:T.DoubleSide});
    const maneVerts=[],maneIndices=[];
    for(let i=0;i<=55;i++){
      const t=i/55,y=.09+t*2.32,x=.05+t*.77-(.37-t*.19);
      const height=.065+random()*.035;
      maneVerts.push(x,y,-.025,x,y,.025,x-height,y+.014,0);
      if(i<55){const a=i*3;maneIndices.push(a,a+3,a+2,a+2,a+3,a+5,a+1,a+2,a+4,a+2,a+5,a+4);}
    }
    const maneGeo=new T.BufferGeometry();maneGeo.setAttribute('position',new T.Float32BufferAttribute(maneVerts,3));maneGeo.setIndex(maneIndices);maneGeo.computeVertexNormals();
    const maneMesh=new T.Mesh(maneGeo,maneMat);maneMesh.castShadow=true;mane.add(maneMesh);
    const head=new T.Group();head.position.set(.86,2.41,0);head.rotation.z=-.08;neck.add(head);
    const skull=ellipsoid(head,vec(.015,.045,0),[.31,.255,.21],headMat);
    head.add(loft([[.10,.035,0],[.32,-.045,0],[.57,-.10,0],[.66,-.12,0]],[[.20,.185],[.175,.17],[.135,.16],[.04,.11]],headMat,32,32));
    const jaw=ellipsoid(head,vec(.27,-.153,0),[.30,.09,.145],creamMat);jaw.rotation.z=-.08;
    ellipsoid(head,vec(.605,-.13,0),[.092,.079,.151],noseMat);
    ellipsoid(head,vec(.61,-.19,0),[.092,.020,.138],darkMat);
    function line(parent,points,radius,mat) {
      const path=new T.CatmullRomCurve3(points.map(p=>vec(...p)));
      const m=new T.Mesh(new T.TubeGeometry(path,Math.max(8,points.length*5),radius,6,false),mat);m.castShadow=true;parent.add(m);return m;
    }
    const eyes=[];const ears=[];
    for(const side of [-1,1]){
      // Deep-set lateral eyes, eyelids, lashes and a small light catch.
      ellipsoid(head,vec(.078,.080,side*.192),[.080,.066,.026],headMat);
      const eye=ellipsoid(head,vec(.085,.084,side*.211),[.052,.047,.022],eyeMat);eyes.push(eye);
      line(head,[[.034,.098,side*.214],[.072,.134,side*.221],[.117,.12,side*.216],[.145,.088,side*.204]],.007,darkMat);
      for(let i=0;i<6;i++)line(head,[[.040+i*.016,.123,side*.219],[.035+i*.017,.139+Math.sin(i/5*Math.PI)*.012,side*.244]],.0018,darkMat);
      const nostril=ellipsoid(head,vec(.59,-.074,side*.143),[.039,.026,.012],darkMat);nostril.rotation.z=.35;
      line(head,[[.33,-.192,side*.143],[.49,-.209,side*.151],[.64,-.209,side*.133]],.0045,darkMat);
      // Ossicones are skin-covered bony horns with darker hair-covered tips.
      const horn=loft([[-.13,.20,side*.12],[-.145,.36,side*.13],[-.17,.54,side*.135],[-.166,.59,side*.135]],[[.065,.064],[.047,.044],[.043,.041],[.042,.04]],headMat,22,16);head.add(horn);
      ellipsoid(head,vec(-.166,.59,side*.135),[.063,.062,.057],darkMat);
      for(let i=0;i<12;i++){
        const a=i/12*Math.PI*2;
        line(head,[[-.166+Math.cos(a)*.045,.62,side*.135+Math.sin(a)*.04],[-.17+Math.cos(a)*.052,.654+random()*.012,side*.135+Math.sin(a)*.047]],.0025,darkMat);
      }
      const ear=new T.Group();ear.position.set(-.16,.16,side*.17);head.add(ear);ears.push(ear);
      const earVerts=[],earUV=[],earIdx=[];
      // Leaf-shaped shell, with a cream rim around the recessed inner surface.
      for(let i=0;i<=20;i++){
          const t=i/20,w=Math.sin(Math.PI*t)*.128;
        for(let j=0;j<=10;j++){
          const across=j/10*2-1;
          earVerts.push(-.065*t+across*w,.02+.28*t+(.032*(1-across*across))*Math.sin(Math.PI*t),side*(.04+.32*t+.025*(1-across*across)*Math.sin(Math.PI*t)));
          earUV.push(t,j/10);
          if(i<20&&j<10){const a=i*11+j;earIdx.push(a,a+11,a+1,a+1,a+11,a+12);}
        }
      }
      const eg=new T.BufferGeometry();eg.setAttribute('position',new T.Float32BufferAttribute(earVerts,3));eg.setAttribute('uv',new T.Float32BufferAttribute(earUV,2));eg.setIndex(earIdx);eg.computeVertexNormals();
      const earOuterMat=headMat.clone();earOuterMat.side=T.DoubleSide;
      const outer=new T.Mesh(eg,earOuterMat);outer.castShadow=true;ear.add(outer);
      const inner=new T.Mesh(eg.clone(),innerEarMat);inner.scale.set(.75,.88,.88);inner.position.set(0,.025,side*.055);ear.add(inner);
      line(ear,[[-.04,.04,side*.09],[-.05,.13,side*.25],[-.04,.22,side*.39]],.004,creamMat);
    }
    ellipsoid(head,vec(.07,.239,0),[.08,.057,.07],headMat);
    // Real short coat fibres, sampled from the underlying surface and its color.
    // They sit nearly flush with the skin, catching light only at grazing angles.
    function addFur(parent, surface, count, length) {
      surface.updateMatrix();
      const geometry=surface.geometry,p=geometry.attributes.position,n=geometry.attributes.normal,uv=geometry.attributes.uv,index=geometry.index;
      const triangles=index?index.count/3:p.count/3;
      const areas=new Float64Array(triangles);let total=0;
      const normalMatrix=new T.Matrix3().getNormalMatrix(surface.matrix);
      const getIndex=i=>index?index.getX(i):i;
      const point=i=>vec(p.getX(i),p.getY(i),p.getZ(i)).applyMatrix4(surface.matrix);
      for(let i=0;i<triangles;i++){
        const a=point(getIndex(i*3)),b=point(getIndex(i*3+1)),c=point(getIndex(i*3+2));
        total+=b.sub(a).cross(c.sub(a)).length()*.5;areas[i]=total;
      }
      const image=surface.material.map.image,ctx=image.getContext('2d'),pixels=ctx.getImageData(0,0,image.width,image.height).data;
      const positions=[],colors=[];const color=new T.Color();
      for(let i=0;i<count;i++){
        const sample=random()*total;let lo=0,hi=triangles-1;
        while(lo<hi){const mid=(lo+hi)>>>1;if(areas[mid]<sample)lo=mid+1;else hi=mid;}
        const ids=[getIndex(lo*3),getIndex(lo*3+1),getIndex(lo*3+2)];
        const r=Math.sqrt(random()),s=random(),weights=[1-r,r*(1-s),r*s];
        const pos=vec(0,0,0),normal=vec(0,0,0);let u=0,v=0;
        for(let j=0;j<3;j++){
          const id=ids[j],w=weights[j];pos.addScaledVector(point(id),w);
          normal.addScaledVector(vec(n.getX(id),n.getY(id),n.getZ(id)).applyMatrix3(normalMatrix).normalize(),w);
          u+=uv.getX(id)*w;v+=uv.getY(id)*w;
        }
        normal.normalize();
        const down=vec(.08,-1,.03).addScaledVector(normal,-vec(.08,-1,.03).dot(normal)).normalize();
        const grow=down.multiplyScalar(length*(.65+random()*.75)).addScaledVector(normal,length*.25);
        const width=normal.clone().cross(grow).normalize().multiplyScalar(.00065);
        pos.addScaledVector(normal,.001);
        const pts=[pos.clone().sub(width),pos.clone().add(width),pos.clone().add(grow)];
        const ix=Math.floor(((u%1+1)%1)*(image.width-1)),iy=Math.floor((1-(v%1+1)%1)*(image.height-1)),pixel=(iy*image.width+ix)*4;
        color.setRGB(pixels[pixel]/255,pixels[pixel+1]/255,pixels[pixel+2]/255).convertSRGBToLinear();
        for(let j=0;j<3;j++){
          positions.push(pts[j].x,pts[j].y,pts[j].z);
          const factor=j===2?1.10:.94;colors.push(color.r*factor,color.g*factor,color.b*factor);
        }
      }
      const furGeometry=new T.BufferGeometry();furGeometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));furGeometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));furGeometry.computeVertexNormals();
      const fur=new T.Mesh(furGeometry,new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide}));
      fur.receiveShadow=true;parent.add(fur);
    }
    addFur(giraffe,torso,22000,.009);
    addFur(neck,neck.children[0],18000,.009);
    addFur(head,skull,4500,.005);
    const tail=new T.Group();tail.position.set(-1.38,3.08,0);giraffe.add(tail);
    tail.add(loft([[0,0,0],[-.16,-.32,0],[-.18,-.76,0],[-.23,-1.19,0],[-.28,-1.38,0]],[[.065,.06],[.042,.038],[.027,.026],[.026,.025],[.019,.018]],legMat,35,12));
    const tuft=ellipsoid(tail,vec(-.29,-1.45,0),[.085,.21,.073],darkMat);tuft.rotation.z=-.16;
    for(let i=0;i<24;i++){
      const a=i/24*Math.PI*2;
      line(tail,[[-.26+Math.cos(a)*.048,-1.32,Math.sin(a)*.04],[-.29+Math.cos(a)*.063,-1.51,Math.sin(a)*.06],[-.32+Math.cos(a)*.045,-1.70-random()*.045,Math.sin(a)*.045]],.003,darkMat);
    }

    // Each leg has a two-bone IK chain plus an articulated pastern and split hoof.
    const legs=[];
    const yAxis=vec(0,1,0);
    const hoofShape=new T.Shape();
    hoofShape.moveTo(-.12,.012);hoofShape.lineTo(-.13,.065);hoofShape.quadraticCurveTo(-.12,.14,-.08,.14);
    hoofShape.lineTo(.08,.13);hoofShape.quadraticCurveTo(.13,.09,.15,.035);hoofShape.lineTo(.125,.012);hoofShape.closePath();
    const hoofGeometry=new T.ExtrudeGeometry(hoofShape,{depth:.095,steps:1,bevelEnabled:true,bevelThickness:.01,bevelSize:.01,bevelSegments:3,curveSegments:6});
    hoofGeometry.translate(0,0,-.0475);hoofGeometry.computeVertexNormals();
    function leg(front,side,phase) {
      const hip=vec(front?.76:-1.06,front?2.93:2.81,side*(front?.33:.34));
      const upperLength=front?1.335:1.34,lowerLength=front?1.435:1.37;
      const upper=loft([[0,0,0],[0,.15,0],[0,.55,0],[0,1,0]],front?[[.145,.14],[.16,.135],[.107,.10],[.082,.08]]:[[.21,.18],[.195,.16],[.12,.10],[.085,.08]],legMat,24,20);
      const lower=loft([[0,0,0],[0,.12,0],[0,.60,0],[0,1,0]],[[.08,.076],[.073,.068],[.053,.051],[.062,.062]],lowerMat,24,16);
      const knee=ellipsoid(giraffe,vec(0,0,0),[front?.105:.112,.125,.09],legMat);
      const ankle=ellipsoid(giraffe,vec(0,0,0),[.075,.084,.078],creamMat);
      giraffe.add(upper,lower);
      const foot=new T.Group();giraffe.add(foot);
      const pastern=ellipsoid(foot,vec(-.01,.19,0),[.075,.15,.08],creamMat);pastern.rotation.z=-.12;
      for(const toeSide of [-1,1]){
        const toe=new T.Mesh(hoofGeometry,hoofMat);toe.position.set(.01,0,toeSide*.062);toe.castShadow=true;toe.receiveShadow=true;foot.add(toe);
        line(foot,[[-.055,.122,toeSide*.063],[.02,.141,toeSide*.064],[.11,.12,toeSide*.064]],.006,noseMat);
      }
      const contact=contactShadow(.34,.28,.30);scene.add(contact);
      legs.push({hip,front,side,phase,upperLength,lowerLength,upper,lower,knee,ankle,foot,contact});
    }
    leg(true,1,.15);leg(false,1,0);leg(true,-1,.65);leg(false,-1,.5);
    function contactShadow(sx,sz,opacity) {
      const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d');
      const g=ctx.createRadialGradient(64,64,2,64,64,64);g.addColorStop(0,'rgba(52,39,17,.6)');g.addColorStop(.3,'rgba(52,39,17,.28)');g.addColorStop(1,'rgba(52,39,17,0)');
      ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
      const mat=new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,opacity,depthWrite:false});
      const m=new T.Mesh(new T.PlaneGeometry(sx*2,sz*2),mat);m.rotation.x=-Math.PI/2;m.position.y=.014;return m;
    }
    const ambientContact=contactShadow(1.9,.9,.42);scene.add(ambientContact);

    // Dry ground: mineral flecks, softly varied color and gently windblown grass.
    const groundCanvas=document.createElement('canvas');groundCanvas.width=groundCanvas.height=1024;
    const gc=groundCanvas.getContext('2d');gc.fillStyle='#c7b381';gc.fillRect(0,0,1024,1024);
    for(let i=0;i<12000;i++){
      const x=random()*1024,y=random()*1024,r=1+random()*16;
      gc.fillStyle=random()>.5?'rgba(238,219,164,.035)':'rgba(104,94,54,.025)';gc.beginPath();gc.ellipse(x,y,r,r*.7,random()*Math.PI,0,Math.PI*2);gc.fill();
    }
    for(let i=0;i<160;i++){
      const x=random()*1024,y=random()*1024,r=45+random()*130;
      const cloud=gc.createRadialGradient(x,y,0,x,y,r);
      cloud.addColorStop(0,random()>.5?'rgba(229,210,154,.15)':'rgba(117,103,66,.12)');cloud.addColorStop(1,'rgba(160,140,90,0)');
      gc.fillStyle=cloud;gc.fillRect(x-r,y-r,r*2,r*2);
    }
    for(let i=0;i<65000;i++){
      gc.fillStyle=random()>.5?'rgba(255,239,196,.18)':'rgba(90,76,43,.14)';gc.fillRect(random()*1024,random()*1024,random()*1.4+.4,random()*1.4+.4);
    }
    const groundMap=new T.CanvasTexture(groundCanvas);groundMap.wrapS=groundMap.wrapT=T.RepeatWrapping;groundMap.repeat.set(35,35);groundMap.colorSpace=T.SRGBColorSpace;groundMap.anisotropy=8;
    const ground=new T.Mesh(new T.PlaneGeometry(400,400),new T.MeshStandardMaterial({map:groundMap,roughness:1,bumpMap:groundMap,bumpScale:.022}));
    ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);

    // Grass in repeating 48-metre strips: the world moves, the camera tracks.
    const landscape=new T.Group();scene.add(landscape);
    const grassGeometry=new T.BufferGeometry();
    const gv=[],gi=[];
    for(let b=0;b<5;b++){
      const a=random()*Math.PI*2,x=(random()-.5)*.21,z=(random()-.5)*.21,h=.13+random()*.28,w=.006+random()*.007;
      const dx=Math.cos(a)*w,dz=Math.sin(a)*w;
      const bendX=Math.cos(a+.7)*h*.25,bendZ=Math.sin(a+.7)*h*.25;
      const base=gv.length/3;
      gv.push(x-dx,0,z-dz,x+dx,0,z+dz,x+dx*.35+bendX*.5,h*.60,z+dz*.35+bendZ*.5,x-dx*.35+bendX*.5,h*.60,z-dz*.35+bendZ*.5,x+bendX,h,z+bendZ);
      gi.push(base,base+1,base+2,base,base+2,base+3,base+3,base+2,base+4);
    }
    grassGeometry.setAttribute('position',new T.Float32BufferAttribute(gv,3));grassGeometry.setIndex(gi);grassGeometry.computeVertexNormals();
    const grassMaterial=new T.MeshStandardMaterial({color:'#a4a074',roughness:1,side:T.DoubleSide});
    grassMaterial.onBeforeCompile=shader=>{
      shader.uniforms.windTime={value:0};grassMaterial.userData.shader=shader;
      shader.vertexShader='uniform float windTime;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.x += sin(windTime * 1.1 + instanceMatrix[3].x * .5 + instanceMatrix[3].z * .3) * position.y * position.y * .25;');
    };
    const grassCount=1550;
    const grass=new T.InstancedMesh(grassGeometry,grassMaterial,grassCount*3);
    const dummy=new T.Object3D();const grassColor=new T.Color();
    for(let i=0;i<grassCount;i++){
      const x=random()*48-24,z=random()*75-52;
      const s=.65+random()*1.05;
      const nearPath=Math.abs(z)<1.1&&Math.abs(x)<8;
      const scale=nearPath?s*.30:s;
      const rot=random()*Math.PI*2;
      grassColor.setHSL(.12+random()*.04,.15+random()*.15,.42+random()*.16);
      for(let tile=0;tile<3;tile++){
        const idx=i+tile*grassCount;dummy.position.set(x+(tile-1)*48,.006,z);dummy.scale.set(scale,scale,scale);dummy.rotation.set(0,rot,0);dummy.updateMatrix();grass.setMatrixAt(idx,dummy.matrix);grass.setColorAt(idx,grassColor);
      }
    }
    grass.receiveShadow=true;landscape.add(grass);
    const pebbleGeo=new T.IcosahedronGeometry(1,1);
    const pebbles=new T.InstancedMesh(pebbleGeo,new T.MeshStandardMaterial({color:'#a69875',roughness:1}),270);
    for(let i=0;i<90;i++){
      const x=random()*48-24,z=random()*38-20,s=.025+random()*.07;
      for(let t=0;t<3;t++){
        dummy.position.set(x+(t-1)*48,s*.18,z);dummy.scale.set(s*1.6,s*.55,s);dummy.rotation.set(random(),random()*6,random());dummy.updateMatrix();pebbles.setMatrixAt(i+t*90,dummy.matrix);
      }
    }
    pebbles.receiveShadow=true;landscape.add(pebbles);

    // Acacias are built from tapering branches and many small, flattened leaf clusters.
    const treeMat=new T.MeshStandardMaterial({color:'#685c40',roughness:1});
    const leafMat=new T.MeshStandardMaterial({color:'#828359',roughness:1});
    const leafGeo=new T.IcosahedronGeometry(1,1);
    const trees=[];
    function acacia(x,z,s) {
      const root=new T.Group();root.position.set(x,0,z);root.scale.setScalar(s);scene.add(root);
      root.add(loft([[0,0,0],[.08,.7,0],[-.07,1.6,.05],[.05,2.6,.04],[.15,3.1,.03]],[[.18,.16],[.12,.11],[.085,.078],[.055,.05],[.012,.01]],treeMat,20,8));
      const leafCount=165,leaves=new T.InstancedMesh(leafGeo,leafMat,leafCount);
      for(let b=0;b<8;b++){
        const angle=b/8*Math.PI*2+random()*.4,r=1.2+random()*.95;
        const end=[Math.cos(angle)*r,3.1+random()*.35,Math.sin(angle)*r];
        root.add(loft([[.02,1.75+b*.10,0],[end[0]*.42,2.7,end[2]*.42],end],[[.055,.05],[.038,.034],[.008,.007]],treeMat,12,6));
      }
      for(let i=0;i<leafCount;i++){
        const a=random()*Math.PI*2,r=Math.sqrt(random())*2.1;
        dummy.position.set(Math.cos(a)*r,3.15+(1-r/2.1)*.35+random()*.18,Math.sin(a)*r);
        dummy.scale.set(.23+random()*.23,.08+random()*.13,.20+random()*.23);dummy.rotation.set(random()*.15,random()*Math.PI,0);dummy.updateMatrix();leaves.setMatrixAt(i,dummy.matrix);
        leaves.setColorAt(i,new T.Color().setHSL(.14+random()*.025,.19,.43+random()*.16));
      }
      root.add(leaves);trees.push({root,initialX:x});return root;
    }
    acacia(-12,-19,1.55);acacia(15,-30,1.8);acacia(31,-46,1.3);acacia(-32,-42,1.1);acacia(-48,-57,1.5);acacia(48,-24,1.3);acacia(0,-64,1.0);
    // Low terrain silhouettes disappear naturally into the dusty morning air.
    const hillMat=new T.MeshStandardMaterial({color:'#b6b594',roughness:1});
    for(let i=0;i<12;i++){
      const hill=new T.Mesh(new T.SphereGeometry(1,32,12),hillMat);hill.position.set((i-6)*24,-2.3,-95-random()*25);hill.scale.set(20+random()*15,4+random()*5,13+random()*10);scene.add(hill);
    }
    const sunDisc=new T.Mesh(new T.SphereGeometry(1,32,16),new T.MeshBasicMaterial({color:'#fff0c5',fog:false}));
    sunDisc.position.set(-55,37,-115);sunDisc.scale.setScalar(4.2);scene.add(sunDisc);
    const birds=new T.Group();scene.add(birds);
    const birdMaterial=new T.LineBasicMaterial({color:'#93957e',transparent:true,opacity:.60});
    for(let i=0;i<6;i++){
      const geo=new T.BufferGeometry().setFromPoints([vec(-.26,0,0),vec(-.12,.07,0),vec(0,0,0),vec(.12,.07,0),vec(.26,0,0)]);
      const bird=new T.Line(geo,birdMaterial);bird.position.set(-18+random()*14,10+random()*4,-48-random()*10);birds.add(bird);
    }

    let running=!matchMedia('(prefers-reduced-motion: reduce)').matches;
    let pace=.85,walkTime=.12,distance=0,elapsed=0,viewIndex=0;
    const mobile=()=>innerWidth<700;
    const views=[
      {name:'TRACKING VIEW',azimuth:.39,elevation:.12,radius:16.8,target:vec(-1.55,2.85,0)},
      {name:'PORTRAIT VIEW',azimuth:.56,elevation:.11,radius:7.1,target:vec(1.40,4.73,0)},
      {name:'SIDE PROFILE',azimuth:0,elevation:.08,radius:15.7,target:vec(-.65,2.95,0)},
      {name:'SAVANNA VIEW',azimuth:-.48,elevation:.24,radius:24,target:vec(-1.9,2.7,0)}
    ];
    let azimuth=views[0].azimuth,elevation=views[0].elevation,radius=views[0].radius;
    const target=views[0].target.clone();
    let desiredAzimuth=azimuth,desiredElevation=elevation,desiredRadius=radius,desiredTarget=target.clone();
    let autoCamera=true,dragging=false,lastX=0,lastY=0;
    function selectView(index) {
      viewIndex=index;const v=views[index];desiredAzimuth=v.azimuth;desiredElevation=v.elevation;desiredRadius=v.radius;desiredTarget.copy(v.target);
      if(mobile()&&index===0){desiredRadius=20;desiredTarget.set(-.35,3.0,0);desiredAzimuth=.39;}
      if(mobile()&&index===2){desiredRadius=22;desiredTarget.set(-.1,3,0);}
      document.getElementById('view-name').textContent=v.name;autoCamera=true;
    }
    if(mobile()){selectView(0);azimuth=desiredAzimuth;radius=desiredRadius;target.copy(desiredTarget);}
    function updatePlayUI(){
      document.getElementById('pause-icon').hidden=!running;document.getElementById('play-icon').hidden=running;
      document.getElementById('play').setAttribute('aria-label',running?'Pause walking':'Resume walking');
      document.getElementById('play').title=running?'Pause walking (Space)':'Resume walking (Space)';
    }
    const togglePlay=()=>{running=!running;updatePlayUI();};updatePlayUI();
    document.getElementById('play').addEventListener('click',togglePlay);
    document.getElementById('speed').addEventListener('input',e=>{pace=Number(e.target.value);document.getElementById('speed-value').textContent=pace.toFixed(2)+'×';});
    document.getElementById('view').addEventListener('click',()=>selectView((viewIndex+1)%views.length));
    document.getElementById('reset').addEventListener('click',()=>selectView(0));
    const facts=document.getElementById('facts');
    document.getElementById('notes').addEventListener('click',()=>{facts.hidden=!facts.hidden;document.getElementById('notes').setAttribute('aria-expanded',String(!facts.hidden));});
    document.getElementById('notes').setAttribute('aria-expanded','false');
    document.getElementById('close-facts').addEventListener('click',()=>{facts.hidden=true;document.getElementById('notes').setAttribute('aria-expanded','false');document.getElementById('notes').focus();});
    addEventListener('keydown',e=>{
      if(e.key==='Escape'){facts.hidden=true;document.getElementById('notes').setAttribute('aria-expanded','false');return;}
      if(e.target.matches('input,button'))return;
      if(e.code==='Space'){e.preventDefault();togglePlay();}
      if(e.key.toLowerCase()==='v')selectView((viewIndex+1)%views.length);
      if(e.key.toLowerCase()==='r')selectView(0);
      if(e.key==='+'||e.key==='='){autoCamera=false;desiredRadius=clamp(desiredRadius*.9,4.5,36);}
      if(e.key==='-'){autoCamera=false;desiredRadius=clamp(desiredRadius/ .9,4.5,36);}
      if(e.key.startsWith('Arrow')){
        e.preventDefault();autoCamera=false;
        if(e.key==='ArrowLeft')desiredAzimuth-=.1;if(e.key==='ArrowRight')desiredAzimuth+=.1;
        if(e.key==='ArrowUp')desiredElevation=clamp(desiredElevation+.05,-.03,.75);
        if(e.key==='ArrowDown')desiredElevation=clamp(desiredElevation-.05,-.03,.75);
      }
    });
    const pointers=new Map();let pinchDistance=0;
    canvas.addEventListener('pointerdown',e=>{pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);dragging=true;lastX=e.clientX;lastY=e.clientY;autoCamera=false;document.getElementById('hint').style.opacity='0';});
    canvas.addEventListener('pointermove',e=>{
      if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pointers.size===2){const ps=[...pointers.values()],d=Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y);if(pinchDistance)desiredRadius=clamp(desiredRadius*pinchDistance/d,4.5,36);pinchDistance=d;}
      else if(dragging){desiredAzimuth-=(e.clientX-lastX)*.006;desiredElevation=clamp(desiredElevation+(e.clientY-lastY)*.004,-.03,.85);}
      lastX=e.clientX;lastY=e.clientY;
    });
    const endPointer=e=>{pointers.delete(e.pointerId);dragging=pointers.size>0;pinchDistance=0;if(dragging){const p=[...pointers.values()][0];lastX=p.x;lastY=p.y;}};
    canvas.addEventListener('pointerup',endPointer);canvas.addEventListener('pointercancel',endPointer);canvas.addEventListener('lostpointercapture',endPointer);
    canvas.addEventListener('wheel',e=>{e.preventDefault();autoCamera=false;desiredRadius=clamp(desiredRadius*Math.exp(e.deltaY*.001),4.5,36);document.getElementById('hint').style.opacity='0';},{passive:false});
    function resize(){renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();if(autoCamera)selectView(viewIndex);}
    addEventListener('resize',resize);resize();
    function pointBone(mesh,a,b,length){mesh.position.copy(a);mesh.quaternion.setFromUnitVectors(yAxis,b.clone().sub(a).normalize());mesh.scale.y=length;}
    function updateGiraffe(t) {
      const cycle=t*.69;
      const wave=cycle*Math.PI*2;
      const bob=.024*Math.cos(wave*2)+.012*Math.sin(wave);
      giraffe.position.y=bob;
      // Skin and skeleton share a root; feet compensate for the body's vertical bob.
      giraffe.rotation.x=.008*Math.sin(wave);giraffe.rotation.z=.007*Math.cos(wave);
      neck.rotation.z=.016*Math.sin(wave-.6);neck.rotation.x=.012*Math.sin(wave*.5);
      head.rotation.z=-.08+.018*Math.sin(wave+.6);head.rotation.y=.025*Math.sin(t*.43);
      ears.forEach((ear,i)=>{ear.rotation.x=.035*Math.sin(t*1.9+i*2)+.10*Math.pow(Math.max(0,Math.sin(t*.53+i*3)),18);});
      const blinkPhase=t%7.3;const blink=blinkPhase>6.96?Math.sin((blinkPhase-6.96)/.34*Math.PI):0;
      eyes.forEach(eye=>eye.scale.y=.047*(1-blink*.92));
      tail.rotation.x=.22*Math.sin(t*1.6);tail.rotation.z=.10*Math.sin(wave+.8);tail.rotation.y=.10*Math.sin(t*.77);
      const inverseRoot=giraffe.quaternion.clone().invert();
      for(const l of legs){
        const phase=(cycle+l.phase)%1,stance=.66;
        let footX,footY,pitch;
        if(phase<stance){footX=mix(.55,-.55,phase/stance);footY=0;pitch=0;}
        else{const s=(phase-stance)/(1-stance);footX=mix(-.55,.55,smooth(s));footY=.28*Math.pow(Math.sin(s*Math.PI),1.25);pitch=.26*Math.sin(s*Math.PI*2);}
        const worldFoot=vec(l.hip.x+footX,footY,l.hip.z+l.side*.026*Math.sin(phase*Math.PI*2));
        const foot=worldFoot.clone().sub(giraffe.position).applyQuaternion(inverseRoot);
        const ankle=foot.clone().add(vec(-.02,.25,0).applyQuaternion(inverseRoot));
        const hip=l.hip.clone();
        const delta=ankle.clone().sub(hip),length=clamp(delta.length(),.01,l.upperLength+l.lowerLength-.002),dir=delta.normalize();
        const a=(l.upperLength*l.upperLength-l.lowerLength*l.lowerLength+length*length)/(2*length);
        const h=Math.sqrt(Math.max(0,l.upperLength*l.upperLength-a*a));
        const bend=vec(l.front?1:-1,0,0).addScaledVector(dir,-vec(l.front?1:-1,0,0).dot(dir)).normalize();
        const knee=hip.clone().addScaledVector(dir,a).addScaledVector(bend,h);
        pointBone(l.upper,hip,knee,l.upperLength);pointBone(l.lower,knee,ankle,l.lowerLength);
        l.knee.position.copy(knee);l.ankle.position.copy(ankle);l.foot.position.copy(foot);
        l.foot.quaternion.copy(inverseRoot).multiply(new T.Quaternion().setFromAxisAngle(vec(0,0,1),pitch));
        l.contact.position.set(worldFoot.x,.015,worldFoot.z);l.contact.material.opacity=.38*Math.max(0,1-footY/.22);l.contact.scale.setScalar(1+footY);
      }
    }
    let previous=performance.now(),hidden=false;
    document.addEventListener('visibilitychange',()=>{hidden=document.hidden;previous=performance.now();});
    let ready=false;
    function frame(now) {
      requestAnimationFrame(frame);
      const dt=Math.min((now-previous)/1000,.05);previous=now;if(hidden)return;
      elapsed+=dt;
      if(running){walkTime+=dt*pace;distance+=dt*pace*(1.10/.66)*.69;}
      updateGiraffe(walkTime);
      landscape.position.x=-(distance%48);
      groundMap.offset.x=distance/400*35;
      trees.forEach(tree=>{tree.root.position.x=((tree.initialX-distance+72)%144+144)%144-72;});
      birds.position.x=Math.sin(elapsed*.03)*5;
      if(grassMaterial.userData.shader)grassMaterial.userData.shader.uniforms.windTime.value=elapsed;
      const easing=1-Math.exp(-dt*6);
      azimuth=mix(azimuth,desiredAzimuth,easing);elevation=mix(elevation,desiredElevation,easing);radius=mix(radius,desiredRadius,easing);target.lerp(desiredTarget,easing);
      camera.position.set(target.x+Math.sin(azimuth)*Math.cos(elevation)*radius,target.y+Math.sin(elevation)*radius,target.z+Math.cos(azimuth)*Math.cos(elevation)*radius);
      camera.lookAt(target);renderer.render(scene,camera);
      if(!ready){ready=true;document.getElementById('loading').style.opacity='0';setTimeout(()=>document.getElementById('loading').hidden=true,750);console.info(`Long Strides ready in ${Math.round(performance.now()-start)} ms. Three.js r${T.REVISION}.`);}
    }
    // Small read-only diagnostics make the direct-file scene easy to verify.
    window.giraffeStudy={
      get running(){return running;},get pace(){return pace;},get time(){return walkTime;},get distance(){return distance;},
      get legs(){return legs.map(l=>({
        front:l.front,side:l.side,foot:l.foot.position.toArray(),worldFoot:l.foot.getWorldPosition(vec(0,0,0)).toArray(),knee:l.knee.position.toArray(),
        upperError:l.upper.localToWorld(vec(0,1,0)).distanceTo(l.knee.getWorldPosition(vec(0,0,0))),
        lowerError:l.lower.localToWorld(vec(0,1,0)).distanceTo(l.ankle.getWorldPosition(vec(0,0,0)))
      }));},
      get rendererInfo(){return renderer.info;},get view(){return views[viewIndex].name;}
    };
    updateGiraffe(walkTime);requestAnimationFrame(frame);
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail(new Error('The graphics context was lost. Reload this page to restart the scene.'));});
  } catch(error) {console.error(error);fail(error);}
})();
