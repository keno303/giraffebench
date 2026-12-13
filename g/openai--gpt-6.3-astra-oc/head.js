'use strict';
function makeHead(parent) {
  const head=new T.Group(); parent.add(head);
  const rand=generator(83);
  const {mass,stroke,finish}=sculpt([-.29,-.38,-.24],[.73,.42,.24],software?.01:.0057);
  // Cranium, cheekbones, forehead bump, nasal bridge and lower jaw.
  mass(-.012,-.012,0,.221,.198,.159,-.1,.03);
  mass(.069,-.082,0,.192,.17,.142,-.12,.058);
  mass(.169,.017,0,.179,.108,.131,-.34,.056);
  mass(.249,.083,0,.082,.059,.064,-.45,.034);
  mass(.346,-.066,0,.252,.102,.096,-.38,.04);
  mass(.31,-.168,0,.288,.063,.084,-.171,.046);
  mass(.494,-.207,0,.129,.066,.095,-.25,.015);
  mass(.531,-.152,0,.131,.083,.121,-.49,.026);
  mass(.566,-.192,0,.104,.061,.12,-.35,.018);
  for(const s of [-1,1]) {
    mass(.062,.033,s*.126,.097,.069,.067,.15,.037);
    mass(.103,-.065,s*.109,.123,.04,.034,-.27,.025);
    mass(.561,-.13,s*.086,.077,.044,.047,-.62,.022);
    mass(.575,-.13,s*.128,.046,.018,.021,-.6,.007,true);
    // Ossicones are continuous with the skull, with slightly flared tips.
    stroke([[-.046,.124,s*.078,.063],[-.062,.226,s*.088,.036],[-.079,.297,s*.097,.032]],.027);
    mass(-.079,.302,s*.097,.049,.043,.044,0,.013);
  }
  attach(head,finish(),hideMaterial(true));
  const black=new T.MeshStandardMaterial({color:0x20120e}), hairs=strands();
  const velvet=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide});
  const eyes=[],ears=[];
  for(const s of [-1,1]) {
    const eye=new T.Group(); head.add(eye); eyes.push(eye);
    eye.position.set(.073,.024,s*.178); eye.rotation.y=s*.155;
    oval(eye,black,0,0,0,.058,.035,.022,.08);
    oval(eye,new T.MeshStandardMaterial({color:0x49230d,roughness:.23}),.004,0,s*.009,.036,.03,.021);
    oval(eye,new T.MeshStandardMaterial({color:0x0e0a09,roughness:.16}),.006,.003,s*.015,.028,.024,.017);
    oval(eye,new T.MeshBasicMaterial({color:0xfff9e7}),.017,.014,s*.03,.007,.005,.002);
    const lid=strands();
    for(const top of [-1,1]) {
      const line=[];
      for(let j=0;j<=22;j++) {
        const a=j/22*Math.PI, k=Math.sin(a),x=.059*Math.cos(a),y=.004+top*.031*k+.04*x,z=s*(.003+.012*k);
        line.push([x,y,z,.004+(top===1?.006:.002)*k]);
        if(top===1) lid.add([[x,y,z,.0028],[x-.007,y+.002,z+s*.022*k,.0019],[x-.017,y+.01+rand()*.008,z+s*.037*k,.0003]],0x21100c,4);
      }
      lid.add(line,top===1?0x2a1410:0x633317,7);
    }
    attach(eye,lid.finish(),velvet);
    oval(head,black,.576,-.13,s*.115,.044,.013,.008,-.61);
    // Mouth seam arcs around the lip. Short muzzle hairs break the silhouette.
    hairs.add([[.372,-.181,s*.078,.001],[.429,-.191,s*.089,.004],[.49,-.204,s*.105,.005],[.54,-.218,s*.112,.005],[.593,-.237,s*.098,.005],[.625,-.247,s*.068,.005],[.639,-.25,s*.038,.005],[.643,-.252,0,.005]],0x32160e,7);
    for(let i=0;i<50;i++) {
      const a=rand()*1.5, x=.55+.094*Math.sin(a),y=-.203+rand()*.034,z=s*.11*Math.cos(a);
      hairs.add([[x,y,z,.0008],[x+rand()*.029,y-rand()*.018,z+s*rand()*.026,.00005]],0xead4a0,3);
    }
    for(let i=0;i<(software?86:260);i++) {
      const r=Math.sqrt(rand()), a=rand()*TAU, dx=.043*r*Math.cos(a),dz=.039*r*Math.sin(a);
      const x=-.079+dx,y=.295+.034*Math.sqrt(1-r*r),z=.097*s+dz;
      hairs.add([[x,y,z,.0035],[x+dx*.24-.007,y+.014,z+dz*.19,.0029],[x+dx*.38-.013,y+.021+rand()*.019,z+dz*.3,.0001]],rand()>.8?0x563119:0x281611,3);
    }

    // Folded ear cup, with a buff outer rim and shaded interior.
    const ear=new T.Group(); head.add(ear); ears.push(ear);
    ear.position.set(-.13,.061,s*.106);
    const p=[],tri=[],colors=[];
    const along=V(-.63,.49,s*.6).normalize(), out=V(.72,.02,s*.69).normalize();
    const across=out.clone().cross(along).normalize().multiplyScalar(-s);
    const inside=new T.Color(0x6b3b24), rim=new T.Color(0xffedc0), back=new T.Color(0xc8924b);
    for(let i=0;i<=36;i++)for(let j=0;j<=32;j++) {
      const t=i/36, a=j/32*TAU, u=Math.cos(a),v=Math.sin(a);
      const width=.021*(1-t)+.077*Math.pow(Math.sin(t*Math.PI),.81);
      const pt=along.clone().multiplyScalar(.33*t).addScaledVector(across,width*u)
        .addScaledVector(out,width*(.61*u*u+.18*v)-.026*Math.sin(t*Math.PI));
      const tint=v>=0?inside.clone().lerp(rim,smooth(.42,.91,Math.abs(u))*.8+smooth(.75,1,t)*.2):back.clone().lerp(rim,.4*t+.3*u*u);
      tint.multiplyScalar(.74+rand()*.26);
      p.push(...pt.toArray());colors.push(...tint.toArray());
      const b=i*33+j;
      if(i&&j)tri.push(b-34,b-1,b,b-34,b,b-33);
    }
    attach(ear,geometry(p,tri,colors),velvet);
  }
  attach(head,hairs.finish(),velvet);
  return {head, animate(t) {
    const blink=1-.94*Math.pow(Math.max(0,Math.cos(t*1.56+.39*Math.sin(t*1.2))),130);
    eyes.forEach(e=>e.scale.y=blink);
    ears.forEach((ear,i)=>{
      const flick=Math.pow(Math.max(0,Math.sin(t*1.33+i*2.7)),22)*Math.sin(16*t);
      ear.rotation.z=.11*Math.sin(2*t+i)+.38*flick;
      ear.rotation.y=(i?1:-1)*(.18*Math.sin(1.4*t+i)+.31*flick);
    });
  }};
}
