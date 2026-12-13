'use strict';
function noiseMap() {
  const r = randomSeed(547),
    data = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < data.length; i++) data[i] = r() * 256;
  const map = new T.DataTexture(data, 256, 256);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}
const noiseGLSL = `uniform sampler2D grain;
float noise(vec2 p){vec2 f=fract(p);return texture2D(grain,(floor(p)+f*f*(3.-2.*f)+.5)/256.).r;}
float fbm(vec2 p){return .5*noise(p)+.25*noise(p*2.11)+.135*noise(p*4.23)+.07*noise(p*8.5)+.035*noise(p*17.);}`;
function panorama(scene, grain) {
  const dome = mesh(
    scene,
    new T.SphereGeometry(125, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { grain: { value: grain } },
      vertexShader: `varying vec3 dir;
 void main(){dir=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`,
      fragmentShader: `varying vec3 dir;
 ${noiseGLSL}
 void main(){
  vec3 ray=normalize(dir);float y=ray.y;float h=max(0.,y);
  vec3 sun=normalize(vec3(-1.14,.346,-.81));float d=distance(ray,sun);
  vec3 sky=mix(vec3(1.,.887,.74),vec3(.195,.511,.739),pow(smoothstep(-.021,.489,h),.43));
  vec2 cloud=ray.xz/(h+.105)*2.;
  float c=fbm(cloud+fbm(cloud*2.5)*.33)+.074*fbm(cloud*14.);
  float cover=smoothstep(.48,.8,c)*.72+smoothstep(.33,.76,fbm(cloud*.53+5.1))*.136;
  sky=mix(sky,vec3(1.,.964,.887),cover);
  sky+=vec3(1.,.696,.352)*(.54*exp(-3.2*d)+.56*exp(-8.*d)+.9*exp(-60.*d));
  vec2 b=normalize(ray.xz);
  float farRidge=.018+.125*pow(fbm(b*4.6+32.),1.56)+.012*fbm(b*54.);
  float midRidge=.003+.106*pow(fbm(b*7.3-11.),1.7)+.003*noise(b*152.);
  float lowRidge=.001+.037*fbm(b*13.)+.006*noise(b*269.)+.005*noise(b*773.);
  vec3 mist=vec3(.917,.792,.648)+vec3(.247,.133,.052)*exp(-2.17*d);
  float scree=fbm(b*63.+b*y*129.)*.72+.28*noise(b*185.+b*y*355.);
  vec3 mtn=mix(mist,vec3(.35,.482,.608),.173+3.4*h+.164*scree);
  sky=mix(sky,mtn,1.-smoothstep(farRidge-.001,farRidge+.002,y));
  sky=mix(sky,mix(mist,vec3(.32,.422,.491),.333+3.12*h+.18*scree),1.-smoothstep(midRidge-.001,midRidge+.001,y));
  sky=mix(sky,mix(mist,vec3(.391,.366,.246),.22+5.*h+.37*scree),1.-smoothstep(lowRidge-.001,lowRidge+.001,y));
  sky=mix(sky,mist,.52*(1.-smoothstep(-.03,.009,y)));
  sky=mix(sky,vec3(.91373,.77647,.59216),1.-smoothstep(-.015,.011,y));
  float g=texture2D(grain,gl_FragCoord.xy*.00390625).r;
  gl_FragColor=vec4(pow((sky+.055+.008*(g-.5))/1.055,vec3(2.4)),1.);
  #include <colorspace_fragment>
 }`,
    })
  );
  dome.castShadow = dome.receiveShadow = false;
  dome.renderOrder = -2;
}
function terrain(scene, grain, scroll) {
  const mat = new T.MeshStandardMaterial({ roughness: 1 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.grain = { value: grain };
    s.uniforms.scroll = scroll;
    s.uniforms.hooves = { value: contacts };
    s.vertexShader =
      'varying vec2 ground;\n' +
      s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n ground=position.xy;`);
    s.fragmentShader =
      `varying vec2 ground;uniform float scroll;uniform vec3 hooves[4];${noiseGLSL}\n` +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  vec2 p=ground+vec2(scroll,0.);float n=fbm(p*1.6);float detail=fbm(p*16.);
  float path=smoothstep(.54,1.54,abs(p.y)+n*.83-.33);
  vec3 dirt=mix(vec3(.555,.389,.227),vec3(.888,.704,.484),n*.53+detail*.53);
  vec3 lawn=mix(vec3(.383,.321,.121),vec3(.867,.686,.368),fbm(p*.5));
  vec3 col=mix(dirt,lawn,path);
  col*=.715+.36*detail+.218*noise(p*162.);
  float shade=exp(-dot(ground*vec2(.88,1.53),ground*vec2(.88,1.53)));
  float contact=0.;
  for(int i=0;i<4;i++){
   vec3 hoof=hooves[i];vec2 distanceToHoof=(ground-vec2(hoof.x,-hoof.z))*vec2(7.5,10.5);
   float d2=dot(distanceToHoof,distanceToHoof);
   contact+=(.65*exp(-1.27*d2)+.28*exp(-.31*d2))*exp(-13.*hoof.y);
  }
  diffuseColor.rgb=pow(col,vec3(2.2))*(1.-.33*shade)*(1.-min(.96,contact));`
      );
  };
  const m = mesh(scene, new T.PlaneGeometry(196, 196), mat);
  m.rotation.x = -PI / 2;
  m.castShadow = false;
}
function pebbles(scene) {
  const rand = randomSeed(252),
    stones = new T.InstancedMesh(new T.DodecahedronGeometry(1), solid(0xffffff), 1250),
    o = new T.Object3D();
  stones.castShadow = stones.receiveShadow = true;
  for (let i = 0; i < stones.count; i++) {
    let z = (rand() - 0.5) * 3.74,
      w = (0.008 + rand() ** 3 * 0.042) * (abs(z) < 0.44 ? 0.33 : 1);
    o.position.set((rand() - 0.5) * 25, -0.002, z);
    o.rotation.set(rand() * 0.26, rand() * 6, rand() * 0.24);
    o.scale.set(w, w * (0.17 + rand() * 0.49), w * 0.7);
    o.updateMatrix();
    stones.setMatrixAt(i, o.matrix);
    stones.setColorAt(i, new T.Color(0x5f442f).lerp(new T.Color(0xd5ae7a), rand()));
  }
  let tiles = [stones, stones.clone(), stones.clone()];
  scene.add(...tiles);
  return (x) => tiles.forEach((m, i) => (m.position.x = (i - 1) * 25 - x + Math.round(x / 25) * 25));
}
// Translucent clumps of fine dust kicked up at toe-off. Their starting
// positions come from the same contact coordinates as the ground shader.
function footfallDust(scene) {
  const rand = randomSeed(1581),
    canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d');
  for (let i = 0; i < 90; i++) {
    const x = 24 + 80 * rand(),
      y = 24 + 80 * rand(),
      r = 5 + rand() * 20,
      d = Math.hypot(64 - x, 64 - y);
    let fill = g.createRadialGradient(x, y, 0, x, y, r);
    fill.addColorStop(0, `rgba(255,255,255,${0.24 * smooth(48, 0, d)})`);
    fill.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fill;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const map = new T.CanvasTexture(canvas),
    clouds = [],
    wasGrounded = [false, false, false, false];
  for (let i = 0; i < 12; i++) {
    let mat = new T.SpriteMaterial({ map, color: 0xffdc9e, transparent: true, depthWrite: false });
    let sprite = new T.Sprite(mat);
    sprite.visible = false;
    scene.add(sprite);
    clouds.push({ sprite, birth: -1 });
  }
  let next = 0;
  return (time, distance) => {
    for (let i = 0; i < 4; i++) {
      let p = contacts[i];
      if (p.y > 0.008 && wasGrounded[i]) {
        for (let j = 0; j < 3; j++) {
          let c = clouds[next++ % clouds.length];
          c.birth = time;
          c.x = distance + p.x + rand() * 0.1;
          c.z = p.z + 0.065 * (rand() - 0.5);
          c.drift = rand() - 0.6;
          c.sprite.material.rotation = (rand() - 0.5) * 0.78;
        }
      }
      wasGrounded[i] = p.y <= 0.008;
    }
    for (const c of clouds) {
      let age = time - c.birth,
        m = c.sprite;
      m.visible = age < 1.18 && c.birth >= 0;
      if (!m.visible) continue;
      m.position.set(
        c.x - distance + age * c.drift * 0.31,
        0.012 + 0.185 * age,
        c.z + 0.15 * age * c.drift
      );
      m.scale.set(0.22 + age * 0.76, 0.16 + age * 0.54, 1);
      m.material.opacity = 0.29 * smooth(0, 0.087, age) * smooth(1.18, 0.095, age);
    }
  };
}
function grassMaterial() {
  const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.uniforms.scroll = mat.userData.scroll;
    s.vertexShader =
      'uniform float scroll;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  transformed.x+=position.y*position.y*.28*sin(scroll*2.+position.x*1.41+position.z*1.83);`
      );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>\n normal=mat3(viewMatrix)*normalize(vec3(normal.x*.27,1.,normal.z*.24));`
    );
  };
  return mat;
}
// A seamless strip of blades travels with the terrain. Split it into small
// patches so that the camera can cull most of the expensive near geometry.
function grassland(scene, scroll) {
  const rand = randomSeed(555),
    sets = [],
    mat = grassMaterial();
  mat.userData.scroll = scroll;
  for (let side of [-1, 1])
    for (let strip = 0; strip < 3; strip++)
      for (let segment = 0; segment < 4; segment++) {
        let pos = [],
          colors = [],
          idx = [];
        function vertex(x, y, z, col, f) {
          pos.push(x, y, z);
          colors.push(col.r * f, col.g * f, col.b * f);
        }
        const count = [1370, 1100, 1570][strip];
        for (let i = 0; i < count; i++) {
          let x = segment * 6 - 12 + rand() * 6,
            z = side * ([0, 4, 10][strip] + rand() * [4, 6, 18][strip]);
          let a = abs(z),
            path = smooth(0.67, 1.69, a + 0.18 * sin(x * 1.6) + rand() * 0.29);
          if (rand() > path + 0.03) continue;
          let patch =
            0.7 +
            0.21 * sin(x * 1.83 + z * 0.65) +
            0.147 * sin(z * 3.27 - x * 0.44) +
            0.08 * sin(z * 10 + x * 4);
          let h = (0.146 + rand() ** 2 * 0.425) * patch * (0.116 + 0.884 * path) * (strip ? 1.46 : 1);
          let col = new T.Color(0x92652b)
            .lerp(new T.Color(0xffdb87), rand() * 0.89)
            .lerp(new T.Color(0x928627), rand() * 0.42);
          col.multiplyScalar(0.9 + 0.116 * sin(0.8 * x + z) + 0.11 * sin(x * 1.823 - z * 0.48));
          let num = [8, 6, 4][strip];
          for (let j = 0; j < num; j++) {
            let xx = x + 0.164 * (rand() - 0.5),
              zz = z + 0.16 * (rand() - 0.5),
              l = h * (0.45 + 0.75 * rand()),
              ang = rand() * TAU,
              bend = l * (rand() - 0.38) * 0.98;
            let dx = cos(ang) * bend + l * 0.14,
              dz = sin(ang) * bend,
              w = [0.006, 0.014, 0.042][strip] * (0.35 + rand()) * max(0.25, path),
              wx = cos(ang) * w,
              wz = sin(ang) * w;
            let k = pos.length / 3;
            vertex(xx - wx, -0.016, zz - wz, col, 0.32);
            vertex(xx + wx, -0.016, zz + wz, col, 0.41);
            if (!strip) {
              vertex(xx + dx * 0.36 + wx * 0.5, l * 0.65, zz + dz * 0.36 + wz * 0.5, col, 1.03);
              vertex(xx + dx * 0.36 - wx * 0.5, l * 0.65, zz + dz * 0.36 - wz * 0.5, col, 1.03);
              vertex(xx + dx, l, zz + dz, col, 1.5);
              idx.push(k, k + 1, k + 2, k, k + 2, k + 3, k + 3, k + 2, k + 4);
              if (j === 0 && rand() < 0.32) {
                k += 5;
                let y = l * 1.53;
                vertex(xx - 0.003, 0, zz, col, 0.61);
                vertex(xx + 0.003, 0, zz, col, 0.76);
                vertex(xx + 0.035, y, zz, col, 1.25);
                vertex(xx + 0.044, y * 0.93, zz, col, 1.42);
                vertex(xx + 0.046, y * 1.13, zz, col, 1.6);
                idx.push(k, k + 1, k + 2, k + 2, k + 3, k + 4);
              }
            } else {
              vertex(xx + dx, l, zz + dz, col, 1.51);
              idx.push(k, k + 1, k + 2);
            }
          }
        }
        let geo = geometry(pos, idx);
        geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
        geo.computeBoundingSphere();
        for (let i = -1; i <= 1; i++) {
          let m = mesh(scene, geo, mat);
          m.castShadow = false;
          sets.push({ i, m });
        }
      }
  return (x) => {
    for (const { i, m } of sets) m.position.x = i * 24 - x + Math.round(x / 24) * 24;
  };
}
function savanna(scene) {
  const grain = noiseMap(),
    scroll = { value: 0 };
  scene.fog = new T.Fog(0xe9c697, 12, 65);
  panorama(scene, grain);
  terrain(scene, grain, scroll);
  const trees = forest(scene),
    grass = grassland(scene, scroll),
    stones = pebbles(scene),
    dust = footfallDust(scene);
  const sun = new T.DirectionalLight(0xffdda6, 3.24);
  sun.position.set(-7, 6, 1.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, bottom: -5, top: 5, near: 0.2, far: 22 });
  sun.shadow.normalBias = 0.009;
  sun.shadow.bias = -0.00021;
  const fill = new T.DirectionalLight(0xfff3d5, 1.29);
  fill.position.set(5, 4, -3);
  scene.add(sun, fill, new T.HemisphereLight(0xe1efff, 0xffbd87, 1.16));
  return (t, camera) => {
    let x = (t * stride) / period;
    scroll.value = x;
    trees(x, camera);
    grass(x);
    stones(x);
    dust(t, x);
  };
}
