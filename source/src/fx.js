import * as THREE from 'three';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const clamp01 = x => Math.min(1, Math.max(0, x));
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const hide = new THREE.Matrix4().makeScale(0, 0, 0);

export function createFx(view) {
  const { scene, camera } = view;
  const add = o => { o.frustumCulled = false; scene.add(o); return o; };

  const tint = new THREE.Color(1.3, 2.1, 2.9), arcTint = new THREE.Color(.8, .8, .85);
  // Glass shards with physics
  const SN = 1000;
  const shardM = add(new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xffffff }), SN));
  shardM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shardM.setColorAt(0, C.set(0xffffff));
  const shards = []; for (let i = 0; i < SN; i++) { shards.push({ a: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), r: new THREE.Vector3(), s: 1, l: 0, m: 1, c: new THREE.Color() }); shardM.setMatrixAt(i, hide); }
  let si = 0;
  function burst(pos, n, color, speed = 10, size = .25, dir = null) {
    for (let i = 0; i < n; i++) {
      const s = shards[si]; si = (si + 1) % SN;
      s.a = 1; s.p.copy(pos).add(V.set(rnd(-.5, .5), rnd(-.5, .7), rnd(-.5, .5)));
      s.v.set(rnd(-1, 1), rnd(-.3, 1.2), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(.3, 1.1));
      if (dir) s.v.addScaledVector(dir, speed * .8);
      s.q.setFromEuler(new THREE.Euler(rnd(6), rnd(6), rnd(6)));
      s.r.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(4, 15));
      s.s = size * rnd(.35, 1.3); s.m = s.l = rnd(1.1, 2.6); s.c.copy(color);
    }
  }

  // Sparks
  const PN = 3200, pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pSize = new Float32Array(PN);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage));
  const pts = add(new THREE.Points(pGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uH: { value: 800 } },
    vertexShader: 'attribute float size;attribute vec3 color;varying vec3 vC;uniform float uH;void main(){vC=color;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=size*uH*.48/max(-mv.z,.1);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying vec3 vC;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,.05,d);gl_FragColor=vec4(vC*a*.55,a);}',
  })));
  const parts = []; for (let i = 0; i < PN; i++) parts.push({ l: 0, m: 1, v: new THREE.Vector3(), p: new THREE.Vector3(), c: new THREE.Color(), s: .1, g: 1, gr: 0, dr: 0 });
  let pi = 0;
  function spark(pos, n, color, speed = 9, size = .1, grav = 12, life = .6) {
    for (let i = 0; i < n; i++) {
      const s = parts[pi]; pi = (pi + 1) % PN;
      s.p.copy(pos); s.v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(.2, 1));
      s.c.copy(color); s.s = size * rnd(.5, 1.5); s.g = grav; s.m = s.l = life * rnd(.5, 1.2); s.gr = 0; s.dr = 0;
    }
  }
  // a directed jet of particles that slow down and swell as they go (flames, steam)
  function jet(pos, n, dir, spread, color, speed = 16, size = .2, life = .4, grow = 3, grav = -3) {
    for (let i = 0; i < n; i++) {
      const s = parts[pi]; pi = (pi + 1) % PN;
      s.p.copy(pos); s.v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(spread * rnd(0, 1)).add(V.copy(dir).multiplyScalar(speed * rnd(.75, 1.1)));
      s.c.copy(color); s.s = size * rnd(.6, 1.3); s.g = grav; s.m = s.l = life * rnd(.6, 1.2); s.gr = grow; s.dr = 2.2;
    }
  }

  // Rain that freezes when time is held
  const RN = 700, rPos = new Float32Array(RN * 6), drops = [];
  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3).setUsage(THREE.DynamicDrawUsage));
  const rain = add(new THREE.LineSegments(rGeo, new THREE.LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: .34, blending: THREE.AdditiveBlending, depthWrite: false })));
  for (let i = 0; i < RN; i++) drops.push(new THREE.Vector3(rnd(-30, 30), rnd(0, 30), rnd(-30, 30)));

  // Snow for the frost maps: soft flakes that drift, and hang still while time is held
  const FN = 1100, fPos = new Float32Array(FN * 3), fS = new Float32Array(FN), flakes = [];
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3).setUsage(THREE.DynamicDrawUsage));
  fGeo.setAttribute('aS', new THREE.BufferAttribute(fS, 1));
  for (let i = 0; i < FN; i++) { flakes.push({ x: rnd(-34, 34), y: rnd(0, 26), z: rnd(-34, 34), ph: rnd(6.28), sp: rnd(1.6, 3.4) }); fS[i] = rnd(.05, .14); }
  const snow = add(new THREE.Points(fGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uH: { value: 800 } },
    vertexShader: 'attribute float aS;uniform float uH;varying float vF;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);float z=-mv.z;vF=smoothstep(60.,8.,z)*smoothstep(.9,3.,z);gl_PointSize=min(aS*uH*.55/max(z,.1),uH*.03);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying float vF;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,.0,d)*vF;gl_FragColor=vec4(vec3(.88,.95,1.)*(.7+.6*smoothstep(.25,0.,d)),a*.85);}',
  })));
  snow.visible = false; let snowOn = false, snowT = 0, wind = 0;
  function setSnow(on, w = 0) { snowOn = on; wind = Math.max(w, 0); snow.visible = on; rain.visible = !on && w >= 0; }

  // Air cracks: thin glowing beams that branch out
  const CN = 3000;
  const crackM = add(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), CN));
  crackM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  crackM.setColorAt(0, C.set(0xffffff));
  const cracks = []; for (let i = 0; i < CN; i++) { cracks.push({ a: 0, p: new THREE.Vector3(), q: new THREE.Quaternion(), len: 1, w: .02, l: 0, m: 1, d: 0 }); crackM.setMatrixAt(i, hide); }
  let ci = 0;
  function seg(a, b, w, life, delay) {
    const c = cracks[ci]; ci = (ci + 1) % CN;
    c.a = 1; c.p.copy(a).add(b).multiplyScalar(.5); V.copy(b).sub(a); c.len = V.length();
    c.q.setFromUnitVectors(UP, V.normalize()); c.w = w; c.m = c.l = life; c.d = delay;
  }
  function branch(a, dir, len, gen, w, life, delay) {
    const steps = 3 + (gen === 0 ? 3 : 0);
    let p = a.clone(); const d = dir.clone();
    for (let i = 0; i < steps; i++) {
      d.add(V.set(rnd(-.5, .5), rnd(-.5, .5), rnd(-.5, .5))).normalize();
      const q = p.clone().addScaledVector(d, len / steps * rnd(.7, 1.3));
      seg(p, q, w * (1 - i / steps * .6), life, delay + i * .012 * (gen + 1));
      if (gen < 2 && Math.random() < .55) branch(q, d.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1))).normalize(), len * .5, gen + 1, w * .6, life, delay + i * .012);
      p = q;
    }
  }
  /** cracks hanging in the air, spreading out from a point like broken glass */
  function airCrack(pos, n = 7, len = 4, w = .04, life = 1.1, delay = 0) {
    const cf = new THREE.Vector3(); camera.getWorldDirection(cf);
    const rt = new THREE.Vector3().crossVectors(cf, UP).normalize(), up = new THREE.Vector3().crossVectors(rt, cf);
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.283 + rnd(.5);
      const d = rt.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)).addScaledVector(cf, rnd(-.25, .25)).normalize();
      branch(pos, d, len * rnd(.6, 1.2), 0, w, life, delay);
    }
  }

  // Frozen strikes (the stored hits)
  const KN = 128;
  const strikeG = new THREE.OctahedronGeometry(1);
  const strikeM = add(new THREE.InstancedMesh(strikeG, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), KN));
  strikeM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  strikeM.setColorAt(0, C.set(0xffffff));
  for (let i = 0; i < KN; i++) strikeM.setMatrixAt(i, hide);
  function drawStrikes(list, t) {
    const n = Math.min(list.length, KN);
    for (let i = 0; i < KN; i++) {
      if (i >= n) { strikeM.setMatrixAt(i, hide); continue; }
      const s = list[i];
      const p = 1 + Math.sin(t * 16 + i) * .1;
      S.set(.045 * p, s.len * p * Math.min(1, s.age * 14), .045 * p);
      M.compose(s.world, s.quat, S); strikeM.setMatrixAt(i, M);
      strikeM.setColorAt(i, (rainbow ? C.setHSL((i * .071 + t * .4) % 1, 1, .55).multiplyScalar(2.2) : C.copy(tint).multiplyScalar(1.1)));
    }
    strikeM.instanceMatrix.needsUpdate = true;
    if (strikeM.instanceColor) strikeM.instanceColor.needsUpdate = true;
  }

  // Slash arcs: a white-hot crescent that sweeps across, leaving a torn, wispy tail
  const arcMat = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uA: { value: 1 }, uS: { value: 1 }, uSeed: { value: 0 }, uIce: { value: 0 }, uTint: { value: new THREE.Color(.25, .62, 1) } },
    vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uT,uA,uS,uSeed,uIce;uniform vec3 uTint;varying vec3 vP;
     float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
     float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
     void main(){float r=length(vP.xy),a=atan(vP.y,vP.x)-1.5708;float x=(a+1.35)/2.7;if(uS<0.)x=1.-x;
      float rn=(r-1.5)/2.9;float d=uT*1.3-x;if(d<0.)discard;
      float taper=sin(3.1416*clamp(x,0.,1.));float c=.58+.05*sin(x*7.+uSeed);float w=.02+.15*taper;
      if(uIce>.5){c+=(abs(fract(x*14.+uSeed)-.5)-.25)*.09*taper;w*=1.25;}
      float q=(rn-c)/w;float band=exp(-q*q*1.5);float core=exp(-q*q*16.);
      float grain=n(vec2(rn*17.+uSeed,x*3.-uT*2.))*.65+n(vec2(rn*43.,x*7.+uSeed))*.35;
      float tail=exp(-d*2.4);float wisp=smoothstep(.12,.72,grain+tail*.75-.2);
      vec3 col=uTint*band*wisp*.34+vec3(.85,.97,1.)*core*(.42+tail*.5);
      col+=vec3(1.)*exp(-d*d*260.)*band*.5;
      if(uIce>.5){float sp=step(.93,h(floor(vec2(rn*34.,x*70.))+uSeed));col=col*vec3(.75,.92,1.15)+vec3(.8,.95,1.)*sp*band*tail*1.4;float fe=exp(-abs(q)*2.2)*step(.55,n(vec2(rn*60.,x*24.+uSeed)));col+=vec3(.55,.8,1.)*fe*tail*.35;}
      float al=clamp((band*wisp+core)*tail*uA,0.,1.);gl_FragColor=vec4(col*tail*uA,al);}`,
  });
  const arcG = new THREE.RingGeometry(1.5, 4.4, 72, 10, Math.PI / 2 - 1.35, 2.7);
  const arcs = []; for (let i = 0; i < 12; i++) { const m = add(new THREE.Mesh(arcG, arcMat())); m.visible = false; arcs.push({ m, l: 0, t: 0, frozen: false, v: null, hit: null }); }
  let ai = 0;
  function arc(roll, side, frozen, scale = 1, hot = false, ice = false) {
    const a = arcs[ai]; ai = (ai + 1) % arcs.length;
    a.l = .24; a.t = 0; a.frozen = frozen; a.m.visible = true; a.v = null; a.hit = null;
    a.m.position.copy(camera.position);
    a.m.quaternion.copy(camera.quaternion);
    a.m.rotateZ(roll); a.m.translateY(-1.5 * scale); a.m.translateZ(.1); a.m.rotateX(-1.02); a.m.scale.setScalar(scale);
    const u = a.m.material.uniforms; u.uS.value = side; u.uA.value = 1; u.uT.value = 0; u.uSeed.value = rnd(40);
    u.uTint.value.copy(arcTint).multiplyScalar(hot ? 1.35 : 1); u.uIce.value = ice ? 1 : 0;
    return a;
  }
  const thawArcs = () => arcs.forEach(a => { a.frozen = false; a.l = Math.min(a.l, .1); });

  // Star flashes on impact
  const stars = []; const stG = new THREE.PlaneGeometry(1, 1);
  const stMat = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color() }, uA: { value: 0 } },
    vertexShader: 'varying vec2 vU;void main(){vU=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec3 uC;uniform float uA;varying vec2 vU;void main(){vec2 p=vU;float s=exp(-abs(p.y)*30.)*exp(-abs(p.x)*3.5)+exp(-abs(p.x)*30.)*exp(-abs(p.y)*3.5)*.6+exp(-dot(p,p)*26.)*.55;
     s*=smoothstep(1.,.5,length(p));gl_FragColor=vec4(uC*s*uA*.6,s*uA);}`,
  });
  for (let i = 0; i < 28; i++) { const m = add(new THREE.Mesh(stG, stMat())); m.visible = false; m.renderOrder = 5; stars.push({ m, l: 0, m0: 1, s: 1, r: 0 }); }
  let sti = 0;
  function star(pos, size, color, life = .14, rot = rnd(3.14)) {
    const s = stars[sti]; sti = (sti + 1) % stars.length;
    s.l = s.m0 = life; s.s = size; s.r = rot; s.m.visible = true; s.m.position.copy(pos); s.m.material.uniforms.uC.value.copy(color);
  }

  // Streak sparks stretched along their speed
  const LN = 900;
  const streakM = add(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), LN));
  streakM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); streakM.setColorAt(0, C.set(0xffffff));
  const lines = []; for (let i = 0; i < LN; i++) { lines.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), l: 0, m: 1, c: new THREE.Color(), w: .02 }); streakM.setMatrixAt(i, hide); }
  let lni = 0;
  function streak(pos, n, dir, spread, color, speed = 24, life = .3, w = .022) {
    for (let i = 0; i < n; i++) {
      const s = lines[lni]; lni = (lni + 1) % LN;
      s.p.copy(pos); s.v.copy(dir).add(V.set(rnd(-spread, spread), rnd(-spread, spread), rnd(-spread, spread))).normalize().multiplyScalar(speed * rnd(.3, 1.2));
      s.l = s.m = life * rnd(.5, 1.2); s.c.copy(color); s.w = w * rnd(.6, 1.3);
    }
  }

  // Tracers
  const tracers = []; const tG = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 40; i++) { const m = add(new THREE.Mesh(tG, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1.6, 2.1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))); m.visible = false; tracers.push({ m, l: 0, frozen: false }); }
  let ti = 0;
  function tracer(a, b, frozen = false, w = .024) {
    const t = tracers[ti]; ti = (ti + 1) % tracers.length;
    t.l = .13; t.frozen = frozen; t.m.visible = true; t.m.material.opacity = 1;
    t.m.position.copy(a).add(b).multiplyScalar(.5);
    V.copy(b).sub(a); t.m.scale.set(w, V.length(), w);
    t.m.quaternion.setFromUnitVectors(UP, V.normalize());
  }
  const thawTracers = () => tracers.forEach(t => { t.frozen = false; });

  let rainbow = false; function setRainbow(on) { rainbow = on; }
  function setTint(s, b) { tint.copy(s); arcTint.copy(b); tracers.forEach(t => t.m.material.color.copy(s).multiplyScalar(.75)); }

  // Floor rings
  const rings = []; const rG = new THREE.RingGeometry(.92, 1, 72);
  for (let i = 0; i < 16; i++) { const m = add(new THREE.Mesh(rG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }))); m.rotation.x = -Math.PI / 2; m.visible = false; rings.push({ m, l: 0, m0: 1, r0: 1, r1: 1 }); }
  let ni = 0;
  function ring(pos, r0, r1, life, color) {
    const r = rings[ni]; ni = (ni + 1) % rings.length;
    r.l = r.m0 = life; r.r0 = r0; r.r1 = r1; r.m.visible = true; r.m.position.set(pos.x, Math.max(pos.y, .04), pos.z);
    r.m.material.color.copy(color);
  }

  // Dynamic lights
  const lights = []; for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffffff, 0, 30, 1.7); scene.add(l); lights.push({ o: l, l: 0, m: 1, i: 0 }); }
  let li = 0;
  function flash(pos, color, intensity = 80, life = .2) { const f = lights[li]; li = (li + 1) % 3; f.o.position.copy(pos); f.o.color.copy(color); f.l = f.m = life; f.i = intensity; }

  function update(dtW, dtReal, holding, cam) {
    // shards
    let hi = -1, ch = false;
    for (let i = 0; i < SN; i++) {
      const s = shards[i]; if (!s.a) continue;
      s.l -= dtW; ch = true;
      if (s.l <= 0) { s.a = 0; shardM.setMatrixAt(i, hide); continue; }
      hi = i;
      s.v.y -= 24 * dtW; s.p.addScaledVector(s.v, dtW);
      if (s.p.y < .04) { s.p.y = .04; s.v.y *= -.34; s.v.x *= .6; s.v.z *= .6; s.r.multiplyScalar(.5); }
      Q.setFromAxisAngle(V.copy(s.r).normalize(), s.r.length() * dtW); s.q.premultiply(Q);
      const k = Math.min(1, s.l / s.m * 2.2);
      S.setScalar(s.s * k); M.compose(s.p, s.q, S); shardM.setMatrixAt(i, M);
      shardM.setColorAt(i, C.copy(s.c).multiplyScalar(.25 + k * k * .75));
    }
    // only send what changed to the GPU, and only draw up to the last live piece
    shardM.count = hi + 1; if (ch) { shardM.instanceMatrix.needsUpdate = true; if (shardM.instanceColor) shardM.instanceColor.needsUpdate = true; }
    // sparks
    hi = -1; ch = false;
    for (let i = 0; i < PN; i++) {
      const s = parts[i];
      if (s.l <= 0) { if (pSize[i] !== 0) { pSize[i] = 0; ch = true; } continue; }
      hi = i; ch = true;
      s.l -= dtW; s.v.y -= s.g * dtW; if (s.dr) s.v.multiplyScalar(Math.exp(-s.dr * dtW)); s.p.addScaledVector(s.v, dtW);
      const k = Math.max(s.l / s.m, 0);
      pPos[i * 3] = s.p.x; pPos[i * 3 + 1] = s.p.y; pPos[i * 3 + 2] = s.p.z;
      pCol[i * 3] = s.c.r * k; pCol[i * 3 + 1] = s.c.g * k; pCol[i * 3 + 2] = s.c.b * k;
      pSize[i] = s.gr ? s.s * (1 + s.gr * (1 - k)) : s.s;
    }
    pGeo.setDrawRange(0, hi + 1); if (ch) pGeo.attributes.position.needsUpdate = pGeo.attributes.color.needsUpdate = pGeo.attributes.size.needsUpdate = true;
    pts.material.uniforms.uH.value = innerHeight;
    // rain
    const stretch = Math.min(1, dtW / Math.max(dtReal, .001));
    const L = .08 + stretch * 1.25;
    for (let i = 0; i < RN; i++) {
      const d = drops[i]; d.y -= 34 * dtW; d.x += 4 * dtW;
      if (d.y < 0) { d.y = 30; d.x = cam.x + rnd(-30, 30); d.z = cam.z + rnd(-30, 30); if (Math.abs(d.x - cam.x) > 34) d.x = cam.x; }
      const j = i * 6; rPos[j] = d.x; rPos[j + 1] = d.y; rPos[j + 2] = d.z; rPos[j + 3] = d.x - .12 * L; rPos[j + 4] = d.y + L; rPos[j + 5] = d.z;
    }
    rGeo.attributes.position.needsUpdate = true;
    if (snowOn) {
      snowT += dtW;
      for (let i = 0; i < FN; i++) {
        const f = flakes[i]; f.y -= f.sp * dtW; f.x += (Math.sin(snowT * .8 + f.ph) * .7 + wind) * dtW; f.z += Math.cos(snowT * .6 + f.ph * 1.3) * .5 * dtW;
        if (f.y < 0) { f.y = 26; f.x = cam.x + rnd(-34, 34); f.z = cam.z + rnd(-34, 34); }
        if (Math.abs(f.x - cam.x) > 36) f.x = cam.x - Math.sign(f.x - cam.x) * 34; if (Math.abs(f.z - cam.z) > 36) f.z = cam.z - Math.sign(f.z - cam.z) * 34;
        fPos[i * 3] = f.x; fPos[i * 3 + 1] = f.y; fPos[i * 3 + 2] = f.z;
      }
      fGeo.attributes.position.needsUpdate = true; snow.material.uniforms.uH.value = innerHeight;
    }
    // cracks age in real time
    hi = -1; ch = false;
    for (let i = 0; i < CN; i++) {
      const c = cracks[i]; if (!c.a) continue;
      ch = true; hi = i;
      if (c.d > 0) { c.d -= dtReal; crackM.setMatrixAt(i, hide); continue; }
      c.l -= dtReal;
      if (c.l <= 0) { c.a = 0; crackM.setMatrixAt(i, hide); continue; }
      const k = c.l / c.m; S.set(c.w * Math.min(1, k * 3), c.len, c.w * Math.min(1, k * 3));
      M.compose(c.p, c.q, S); crackM.setMatrixAt(i, M);
      crackM.setColorAt(i, (rainbow ? C.setHSL(i * .013 % 1, 1, .55).multiplyScalar(1.3 + k) : C.copy(tint).multiplyScalar(.7 + .6 * k)));
    }
    crackM.count = hi + 1; if (ch) { crackM.instanceMatrix.needsUpdate = true; if (crackM.instanceColor) crackM.instanceColor.needsUpdate = true; }
    // arcs
    for (const a of arcs) if (a.m.visible) {
      const u = a.m.material.uniforms;
      a.t += dtReal / .085; u.uT.value = Math.min(a.t, 1);
      if (a.v) { a.m.position.addScaledVector(a.v, dtW); u.uT.value = 1; a.l -= dtW; u.uA.value = clamp01(a.l / .24); }
      else { if (!a.frozen && a.t > .75) a.l -= dtReal; u.uA.value = a.frozen ? .5 + Math.sin(dtReal * 0 + a.t * 3) * .12 : clamp01(a.l / .24); }
      if (a.l <= 0) a.m.visible = false;
    }
    for (const s of stars) if (s.m.visible) {
      s.l -= dtReal; const k = Math.max(s.l / s.m0, 0); s.m.quaternion.copy(camera.quaternion); s.m.rotateZ(s.r);
      const q = s.s * (1.25 - k * .25); s.m.scale.set(q, q, 1); s.m.material.uniforms.uA.value = k * k;
      if (s.l <= 0) s.m.visible = false;
    }
    hi = -1; ch = false;
    for (let i = 0; i < LN; i++) {
      const s = lines[i]; if (s.l <= 0) continue;
      ch = true;
      s.l -= dtW; if (s.l <= 0) { streakM.setMatrixAt(i, hide); continue; }
      hi = i;
      s.v.multiplyScalar(Math.exp(-dtW * 3.5)); s.v.y -= 9 * dtW; s.p.addScaledVector(s.v, dtW);
      const k = s.l / s.m, sp = s.v.length();
      S.set(s.w * k, Math.min(sp * .055 + .08, 1.9), s.w * k); Q.setFromUnitVectors(UP, V.copy(s.v).normalize());
      M.compose(s.p, Q, S); streakM.setMatrixAt(i, M); streakM.setColorAt(i, C.copy(s.c).multiplyScalar(k));
    }
    streakM.count = hi + 1; if (ch) { streakM.instanceMatrix.needsUpdate = true; if (streakM.instanceColor) streakM.instanceColor.needsUpdate = true; }
    for (const t of tracers) if (t.m.visible) {
      if (!t.frozen) t.l -= dtReal;
      t.m.material.opacity = (t.frozen ? .5 : Math.max(t.l / .13, 0)) * .42;
      if (t.l <= 0) t.m.visible = false;
    }
    for (const r of rings) if (r.m.visible) {
      r.l -= dtW > 0 ? Math.max(dtW, dtReal * .4) : dtReal;
      const k = 1 - r.l / r.m0, e = 1 - (1 - k) ** 3; const s = r.r0 + (r.r1 - r.r0) * e;
      r.m.scale.set(s, s, 1); r.m.material.opacity = Math.max(1 - k, 0);
      if (r.l <= 0) r.m.visible = false;
    }
    for (const f of lights) { if (f.l > 0) { f.l -= dtReal; f.o.intensity = f.i * Math.max(f.l / f.m, 0); } else f.o.intensity = 0; }
  }

  return { setSnow, setRainbow, setTint, star, streak, burst, spark, jet, airCrack, drawStrikes, arc, thawArcs, tracer, thawTracers, ring, flash, update };
}
