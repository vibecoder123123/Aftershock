// The 3D scene behind the sign-in page: a giant glass crystal over mirror water.
// It uses the game's own renderer (sky, reflective floor, bloom, Hold effect).
import * as THREE from 'three';
import { createView, ACTS } from './render.js';
import { createFx } from './fx.js';

const canvas = document.getElementById('bg');
let view;
try { view = createView(canvas); } catch { canvas.remove(); window.LOGIN = null; throw new Error('WebGL unavailable'); }
const { scene, camera, composer, post, floorU } = view;
const fx = createFx(view);

ACTS.push({ name: 'SIGN IN', tag: '', top: 0x01030a, mid: 0x0f2552, sun: 0x53719c, accent: 0x9fd8ff, fog: 0x030817, floor: 0x010307, sunDir: [-0.05, 0.5, -1] });
view.setAct(ACTS.length - 1);
scene.fog.density = 0.008; view.bloom.strength = .22;
scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x0a1020, 1.2));
const key = new THREE.DirectionalLight(0xdff0ff, 2.2); key.position.set(30, 30, -40); scene.add(key);

/* the crystal */
const glass = new THREE.MeshStandardMaterial({ color: 0x9cc0ee, emissive: 0x0c1e3c, metalness: 0.85, roughness: 0.08, flatShading: true, envMapIntensity: 2.8, transparent: true, opacity: 0.94 });
const edgeMat = new THREE.LineBasicMaterial({ color: new THREE.Color(1.6, 2.2, 2.8), fog: false });
const crystal = new THREE.Group();
const body = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), glass); body.scale.set(2.3, 3.6, 2.3);
const edges = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry), edgeMat); body.add(edges);
const core = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.1, 3) })); core.scale.set(.42, .7, .42);
crystal.add(body, core);
const rings = [];
for (let i = 0; i < 2; i++) {
  const r = new THREE.Mesh(new THREE.TorusGeometry(4.2 + i * 1.5, 0.025, 6, 140), new THREE.MeshBasicMaterial({ color: new THREE.Color(.9, 1.4, 2), fog: false }));
  r.rotation.x = Math.PI / 2 + (i ? .35 : -.25); crystal.add(r); rings.push(r);
}
crystal.position.set(0, 7.2, -14);
scene.add(crystal);
const glow = new THREE.PointLight(0x9fd8ff, 40, 30, 1.6); glow.position.copy(crystal.position); scene.add(glow);

/* shards orbiting the crystal, and drifting far away */
const SN = 46, shardM = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), glass, SN);
const shardData = Array.from({ length: SN }, (_, i) => ({ r: 5 + Math.random() * 6, a: Math.random() * 6.28, y: (Math.random() - .5) * 6, s: .12 + Math.random() * .35, sp: (.05 + Math.random() * .12) * (i % 2 ? 1 : -1), rot: new THREE.Vector3(Math.random(), Math.random(), Math.random()) }));
scene.add(shardM);
const FN = 40, farM = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshStandardMaterial({ color: 0x3a5684, metalness: .9, roughness: .15, flatShading: true, envMapIntensity: 1.6 }), FN);
const farData = Array.from({ length: FN }, () => { const a = Math.PI * 1.15 + Math.random() * Math.PI * .7, r = 70 + Math.random() * 110; return { x: Math.cos(a) * r, z: Math.sin(a) * r - 40, y: 10 + Math.random() * 45, s: .4 + Math.random() * 1.8, sp: .02 + Math.random() * .05 }; });
scene.add(farM);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), P = new THREE.Vector3();
let settled = false, mx = 0, my = 0, smx = 0, smy = 0, frozen = false, worldK = 1, t = 0, last = performance.now(), slow = 0, slowT = 0, running = true;
addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; });

let lookY = 6.2;
function layout() {
  // keep the crystal in the open space between the title and the card on wide screens
  const wide = innerWidth > 860;
  crystal.position.set(wide ? -1.3 : -1.5, wide ? 15 : 16.7, wide ? -15 : -18.4); crystal.scale.setScalar(wide ? 1 : .55); lookY = wide ? 6.2 : -.8;
  glow.position.copy(crystal.position);
}
addEventListener('resize', layout); layout();

function step(real) {
  const dt = real * worldK; t += dt;
  smx += (mx - smx) * Math.min(real * 2, 1); smy += (my - smy) * Math.min(real * 2, 1);
  camera.position.set(Math.sin(t * .05) * 1.2 + smx * 2.2, 1.5 + smy * -.6, 12);
  camera.fov = 60; camera.updateProjectionMatrix(); camera.lookAt(smx * 1.2, lookY - smy * .5, -14);
  crystal.rotation.y += dt * .22; body.rotation.x = Math.sin(t * .35) * .12; crystal.position.y += Math.sin(t * .8) * .004;
  core.rotation.y -= dt * .9; rings[0].rotation.z += dt * .25; rings[1].rotation.z -= dt * .18;
  glow.intensity = 34 + Math.sin(t * 1.3) * 8;
  for (let i = 0; i < SN; i++) {
    const d = shardData[i]; d.a += d.sp * dt;
    P.set(crystal.position.x + Math.cos(d.a) * d.r, crystal.position.y + d.y + Math.sin(t * .6 + i) * .4, crystal.position.z + Math.sin(d.a) * d.r);
    E.set(d.rot.x * t, d.rot.y * t, d.rot.z * t); Q.setFromEuler(E); S.set(d.s * .6, d.s * 1.3, d.s * .6);
    M.compose(P, Q, S); shardM.setMatrixAt(i, M);
  }
  shardM.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < FN; i++) {
    const d = farData[i]; E.set(t * d.sp * 3, t * d.sp * 5, 0); Q.setFromEuler(E); S.setScalar(d.s);
    P.set(d.x, d.y + Math.sin(t * d.sp * 8 + i) * 1.5, d.z); M.compose(P, Q, S); farM.setMatrixAt(i, M);
  }
  farM.instanceMatrix.needsUpdate = true;
  fx.update(dt, real, frozen, camera.position);
  view.skyU.uTime.value = t; floorU.uTime.value = t; view.sky.position.copy(camera.position);
  post.uHold.value += ((frozen ? 1 : 0) - post.uHold.value) * Math.min(real * (frozen ? 10 : 4), 1);
  post.uTime.value = t;
}

function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  const real = Math.min((now - last) / 1000, .05); last = now;
  worldK += ((frozen ? 0 : 1) - worldK) * Math.min(real * 9, 1);
  // once time has fully stopped, the last frame stays on screen, so stop drawing to keep the cracks smooth
  if (frozen && worldK < .01 && post.uHold.value > .97) { if (!settled) { step(real); composer.render(real); settled = true; } return; }
  settled = false;
  step(real);
  composer.render(real);
  // quietly lower quality on slow computers
  slowT += real; if (real > 1 / 40) slow++;
  if (slowT > 2.5) { if (slow > 60) view.lowerQuality(); slow = 0; slowT = 0; }
}
requestAnimationFrame(frame);

window.LOGIN = {
  freeze(on) { frozen = on; },
  /** draws the current frame into a 2D canvas; must run right after a render */
  snap(ctx, w, h) { composer.render(0); ctx.drawImage(canvas, 0, 0, w, h); },
  stop() { running = false; },
};
