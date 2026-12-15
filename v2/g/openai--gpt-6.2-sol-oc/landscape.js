'use strict';

const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const cycle = (v, n) => (v % n + n) % n;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const color = hex => new THREE.Color(hex);
function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

const pond = { x: 3.65, z: -2.15, rx: 4.77, rz: 3.58, y: -.16 };
const terrainWidth = 123, terrainCells = 300;
const terrainGrid = new Float64Array(terrainCells + 1);
for (let i=0;i<=terrainCells;i++) {
  const u=2*i/terrainCells-1;
  terrainGrid[i]=terrainWidth*.5*u*(.29+.71*u*u);
}
function shore(x, z) {
  const px = (x - pond.x) / pond.rx, pz = (z - pond.z) / pond.rz;
  const a = Math.atan2(pz, px);
  return Math.hypot(px, pz) - (1 + .055 * Math.sin(3 * a + .2) + .035 * Math.cos(5 * a - .4));
}
function ground(x, z) {
  const d = shore(x, z);
  const close = pond.y + (d < 0 ? -.71 * (1 - Math.exp(3.8 * d)) : .39 * (1 - Math.exp(-3.5 * d)));
  const rolls = .28 + .15 * Math.sin(x * .61 + .75) * Math.cos(z * .57)
    + .073 * Math.sin(x * 1.13 + z * .44) + .066 * Math.cos(z * 1.22 - x * .34);
  const distant = smooth(9, 39, Math.hypot(x, z)) * (1 + .85 * Math.cos(z * .12 + x * .13) + .95 * Math.sin(x * .10 - z * .048));
  const grains = .019 * Math.sin(x * 6.4 + z * 2.3) * Math.cos(z * 5.6 - x * 1.1);
  return mix(close, rolls + distant + grains, smooth(.05, .59, d));
}

// Height on the same triangles as the rendered terrain, for hoof contact.
function surfaceHeight(x,z) {
  function cell(k) {
    let low=0, high=terrainCells;
    while(high-low>1) {
      const middle=(high+low)>>1;
      if(k<terrainGrid[middle]) high=middle; else low=middle;
    }
    return low;
  }
  const i=cell(x),j=cell(z), xa=terrainGrid[i],xb=terrainGrid[i+1],za=terrainGrid[j],zb=terrainGrid[j+1];
  const u=(x-xa)/(xb-xa),v=(z-za)/(zb-za), b=ground(xb,za),c=ground(xa,zb);
  return u+v<1 ? ground(xa,za)*(1-u-v)+b*u+c*v : ground(xb,zb)*(u+v-1)+b*(1-v)+c*(1-u);
}

function terrain(scene) {
  const sand = color('#9e8054'), dust = color('#d1ae73'), wet = color('#654b38'), olive = color('#81784a');
  const geom = new THREE.PlaneGeometry(terrainWidth, terrainWidth, terrainCells, terrainCells);
  geom.rotateX(-Math.PI / 2);
  // Concentrate the grid around the waterhole and the animals' trail.
  const pos = geom.attributes.position;
  const cols = [];
  for (let i = 0; i < pos.count; i++) {
    const x=terrainGrid[i%(terrainCells+1)], z=terrainGrid[Math.floor(i/(terrainCells+1))];
    const d = shore(x, z);
    pos.setXYZ(i, x, ground(x, z), z);
    const patch = .5 + .21 * Math.sin(x * .76 + Math.cos(z * .62) * 1.8) + .17 * Math.cos(z * 1.8 + x * .82);
    const c = sand.clone().lerp(dust, patch).lerp(olive, smooth(.36, 2.4, d) * smooth(.53, .86, patch) * .74);
    c.lerp(wet, 1 - smooth(-.15, .19, d));
    c.multiplyScalar(.93 + .055 * Math.sin(x * 9.8 + z * 6.1) * Math.cos(z * 12.1 - x * 4) + .06 * patch);
    cols.push(c.r, c.g, c.b);
  }
  geom.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geom.computeVertexNormals();

  const rng = random(173);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b9ab97'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 42000; i++) {
    const shade = Math.floor(mix(84, 226, rng()));
    ctx.fillStyle = `rgba(${shade},${shade},${shade},${mix(.14, .68, rng())})`;
    ctx.fillRect(rng() * 512, rng() * 512, .4 + rng() * 2, .4 + rng() * 1.9);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const uv = geom.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * .67, pos.getZ(i) * .67);
  const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ vertexColors: true, map, bumpMap: map, bumpScale: .028, roughness: .98, color: 0xfff6dc }));
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function sky(scene) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(89, 40, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      horizon: { value: color('#e3c6a1') }, zenith: { value: color('#759dab') },
      sunDir: { value: V(-.61, .35, -.64).normalize() },
    },
    vertexShader: `varying vec3 ray; void main(){ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      varying vec3 ray; uniform vec3 horizon,zenith,sunDir;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),u=fract(p); u=u*u*(3.-2.*u);return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);}
      void main(){
        vec3 d=normalize(ray); float h=max(0.,d.y);
        vec3 col=mix(horizon,zenith,pow(smoothstep(-.03,.59,d.y),.53));
        float s=max(0.,dot(d,sunDir));
        col+=vec3(.32,.19,.068)*pow(s,12.)+vec3(.65,.42,.21)*smoothstep(.99935,.9998,s);
        vec2 q=d.xz/(.14+h)*vec2(2.5,5.0); q+=vec2(14,2);
        float n=noise(q)*.57+noise(q*2.12)*.26+noise(q*4.47)*.12+noise(q*10.)*.05;
        col=mix(col,vec3(.89,.77,.64),smoothstep(.48,.78,n)*smoothstep(.005,.085,h)*.58);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = -100;
  scene.add(mesh);
}

function plants(scene) {
  const rng = random(78313);
  const blades = new THREE.BufferGeometry();
  const vertices = [], colors = [];
  const tip = color('#d6b66a'), base = color('#615132');
  for (let j = 0; j < 9; j++) {
    const a = TAU * rng(), r = .02 + .075 * rng(), h = .11 + rng() * .27;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const w = .009 + rng() * .013, dx = Math.sin(a) * w, dz = -Math.cos(a) * w;
    const lean = .04 + rng() * .16, lx = Math.cos(a) * lean, lz = Math.sin(a) * lean;
    vertices.push(x-dx,0,z-dz, x+dx,0,z+dz, x+lx*.38+dx*.63,h*.59,z+lz*.38+dz*.63,
      x-dx,0,z-dz, x+lx*.38+dx*.63,h*.59,z+lz*.38+dz*.63, x+lx*.38-dx*.63,h*.59,z+lz*.38-dz*.63,
      x+lx*.38-dx*.63,h*.59,z+lz*.38-dz*.63, x+lx*.38+dx*.63,h*.59,z+lz*.38+dz*.63, x+lx,h,z+lz);
    for (const t of [0, 0, .45, 0, .45, .45, .45, .45, 1]) {
      const c = base.clone().lerp(tip, t).multiplyScalar(.74 + rng() * .35); colors.push(c.r,c.g,c.b);
    }
  }
  blades.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  blades.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  blades.computeVertexNormals();
  const grass = new THREE.InstancedMesh(blades, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 1 }), 5100);
  const reed = new THREE.InstancedMesh(blades, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, color: '#a9b971', roughness: 1 }), 700);
  const pebble = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), 520);
  const dummy = new THREE.Object3D();
  function put(mesh, index, x, z, sx, sy, sz, tint, sink = 0) {
    dummy.position.set(x, ground(x, z) - sink, z);
    dummy.rotation.set(0, rng() * TAU, 0);
    dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix); mesh.setColorAt(index, tint);
  }
  for (let i = 0; i < grass.count;) {
    const x = mix(-38, 38, rng()), z = mix(-35, 32, rng());
    const d = shore(x, z);
    const trail = x > -8.5 && x < -.9 && z > -1.6 && z < 4.6;
    if (d < .17 || (x>-.14 && x<1.05 && z>-.25 && z<1.34) || (trail && rng() < .88) || rng() > .55 + .34 * Math.sin(x * 1.53 + z * .91)) continue;
    const s = mix(.38, 1.55, rng());
    const wornBank=x>-.4 && x<1.3 && z>.6 && z<2.3;
    put(grass, i++, x, z, s, s * mix(.63, 1.42, rng()) * (wornBank ? .18 : 1), s, color(rng() > .74 ? '#c0c485' : '#f7ddb0'));
  }
  for (let i = 0; i < reed.count;) {
    const a = rng() * TAU;
    if (a > 1.6 && a < 4.13 || Math.sin(a * 7) + .34 * Math.cos(a * 11) < -.13) continue;
    const r = mix(1.006, 1.21, rng()) + .055 * Math.sin(3 * a + .2) + .035 * Math.cos(5 * a - .4);
    const x = pond.x + Math.cos(a) * r * pond.rx, z = pond.z + Math.sin(a) * r * pond.rz;
    put(reed, i++, x, z, mix(.65, 1.65, rng()), mix(.9, 3.18, rng()), 1.15, color('#e7dfab'));
  }
  for (let i = 0; i < pebble.count;) {
    const x = mix(-17, 20, rng()), z = mix(-18, 17, rng()), d = shore(x, z);
    const trail = x > -8.5 && x < -.5 && z > -1.65 && z < 4.9;
    if (d < -.1 || (trail && rng() < .83)) continue;
    const s = .016 + Math.pow(rng(), 3.5) * (trail ? .029 : d < .7 ? .28 : .61);
    put(pebble, i++, x, z, s * mix(.83, 1.8, rng()), s * mix(.35, .73, rng()), s, color(rng() > .39 ? '#a28966' : '#7f7361'), s * .09);
  }
  for (const mesh of [grass, reed, pebble]) { mesh.receiveShadow = true; scene.add(mesh); }
  pebble.castShadow = true;
}

function trees(scene) {
  const rng = random(118);
  const bark = new THREE.MeshStandardMaterial({ color: '#66513f', roughness: 1, flatShading: true });
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors:true, roughness: 1 });
  const crown = new THREE.IcosahedronGeometry(1,2);
  const pos=crown.attributes.position, rgb=[];
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const lobe=Math.sin(x*11.1+z*5.3)*Math.cos(y*10.7-x*4.6)*.10+Math.sin(17*z+16*x+9*y)*.077;
    pos.setXYZ(i,x*(1+lobe),y*(1+lobe*1.75),z*(1+lobe));
    const c=color('#b0ac75').lerp(color('#fff0a2'),smooth(-.78,.89,y)*.82+lobe*.65);
    rgb.push(c.r,c.g,c.b);
  }
  crown.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  crown.computeVertexNormals();
  const leaves = new THREE.InstancedMesh(crown, leafMat, 2550);
  const branches = new THREE.InstancedMesh(new THREE.CylinderGeometry(.45,1,1,7,1,true),bark,650);
  const dummy = new THREE.Object3D();
  let leaf = 0, limb = 0;
  function branch(a, b, radius) {
    const delta = b.clone().sub(a);
    dummy.position.copy(a).lerp(b,.5);
    dummy.scale.set(radius,delta.length(),radius);
    dummy.quaternion.setFromUnitVectors(V(0,1,0),delta.normalize());
    dummy.updateMatrix(); branches.setMatrixAt(limb,dummy.matrix);
    branches.setColorAt(limb++,color('#c9b99f').lerp(color('#fff7df'),.5+.49*Math.sin(a.x*4.31+a.z*3.61+limb)));
  }
  const locations = [[-9.1,-5.5,1.16], [7.7,-9.2,1.04], [12,-4,.67], [-15,-10,.81], [-2,-14,.76], [-6,-18,.68], [16,-13,1.0], [4,-18,.78], [-15,6,.9], [13,9,.80], [-5,15,.84]];
  for (let j = 0; j < 21; j++) {
    const a = rng() * TAU, d = mix(21, 45, rng());
    locations.push([Math.cos(a)*d, Math.sin(a)*d, mix(.52, 1.26, rng())]);
  }
  for (const [x,z,s] of locations) {
    const root = V(x, ground(x,z)-.04, z);
    const crotch = root.clone().add(V(s * mix(-.42,.42,rng()), s * 2.12, s * mix(-.35,.35,rng())));
    const bend=root.clone().lerp(crotch,.59).add(V(.16*s,0,-.13*s));
    const middleRadius=s*.114;
    branch(root,bend,s*.231); branch(bend,crotch,middleRadius);
    for (let b = 0; b < 6; b++) {
      const a = b * TAU / 6 + rng()*.65, radius = s * mix(1.15, 2.45, rng());
      const end = crotch.clone().add(V(Math.cos(a)*radius, s*mix(1.05,2.2,rng()), Math.sin(a)*radius));
      const fork = crotch.clone().lerp(end,.63).add(V(0,-s*.16,0));
      branch(crotch,fork,s*.091); branch(fork,end,s*.046);
      if (Math.hypot(x,z) < 23) {
        branch(fork,end.clone().add(V(Math.sin(a)*s*.7,s*.10,-Math.cos(a)*s*.75)),s*.041);
      }
      for (let n = 0; n < 13; n++) {
        const spread = n === 0 ? 0 : s * mix(.18,1.26,rng()), side = rng()*TAU;
        dummy.position.copy(end).add(V(Math.cos(side)*spread, s*mix(-.26,.27,rng()), Math.sin(side)*spread));
        dummy.rotation.set(rng()*.3, rng()*TAU, rng()*.21);
        const k = s * (n===0?.87:mix(.23,.69,rng()));
        dummy.scale.set(k * 1.48, k * mix(.30,.59,rng()), k * 1.15); dummy.updateMatrix();
        leaves.setMatrixAt(leaf,dummy.matrix);
        leaves.setColorAt(leaf++,color('#555b35').lerp(color('#8f8b49'),rng()));
      }
    }
  }
  leaves.count = leaf; branches.count = limb;
  leaves.castShadow = leaves.receiveShadow = true;
  branches.castShadow = branches.receiveShadow = true;
  scene.add(leaves,branches);
}
