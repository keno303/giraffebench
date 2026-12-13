'use strict';
const stride=2.54, period=1.96;
const poll=V(2.105,5.04,0), neckBase=V(.76,3.04,0);
// Each cross section gives the rear edge, throat edge and lateral radius.
const neckline=new T.CatmullRomCurve3([
  [.43,1.034,.207],[.353,1.17,.297],[.329,1.303,.345],[.37,1.427,.318],
  [.523,1.553,.283],[.79,1.666,.263],[.982,1.779,.242],[1.157,1.871,.22],
  [1.32,1.953,.197],[1.466,2.029,.177],[1.609,2.099,.157],[1.741,2.16,.142],
  [1.866,2.205,.127],[1.996,2.14,.071]
].map(([x,y,z])=>V(x,y,z)),false,'catmullrom');
const section=y=>neckline.getPoint(clamp((y-2.6)/2.6));

function anatomy() {
  const {mass,stroke,loft,finish}=sculpt([-1.6,0,-.69],[2.54,5.35,.69],software?.026:.015);
  // Barrel, loin, pelvis and withers. The thorax is deepest at the elbows.
  mass(-.05,2.46,0,1.11,.611,.456,-.054,.14);
  mass(-.84,2.516,0,.537,.481,.424,.18,.15);
  mass(.588,2.56,0,.562,.742,.4,.252,.19);
  mass(.26,3.002,0,.67,.211,.225,.35,.103);
  mass(.892,2.591,0,.282,.525,.311,.188,.132);
  loft(section,2.6,5.104,.092);
  // A soft throat fold and paired neck muscles.
  mass(1.478,3.639,0,.613,.106,.113,.99,.052);
  for(const s of [-1,1]) {
    mass(1.235,3.559,s*.166,.699,.188,.101,.928,.059);
    // Scapula, triceps and forearm.
    mass(.698,2.671,s*.232,.314,.602,.222,.305,.1);
    mass(.837,2.345,s*.258,.244,.409,.185,-.266,.081);
    mass(.686,2.104,s*.26,.195,.34,.155,-.283,.066);
    stroke([[.676,1.995,s*.254,.139,.119],[.764,1.681,s*.234,.108,.087],
      [.805,1.184,s*.218,.063,.055],[.804,1.107,s*.218,.072,.063],
      [.792,.942,s*.218,.052,.044],[.781,.35,s*.218,.046,.039],[.776,.224,s*.218,.061,.055],
      [.81,.128,s*.218,.059,.059]],.023);
    mass(.797,1.125,s*.218,.087,.116,.069,.067,.012);
    mass(.709,1.79,s*.24,.116,.268,.099,.229,.054);
    // Gluteals, broad thigh, stifle and the projecting heel of the hock.
    mass(-.909,2.361,s*.222,.402,.563,.229,.086,.105);
    mass(-.756,2.161,s*.248,.289,.438,.196,.482,.089);
    mass(-1.082,2.209,s*.211,.184,.37,.154,.236,.066);
    mass(-.848,1.88,s*.238,.19,.33,.139,-.052,.083);
    stroke([[-.705,1.866,s*.244,.178,.146],[-.898,1.583,s*.238,.124,.097],
      [-1.019,1.198,s*.226,.085,.068],[-1.023,1.101,s*.226,.066,.058],
      [-1.003,.906,s*.226,.053,.045],[-.972,.332,s*.226,.044,.039],
      [-.97,.222,s*.226,.062,.054],[-.927,.126,s*.226,.062,.059]],.03);
    mass(-1.059,1.207,s*.226,.067,.124,.055,-.23,.018);
    mass(-1.011,1.431,s*.231,.047,.266,.036,-.285,.022);
  }
  return finish();
}

function mane() {
  const hair=strands(), rand=generator(7489);
  const crest=new T.CatmullRomCurve3([V(.07,3.159,0),V(.38,3.302,0),...Array.from({length:18},(_,i)=>{
    const y=3.407+i*.1;return V(section(y).x,y,0);
  })]);
  for(let i=0;i<(software?850:2700);i++) {
    const t=rand(), a=crest.getPoint(t), dir=crest.getTangent(t);
    const outward=V(-dir.y,dir.x,0), z=(rand()-.5)*.072;
    const len=(.083+.026*rand()+.006*Math.cos(t*130))*smooth(0,.3,t)*(1-.45*smooth(.89,1,t));
    const b=a.clone().addScaledVector(outward,len).addScaledVector(dir,-.067);
    const tint=rand()>.75?0x84401c:rand()>.4?0x47210e:0x2d150e;
    const r=software?.010:.0057;
    hair.add([[a.x-outward.x*.064,a.y-outward.y*.064,z,r],[a.x,a.y,z*.98,r],
      [b.x+.021*(rand()-.5),b.y+.011*(rand()-.5),z*.84+.011*(rand()-.5),.0002,1.45]],tint,3);
  }
  return hair.finish();
}

function hoof(parent) {
  const root=new T.Group(); parent.add(root);
  for(const s of [-1,1]) {
    const vertices=[],indices=[],colors=[];
    const rings=[[-.003,.05,.101,.039,.49],[.011,.05,.105,.041,.76],[.044,.038,.096,.041,.91],
      [.092,.022,.079,.034,1],[.114,.02,.073,.032,1.6],[.138,.017,.062,.029,1.3],[.15,.014,.043,.022,.7]];
    rings.forEach(([y,x,a,b,f],j)=>{
      for(let i=0;i<24;i++) {
        const rad=TAU*i/24, u=Math.cos(rad), v=Math.sin(rad);
        vertices.push(x+a*u,y-.136-.011*u*y/.14,s*(b+.001+.003*u)+b*v);
        colors.push(.075*f,.046*f,.034*f);
        const l=j*24+i,h=j*24+(i+1)%24;
        if(j)indices.push(l-24,l,h,l-24,h,h-24);
      }
    });
    attach(root,geometry(vertices,indices,colors),new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}));
  }
  return root;
}

function makeGiraffe(scene) {
  const root=new T.Group(); scene.add(root);
  const face=makeHead(root), bones=[];
  function bone() {
    const b=new T.Bone(); b.matrixAutoUpdate=false;
    root.add(b); bones.push(b); return bones.length-1;
  }
  const trunk=bone(), neck=bone(), skull=bone(), legs=[];
  for(const s of [-1,1]) for(const fore of [false,true]) {
    const z=s*(fore?.218:.226);
    const rest=fore?[V(.882,2.435,z),V(.676,1.995,z),V(.804,1.12,z),V(.776,.224,z),V(.81,.136,z)]
      :[V(-.914,2.53,z),V(-.705,1.866,z),V(-1.026,1.182,z),V(-.97,.222,z),V(-.927,.136,z)];
    legs.push({fore,s,z,rest,joints:[bone(),bone(),bone(),bone()],foot:hoof(root)});
  }
  const tailBones=Array.from({length:11},bone);
  const rig=new T.Skeleton(bones);
  function skin(geo,mat,weights) {
    const pt=geo.attributes.position, indices=[], w=[];
    for(let i=0;i<pt.count;i++) {
      const list=weights(pt.getX(i),pt.getY(i),pt.getZ(i));
      for(let j=0;j<4;j++) {
        indices.push(list[j]?.[0]??0); w.push(list[j]?.[1]??0);
      }
    }
    geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));
    geo.setAttribute('skinWeight',new T.Float32BufferAttribute(w,4));
    const mesh=new T.SkinnedMesh(geo,mat); root.add(mesh);
    mesh.bind(rig,new T.Matrix4());mesh.frustumCulled=false;
    mesh.castShadow=mesh.receiveShadow=true;
  }
  function bodyWeights(x,y,z) {
    if(y>2.65) {
      const n=smooth(2.85,3.95,y+.5*(x-1)), h=smooth(4.62,5.01,y+.25*(x-2));
      return [[trunk,1-n],[neck,n-h],[skull,h]];
    }
    const fore=x>0, leg=legs[(z>0?2:0)+(fore?1:0)], b=leg.joints;
    const k=leg.rest[2].y, elbow=leg.rest[1].y;
    const t=smooth(2.65,fore?1.81:1.75,y)*smooth(.18,.606,Math.abs(x))*smooth(.01,.162,Math.abs(z));
    const lower=smooth(k+.127,k-.127,y);
    if(y<k+.127) {
      const pastern=smooth(.294,.175,y);
      return [[b[1],1-lower],[b[2],lower-pastern],[b[3],pastern]];
    }
    const mid=smooth(elbow+.22,elbow-.17,y);
    return [[trunk,1-t],[b[0],t*(1-mid)],[b[1],t*mid]];
  }
  skin(anatomy(),hideMaterial(),bodyWeights);
  const hairMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.96,side:T.DoubleSide});
  skin(mane(),hairMat,bodyWeights);

  const tail=strands(), rand=generator(15361), anchor=V(-1.276,2.644,0);
  const path=[];
  for(let i=0;i<=20;i++) {
    const u=i/20;
    path.push([anchor.x,anchor.y-.93*u,0,.026+.053*Math.exp(-u*5)+.012*u*u]);
  }
  tail.add(path,0xb87536,16);
  for(let i=0;i<(software?98:370);i++) {
    const a=rand()*TAU, r=rand(), len=.32+rand()*.21, line=[];
    for(let j=0;j<=6;j++) {
      const t=j/6, d=r*(.026+.041*Math.sin(t*Math.PI));
      line.push([anchor.x+d*Math.cos(a)+.018*Math.sin(5*t),anchor.y-.862-len*t,d*Math.sin(a),(software?.01:.0056)*(1-t)+.0002]);
    }
    tail.add(line,rand()>.82?0x66391e:0x29160e,3);
  }
  skin(tail.finish(),hairMat,(x,y)=>{
    const t=clamp((anchor.y-y)/.14,0,9.999), i=Math.floor(t);
    return [[tailBones[i],1-t+i],[tailBones[i+1],t-i]];
  });

  function pose(id,a,b,rot,scale=V(1,1,1)) {
    const bone=bones[id];
    bone.matrix.compose(b,rot,scale).multiply(new T.Matrix4().makeTranslation(-a.x,-a.y,-a.z));
    bone.matrixWorldNeedsUpdate=true;
  }
  const rotation=(z,y=0,x=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z,'YXZ'));
  function walkLeg(leg,cycle) {
    const {fore,s,z,joints,rest,foot}=leg;
    // Lateral-sequence walk: the hind foot precedes the same-side forefoot.
    // Linear stance travel locks each foot to its world-space contact point.
    const phase=(cycle+(s>0?0:.5)+(fore?.855:1))%1, stance=.64;
    const swing=clamp((phase-stance)/(1-stance)), arc=Math.sin(swing*Math.PI);
    const travel=stride*(stance*.5-phase+smooth(0,1,swing));
    const lift=arc*arc*(fore?.272:.24), pitch=-(fore?.95:.74)*arc*arc*(1+.62*Math.cos(swing*Math.PI));
    const base=rest[0].clone().applyMatrix4(bones[trunk].matrix);
    base.x+=travel*(fore?.167:.088); base.z+=s*.018*arc;
    const toe=V(rest[4].x+travel,.136+lift,z+s*.035*arc);
    foot.position.copy(toe);foot.rotation.z=pitch;
    const ankle=rest[3].clone().sub(rest[4]).applyQuaternion(rotation(pitch*.7+travel*.17)).add(toe);
    const upper=rest[1].clone().sub(rest[0]).applyQuaternion(rotation(travel*(fore?.303:.43)+arc*arc*(fore?.24:.232))).add(base);
    upper.z=mix(upper.z,ankle.z,.44);
    // Determine shoulder glide from the reach of the flexed leg. This keeps
    // the foot grounded even at full extension without stretching the cannon.
    const l1=rest[1].distanceTo(rest[2]),l2=rest[2].distanceTo(rest[3]);
    const bend=fore?.056+.414*arc*arc*(1+.24*Math.cos(swing*Math.PI)):-(.181+.154*arc*arc+.02*travel);
    const reach=Math.sqrt(l1*l1-bend*bend)+Math.sqrt(l2*l2-bend*bend);
    const glide=Math.sqrt(reach*reach-(ankle.x-upper.x)**2-(ankle.z-upper.z)**2)+ankle.y-upper.y;
    const shift=glide*(fore?.96:.75);
    upper.y+=shift; base.y+=shift;
    // Solve the carpus/hock in the sagittal plane between elbow and fetlock.
    const line=ankle.clone().sub(upper), D=line.length();
    const along=(D*D+l1*l1-l2*l2)/(2*D);
    const joint=upper.clone().addScaledVector(line,along/D).addScaledVector(V(-line.y,line.x,0),bend/D);
    const pts=[base,upper,joint,ankle,toe];
    for(let j=0;j<4;j++) {
      const from=rest[j+1].clone().sub(rest[j]),to=pts[j+1].clone().sub(pts[j]);
      const stretch=to.length()/from.length();
      const q=new T.Quaternion().setFromUnitVectors(from.normalize(),to.normalize());
      pose(joints[j],rest[j],pts[j],q);
      // Stretch only parallel to the bone, preserving limb girth.
      const m=bones[joints[j]].matrix.elements, v=to.multiplyScalar(stretch-1);
      for(let k=0;k<3;k++) {
        const w=from.getComponent(k);
        m[4*k]+=w*v.x; m[4*k+1]+=w*v.y; m[4*k+2]+=w*v.z;
      }
      const offset=from.dot(rest[j]); m[12]-=v.x*offset; m[13]-=v.y*offset; m[14]-=v.z*offset;
    }
  }
  return {root,legs,update(t) {
    const cycle=t/period+.108, phase=cycle*TAU;
    const rise=.025*Math.sin(phase*2-2.44), pitch=.016*Math.sin(phase*2+.34), sway=.043*Math.sin(phase+.48);
    const breath=Math.sin(2.37*t);
    pose(trunk,V(0,2.5,0),V(0,2.5+rise,sway),rotation(pitch,.02*Math.sin(phase),.022*Math.sin(phase+.4)),V(1,1+.005*breath,1+.013*breath));
    const glance=Math.pow(Math.max(0,Math.sin(.343*t-1.21)),6);
    const nod=.041*Math.sin(phase*2-1.27)+.025*Math.sin(.91*t)+.018*glance;
    const turn=-.072*Math.sin(t*.62)-.037-.135*glance;
    const neckRot=rotation(nod,turn,-.019*Math.sin(phase));
    pose(neck,neckBase,neckBase.clone().applyMatrix4(bones[trunk].matrix),neckRot);
    const headRot=rotation(.054*Math.sin(phase*2-2.1)+.038*Math.sin(1.31*t)-.06*glance,turn*2.45-.07-.37*glance,.03*Math.sin(1.46*t));
    face.head.position.copy(poll).applyMatrix4(bones[neck].matrix); face.head.quaternion.copy(headRot);
    pose(skull,poll,face.head.position,headRot); face.animate(t);
    legs.forEach(leg=>walkLeg(leg,cycle));
    const base=anchor.clone().applyMatrix4(bones[trunk].matrix);
    tailBones.forEach((b,i)=>{
      const u=t-i*.068, flick=Math.pow(Math.max(0,Math.sin(u*1.16)),6);
      const q=rotation(-1.02*Math.exp(-i*.64)-.169+.134*Math.sin(u*3.2-i*.21)-flick*.48,0,.26*Math.cos(u*2.35)+flick*.55);
      pose(b,V(anchor.x,anchor.y-.14*i,0),base,q);
      base.add(V(0,-.14,0).applyQuaternion(q));
    });
  }};
}
