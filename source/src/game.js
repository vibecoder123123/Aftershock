import * as THREE from 'three';
import { createView, ACTS, ARENA, MAIN_ACTS as MAIN } from './render.js';
import { createFx } from './fx.js';
import { audio } from './audio.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const $ = id => document.getElementById(id);
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const store = {
  get(k, d) { try { const v = localStorage.getItem('aftershock_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('aftershock_' + k, JSON.stringify(v)); } catch { /* storage is optional */ } },
};

const view = createView($('c'));
const { renderer, scene, camera, composer, post, floorU, shock } = view;
const fx = createFx(view);
const HARD = new THREE.Color(1.25, .22, 2.9), ICE = new THREE.Color(1.3, 2.1, 2.9), WHITE = new THREE.Color(2.4, 2.4, 2.4), CHILLC = new THREE.Color(1.15, 1.6, 2.05), SNOWC = new THREE.Color(1.5, 1.7, 1.9), CHILLO = new THREE.Color(.85, 1.25, 1.7);
const accent = new THREE.Color(), accentHot = new THREE.Color();
const hemiL = new THREE.HemisphereLight(0xbfd8ff, 0x101420, 1.1); scene.add(hemiL);
const sunL = new THREE.DirectionalLight(0xffffff, 1.6); sunL.position.set(30, 40, -60); scene.add(sunL);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();

/* ---------- data ---------- */
const DIFF = { easy: { hp: .75, dmg: .6, label: 'EASY' }, normal: { hp: 1, dmg: 1, label: 'NORMAL' }, hard: { hp: 1.25, dmg: 1.5, label: 'HARD' } };
const BASE = () => ({ blade: 30, range: 4.8, cone: .4, ammo: 6, pellets: 8, pellet: 10, maxMeter: 100, drain: 24, holdScale: .09, strikeMul: 1, echo: 0, holdUses: 3, twin: false, spread: .058, reloadT: 1.15, swing: 1, armor: 1, mend: 0, moveSpd: 1, holdCost: 15, bossDmg: 1, dashes: 1, jumpV: 10.6, glide: false, pound: 0, airBlade: 1, chain: 0, steal: 0, dashCut: false, jumps: 2, pierce: false, reloadKill: false, shock: 1, qCd: 3, maxHp: 100, dashCd: .75, meterGain: 1 });
const UPGRADES = [
  { id: 'edge', name: 'Keener Edge', tag: 'BLADE', d: 'Blade hits deal 35% more damage.', f: s => { s.blade *= 1.35; } },
  { id: 'reach', name: 'Long Cut', tag: 'BLADE', d: 'Your slash reaches further and wider.', f: s => { s.range += 1.3; s.cone -= .1; } },
  { id: 'dashcut', name: 'Passing Cut', tag: 'DASH', d: 'Dashing through enemies cuts them. In Hold, it stores a strike.', once: true, f: s => { s.dashCut = true; } },
  { id: 'pellet', name: 'Heavy Rounds', tag: 'GUN', d: 'Shots deal 35% more damage.', f: s => { s.pellet *= 1.35; } },
  { id: 'mag', name: 'Deep Magazine', tag: 'GUN', d: '3 extra shots before reloading.', f: s => { s.ammo += 3; } },
  { id: 'pierce', name: 'Through and Through', tag: 'GUN', d: 'Pellets pass through enemies.', once: true, f: s => { s.pierce = true; } },
  { id: 'reloadkill', name: 'Fresh Mag', tag: 'GUN', d: 'Blade kills reload your gun.', once: true, f: s => { s.reloadKill = true; } },
  { id: 'long', name: 'Long Hold', tag: 'HOLD', d: 'Holding time lasts 30% longer.', f: s => { s.drain *= .77; } },
  { id: 'deep', name: 'Deep Hold', tag: 'HOLD', d: 'The world moves even slower while you Hold.', max: 2, f: s => { s.holdScale *= .6; } },
  { id: 'gain', name: 'Quick Charge', tag: 'HOLD', d: 'Refill the Hold meter 40% faster.', f: s => { s.meterGain *= 1.4; } },
  { id: 'cool', name: 'Quick Recovery', tag: 'HOLD', d: 'The cooldown after 3 Holds is 25% shorter.', max: 2, f: s => { s.qCd *= .75; } },
  { boss: true, id: 'heavy', name: 'Tectonic', tag: 'AFTERSHOCK', d: 'Stored strikes deal 30% more damage.', f: s => { s.strikeMul *= 1.3; } },
  { boss: true, id: 'echo', name: 'Echo Break', tag: 'AFTERSHOCK', d: 'The glass breaks twice. A moment after your Aftershock the cracks split further and a second, smaller blast hits for 40% of the first. Taking it twice makes it 70%.', max: 2, f: s => { s.echo += s.echo ? .3 : .4; } },
  { boss: true, id: 'chain', name: 'Cascade', tag: 'AFTERSHOCK', d: 'Enemies killed by the Aftershock explode.', max: 2, f: s => { s.chain += 1; } },
  { id: 'wave', name: 'Fault Line', tag: 'AFTERSHOCK', d: 'The final shockwave is much stronger.', f: s => { s.shock *= 1.6; } },
  { boss: true, id: 'steal', name: 'Glass Blood', tag: 'BODY', d: 'Heal 7 for each enemy the Aftershock kills.', max: 2, f: s => { s.steal += 7; } },
  { boss: true, id: 'hp', name: 'Tempered Glass', tag: 'BODY', d: '30 more max health, and heal fully.', f: (s, P) => { s.maxHp += 30; P.hp = s.maxHp; } },
  { id: 'jump', name: 'Air Step', tag: 'AIR', d: 'One extra jump in the air.', max: 2, f: s => { s.jumps += 1; } },
  { id: 'spring', name: 'Spring Heels', tag: 'AIR', d: 'Jump 18% higher.', max: 2, f: s => { s.jumpV *= 1.18; } },
  { id: 'glide', name: 'Feather Fall', tag: 'AIR', d: 'Hold Jump in the air to fall slowly.', once: true, f: s => { s.glide = true; } },
  { id: 'pound', name: 'Heavy Landing', tag: 'AIR', d: 'Landing from a big fall sends out a shockwave that hurts and knocks back enemies.', max: 2, f: s => { s.pound += 1; } },
  { id: 'airblade', name: 'Sky Blade', tag: 'AIR', d: 'Blade hits deal 40% more damage while you are in the air.', max: 2, f: s => { s.airBlade += .4; } },
  { boss: true, id: 'dash2', name: 'Gale Step', tag: 'DASH', d: 'One more dash charge. Each charge refills on its own.', max: 2, f: s => { s.dashes += 1; } },
  { id: 'dashcd', name: 'Light Feet', tag: 'DASH', d: 'Dash recharges 35% faster.', f: s => { s.dashCd *= .65; } },
  { boss: true, id: 'twin', name: 'Mirror Edge', tag: 'BLADE', d: 'Every 5th slash strikes twice.', once: true, f: s => { s.twin = true; } },
  { boss: true, id: 'uses', name: 'Stolen Second', tag: 'HOLD', d: 'Stop time 4 times in a row instead of 3.', once: true, f: s => { s.holdUses = 4; } },
  { id: 'swift', name: 'Quick Swing', tag: 'BLADE', d: 'Slash 12% more often.', max: 2, f: s => { s.swing *= .88; } },
  { id: 'steady', name: 'Steady Aim', tag: 'GUN', d: 'Pellets spread 25% less, so more of them hit.', max: 2, f: s => { s.spread *= .75; } },
  { id: 'hands', name: 'Quick Hands', tag: 'GUN', d: 'Reload 25% faster.', max: 2, f: s => { s.reloadT *= .75; } },
  { id: 'shells', name: 'Extra Shot', tag: 'GUN', d: 'Each shot fires 2 more pellets.', max: 2, f: s => { s.pellets += 2; } },
  { id: 'light', name: 'Light Hold', tag: 'HOLD', d: 'Starting a Hold costs less charge.', once: true, f: s => { s.holdCost = 10; } },
  { id: 'breaker', name: 'Boss Breaker', tag: 'BLADE', d: 'Blade and gun hits deal 15% more damage to bosses.', max: 2, f: s => { s.bossDmg *= 1.15; } },
  { id: 'skin', name: 'Thick Skin', tag: 'BODY', d: 'Take 8% less damage.', max: 2, f: s => { s.armor *= .92; } },
  { id: 'mend', name: 'Second Breath', tag: 'BODY', d: 'Heal 10 more after every room.', max: 2, f: s => { s.mend += 10; } },
  { id: 'fleet', name: 'Fleet', tag: 'BODY', d: 'Move 7% faster.', max: 2, f: s => { s.moveSpd *= 1.07; } },
];
const FILLER = [
  { id: 'f1', name: 'Honed', tag: 'BLADE', d: 'Blade hits deal 6% more damage.', f: s => { s.blade *= 1.06; } },
  { id: 'f2', name: 'Hot Load', tag: 'GUN', d: 'Shots deal 6% more damage.', f: s => { s.pellet *= 1.06; } },
  { id: 'f3', name: 'Harder Landing', tag: 'AFTERSHOCK', d: 'Stored strikes deal 6% more damage.', f: s => { s.strikeMul *= 1.06; } },
];
const TYPES = {
  shard: { hp: 50, speed: 7.2, r: .8, cy: 1.5, dmg: 12, score: 100 },
  sentinel: { hp: 60, speed: 3.6, r: .9, cy: 2.5, dmg: 10, score: 150 },
  wisp: { hp: 16, speed: 12, r: .5, cy: 1.2, dmg: 14, score: 60 },
  lancer: { hp: 85, speed: 5, r: .85, cy: 1.4, dmg: 20, score: 200 },
  bulwark: { hp: 170, speed: 3.4, r: 1.25, cy: 1.7, dmg: 18, score: 300 },
  blinker: { hp: 60, speed: 4, r: .8, cy: 1.8, dmg: 10, score: 250 },
  // FROSTFALL enemies
  frag: { hp: 70, speed: 6, r: .9, cy: 1.6, dmg: 13, score: 180 },
  flake: { hp: 14, speed: 12.5, r: .45, cy: 1.1, dmg: 9, score: 40 },
  rime: { hp: 66, speed: 3.4, r: .9, cy: 2.4, dmg: 10, score: 220 },
  warden: { hp: 220, speed: 3.1, r: 1.3, cy: 1.9, dmg: 20, score: 350 },
  glider: { hp: 80, speed: 6.5, r: .9, cy: 1.2, dmg: 16, score: 220 },
  spire: { hp: 95, speed: 0, r: .95, cy: 2.3, dmg: 11, score: 260 },
  drifter: { hp: 75, speed: 5.5, r: 1.2, cy: 6.2, dmg: 10, score: 240 },
};
const MAIN_TYPES = ['shard', 'sentinel', 'wisp', 'lancer', 'bulwark', 'blinker'];
const M0 = ['fan', 'laser', 'slam', 'hardfan', 'ring', 'rain', 'laser', 'summon'], M1 = ['sweep', 'laser', 'hardfan', 'slam', 'rain', 'ring', 'laser', 'summon'], M2 = ['laser', 'sweep', 'rain', 'ring', 'slam', 'laser', 'hardfan', 'summon', 'ring', 'sweep'];
const BOSSES = [
  ['THE PENDULUM', 0, M0], ['RED HOUR', 1, M1], ['THE HOLLOW BELL', 2, M0], ['THE MERIDIAN', 0, M1], ['ASH CROWN', 1, M2],
  ['NOON BLADE', 2, M1], ['THE DROWNED KING', 0, M2], ['STATIC SAINT', 1, M2], ['THE MERCURY EYE', 2, M2], ['THE LAST SECOND', 2, M2],
].map(([name, type, base], i) => {
  const sig = [['swing'], ['storm'], ['toll'], ['lines'], ['sectors'], ['cross'], ['tide'], ['blink'], ['stolen'], ['rewind', 'count']][i], moves = [...base];
  moves.splice(2, 0, sig[0]); moves.splice(moves.length - 1, 0, sig[sig.length - 1]);
  return [name, type, moves, i];
}).map(([name, type, moves, i]) => ({ name, type, moves, hp: 6000 * 1.27 ** i, r: [3.2, 3.4, 3.6][type] }));
// FROSTFALL bosses: each one has its own body and its own signature attacks
const EV_BOSSES = [
  { name: 'THE RIME HERALD', type: 0, ev: 0, hp: 5000, moves: ['fan', 'icefall', 'ring', 'bloom', 'hardfan', 'icefall', 'summon', 'bloom'] },
  { name: 'HAILSTORM', type: 1, ev: 1, hp: 8600, moves: ['hail', 'fan', 'whiteout', 'sweep', 'hail', 'rain', 'summon', 'whiteout'] },
  { name: 'THE FROZEN CHOIR', type: 2, ev: 2, hp: 11800, moves: ['requiem', 'harmony', 'laser', 'requiem', 'ring', 'harmony', 'summon', 'bloom'] },
  { name: 'AVALANCHE', type: 1, ev: 3, hp: 13000, moves: ['roll', 'glacier', 'slam', 'hardfan', 'roll', 'hail', 'summon', 'glacier'] },
  { name: 'THE THAW', type: 2, ev: 4, hp: 24500, moves: ['melt', 'zero', 'requiem', 'roll', 'bloom', 'melt', 'harmony', 'laser', 'zero', 'icefall', 'glacier', 'hail', 'summon'] },
];
BOSSES.push(...EV_BOSSES.map(b => ({ ...b, r: [3.2, 3.4, 3.6][b.type] })));
const EV_HINT = [
  'Frost bosses have an aura: stay outside the ring on the floor or it chills and hurts you. ' +
  'Rings on the ground mean icicles are about to fall there. The Glacial Bloom can be jumped, or dashed through the gap.',
  'Hail chills you and slows you down. Slash it back. In the Whiteout, look for the glow.',
  'Harmony closes a triangle on you: jump or dash over an edge before it shuts.',
  'Avalanche rolls straight at you. Dash through it. Glacier Walls have a gap: find it.',
  'Meltwater floods the floor on the third tick. Be in the air when it hits.',
];
const CHAPTERS = 50, EV_CH = 25;
const chapter = () => (G.event === 2 ? (G.act - FF2) * 5 : G.event ? (G.act - MAIN) * 5 : G.act * 5) + Math.min(G.room, 4) + 1;
function genEvRoom(c) {
  const at = { frag: 1, flake: 1, glider: 1, rime: 2, spire: 4, drifter: 6, warden: 8 }, ok = t => c >= at[t];
  const open = Object.keys(at).filter(ok);
  const themes = [['frag', 'frag', 'flake'], ['glider', 'frag', 'rime'], ['spire', 'frag', 'flake'], ['warden', 'rime', 'glider'], ['drifter', 'frag', 'glider'], ['spire', 'drifter', 'warden', 'rime'], open]
    .map(th => th.filter(ok)).filter(th => th.length);
  const size = Math.min(7 + c * .45, 18), n = c > 14 ? 4 : 3, out = [];
  for (let p = 0; p < n; p++) {
    const th = themes[Math.floor(rnd(themes.length))], o = {};
    let left = size * (.8 + p * .13);
    while (left > 0) { const t = th[Math.floor(rnd(th.length))], w = { flake: .45, frag: 1.3, glider: 1.5, spire: 1.6, rime: 1.7, drifter: 1.7, warden: 2.5 }[t]; o[t] = (o[t] || 0) + 1; left -= w; }
    out.push(o);
  }
  return out;
}
function genRoom(c) {
  const open = ['shard', 'wisp', 'sentinel', 'lancer', 'bulwark']; if (c >= 8) open.push('blinker');
  const themes = [
    ['shard', 'lancer', 'wisp'], ['sentinel', 'bulwark', 'shard'], ['wisp', 'wisp', 'lancer'],
    ['bulwark', 'sentinel', 'lancer'], c >= 8 ? ['blinker', 'lancer', 'shard'] : ['shard', 'sentinel', 'wisp'], open,
  ];
  const size = Math.min(6 + c * .2, 17), n = c > 30 ? 4 : 3, out = [];
  for (let p = 0; p < n; p++) {
    const th = themes[Math.floor(rnd(themes.length))], o = {};
    let left = size * (.8 + p * .13);
    while (left > 0) { const t = th[Math.floor(rnd(th.length))], w = { wisp: .5, shard: 1, sentinel: 1.4, lancer: 1.6, blinker: 1.6, bulwark: 2.2 }[t]; o[t] = (o[t] || 0) + 1; left -= w; }
    out.push(o);
  }
  return out;
}
const ROOMS = [
  [
    [{ shard: 3 }, { shard: 4, wisp: 3 }],
    [{ shard: 4, sentinel: 1 }, { sentinel: 2, wisp: 5 }, { shard: 5, sentinel: 2 }],
    [{ lancer: 2, shard: 3 }, { bulwark: 1, shard: 4 }, { lancer: 2, sentinel: 2, wisp: 4 }],
  ],
  [
    [{ shard: 6, lancer: 2 }, { bulwark: 2, sentinel: 2 }, { wisp: 10, lancer: 2 }],
    [{ blinker: 3, shard: 4 }, { bulwark: 2, blinker: 2, sentinel: 2 }, { lancer: 4, wisp: 6 }],
    [{ sentinel: 4, shard: 6 }, { blinker: 4, bulwark: 2 }, { lancer: 4, sentinel: 3, wisp: 6 }],
  ],
  [
    [{ bulwark: 3, shard: 7 }, { blinker: 5, sentinel: 3 }, { lancer: 5, wisp: 10 }],
    [{ sentinel: 6, bulwark: 2 }, { blinker: 5, lancer: 4 }, { shard: 10, bulwark: 3, sentinel: 2 }],
    [{ lancer: 6, blinker: 4 }, { bulwark: 4, sentinel: 5 }, { shard: 8, lancer: 4, blinker: 4, wisp: 8 }],
  ],
];
const EV_TIPS = {
  frag: 'Frost Shards split into three flakes when they break. Catch the flakes in a Hold.',
  rime: 'Rime Casters throw frost orbs. A hit chills you and slows you down. Slash the orbs back.',
  warden: 'Wardens rise up, then slam out a frost wave. Jump the wave.',
  glider: 'Gliders skate past you and leave ice behind. Standing on the ice chills you.',
  spire: 'Spires burrow under the floor and pop up to fire icicles. Hit them while they are up.',
  drifter: 'Drifters float overhead and drop hail. Shoot them, or jump to slash them.',
};
const HINTS = {
  '0-0-0': '{slash} slash &nbsp;·&nbsp; {shoot} shoot &nbsp;·&nbsp; {dash} dash &nbsp;·&nbsp; {jump} jump',
  '0-0-1': 'HOLD {hold} to stop time. Your hits land later. Slash everything, then LET GO. You get 3 in a row, then a cooldown.',
  '0-1-0': 'Slash orange orbs to knock them back. More stored hits means a bigger Aftershock.',
  '0-2-1': 'Bulwarks block from the front. Stored strikes ignore shields.',
  '1-0-0': 'Blinkers teleport. Hold time and catch them mid-jump.',
};

/* ---------- state ---------- */
const G = { mode: 'menu', act: 0, room: 0, pulse: 0, pulses: [], score: 0, kills: 0, time: 0, bestChain: 0, bestHit: 0, diff: 'normal', endless: 0, clearT: 0, taken: {}, t: 0, boss: null, sens: store.get('sens', 1), fade: 0, fadeTo: 0, fadeCb: null };
const P = { dashN: 1, dashGap: 0, peak: 0, uses: 0, useT: 0, qCd: 0, slowT: 0, step: 0, lastSlash: -9, roll: 0, pos: new THREE.Vector3(0, 0, 12), vel: new THREE.Vector3(), yaw: 0, pitch: 0, hp: 100, meter: 100, ammo: 6, jumps: 0, grounded: true, dashT: 0, dashCd: 0, dashDir: new THREE.Vector3(), slashCd: 0, shotCd: 0, reload: 0, inv: 0, side: 1, swing: 0, recoil: 0, bob: 0, S: BASE(), cutSet: new Set() };
const enemies = [];
let strikes = [], holding = false, holdLock = false, snap = null, worldScale = 1, hitstop = 0, killSlow = 0, afterSnap = 0, trauma = 0, hurtFlash = 0, fovKick = 0, style = 0, combo = 0, comboT = 0, shockI = 0, invertT = 0, rippleT = 9, rippleAmt = 0, shatterV = 0, crackV = 0, crackTarget = 0, snapCenter = new THREE.Vector2(.5, .5), fpsT = 0, fpsN = 0, fpsSlow = 0;
const keys = {};
// Webslinger: a fun extra just for Lucas's account (and the owner, to try it out)
// only Lucas's account and the owner's get it, and they can switch it on or off in Controls
const WEB_OK = !!(window.AS_PLAYER && (/^lucas$/i.test(String(window.AS_PLAYER.name || '').trim()) || window.AS_PLAYER.owner)) || location.search.includes('web');
const WEB = WEB_OK && store.get('webOn', true);
// the Windburst Mace is exclusive to these accounts
const WB_OK = !!(window.AS_PLAYER && (/^(lucas|bigning)$/i.test(String(window.AS_PLAYER.name || '').trim()) || window.AS_PLAYER.owner)) || location.search.includes('web');
const DEFAULT_BINDS = { forward: ['KeyW', ''], back: ['KeyS', ''], left: ['KeyA', ''], right: ['KeyD', ''], jump: ['Space', ''], dash: ['ShiftLeft', 'ShiftRight'], slash: ['Mouse0', ''], shoot: ['Mouse2', WEB ? '' : 'KeyF'], hold: ['KeyQ', 'KeyE'], reload: ['KeyR', ''], ...(WEB ? { swing: ['KeyV', ''], web: ['KeyF', ''] } : {}) };
const BIND_NAMES = { forward: 'Forward', back: 'Back', left: 'Left', right: 'Right', jump: 'Jump', dash: 'Dash', slash: 'Slash', shoot: 'Shoot', hold: 'Hold time', reload: 'Reload', ...(WEB ? { swing: 'Web swing', web: 'Shoot web' } : {}) };
const binds = { ...JSON.parse(JSON.stringify(DEFAULT_BINDS)), ...store.get('binds', {}) };
if (WEB) for (const k of ['swing', 'web']) for (const c of binds[k]) if (c) for (const o in binds) if (o !== k && o !== 'swing' && o !== 'web') binds[o] = binds[o].map(x => (x === c ? '' : x));
const act = n => binds[n].some(c => c && keys[c]);
const keyName = c => ({ Mouse0: 'LEFT CLICK', Mouse1: 'MIDDLE CLICK', Mouse2: 'RIGHT CLICK', Mouse3: 'MOUSE 4', Mouse4: 'MOUSE 5', Space: 'SPACE', ShiftLeft: 'L SHIFT', ShiftRight: 'R SHIFT', ControlLeft: 'L CTRL', ControlRight: 'R CTRL', AltLeft: 'L OPTION', AltRight: 'R OPTION', MetaLeft: 'L CMD', MetaRight: 'R CMD', ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Tab: 'TAB', CapsLock: 'CAPS', Enter: 'ENTER' }[c] || c.replace(/^Key|^Digit/, '').toUpperCase());
const kl = n => n === 'move' ? ['forward', 'left', 'back', 'right'].map(a => keyName(binds[a][0] || '?')).join('') : binds[n].filter(Boolean).map(keyName).join(' / ') || 'NOT SET';
const kf = n => keyName(binds[n].find(Boolean) || '?');

/* ---------- materials and arena ---------- */
const glassMat = new THREE.MeshStandardMaterial({ color: 0x4a5668, metalness: .82, roughness: .2, flatShading: true, envMapIntensity: 1.7 });
const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0b0e14, metalness: 1, roughness: .17, flatShading: true, envMapIntensity: 1.25 });
const iceMat = new THREE.MeshStandardMaterial({ color: 0x9ccbec, metalness: .25, roughness: .06, flatShading: true, envMapIntensity: 2.3, transparent: true, opacity: .7, emissive: 0x0a2034 });
const peakMat = new THREE.MeshStandardMaterial({ color: 0x3a5068, metalness: .55, roughness: .32, flatShading: true, envMapIntensity: 1.4 });
const KEEP = new Set([pillarMat, iceMat, peakMat, glassMat]);
let arena = new THREE.Group(), pillars = [], floaters = null;
scene.add(arena);
function buildArena(a) {
  scene.remove(arena);
  arena.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && !KEEP.has(o.material)) o.material.dispose?.(); });
  arena = new THREE.Group(); scene.add(arena); pillars = []; G.arenaA = a; G.lim = ARENA; G.limT = 0; G.route = a >= MAIN + 6 && a < MAIN + 9 ? FF2_ROUTES[a - MAIN - 6] : null;
  view.sky.visible = a !== MAIN + 7; view.floor.visible = !(a >= MAIN + 6 && a < MAIN + 9); G.terrain = null; G.ceil = null;
  const f2 = a >= MAIN + 6 && a < MAIN + 9, frost = (a >= MAIN && a < MAIN + 5) || f2;
  accent.setHex(ACTS[a].accent); accentHot.copy(accent).multiplyScalar(1.7); orbC.copy(accentHot); fxC.copy(accentHot); edgeMat.color.copy(accent).multiplyScalar(1.5);
  glassMat.color.setHex(frost ? 0x86a8cc : 0x4a5668); if (frost) edgeMat.color.setRGB(.95, 1.25, 1.6);
  hemiL.intensity = a === MAIN + 7 ? .5 : 1.1; sunL.intensity = a === MAIN + 7 ? .25 : 1.6;
  fx.setSnow(frost && a !== MAIN + 7, a === MAIN + 7 ? -1 : (a === MAIN + 1 ? 2.4 : a === MAIN + 3 ? 1.2 : a === MAIN + 8 ? 1.6 : .3));
  const sunC = new THREE.Color(ACTS[a].sun), sunL2 = sunC.r * .3 + sunC.g * .59 + sunC.b * .11;
  const glow = new THREE.MeshBasicMaterial({ color: sunC.clone().multiplyScalar(lerp(1.7, .95, clamp((sunL2 - .35) / .5, 0, 1))) });
  const pillar = (x, z, r, h) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * rnd(.6, .85), r, h, 6, 1), pillarMat);
    m.position.set(x, h / 2, z); m.rotation.y = rnd(6); arena.add(m);
    const st = new THREE.Mesh(new THREE.BoxGeometry(.05, h * .82, .05), glow);
    const an = rnd(6.28); st.position.set(x + Math.cos(an) * r * .72, h * .44, z + Math.sin(an) * r * .72); arena.add(st);
    pillars.push({ x, z, r: r + .15 });
  };
  if (f2) ff2Layout(a - MAIN - 6, glow);
  else if (frost) frostLayout(a - MAIN, glow);
  else if (a % 3 === 0) { for (let i = 0; i < 8; i++) { const t = i / 8 * 6.283 + .2; pillar(Math.cos(t) * 20, Math.sin(t) * 20, 1.8, rnd(12, 20)); } pillar(7, 0, 1.4, 7); pillar(-6, -5, 1.3, 9); }
  else if (a % 3 === 1) { for (let i = 0; i < 5; i++) { const t = i / 5 * 6.283; pillar(Math.cos(t) * 12, Math.sin(t) * 12, 2.2, rnd(8, 15)); } for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283 + .5; pillar(Math.cos(t) * 26, Math.sin(t) * 26, 1.5, rnd(16, 26)); } }
  else { for (let i = 0; i < 4; i++) { const t = i / 4 * 6.283 + .78; pillar(Math.cos(t) * 17, Math.sin(t) * 17, 2.4, rnd(18, 30)); } }
  // distant monoliths
  const mg = frost ? new THREE.ConeGeometry(.62, 1, 5) : new THREE.BoxGeometry(1, 1, 1), N = 70;
  const mon = new THREE.InstancedMesh(mg, frost ? peakMat : pillarMat, f2 ? 0 : N), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  for (let i = 0; i < (f2 ? 0 : N); i++) {
    const t = rnd(6.283), r = rnd(ARENA + 12, 170), h = rnd(25, 120);
    E.set(rnd(-.1, .1), rnd(6), rnd(-.1, .1)); Q.setFromEuler(E);
    M.compose(new THREE.Vector3(Math.cos(t) * r, h / 2 - 2, Math.sin(t) * r), Q, new THREE.Vector3(rnd(4, 13), h, rnd(4, 13)));
    if (routeNear(Math.cos(t) * r, Math.sin(t) * r, 16) || (a === MAIN + 7 && G.route)) M.makeScale(0, 0, 0);
    mon.setMatrixAt(i, M);
  }
  mon.frustumCulled = false; arena.add(mon);
  // floating fragments
  const FN = f2 ? 0 : 180; floaters = new THREE.InstancedMesh(frost ? new THREE.OctahedronGeometry(1) : new THREE.TetrahedronGeometry(1), frost ? iceMat : pillarMat, FN);
  floaters.userData.d = [];
  for (let i = 0; i < FN; i++) {
    const t = rnd(6.283), r = rnd(14, 110), d = { t, r, y: rnd(9, 54), s: rnd(.4, 3.4), sp: rnd(.01, .05), ax: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize() };
    floaters.userData.d.push(d);
  }
  floaters.frustumCulled = false; arena.add(floaters);
  // boundary
  const ring = new THREE.Mesh(new THREE.RingGeometry(ARENA - .07, ARENA + .07, 128), new THREE.MeshBasicMaterial({ color: new THREE.Color(ACTS[a].sun).multiplyScalar(1.3), side: THREE.DoubleSide, fog: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .03; arena.add(ring);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(ARENA, ARENA, 7, 96, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(ACTS[a].sun) } },
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 c;varying vec2 v;void main(){float a=pow(1.-v.y,3.)*.3;gl_FragColor=vec4(c*a,a);}',
  }));
  wall.position.y = 3.5; arena.add(wall); arena.userData.bound = [ring, wall];
  if (!frost && a % 3 === 2) for (let i = 0; i < 3; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(30 + i * 13, .16 + i * .05, 6, 120), new THREE.MeshBasicMaterial({ color: new THREE.Color(ACTS[a].sun).multiplyScalar(1.3) }));
    t.position.y = 26 + i * 9; t.rotation.x = Math.PI / 2 + (i - 1) * .13; t.userData.spin = (i % 2 ? -1 : 1) * .08; arena.add(t);
  }
  buildWalk(a);
  view.setAct(a);
}
/* frost maps: clusters of ice crystal instead of dark pillars */
function crystal(x, z, r, h, glow, lean = 0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rnd(6.28); arena.add(g);
  const main = new THREE.Mesh(new THREE.CylinderGeometry(r * .55, r * .8, h, 6), iceMat); main.position.y = h / 2; main.rotation.z = lean;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(r * .55, r * 1.6, 6), iceMat); tip.position.y = h / 2 + r * .8; main.add(tip);
  const core = new THREE.Mesh(new THREE.BoxGeometry(.06, h * .8, .06), glow); core.position.y = 0; main.add(core);
  g.add(main);
  const n = 2 + Math.floor(rnd(3));
  for (let i = 0; i < n; i++) {
    const t = i / n * 6.28 + rnd(.6), hh = h * rnd(.25, .55), rr = r * rnd(.3, .5), s = new THREE.Mesh(new THREE.CylinderGeometry(rr * .5, rr * .8, hh, 6), iceMat);
    s.position.set(Math.cos(t) * r * .75, hh * .4, Math.sin(t) * r * .75); s.rotation.set(Math.sin(t) * .5, 0, -Math.cos(t) * .5);
    const st = new THREE.Mesh(new THREE.ConeGeometry(rr * .5, rr * 1.4, 6), iceMat); st.position.y = hh / 2 + rr * .7; s.add(st); g.add(s);
  }
  pillars.push({ x, z, r: r * .85 + .15 });
}
function frostLayout(k, glow) {
  if (k === 0) { for (let i = 0; i < 7; i++) { const t = i / 7 * 6.283 + .3; crystal(Math.cos(t) * 19, Math.sin(t) * 19, rnd(1.6, 2.2), rnd(9, 17), glow, rnd(-.12, .12)); } crystal(8, 3, 1.2, 6, glow); crystal(-7, -6, 1.3, 7, glow); }
  else if (k === 1) { for (let i = 0; i < 5; i++) { const t = i / 5 * 6.283 + .6; crystal(Math.cos(t) * 13, Math.sin(t) * 13, 2, rnd(10, 16), glow); } for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283; crystal(Math.cos(t) * 27, Math.sin(t) * 27, 1.6, rnd(18, 28), glow); } }
  else if (k === 2) { for (let j = 0; j < 3; j++) { const t0 = j / 3 * 6.283 + .4; for (let i = 0; i < 4; i++) { const t = t0 + (i - 1.5) * .09; crystal(Math.cos(t) * (20 + i % 2), Math.sin(t) * (20 + i % 2), .95, 10 + i * 5, glow); } } }
  else if (k === 3) {
    for (let i = 0; i < 4; i++) { const t = i / 4 * 6.283 + .4, x = Math.cos(t) * 16, z = Math.sin(t) * 16, b = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 0), iceMat); b.position.set(x, 1.3, z); b.scale.set(1, .7, 1); b.rotation.set(rnd(3), rnd(3), 0); arena.add(b); pillars.push({ x, z, r: 2.7 }); }
    for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283 + .9; crystal(Math.cos(t) * 26, Math.sin(t) * 26, 2.2, rnd(14, 24), glow); }
  } else { for (let i = 0; i < 4; i++) { const t = i / 4 * 6.283 + .78; crystal(Math.cos(t) * 17, Math.sin(t) * 17, 2.4, rnd(20, 30), glow, rnd(-.08, .08)); } }
}

/* ---------- viewmodel ---------- */
const vm = new THREE.Group(); camera.add(vm);
const bladeRoot = new THREE.Group(); vm.add(bladeRoot); bladeRoot.position.set(.42, -.36, -.72);
const bladeGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2, 2.1) });
const bladeC = new THREE.Color(2, 2, 2.1);
const katanaG = new THREE.Group(), frostG = new THREE.Group(); bladeRoot.add(katanaG, frostG);
const vIce = new THREE.MeshStandardMaterial({ color: 0xa8dcff, metalness: .15, roughness: .04, transparent: true, opacity: .62, emissive: 0x123a66, emissiveIntensity: .9, flatShading: true, envMapIntensity: 2.6, depthWrite: false });
const vSteel = new THREE.MeshStandardMaterial({ color: 0x1c2733, metalness: 1, roughness: .22, flatShading: true });
{
  const steel = new THREE.MeshStandardMaterial({ color: 0x1a2028, metalness: 1, roughness: .2 });
  const shape = new THREE.Shape(); shape.moveTo(-.022, 0); shape.lineTo(.022, 0); shape.quadraticCurveTo(.03, .7, -.05, 1.42); shape.quadraticCurveTo(-.03, .7, -.022, 0);
  const b = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: .006, bevelEnabled: false }), steel);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(.008, 1.34, .01), bladeGlow); edge.position.set(.011, .66, .003); edge.rotation.z = .03;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(.13, .018, .06), bladeGlow);
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(.02, .022, .28, 8), steel); hilt.position.y = -.14;
  katanaG.add(b, edge, guard, hilt);
}
const gunRoot = new THREE.Group(); vm.add(gunRoot); gunRoot.position.set(-.34, -.3, -.56);
const scatterG = new THREE.Group(), glacierG = new THREE.Group(); gunRoot.add(scatterG, glacierG);
{
  const m = new THREE.MeshStandardMaterial({ color: 0x151a22, metalness: 1, roughness: .25, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(.075, .1, .4), m);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.06, .17, .08), m); grip.position.set(0, -.11, .13); grip.rotation.x = -.3;
  const line = new THREE.Mesh(new THREE.BoxGeometry(.012, .012, .34), bladeGlow); line.position.set(0, .057, -.02);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .03, 6), bladeGlow); tip.rotation.x = Math.PI / 2; tip.position.z = -.21;
  scatterG.add(body, grip, line, tip);
}
/* ---------- event skins: Frostbite and Glacier ---------- */
const vmT = { value: 0 }, iceGlow = { value: new THREE.Color(1, 1, 1) };
// living ice: dark blue depths, bright edges where the facets catch light, a shimmer that runs up the blade
const iceShader = (alpha = .6) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: vmT, uC: iceGlow, uA: { value: alpha } },
  vertexShader: 'varying vec3 vN,vV,vP;void main(){vP=position;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
  fragmentShader: `uniform float uT,uA;uniform vec3 uC;varying vec3 vN,vV,vP;
   float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
   void main(){vec3 n=normalize(vN);float f=pow(1.-abs(dot(n,vV)),1.5);float fa=h(floor(n*7.+.5));
    vec3 c=mix(vec3(.03,.12,.3),vec3(.22,.55,.95),.2+.6*fa)+vec3(.8,.95,1.)*f*.75;
    float sw=exp(-pow((vP.y-mod(uT*.9,2.4)+.4)*6.,2.));c+=vec3(.75,.93,1.)*sw*.45;
    c+=step(.992,h(floor(vP*110.)+floor(uT*5.)))*1.1;c+=uC*.05;
    gl_FragColor=vec4(c,clamp(uA+f*.5+sw*.2,0.,1.));}`,
});
const flat = g => { const q = g.index ? g.toNonIndexed() : g; q.computeVertexNormals(); return q; };
// a long blade with a diamond cross-section and a jagged crystal spine
function crystalBlade(len, w, t) {
  const st = 18, P2 = [];
  for (let i = 0; i <= st; i++) {
    const k = i / st, y = k * len, taper = k < .82 ? 1 - k * .25 : (1 - (k - .82) / .18) * .8, jag = i % 2 && k < .85 ? .028 * (1 - k * .6) : 0, th = t * (1 - k * .5);
    P2.push(i === st ? [[-.01, y, 0], [-.01, y, 0], [-.01, y, 0], [-.01, y, 0]] : [[w * taper, y, 0], [w * .1, y, th], [-(w * .78 * taper + jag), y + jag * .8, 0], [w * .1, y, -th]]);
  }
  const pos = [], quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < st; i++) for (let s = 0; s < 4; s++) quad(P2[i][s], P2[i][(s + 1) % 4], P2[i + 1][(s + 1) % 4], P2[i + 1][s]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
// a short hooked blade: a diamond cross-section swept along a curve, with a jagged crystal spine
function curvedBlade(len, w, t, bend) {
  const st = 20, P2 = [];
  for (let i = 0; i <= st; i++) {
    const k = i / st, cx = -bend * k * k * (1 + k * .6), cy = len * k, tx = -bend * k * (2 + k * 1.8), ty = len, tl = Math.hypot(tx, ty), nx = ty / tl, ny = -tx / tl;
    const taper = k < .55 ? 1 + k * .5 : (1.275 - (k - .55) * 2.6), wk = Math.max(w * taper, 0), jag = i % 2 && k > .1 && k < .9 ? .03 * (1 - k * .4) : 0, th = t * (1 - k * .55);
    const at = (o, z) => [cx + nx * o, cy + ny * o, z];
    P2.push(i === st ? [at(0, 0), at(0, 0), at(0, 0), at(0, 0)] : [at(wk, 0), at(wk * .12, th), at(-(wk * .7 + jag), 0), at(wk * .12, -th)]);
  }
  const pos = [], quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < st; i++) for (let s2 = 0; s2 < 4; s2++) quad(P2[i][s2], P2[i][(s2 + 1) % 4], P2[i + 1][(s2 + 1) % 4], P2[i + 1][s2]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  g.userData.tip = [-bend * 1.6, len]; return g;
}
const frostMotes = new THREE.Group(), glacierCore = new THREE.Group(), glacierCoils = [], chainLinks = [];
{ // FROSTBITE: built from the reference: a wide barbed ice blade, frosted silver edges, an engraved ridge, clawed guard, wrapped grip, knobbly ice pommel
  // frosted ice: deep blue down the middle, paler toward the edges, with white frost veins through it (kept under the glow threshold so it reads as ice, not light)
  const frostBlade = (alpha = .88) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: vmT, uC: iceGlow, uA: { value: alpha } },
    vertexShader: 'varying vec3 vN,vV,vP;void main(){vP=position;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
    fragmentShader: `uniform float uT,uA;uniform vec3 uC;varying vec3 vN,vV,vP;
     float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
     float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
     float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p*=2.1;a*=.5;}return s;}
     void main(){vec3 nn=normalize(vN);float f=pow(1.-abs(dot(nn,vV)),2.);vec2 q=vP.xy*vec2(24.,8.);
      float fr=fb(q);float vein=smoothstep(.56,.74,fb(q*1.6+3.1));float cx=abs(vP.x);
      vec3 c=mix(vec3(.01,.24,.6),vec3(.2,.66,1.),clamp(smoothstep(.0,.075,cx)*.85+fr*.35,0.,1.));
      c=mix(c,vec3(.84,.95,1.),vein*.42+smoothstep(.08,.14,cx)*.25);c+=vec3(.7,.88,1.)*f*.3;
      c+=step(.994,h(floor(vP.xy*170.)+floor(uT*4.)))*.7;c+=uC*.035;
      gl_FragColor=vec4(c,clamp(uA+f*.12,0.,1.));}`,
  });
  const R = [[.045, 0], [.05, .08], [.056, .2], [.092, .165], [.058, .3], [.062, .45], [.1, .405], [.064, .55], [.066, .72], [.1, .675], [.066, .82], [.062, .98], [.054, 1.15], [.04, 1.3], [.022, 1.45], [0, 1.63]];
  const L = [[-.022, 1.45], [-.04, 1.3], [-.054, 1.15], [-.092, 1.08], [-.06, 1.0], [-.064, .86], [-.1, .78], [-.064, .74], [-.062, .6], [-.096, .52], [-.06, .47], [-.056, .3], [-.086, .24], [-.054, .18], [-.05, .08], [-.045, 0]];
  const outline = [...R, ...L], sh = new THREE.Shape(); outline.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
  const bgeo = new THREE.ExtrudeGeometry(sh, { depth: .003, bevelEnabled: true, bevelThickness: .0055, bevelSize: .009, bevelSegments: 1, curveSegments: 1 }); bgeo.translate(0, 0, -.0015);
  const blade = new THREE.Mesh(flat(bgeo), frostBlade(.86)); frostG.userData.tip = [0, 1.63];
  const silver = new THREE.MeshStandardMaterial({ color: 0xe4ecf4, metalness: .85, roughness: .22, envMapIntensity: 2, emissive: 0x1c2630 });
  const etch = new THREE.MeshBasicMaterial({ color: new THREE.Color(.82, .9, 1) }), edgeMat2 = new THREE.MeshBasicMaterial({ color: new THREE.Color(.82, .92, 1) });
  // silver frosted edge traced on both faces
  const path = new THREE.CurvePath(); for (let i = 0; i < outline.length; i++) { const a = outline[i], b = outline[(i + 1) % outline.length]; path.add(new THREE.LineCurve3(new THREE.Vector3(a[0], a[1], 0), new THREE.Vector3(b[0], b[1], 0))); }
  const edges = [-.0072, .0072].map(z => { const m = new THREE.Mesh(new THREE.TubeGeometry(path, 300, .0019, 4, false), edgeMat2); m.position.z = z; return m; });
  // raised central ridge with a thin line of your blade colour in it
  const ridgeSh = new THREE.Shape(); [[.006, .03], [.005, 1.3], [.0, 1.46], [-.005, 1.3], [-.006, .03]].forEach(([x, y], i) => (i ? ridgeSh.lineTo(x, y) : ridgeSh.moveTo(x, y)));
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x23527e, metalness: .6, roughness: .3, flatShading: true, emissive: 0x06182c });
  const ridges = [-1, 1].map(sd => { const g = new THREE.ExtrudeGeometry(ridgeSh, { depth: .002, bevelEnabled: true, bevelThickness: .0015, bevelSize: .0015, bevelSegments: 1 }); const m = new THREE.Mesh(g, ridgeMat); m.position.z = sd > 0 ? .007 : -.0095; return m; });
  const core = [-1, 1].map(sd => { const m = new THREE.Mesh(new THREE.BoxGeometry(.002, 1.3, .0015), bladeGlow); m.position.set(0, .69, sd * .0115); return m; });
  // engraved scrollwork either side of the ridge
  const etches = [];
  for (let i = 0; i < 11; i++) for (const sd of [-1, 1]) for (const z of [-.008, .008]) for (const col of [0]) {
    const y = .1 + i * .115, w2 = Math.max(.4, 1 - y * .45), xo = 0, pts = [[.011 * w2, y], [.024 * w2, y + .02], [.018 * w2, y + .042], [.032 * w2, y + .066]].map(([x, yy]) => new THREE.Vector3(sd * x, yy, z));
    if (y > 1.3) continue;
    etches.push(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, .0014, 3), etch));
  }
  // sculpted silver guard: thick claws that taper to points, curling down and out like the picture
  const clawGeo = (len, curl, wide) => {
    const o = [], inn = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12, x = len * t, y = -curl * len * t * t, dx = len, dy = -2 * curl * len * t, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l, w = wide * (1 - t) ** .9; o.push([x + nx * w, y + ny * w]); inn.push([x - nx * w, y - ny * w]); }
    const cs = new THREE.Shape(); [...o, ...inn.reverse()].forEach(([x, y], i) => (i ? cs.lineTo(x, y) : cs.moveTo(x, y)));
    const g = new THREE.ExtrudeGeometry(cs, { depth: .016, bevelEnabled: true, bevelThickness: .005, bevelSize: .004, bevelSegments: 1 }); g.translate(0, 0, -.008); return g;
  };
  const claws = [];
  for (const sd of [-1, 1]) for (const [x0, y0, len, curl, wide, rot] of [[.05, 0, .19, .55, .024, .15], [.045, .012, .11, -.7, .016, .25], [.035, -.012, .13, 1.1, .018, -.2], [.06, .02, .07, -1.6, .011, .9]]) {
    const m = new THREE.Mesh(clawGeo(len, curl, wide), silver); m.position.set(sd * x0, y0, 0); m.rotation.z = rot * sd; if (sd < 0) m.scale.x = -1; claws.push(m);
  }
  const crossSh = new THREE.Shape(); [[-.085, -.024], [.085, -.024], [.105, .01], [.05, .026], [0, .055], [-.05, .026], [-.105, .01]].forEach(([x, y], i) => (i ? crossSh.lineTo(x, y) : crossSh.moveTo(x, y)));
  const crossG = new THREE.ExtrudeGeometry(crossSh, { depth: .03, bevelEnabled: true, bevelThickness: .006, bevelSize: .005, bevelSegments: 1 }); crossG.translate(0, 0, -.015);
  const cross = new THREE.Mesh(crossG, silver);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.02), bladeGlow); gem.position.set(0, .008, .024); gem.scale.set(1, 1.4, .5); const gem2 = gem.clone(); gem2.position.z = -.024;
  // ice-blue grip with a white spiral wrap, a silver collar, and a knobbly ice pommel
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x5aa8dc, metalness: .25, roughness: .3, emissive: 0x0b2c48, flatShading: true });
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(.022, .024, .34, 10), gripMat); grip.position.y = -.19;
  const hp = []; for (let i = 0; i <= 80; i++) { const t = i / 80, a = t * 6.283 * 6; hp.push(new THREE.Vector3(Math.cos(a) * .0245, -.03 - t * .32, Math.sin(a) * .0245)); }
  const wrap = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hp), 200, .006, 5), new THREE.MeshStandardMaterial({ color: 0xe8f4ff, metalness: .1, roughness: .5 }));
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(.028, .026, .03, 10), silver); collar.position.y = -.035;
  const pomMat = frostBlade(.95), pom = new THREE.Group(); pom.position.y = -.415;
  pom.add(new THREE.Mesh(flat(new THREE.IcosahedronGeometry(.06, 1)), pomMat));
  for (let i = 0; i < 7; i++) { const d = new THREE.Vector3(Math.cos(i * 2.4) * .8, Math.sin(i * 1.7) * .7, Math.sin(i * 2.4) * .8).normalize(), b = new THREE.Mesh(flat(new THREE.IcosahedronGeometry(.024, 0)), pomMat); b.position.copy(d).multiplyScalar(.056); pom.add(b); }
  const pomCol = new THREE.Mesh(new THREE.CylinderGeometry(.024, .03, .02, 10), silver); pomCol.position.y = -.365;
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(flat(new THREE.OctahedronGeometry(1)), iceShader(.8)); m.scale.set(.01, .026, .01); frostMotes.add(m); }
  frostG.rotation.set(0, -1.3, .06); // held edge-on like the katana, same lean
  frostG.add(blade, ...edges, ...ridges, ...core, ...etches, cross, ...claws, gem, gem2, grip, wrap, collar, pomCol, pom, frostMotes);
}
{ // GLACIER
  const pr = new THREE.Shape(); [[-.17, .035], [-.17, -.03], [.08, -.035], [.13, -.012], [.13, .04], [.02, .058], [-.1, .06]].forEach(([x, y], i) => (i ? pr.lineTo(x, y) : pr.moveTo(x, y)));
  const bg = new THREE.ExtrudeGeometry(pr, { depth: .058, bevelEnabled: true, bevelThickness: .008, bevelSize: .007, bevelSegments: 1 }); bg.translate(0, 0, -.029); bg.rotateY(Math.PI / 2);
  const body = new THREE.Mesh(bg, vSteel); body.position.set(0, -.01, .02);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.052, .17, .07), vSteel); grip.position.set(0, -.11, .13); grip.rotation.x = -.32;
  const gripIce = new THREE.Mesh(flat(new THREE.OctahedronGeometry(1)), iceShader(.7)); gripIce.scale.set(.03, .07, .03); gripIce.position.set(0, -.22, .17); gripIce.rotation.x = -.3;
  const shroud = new THREE.Mesh(flat(new THREE.CylinderGeometry(.036, .042, .3, 6)), iceShader(.5)); shroud.rotation.x = Math.PI / 2; shroud.position.set(0, .012, -.27);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, .32, 6), bladeGlow); rod.rotation.x = Math.PI / 2; rod.position.set(0, .012, -.27);
  for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(.045, .005, 5, 6), bladeGlow); m.position.set(0, .012, -.17 - i * .09); glacierCoils.push(m); }
  const prongs = [0, 1, 2, 3].map(i => { const a = i / 4 * 6.283 + .78, m = new THREE.Mesh(flat(new THREE.OctahedronGeometry(1)), iceShader(.7)); m.scale.set(.013, .07, .013); m.position.set(Math.cos(a) * .05, .012 + Math.sin(a) * .05, -.44); m.rotation.set(-Math.PI / 2 + Math.sin(a) * .45, 0, -Math.cos(a) * .45); return m; });
  const fins = [0, 1, 2].map(i => { const m = new THREE.Mesh(flat(new THREE.OctahedronGeometry(1)), iceShader(.65)); m.scale.set(.012, .045 + i * .014, .03); m.position.set(0, .07 + i * .006, .07 - i * .07); m.rotation.x = -.8; return m; });
  const house = new THREE.Mesh(flat(new THREE.IcosahedronGeometry(.05, 0)), iceShader(.4)); house.position.set(0, .06, .06);
  const coreM = new THREE.Mesh(new THREE.OctahedronGeometry(.024), bladeGlow); coreM.scale.y = 1.5; glacierCore.add(coreM); glacierCore.position.copy(house.position);
  const vents = [-1, 1].map(sd => { const m = new THREE.Mesh(new THREE.BoxGeometry(.004, .01, .17), bladeGlow); m.position.set(sd * .037, .01, .0); return m; });
  glacierG.add(body, grip, gripIce, shroud, rod, ...glacierCoils, ...prongs, ...fins, house, glacierCore, ...vents);
}
/* ---------- weapons: right hand melee, left hand ranged ---------- */
const FIREC = new THREE.Color(3, 1.05, .22), FIRE2 = new THREE.Color(3, 2.3, .9), RAILC = new THREE.Color(1.6, 2.6, 3);
const maceG = new THREE.Group(), scytheG = new THREE.Group(), rifleG = new THREE.Group(), flameG = new THREE.Group(), railG = new THREE.Group();
bladeRoot.add(maceG, scytheG); gunRoot.add(rifleG, flameG, railG);
const flamePilot = new THREE.Group(), railLimbs = [], railBolt = new THREE.Group();
let railString = null;
{ // MACE: a chunky block head on a square handle, with stepped block spikes and a glowing core
  const iron = new THREE.MeshStandardMaterial({ color: 0x8893a3, metalness: .75, roughness: .32, flatShading: true, emissive: 0x141a22, envMapIntensity: 1.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x404957, metalness: .8, roughness: .4, flatShading: true, emissive: 0x0a0d12 });
  const wrap = new THREE.MeshStandardMaterial({ color: 0x7a4e2c, metalness: .1, roughness: .8, flatShading: true, emissive: 0x1a0d04 });
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); maceG.add(b); return b; };
  box(.04, .78, .04, dark, 0, .12, 0); // handle
  for (let i = 0; i < 5; i++) box(.05, .035, .05, wrap, 0, -.22 + i * .07, 0); // grip bands
  box(.07, .05, .07, iron, 0, -.29, 0); box(.07, .05, .07, iron, 0, .5, 0); // pommel + collar
  box(.2, .2, .2, iron, 0, .66, 0); // head block
  box(.21, .03, .21, dark, 0, .66, 0); box(.21, .2, .03, dark, 0, .66, 0); box(.03, .2, .21, dark, 0, .66, 0); // bands
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(.012, .14, .012, bladeGlow, sx * .1, .66, sz * .1);
  // stepped block spikes: a big block with a smaller block on top, on each side and the top
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) { const side = !dy;
    box(.11, .11, .11, iron, dx * .13, .66 + dy * .13, dz * .13); box(.055, .055, .055, iron, dx * .2, .66 + dy * .2, dz * .2);
    if (side) box(.012, .012, .012, bladeGlow, dx * .232, .66, dz * .232);
  }
  for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) box(.06, .06, .06, iron, dx * .1, .77, dz * .1);
  maceG.rotation.set(0, -.75, .06); maceG.userData.tip = [0, .82];
}
{ // WAR SCYTHE: a long dark haft with a wide crescent blade and a glowing cutting edge
  const haft = new THREE.MeshStandardMaterial({ color: 0x3d4654, metalness: .8, roughness: .35, flatShading: true, emissive: 0x0b0e13 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb4c0d0, metalness: .85, roughness: .22, flatShading: true, emissive: 0x2a3442, envMapIntensity: 2 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.017, .02, 1.7, 8), haft); shaft.position.y = .43;
  const rings = [-.2, .35, .9, 1.22].map(y => { const r = new THREE.Mesh(new THREE.CylinderGeometry(.024, .024, .02, 8), bladeGlow); r.position.y = y; return r; });
  const sh = new THREE.Shape(); sh.moveTo(.03, 1.2); sh.quadraticCurveTo(-.38, 1.5, -.86, 1.0); sh.quadraticCurveTo(-.4, 1.27, .0, 1.1); sh.lineTo(.03, 1.2);
  const bg = new THREE.ExtrudeGeometry(sh, { depth: .006, bevelEnabled: true, bevelThickness: .006, bevelSize: .01, bevelSegments: 1, curveSegments: 18 }); bg.translate(0, 0, -.003);
  const blade = new THREE.Mesh(bg, steel);
  const ec = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-.86, 1.0, 0), new THREE.Vector3(-.4, 1.27, 0), new THREE.Vector3(0, 1.1, 0));
  const edge = new THREE.Mesh(new THREE.TubeGeometry(ec, 40, .0055, 4), bladeGlow);
  const spike = new THREE.Mesh(new THREE.ConeGeometry(.02, .14, 6), steel); spike.position.set(.06, 1.24, 0); spike.rotation.z = -1.1;
  const butt = new THREE.Mesh(new THREE.ConeGeometry(.024, .12, 6), steel); butt.position.y = -.48; butt.rotation.x = Math.PI;
  scytheG.add(shaft, ...rings, blade, edge, spike, butt);
  scytheG.position.y = -.4; scytheG.rotation.set(0, .15, .1); scytheG.userData.tip = [-.86, 1.0];
}
{ // ASSAULT RIFLE: long receiver, barrel with a brake, curved magazine, sight, light strips
  const m = new THREE.MeshStandardMaterial({ color: 0x161b23, metalness: 1, roughness: .28, flatShading: true });
  const m2 = new THREE.MeshStandardMaterial({ color: 0x2b3440, metalness: .9, roughness: .35, flatShading: true });
  const box = (w, h, d, mt, x, y, z, rx = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mt); b.position.set(x, y, z); b.rotation.x = rx; rifleG.add(b); return b; };
  box(.064, .085, .36, m, 0, 0, 0); box(.056, .065, .24, m2, 0, -.005, -.27); // receiver + handguard
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .2, 8), m); bar.rotation.x = Math.PI / 2; bar.position.set(0, .01, -.47); rifleG.add(bar);
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, .05, 6), m2); brake.rotation.x = Math.PI / 2; brake.position.set(0, .01, -.58); rifleG.add(brake);
  box(.044, .15, .07, m2, 0, -.11, -.05, .28); box(.04, .05, .07, m2, 0, -.18, -.08, .5); // curved magazine
  box(.05, .15, .065, m, 0, -.1, .12, -.3); // grip
  box(.05, .08, .2, m, 0, -.01, .28); box(.055, .11, .04, m2, 0, -.03, .38); // stock
  box(.03, .035, .12, m2, 0, .065, -.02); const lens = box(.02, .02, .005, bladeGlow, 0, .066, -.082); // sight
  box(.006, .006, .3, bladeGlow, .033, .015, -.05); box(.006, .006, .3, bladeGlow, -.033, .015, -.05); box(.006, .006, .18, bladeGlow, 0, -.04, -.3);
  rifleG.position.z = .04;
}
{ // FLAMETHROWER: a fat barrel, a heat-shielded nozzle with a pilot flame, two fuel tanks with burning bands
  const m = new THREE.MeshStandardMaterial({ color: 0x1b1f26, metalness: .95, roughness: .3, flatShading: true });
  const brass = new THREE.MeshStandardMaterial({ color: 0x6a4a22, metalness: 1, roughness: .3, flatShading: true });
  const fire = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, .9, .2) });
  const cyl = (r1, r2, h, mt, x, y, z, seg = 10) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mt); c.rotation.x = Math.PI / 2; c.position.set(x, y, z); flameG.add(c); return c; };
  cyl(.045, .05, .32, m, 0, 0, -.02); cyl(.03, .045, .1, brass, 0, 0, -.23); cyl(.022, .026, .14, m, 0, 0, -.33, 8);
  for (let i = 0; i < 5; i++) cyl(.052, .052, .012, brass, 0, 0, -.12 + i * .05); // heat fins
  for (const sx of [-1, 1]) { cyl(.034, .034, .24, brass, sx * .055, -.075, .03); cyl(.036, .036, .02, fire, sx * .055, -.075, -.03); cyl(.036, .036, .02, fire, sx * .055, -.075, .08); }
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.05, .15, .065), m); grip.position.set(0, -.1, .14); grip.rotation.x = -.3; flameG.add(grip);
  const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, -.11, .13), new THREE.Vector3(.04, -.14, .0), new THREE.Vector3(.055, -.1, -.1)]), 12, .009, 5), brass); flameG.add(hose);
  const pf = new THREE.Mesh(new THREE.OctahedronGeometry(.016), fire); pf.scale.set(1, 1.8, 1); flamePilot.add(pf); flamePilot.position.set(0, -.03, -.41); flameG.add(flamePilot);
}
{ // RAILBOW: a crossbow on a light rail: swept limbs that bend back as it charges, a light string and a charged bolt
  const m = new THREE.MeshStandardMaterial({ color: 0x141a22, metalness: 1, roughness: .25, flatShading: true });
  const m2 = new THREE.MeshStandardMaterial({ color: 0x6d7b8e, metalness: .85, roughness: .3, flatShading: true, emissive: 0x111820 });
  const box = (w, h, d, mt, x, y, z, rx = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mt); b.position.set(x, y, z); b.rotation.x = rx; railG.add(b); return b; };
  box(.05, .06, .5, m, 0, -.01, -.05); box(.05, .15, .065, m, 0, -.1, .14, -.3); box(.05, .09, .14, m2, 0, -.02, .26);
  box(.003, .003, .4, bladeGlow, .014, .022, -.06); box(.003, .003, .4, bladeGlow, -.014, .022, -.06);
  box(.07, .04, .05, m2, 0, 0, -.3);
  for (const sx of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(sx * .03, .01, -.3);
    const limb = new THREE.Mesh(new THREE.BoxGeometry(.24, .022, .03), m2); limb.position.x = sx * .12; piv.add(limb);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(.18, .003, .006), bladeGlow); glow.position.set(sx * .12, .013, 0); piv.add(glow);
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(.014), bladeGlow); tip.position.x = sx * .24; piv.add(tip);
    piv.userData.sx = sx; railLimbs.push(piv); railG.add(piv);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3).setUsage(THREE.DynamicDrawUsage));
  railString = new THREE.Line(sg, new THREE.LineBasicMaterial({ color: new THREE.Color(2.2, 2.6, 3) })); railString.frustumCulled = false; railG.add(railString);
  const bolt2 = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, .36, 6), bladeGlow); bolt2.rotation.x = Math.PI / 2; railBolt.add(bolt2);
  const head = new THREE.Mesh(new THREE.ConeGeometry(.013, .05, 4), bladeGlow); head.rotation.x = -Math.PI / 2; head.position.z = -.2; railBolt.add(head);
  railBolt.position.set(0, .035, -.12); railG.add(railBolt);
}
const daggerG = new THREE.Group(), spearG = new THREE.Group(), nadeG = new THREE.Group(), arcG = new THREE.Group(), arcCoils = [];
bladeRoot.add(daggerG, spearG); gunRoot.add(nadeG, arcG);
{ // DAGGER: a short, wide, curved blade with a ring pommel
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa6b8, metalness: .95, roughness: .18, flatShading: true, emissive: 0x141a22 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23262e, metalness: .7, roughness: .4, flatShading: true });
  const sh = new THREE.Shape(); sh.moveTo(-.03, 0); sh.lineTo(.034, 0); sh.quadraticCurveTo(.05, .3, -.01, .62); sh.quadraticCurveTo(-.02, .3, -.03, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: .006, bevelEnabled: true, bevelThickness: .004, bevelSize: .005, bevelSegments: 1 }); g.translate(0, 0, -.003);
  const blade = new THREE.Mesh(g, steel), edge = new THREE.Mesh(new THREE.BoxGeometry(.005, .56, .01), bladeGlow); edge.position.set(.02, .3, 0); edge.rotation.z = -.05;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(.11, .02, .035), dark); const grip = new THREE.Mesh(new THREE.CylinderGeometry(.018, .02, .16, 8), dark); grip.position.y = -.09;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.03, .008, 6, 14), steel); ring.position.y = -.2;
  daggerG.add(blade, edge, guard, grip, ring); daggerG.position.y = .1; daggerG.rotation.set(0, -.4, .05); daggerG.userData.tip = [-.01, .72];
}
{ // SPEAR: a long ash-dark haft with a leaf-shaped steel head and a glowing binding
  const haft = new THREE.MeshStandardMaterial({ color: 0x3a3330, metalness: .3, roughness: .6, flatShading: true });
  const steel = new THREE.MeshStandardMaterial({ color: 0xaab6c6, metalness: .95, roughness: .16, flatShading: true, emissive: 0x161c26 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.016, .018, 2, 8), haft); shaft.position.y = .55;
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(.07, .12, 0, .42); sh.quadraticCurveTo(-.07, .12, 0, 0);
  const hg = new THREE.ExtrudeGeometry(sh, { depth: .008, bevelEnabled: true, bevelThickness: .006, bevelSize: .006, bevelSegments: 1 }); hg.translate(0, 0, -.004);
  const head = new THREE.Mesh(hg, steel); head.position.y = 1.55;
  const head2 = head.clone(); head2.rotation.y = Math.PI / 2;
  const bind = [1.5, 1.46].map(y => { const r = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, .02, 8), bladeGlow); r.position.y = y; return r; });
  const butt = new THREE.Mesh(new THREE.ConeGeometry(.02, .1, 6), steel); butt.rotation.x = Math.PI; butt.position.y = -.5;
  spearG.add(shaft, head, head2, ...bind, butt); spearG.position.y = -.35; spearG.rotation.set(0, -.3, .04); spearG.userData.tip = [0, 1.97 - .35];
}
{ // GRENADE LAUNCHER: a stubby wide barrel over a revolving drum
  const m = new THREE.MeshStandardMaterial({ color: 0x272c24, metalness: .8, roughness: .4, flatShading: true });
  const m2 = new THREE.MeshStandardMaterial({ color: 0x4a5040, metalness: .85, roughness: .35, flatShading: true });
  const cyl = (r1, r2, h, mt, x, y, z, seg = 10) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mt); c.rotation.x = Math.PI / 2; c.position.set(x, y, z); nadeG.add(c); return c; };
  cyl(.042, .042, .38, m, 0, .02, -.16); cyl(.05, .05, .03, m2, 0, .02, -.36);
  nadeG.userData.drum = cyl(.07, .07, .12, m2, 0, -.05, .02, 6);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, h = cyl(.016, .016, .125, bladeGlow, Math.cos(a) * .046, -.05 + Math.sin(a) * .046, .02, 6); nadeG.userData.drum.attach(h); }
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.05, .15, .065), m); grip.position.set(0, -.12, .15); grip.rotation.x = -.3; nadeG.add(grip);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(.05, .08, .16), m); stock.position.set(0, -.02, .22); nadeG.add(stock);
  const sight = new THREE.Mesh(new THREE.BoxGeometry(.012, .05, .03), m2); sight.position.set(0, .08, -.28); nadeG.add(sight);
}
{ // ARC CASTER: three copper coils around a crackling rod, with two prongs at the front
  const m = new THREE.MeshStandardMaterial({ color: 0x1a1f2a, metalness: 1, roughness: .3, flatShading: true });
  const cu = new THREE.MeshStandardMaterial({ color: 0xb06a30, metalness: 1, roughness: .28, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(.07, .09, .3), m); arcG.add(body);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .34, 6), bladeGlow); rod.rotation.x = Math.PI / 2; rod.position.set(0, .07, -.12); arcG.add(rod);
  for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.TorusGeometry(.034, .009, 6, 14), cu); c.position.set(0, .07, -.04 - i * .08); arcG.add(c); arcCoils.push(c); }
  for (const sx of [-1, 1]) { const pr = new THREE.Mesh(new THREE.ConeGeometry(.01, .12, 5), cu); pr.rotation.x = -Math.PI / 2 + .25; pr.rotation.z = sx * .3; pr.position.set(sx * .03, .07, -.33); arcG.add(pr); }
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.05, .15, .065), m); grip.position.set(0, -.11, .12); grip.rotation.x = -.3; arcG.add(grip);
}
const gswordG = new THREE.Group(), clawG = new THREE.Group(), windG = new THREE.Group(), iceG = new THREE.Group(), chakG = new THREE.Group(), windFans = [];
bladeRoot.add(gswordG, clawG, windG); gunRoot.add(iceG, chakG);
{ // GREATSWORD: a huge flat blade with a glowing fuller, a wide cross and a long two-hand grip
  const steel = new THREE.MeshStandardMaterial({ color: 0x8e99a8, metalness: .95, roughness: .2, flatShading: true, emissive: 0x10151c });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e222a, metalness: .8, roughness: .35, flatShading: true });
  const sh = new THREE.Shape(); sh.moveTo(-.075, 0); sh.lineTo(.075, 0); sh.lineTo(.07, 1.45); sh.lineTo(0, 1.68); sh.lineTo(-.07, 1.45); sh.lineTo(-.075, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: .008, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelSegments: 1 }); g.translate(0, 0, -.004);
  const fuller = new THREE.Mesh(new THREE.BoxGeometry(.018, 1.3, .022), bladeGlow); fuller.position.y = .72;
  const cross = new THREE.Mesh(new THREE.BoxGeometry(.38, .05, .07), dark); const tips = [-1, 1].map(sd => { const t = new THREE.Mesh(new THREE.ConeGeometry(.03, .1, 5), dark); t.rotation.z = -sd * Math.PI / 2; t.position.x = sd * .22; return t; });
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(.022, .024, .42, 8), dark); grip.position.y = -.21;
  const pom = new THREE.Mesh(new THREE.OctahedronGeometry(1), steel); pom.scale.set(.05, .06, .05); pom.position.y = -.45;
  gswordG.add(new THREE.Mesh(g, steel), fuller, cross, ...tips, grip, pom); gswordG.position.y = -.1; gswordG.rotation.set(0, -1.3, .06); gswordG.userData.tip = [0, 1.58];
}
{ // CLAWS: a dark gauntlet with three long curved blades
  const m = new THREE.MeshStandardMaterial({ color: 0x23262e, metalness: .85, roughness: .3, flatShading: true });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb8c4d2, metalness: 1, roughness: .15, flatShading: true, emissive: 0x161c26 });
  const glove = new THREE.Mesh(new THREE.BoxGeometry(.13, .2, .09), m); glove.position.y = -.05; clawG.add(glove);
  for (let i = 0; i < 3; i++) {
    const sh = new THREE.Shape(); sh.moveTo(-.012, 0); sh.lineTo(.012, 0); sh.quadraticCurveTo(.03, .3, -.02, .58); sh.quadraticCurveTo(0, .3, -.012, 0);
    const b = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .004, bevelEnabled: true, bevelThickness: .003, bevelSize: .003, bevelSegments: 1 }), steel); b.position.set((i - 1) * .042, .05, 0); b.rotation.y = Math.PI / 2; clawG.add(b);
    const e = new THREE.Mesh(new THREE.BoxGeometry(.004, .5, .006), bladeGlow); e.position.set((i - 1) * .042, .32, .012); clawG.add(e);
  }
  clawG.rotation.set(0, -.3, .05); clawG.userData.tip = [0, .62];
}
{ // WINDBURST MACE: a sleek head wrapped in spinning wind rings, with fins that catch the air
  const pale = new THREE.MeshStandardMaterial({ color: 0xdfe8f2, metalness: .7, roughness: .2, flatShading: true, emissive: 0x18222c });
  const teal = new THREE.MeshStandardMaterial({ color: 0x2a6f78, metalness: .9, roughness: .25, flatShading: true });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(.02, .024, .82, 8), teal); handle.position.y = .1; windG.add(handle);
  for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(.027, .008, 5, 12), pale); r.rotation.x = Math.PI / 2; r.position.y = -.22 + i * .07; windG.add(r); }
  const head = new THREE.Mesh(new THREE.OctahedronGeometry(.13, 1), pale); head.scale.set(1, 1.15, 1); head.position.y = .66; windG.add(head);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.8, 3) })); core.scale.setScalar(.06); core.position.y = .66; windG.add(core);
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(.04, .22, 4), teal); const a = i / 4 * 6.283; f.position.set(Math.cos(a) * .14, .62, Math.sin(a) * .14); f.rotation.set(Math.sin(a) * .9, 0, -Math.cos(a) * .9); windG.add(f); }
  for (let i = 0; i < 2; i++) { const w = new THREE.Mesh(new THREE.TorusGeometry(.2 + i * .05, .006, 4, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2, 2.4), transparent: true, opacity: .6 })); w.position.y = .66; w.rotation.x = Math.PI / 2 + i * .5; windG.add(w); windFans.push(w); }
  windG.rotation.set(0, -.75, .06); windG.userData.tip = [0, .82];
}
{ // ICE THROWER: frosted tanks, a snowflake nozzle and a blue pilot light
  const m = new THREE.MeshStandardMaterial({ color: 0x1c2733, metalness: .95, roughness: .3, flatShading: true });
  const frost = new THREE.MeshStandardMaterial({ color: 0xbfe2f5, metalness: .3, roughness: .15, flatShading: true, emissive: 0x16384c });
  const cold = new THREE.MeshBasicMaterial({ color: new THREE.Color(.8, 2, 3) });
  const cyl = (r1, r2, h, mt, x, y, z, seg = 10) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mt); c.rotation.x = Math.PI / 2; c.position.set(x, y, z); iceG.add(c); return c; };
  cyl(.045, .05, .32, m, 0, 0, -.02); cyl(.026, .04, .12, frost, 0, 0, -.24); cyl(.02, .02, .1, m, 0, 0, -.34, 6);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, sp = new THREE.Mesh(new THREE.BoxGeometry(.006, .05, .006), frost); sp.position.set(Math.cos(a) * .03, Math.sin(a) * .03, -.395); sp.rotation.z = a; iceG.add(sp); }
  for (const sx of [-1, 1]) { cyl(.034, .034, .24, frost, sx * .055, -.075, .03); cyl(.036, .036, .015, cold, sx * .055, -.075, -.04); }
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.05, .15, .065), m); grip.position.set(0, -.1, .14); grip.rotation.x = -.3; iceG.add(grip);
  const pilot = new THREE.Mesh(new THREE.OctahedronGeometry(1), cold); pilot.scale.setScalar(.014); pilot.position.set(0, -.03, -.41); iceG.add(pilot);
}
{ // CHAKRAM: a spiked steel ring held ready to throw
  const steel = new THREE.MeshStandardMaterial({ color: 0xaab6c4, metalness: 1, roughness: .15, flatShading: true, emissive: 0x161c26 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.11, .016, 6, 24), steel); chakG.add(ring);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, s = new THREE.Mesh(new THREE.ConeGeometry(.014, .06, 4), steel); s.position.set(Math.cos(a) * .135, Math.sin(a) * .135, 0); s.rotation.z = a - Math.PI / 2; chakG.add(s); }
  const inner = new THREE.Mesh(new THREE.TorusGeometry(.085, .004, 4, 24), bladeGlow); chakG.add(inner);
  chakG.position.set(.02, -.02, -.12); chakG.rotation.set(-.9, 0, 0); chakG.userData.base = chakG.position.clone();
}
// how each weapon plays; numbers multiply your upgrade stats so every upgrade still helps every weapon
const MELEE = {
  katana: { name: 'Katana', bars: [3, 4, 3], kind: 'BALANCED BLADE', dmg: 1, cd: 1, range: 0, cone: 0, arc: 1, desc: 'Fast three-hit combo. The third swing throws a flying cut. Deflects orbs.' },
  mace: { name: 'Mace', r: 'e', bars: [5, 1, 2], kind: 'HEAVY CRUSHER', dmg: 2.3, cd: 2.2, range: -.6, cone: .08, arc: .85, desc: 'Slow and brutal. Smashes through shields and stuns. The third swing slams the ground in a wide shockwave.' },
  dagger: { name: 'Dagger', r: 'r', bars: [2, 5, 1], kind: 'QUICK STABS', dmg: .55, cd: .5, range: -.9, cone: .2, arc: .7, desc: 'Very fast and short. Hits from behind deal double damage. The third stab is a flurry of three.' },
  spear: { name: 'Spear', r: 'e', bars: [4, 2, 5], kind: 'LONG THRUST', dmg: 1.65, cd: 1.25, range: 3.2, cone: .38, arc: .9, desc: 'A narrow thrust with huge reach that hits every enemy in the line. The third thrust lunges you forward through them.' },
  claws: { name: 'Claws', r: 'l', bars: [2, 5, 1], kind: 'LIFESTEAL RAKE', dmg: .46, cd: .42, range: -1.1, cone: .22, arc: .7, desc: 'Fast rakes at close range. Every hit heals you a little. The third rake hits three times.' },
  greatsword: { name: 'Greatsword', r: 'e', bars: [5, 1, 4], kind: 'HEAVY CLEAVER', dmg: 2.1, cd: 1.9, range: .8, cone: -.15, arc: 1.35, desc: 'Huge, slow, wide swings. The third swing is an overhead cleave that sends a shockwave racing along the ground.' },
  windburst: { name: 'Windburst Mace', r: 'm', bars: [5, 2, 2], kind: 'FALLING SMASH', dmg: 2, cd: 2, range: -.5, cone: .08, arc: .9, desc: 'Hit an enemy while you are falling, before you land, for a Windburst: a smash that grows with the fall, blasts everything nearby and launches you back up. Chain them. Exclusive.' },
  scythe: { name: 'War Scythe', r: 'e', bars: [3, 2, 5], kind: 'WIDE REAPER', dmg: 1.15, cd: 1.5, range: 1.6, cone: -.55, arc: 1.4, desc: 'Long reach and a huge sweep that hits everything around you. The third swing spins a full circle. Kills heal you a little.' },
};
const RANGED = {
  scatter: { name: 'Scattergun', bars: [4, 2, 1], kind: 'CLOSE SPREAD', desc: 'A burst of pellets. Huge damage up close, weak at range.' },
  rifle: { name: 'Assault Rifle', r: 'r', bars: [2, 5, 4], kind: 'FULL AUTO', desc: 'Hold to spray. Accurate at any range, but the spread grows the longer you hold it.' },
  flame: { name: 'Flamethrower', r: 'r', bars: [3, 5, 1], kind: 'SHORT CONE', desc: 'Hold to burn everything in front of you. Sets enemies on fire, melts orbs and thaws chill. Fuel refills when you stop. Overheats when empty.' },
  ice: { name: 'Ice Thrower', r: 'r', bars: [2, 5, 1], kind: 'FREEZING CONE', desc: 'Hold to spray freezing mist. Slows enemies and freezes them solid when it builds up; frozen enemies take extra damage. Fuel refills when you stop.' },
  chakram: { name: 'Chakram', r: 'e', bars: [4, 3, 4], kind: 'RETURNING BLADE', desc: 'Throw a spinning ring that cuts through everything on the way out and again on the way back. Two in hand; catch them to throw again.' },
  grenade: { name: 'Grenade Launcher', r: 'e', bars: [5, 2, 3], kind: 'EXPLOSIVE ARC', desc: 'Lobs grenades that burst on impact and hit everything nearby. Great on groups, slow to reload. Aim a little high for distance.' },
  arc: { name: 'Arc Caster', r: 'r', bars: [3, 4, 3], kind: 'CHAIN LIGHTNING', desc: 'Zaps the enemy nearest your aim, then jumps to three more close by. Weaker on one target, deadly on crowds.' },
  railbow: { name: 'Railbow', r: 'l', bars: [5, 1, 5], kind: 'DETONATING BOLT', desc: 'Hold to charge, let go to fire a bolt that pierces every enemy in a line. Its head sticks in the first enemy and detonates a moment later. A full charge breaks shields and makes a bigger blast.' },
};
const curM = () => (MELEE[inv.eq.mw] && owned('mw', inv.eq.mw) ? inv.eq.mw : 'katana');
const curR = () => (RANGED[inv.eq.rw] && owned('rw', inv.eq.rw) ? inv.eq.rw : 'scatter');
// magazine size and reload time for the ranged weapon in your left hand
const magOf = (S = P.S) => { const r = curR(); return r === 'rifle' ? S.ammo * 5 : r === 'flame' ? 100 : r === 'railbow' ? Math.ceil(S.ammo / 2) : r === 'grenade' ? Math.ceil(S.ammo * .67) : r === 'arc' ? S.ammo * 2 : r === 'ice' ? 100 : r === 'chakram' ? 2 : S.ammo; };
const reloadOf = (S = P.S) => { const r = curR(); return S.reloadT * (r === 'rifle' ? 1.4 : r === 'flame' ? 1.3 : r === 'railbow' ? 1.15 : r === 'grenade' ? 1.35 : r === 'arc' ? 1.2 : r === 'ice' ? 1.3 : 1); };
// the equipped event skin, if owned, applies to whichever weapon of that hand you carry
const meleeSkin = () => (['frostbite', 'nightfall'].includes(inv.eq.bs) && owned('bs', inv.eq.bs) ? inv.eq.bs : null);
const gunSkin = () => (['glacier', 'lantern'].includes(inv.eq.gs) && owned('gs', inv.eq.gs) ? inv.eq.gs : null);
let curMG = null, curRG = null; // the viewmodel groups being shown right now

// test-only: show one weapon model big in the middle of the screen
const SHOWH = new THREE.Group();
function skinShow(w, s, spin = 0) {
  if (!SHOWH.parent) camera.add(SHOWH);
  const BM = { katana: katanaG, mace: maceG, dagger: daggerG, spear: spearG, greatsword: gswordG, claws: clawG, windburst: windG, scythe: scytheG };
  const BR = { scatter: scatterG, rifle: rifleG, flame: flameG, grenade: nadeG, arc: arcG, ice: iceG, chakram: chakG, railbow: railG };
  if (SHOWH.userData.g) { const o = SHOWH.userData.g; o.position.copy(o.userData.sp); o.rotation.copy(o.userData.sr); o.scale.copy(o.userData.ss); o.userData.sroot.add(o); o.visible = false; }
  const g = w === 'katana' ? (s === 'frostbite' ? frostG : s === 'nightfall' ? SKV.katana.nightfall : katanaG) : w === 'scatter' ? (s ? SKV.scatter[s] : scatterG) : (s && SKV[w] && SKV[w][s]) || BM[w] || BR[w];
  vm.visible = false; g.userData.sp = g.position.clone(); g.userData.sr = g.rotation.clone(); g.userData.ss = g.scale.clone(); g.userData.sroot = g.parent;
  g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.set(1, 1, 1); g.visible = true;
  const piv = new THREE.Group(); SHOWH.clear(); piv.add(g); SHOWH.userData.g = g;
  if (BM[w]) piv.rotation.set(0, spin, -Math.PI / 2); else piv.rotation.set(0, Math.PI / 2 + spin, 0);
  piv.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(piv), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
  const k = 2.5 / Math.max(sz.x, sz.y * 1.6, .01); piv.scale.setScalar(k); piv.position.copy(c).multiplyScalar(-k); SHOWH.add(piv); SHOWH.position.set(0, 0, -1.55);
  return [sz.x, sz.y, sz.z].map(v => +v.toFixed(2));
}
function applySkins() {
  const mw = curM(), rw = curR();
  const ms = meleeSkin(), gs = gunSkin();
  const BM = { katana: katanaG, mace: maceG, dagger: daggerG, spear: spearG, greatsword: gswordG, claws: clawG, windburst: windG, scythe: scytheG };
  const BR = { scatter: scatterG, rifle: rifleG, flame: flameG, grenade: nadeG, arc: arcG, ice: iceG, chakram: chakG, railbow: railG };
  const allM = [...Object.values(BM), frostG, nightG], allR = [...Object.values(BR), glacierG, lanternG];
  for (const w in SKV) for (const k in SKV[w]) (BM[w] ? allM : allR).push(SKV[w][k]);
  allM.forEach(g => { g.visible = false; }); allR.forEach(g => { g.visible = false; });
  curMG = mw === 'katana' ? (ms === 'frostbite' ? frostG : ms === 'nightfall' ? (SKV.katana && SKV.katana.nightfall) || nightG : katanaG) : (ms && SKV[mw] && SKV[mw][ms]) || BM[mw] || katanaG;
  curRG = rw === 'scatter' ? (gs && SKV.scatter && SKV.scatter[gs]) || scatterG : (gs && SKV[rw] && SKV[rw][gs]) || BR[rw] || scatterG;
  curMG.visible = true; curRG.visible = true;
  const g = curMG === katanaG ? null : curMG;
  if (g && g.userData.tip) { g.updateMatrix(); tipL.set(g.userData.tip[0], g.userData.tip[1], 0).applyMatrix4(g.matrix); } else tipL.set(-.04, 1.42, 0);
  muzzle.color.set(rw === 'flame' ? 0xff8a30 : rw === 'railbow' ? 0x9fe0ff : 0xbfe6ff);
  const lab = document.getElementById('wlab'); if (lab) lab.textContent = RANGED[rw].name.toUpperCase();
  if (P.ammo > magOf()) P.ammo = magOf(); P.charge = 0; lastAmmo = -1;
}
vm.traverse(o => o.layers.set(1));
const muzzle = new THREE.PointLight(0xbfe6ff, 0, 18, 2); camera.add(muzzle); muzzle.position.set(-.3, -.2, -1);

/* blade ribbon that follows the real tip of the sword */
const TR = 22, trPos = new Float32Array(TR * 6), trA = new Float32Array(TR * 2), trV = new Float32Array(TR * 2);
const trGeo = new THREE.BufferGeometry();
trGeo.setAttribute('position', new THREE.BufferAttribute(trPos, 3).setUsage(THREE.DynamicDrawUsage));
trGeo.setAttribute('aA', new THREE.BufferAttribute(trA, 1).setUsage(THREE.DynamicDrawUsage));
trGeo.setAttribute('aV', new THREE.BufferAttribute(trV, 1));
{ const idx = []; for (let i = 0; i < TR - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); trV[i * 2] = 0; trV[i * 2 + 1] = 1; } trV[(TR - 1) * 2] = 0; trV[(TR - 1) * 2 + 1] = 1; trGeo.setIndex(idx); }
const ribbon = new THREE.Mesh(trGeo, new THREE.ShaderMaterial({
  uniforms: { uC: { value: new THREE.Color(.8, .8, .85) } },
  transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: 'attribute float aA,aV;varying float vA,vV;void main(){vA=aA;vV=aV;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'uniform vec3 uC;varying float vA,vV;void main(){float e=pow(vV,2.2);vec3 c=mix(uC,vec3(1.),pow(vA,2.)*e);float a=pow(vA,1.5)*e;gl_FragColor=vec4(c*a*1.5,a);}',
}));
ribbon.frustumCulled = false; ribbon.layers.set(1); ribbon.renderOrder = 6; vm.add(ribbon);
const trail = []; for (let i = 0; i < TR; i++) trail.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), l: 0 });
const tipL = new THREE.Vector3(-.04, 1.42, 0), baseL = new THREE.Vector3(0, .2, 0);
function pushTrail() {
  bladeRoot.updateMatrix(); const t = trail.pop();
  t.a.copy(baseL).applyMatrix4(bladeRoot.matrix); t.b.copy(tipL).applyMatrix4(bladeRoot.matrix); t.l = 1; trail.unshift(t);
}
function drawTrail(real) {
  for (let i = 0; i < TR; i++) {
    const t = trail[i]; t.l = Math.max(0, t.l - real * 4.5); const j = i * 6;
    trPos[j] = t.a.x; trPos[j + 1] = t.a.y; trPos[j + 2] = t.a.z; trPos[j + 3] = t.b.x; trPos[j + 4] = t.b.y; trPos[j + 5] = t.b.z;
    const a = t.l * (1 - i / TR); trA[i * 2] = a; trA[i * 2 + 1] = a;
  }
  trGeo.attributes.position.needsUpdate = true; trGeo.attributes.aA.needsUpdate = true;
}
function poseBlade(swing, side, step) {
  const t = 1 - swing, active = swing > 0;
  const w = active ? Math.min(t / .1, 1) * Math.min(swing / .38, 1) : 0;
  const e = t < .12 ? -(t / .12) * .12 : 1 - (1 - (t - .12) / .88) ** 4;
  let rx = -.55, ry = -.35, rz = -.42, px = .42, py = -.36, pz = -.72;
  if (step === 2) { rx += w * lerp(.9, -1.75, e); ry += w * .45; rz += w * .32; px -= w * .4; py += w * lerp(.3, -.15, e); pz -= w * .15; }
  else { ry += w * lerp(1.25, -1.45, e) * side; rz += w * lerp(.85, -.95, e) * side; rx -= w * .5; px += w * lerp(.12, -.72, side > 0 ? e : 1 - e); py += w * .16; pz -= w * .22; }
  bladeRoot.rotation.set(rx, ry, rz); bladeRoot.position.set(px, py, pz);
}

/* halves of a cut enemy */
const CLIPS = []; const halves = [];
function clipSet() {
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), cp = [plane];
  return {
    plane, glass: Object.assign(glassMat.clone(), { clippingPlanes: cp, side: THREE.DoubleSide }),
    core: new THREE.MeshBasicMaterial({ clippingPlanes: cp, side: THREE.DoubleSide }),
    edge: new THREE.LineBasicMaterial({ clippingPlanes: cp, fog: false }), busy: null,
  };
}
for (let i = 0; i < 16; i++) CLIPS.push(clipSet());
{ // keep the shaders warm so the first cut does not stutter
  const s = CLIPS[0], g = new THREE.BoxGeometry(.001, .001, .001), l = new THREE.LineSegments(new THREE.EdgesGeometry(g), s.edge);
  [new THREE.Mesh(g, s.glass), new THREE.Mesh(g, s.core), l].forEach(o => { o.position.y = -30; scene.add(o); });
}
let clipI = 0;
const flashMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 1.25, 1.35) });
function sliceEnemy(e, normal, at) {
  for (const sign of [1, -1]) {
    const s = CLIPS[clipI]; clipI = (clipI + 1) % CLIPS.length;
    if (s.busy) { scene.remove(s.busy.o); s.busy.dead = true; }
    const h = e.o.clone(true);
    h.traverse(o => {
      if (o.isLineSegments) o.material = s.edge;
      else if (o.isMesh) { if (o.scale.z > 15 || o.userData.skip) o.visible = false; o.material = (e.glassSet.has(o.uuid) || o.material === flashMat || o.material === glassMat) ? s.glass : s.core; }
    });
    s.edge.color.copy(edgeMat.color); s.core.color.copy(e.coreC || accentHot); s.glass.color.copy(glassMat.color);
    s.plane.setFromNormalAndCoplanarPoint(new THREE.Vector3().copy(normal).multiplyScalar(sign), at);
    scene.add(h);
    const rec = { o: h, s, v: new THREE.Vector3().copy(normal).multiplyScalar(sign * rnd(4.5, 7)).add(new THREE.Vector3(0, sign > 0 ? 3.2 : .4, 0)), l: .62, c: at.clone(), dead: false };
    s.busy = rec; halves.push(rec);
  }
}
const dV = new THREE.Vector3();
function updateHalves(dt) {
  for (let i = halves.length - 1; i >= 0; i--) {
    const h = halves[i];
    if (h.dead) { halves.splice(i, 1); continue; }
    h.l -= dt; h.v.y -= 15 * dt; dV.copy(h.v).multiplyScalar(dt);
    h.o.position.add(dV); h.s.plane.constant -= h.s.plane.normal.dot(dV); h.c.add(dV);
    if (h.l <= 0) {
      fx.burst(h.c, 10, accentHot, 8, .22); fx.spark(h.c, 12, accentHot, 7, .08); if (G.event) { fx.burst(h.c, 8, CHILLC, 7, .14); fx.spark(h.c, 10, SNOWC, 4, .07, 3, .9); }
      scene.remove(h.o); h.s.busy = null; halves.splice(i, 1);
    }
  }
}

/* ---------- enemies ---------- */
const GEO = {
  octa: new THREE.OctahedronGeometry(1), tetra: new THREE.TetrahedronGeometry(1), ico: new THREE.IcosahedronGeometry(1), dodeca: new THREE.DodecahedronGeometry(1),
  cone: new THREE.ConeGeometry(.55, 2.3, 4).rotateX(Math.PI / 2), torus: new THREE.TorusGeometry(1.15, .05, 6, 32), box: new THREE.BoxGeometry(1, 1, 1),
  hex: new THREE.CylinderGeometry(1, 1.1, 1, 6), spike: new THREE.ConeGeometry(.5, 1, 5),
};
const EDGE = new Map(), edgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .95, fog: false });
function mesh(g, mat, s = [1, 1, 1], p = [0, 0, 0]) {
  const m = new THREE.Mesh(g, mat); m.scale.set(...s); m.position.set(...p);
  if (mat === glassMat) { if (!EDGE.has(g)) EDGE.set(g, new THREE.EdgesGeometry(g)); m.add(new THREE.LineSegments(EDGE.get(g), edgeMat)); }
  return m;
}
function buildEnemyMesh(type, core) {
  const o = new THREE.Group(), parts = {};
  if (FF2_TYPES.has(type)) { buildFF2Enemy(type, core, o, parts); return { o, parts }; }
  if (type === 'shard') {
    o.add(mesh(GEO.octa, glassMat, [.66, 1.45, .66], [0, 1.6, 0]), mesh(GEO.octa, core, [.16, .3, .16], [0, 1.65, .42]));
    parts.l = mesh(GEO.octa, glassMat, [.12, .9, .3], [-.95, 1.5, .2]); parts.r = mesh(GEO.octa, glassMat, [.12, .9, .3], [.95, 1.5, .2]); o.add(parts.l, parts.r);
  } else if (type === 'sentinel') {
    o.add(mesh(GEO.ico, glassMat, [.8, .8, .8], [0, 2.5, 0]), mesh(GEO.octa, core, [.24, .24, .24], [0, 2.5, .72]));
    parts.ring = mesh(GEO.torus, core, [1, 1, 1], [0, 2.5, 0]); o.add(parts.ring);
    parts.ring2 = mesh(GEO.torus, core, [.82, .82, .82], [0, 2.5, 0]); parts.ring2.rotation.x = 1.3; o.add(parts.ring2);
  } else if (type === 'wisp') {
    o.add(mesh(GEO.tetra, glassMat, [.42, .42, .42], [0, 1.2, 0]), mesh(GEO.ico, core, [.2, .2, .2], [0, 1.2, 0]));
  } else if (type === 'lancer') {
    o.add(mesh(GEO.cone, glassMat, [1, 1, 1], [0, 1.4, 0]), mesh(GEO.octa, core, [.13, .13, .36], [0, 1.68, .15]));
    o.add(mesh(GEO.octa, glassMat, [1.05, .06, .3], [0, 1.3, -.5]));
    parts.line = mesh(GEO.box, new THREE.MeshBasicMaterial({ color: accentHot.clone(), transparent: true, opacity: .55, fog: false }), [.2, .02, 22], [0, .06, 11]); parts.line.visible = false; o.add(parts.line);
  } else if (type === 'bulwark') {
    o.add(mesh(GEO.dodeca, glassMat, [1.05, 1.28, 1.05], [0, 1.6, 0]), mesh(GEO.octa, core, [.28, .28, .14], [0, 1.9, .95]));
    parts.shield = mesh(GEO.box, new THREE.MeshBasicMaterial({ color: accentHot.clone().multiplyScalar(.28), transparent: true, opacity: .15, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), [2.7, 3.1, .13], [0, 1.65, 1.5]); o.add(parts.shield);
    o.add(mesh(GEO.box, core, [2.8, .05, .16], [0, 3.2, 1.5]), mesh(GEO.box, core, [2.8, .05, .16], [0, .1, 1.5]));
  } else if (type === 'blinker') {
    parts.a = mesh(GEO.tetra, glassMat, [.8, .8, .8], [0, 1.8, 0]); parts.b = mesh(GEO.tetra, core, [.46, .46, .46], [0, 1.8, 0]); parts.b.rotation.x = Math.PI; o.add(parts.a, parts.b);
  } else if (type === 'frag') {
    o.add(mesh(GEO.octa, glassMat, [.5, 1.25, .5], [0, 1.75, 0]), mesh(GEO.octa, glassMat, [.32, .82, .32], [.44, 1.3, -.12]), mesh(GEO.octa, glassMat, [.32, .82, .32], [-.44, 1.3, -.12]), mesh(GEO.ico, core, [.2, .2, .2], [0, 1.8, .4]));
    o.children[1].rotation.z = -.35; o.children[2].rotation.z = .35;
    parts.l = mesh(GEO.tetra, glassMat, [.24, .62, .24], [-.9, 1.6, .2]); parts.r = mesh(GEO.tetra, glassMat, [.24, .62, .24], [.9, 1.6, .2]); o.add(parts.l, parts.r);
  } else if (type === 'flake') {
    parts.twirl = new THREE.Group(); parts.twirl.position.y = 1.1; o.add(parts.twirl);
    for (let i = 0; i < 3; i++) { const m = mesh(GEO.octa, glassMat, [.09, .5, .09]); m.rotation.z = i * 1.047; parts.twirl.add(m); }
    parts.twirl.add(mesh(GEO.ico, core, [.15, .15, .15]));
  } else if (type === 'rime') {
    o.add(mesh(GEO.octa, glassMat, [.55, 1.35, .55], [0, 2.4, 0]), mesh(GEO.octa, core, [.2, .34, .2], [0, 2.45, .48]), mesh(GEO.octa, glassMat, [.3, .5, .3], [0, .9, 0]));
    parts.twirl = new THREE.Group(); parts.twirl.position.y = 2.4; o.add(parts.twirl);
    for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283, m = mesh(GEO.tetra, glassMat, [.16, .34, .16], [Math.cos(t) * 1.15, Math.sin(i * 2) * .25, Math.sin(t) * 1.15]); parts.twirl.add(m); }
    parts.halo = mesh(GEO.torus, core, [.62, .62, .62], [0, 3.85, 0]); parts.halo.rotation.x = Math.PI / 2; o.add(parts.halo);
  } else if (type === 'warden') {
    parts.body = new THREE.Group(); o.add(parts.body);
    parts.body.add(mesh(GEO.hex, glassMat, [1.05, 2.1, 1.05], [0, 1.7, 0]), mesh(GEO.octa, glassMat, [.7, .95, .7], [1.35, 2.55, 0]), mesh(GEO.octa, glassMat, [.7, .95, .7], [-1.35, 2.55, 0]));
    parts.body.add(mesh(GEO.ico, glassMat, [.5, .5, .5], [0, 3.25, .05]), mesh(GEO.octa, core, [.3, .34, .14], [0, 2.05, 1.08]), mesh(GEO.box, core, [2.2, .05, .05], [0, 2.95, .6]));
    for (const sd of [-1, 1]) { const m = mesh(GEO.spike, glassMat, [.36, 1.2, .36], [sd * 1.5, 3.25, 0]); m.rotation.z = -sd * .4; parts.body.add(m); }
  } else if (type === 'glider') {
    parts.body = new THREE.Group(); o.add(parts.body);
    parts.body.add(mesh(GEO.octa, glassMat, [.55, .4, 1.5], [0, 1.15, 0]), mesh(GEO.octa, glassMat, [1.4, .08, .5], [0, 1.05, -.35]), mesh(GEO.octa, core, [.16, .14, .4], [0, 1.25, .55]));
    for (const sd of [-1, 1]) parts.body.add(mesh(GEO.box, glassMat, [.05, .3, 1.7], [sd * .38, .3, 0]), mesh(GEO.box, core, [.03, .03, 1.5], [sd * .38, .12, 0]));
    parts.line = mesh(GEO.box, new THREE.MeshBasicMaterial({ color: CHILLC.clone(), transparent: true, opacity: .5, fog: false }), [.25, .02, 22], [0, .06, 11]); parts.line.visible = false; o.add(parts.line);
  } else if (type === 'spire') {
    parts.body = new THREE.Group(); o.add(parts.body);
    parts.body.add(mesh(GEO.spike, glassMat, [1, 4.2, 1], [0, 2.1, 0]), mesh(GEO.octa, core, [.2, .4, .2], [0, 2.4, .42]));
    for (let i = 0; i < 4; i++) { const t = i / 4 * 6.283 + .4, m = mesh(GEO.spike, glassMat, [.4, 1.5, .4], [Math.cos(t) * .75, .6, Math.sin(t) * .75]); m.rotation.set(Math.sin(t) * .5, 0, -Math.cos(t) * .5); parts.body.add(m); }
    parts.line = mesh(GEO.box, new THREE.MeshBasicMaterial({ color: CHILLC.clone(), transparent: true, opacity: .5, fog: false }), [.08, .08, 22], [0, 2.4, 11]); parts.line.visible = false; o.add(parts.line);
  } else if (type === 'drifter') {
    parts.twirl = new THREE.Group(); parts.twirl.position.y = 6.2; o.add(parts.twirl);
    for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283, s = .55 + (i % 3) * .18; parts.twirl.add(mesh(GEO.ico, glassMat, [s, s * .7, s], [Math.cos(t) * .95, Math.sin(i * 1.7) * .25, Math.sin(t) * .95])); }
    parts.twirl.add(mesh(GEO.ico, core, [.42, .42, .42]));
    for (let i = 0; i < 5; i++) { const t = i / 5 * 6.283, m = mesh(GEO.spike, glassMat, [.18, .7, .18], [Math.cos(t) * .6, -.75, Math.sin(t) * .6]); m.rotation.x = Math.PI; parts.twirl.add(m); }
    parts.shadow = new THREE.Mesh(new THREE.RingGeometry(.6, 1.3, 32), new THREE.MeshBasicMaterial({ color: CHILLC.clone().multiplyScalar(.35), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    parts.shadow.rotation.x = -Math.PI / 2; parts.shadow.position.y = .05; parts.shadow.userData.skip = true; o.add(parts.shadow);
  }
  return { o, parts };
}
function spawnSpot() {
  if (G.walk && G.walk.open) return walkSpot();
  for (let i = 0; i < 40; i++) {
    const t = rnd(6.283), r = rnd(Math.min(9, lim() - 6), lim() - 3), x = Math.cos(t) * r, z = Math.sin(t) * r;
    if (Math.hypot(x - P.pos.x, z - P.pos.z) < 12) continue;
    if (pillars.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 1.6)) continue;
    return new THREE.Vector3(x, 0, z);
  }
  return new THREE.Vector3(rnd(-8, 8), 0, rnd(-8, 8));
}
function spawn(type, at) {
  const T = TYPES[type], hp = T.hp * DIFF[G.diff].hp * (1 + G.endless * .3) * (G.event === 2 ? 1.15 * 1.075 ** (chapter() + 4) : G.event ? 1.15 * 1.075 ** (chapter() - 1) : 1.055 ** (chapter() - 1));
  const core = new THREE.MeshBasicMaterial({ color: accentHot.clone() });
  const { o, parts } = buildEnemyMesh(type, core);
  const p = at ? at.clone() : spawnSpot();
  o.position.copy(p); scene.add(o);
  const bodies = [], glassSet = new Set(); o.traverse(m => { if (m.isMesh && (m.material === glassMat || m.userData.base)) { bodies.push(m); if (m.material === glassMat) glassSet.add(m.uuid); } });
  const e = { bodies, glassSet, type, ...T, maxHp: hp, hp, p, o, parts, core, spawn: .75, st: 'move', t: rnd(.3, 1.6), v: new THREE.Vector3(), yaw: 0, flash: 0, dead: false, stun: 0, kb: new THREE.Vector3(), phase: rnd(6) };
  enemies.push(e);
  fx.ring(p, .2, 3.2, .7, accentHot); fx.spark(v1.copy(p).setY(1.4), 14, accentHot, 5, .14, 0, .75);
  return e;
}
function spawnBoss(act) {
  const st = BOSS_FX[act] || BOSS_FX[act % 10]; fxC.setHex(st.c).multiplyScalar(1.9); orbC.copy(fxC); orbM.geometry = ORBG[st.orb]; G.orbT = st.tg;
  lzTube.material.uniforms.uC.value.copy(fxC); lzTube.material.uniforms.uM.value = MODE(); reticle.material.uniforms.uC.value.copy(fxC);
  const B = BOSSES[act], idx = B.type, hp = B.hp * DIFF[G.diff].hp * (1 + G.endless * .35);
  const o = new THREE.Group(), core = new THREE.MeshBasicMaterial({ color: accentHot.clone() }), parts = {};
  parts.spin = new THREE.Group(); parts.spin.position.y = 5.5; o.add(parts.spin);
  parts.body = new THREE.Group(); parts.spin.add(parts.body);
  parts.beams = [];
  if (B.ev !== undefined) {
    buildEvBoss(B.ev, parts, core, o);
    parts.aura = new THREE.Mesh(new THREE.RingGeometry(B.r + 2.7, B.r + 3, 72), new THREE.MeshBasicMaterial({ color: CHILLC.clone().multiplyScalar(.7), transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    parts.aura.rotation.x = -Math.PI / 2; o.add(parts.aura);
  }
  else if (B.ev2 !== undefined) {
    if (B.ev2 === 0) buildDeep(parts, core, o); else if (B.ev2 === 1) buildLightless(parts, core, o, false); else buildNight(parts, core, o);
    if (B.ev2 > 0) { parts.aura = new THREE.Mesh(new THREE.RingGeometry(B.r + 2.4, B.r + 2.7, 72), new THREE.MeshBasicMaterial({ color: CHILLC.clone().multiplyScalar(.7), transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); parts.aura.rotation.x = -Math.PI / 2; parts.aura.position.y = .06; parts.aura.userData.skip = true; o.add(parts.aura); }
  }
  else if (idx === 0) {
    parts.body.add(mesh(GEO.octa, glassMat, [2.5, 4.6, 2.5]), mesh(GEO.octa, core, [.7, 1.3, .7]));
    for (let i = 0; i < 2; i++) { const r = mesh(GEO.torus, core, [3 + i, 3 + i, 3 + i]); r.rotation.x = 1.2 + i; parts.body.add(r); }
    const rod = mesh(GEO.box, core, [.06, 60, .06], [0, 34, 0]); o.add(rod);
  } else if (idx === 1) {
    parts.body.add(mesh(GEO.dodeca, glassMat, [3, 3, 3]), mesh(GEO.ico, core, [1, 1, 1]));
    for (let i = 0; i < 6; i++) { const b = mesh(GEO.octa, glassMat, [.35, 2.4, .7]); const t = i / 6 * 6.283; b.position.set(Math.cos(t) * 4.6, Math.sin(t) * 4.6, 0); b.rotation.z = t - Math.PI / 2; parts.body.add(b); }
  } else {
    parts.body.add(mesh(GEO.ico, glassMat, [3, 3, 3]), mesh(GEO.octa, core, [1.1, 1.1, 1.1]));
    parts.rings = [];
    for (let i = 0; i < 3; i++) { const r = mesh(GEO.torus, core, [3.2 + i * 1.1, 3.2 + i * 1.1, 3.2 + i * 1.1]); parts.spin.add(r); parts.rings.push(r); }
    parts.hand = mesh(GEO.box, core, [.14, 5.4, .14], [0, 2.7, 0]); const hg = new THREE.Group(); hg.add(parts.hand); parts.hg = hg; parts.spin.add(hg);
  }
  for (let i = 0; i < 3; i++) parts.beams.push(makeSweep(o));
  const p = new THREE.Vector3(0, 0, -10); o.position.copy(p); scene.add(o);
  const bodies = [], glassSet = new Set(); o.traverse(m => { if (m.isMesh && m.material === glassMat) { bodies.push(m); glassSet.add(m.uuid); } });
  const e = { ev: B.ev, bodies, glassSet, type: 'boss', boss: idx, name: B.name, hp, maxHp: hp, r: B.r, cy: 5.5, speed: 3, dmg: 18, score: 5000, p, o, parts, core, spawn: 1.6, st: 'idle', t: 1.8, i: 0, v: new THREE.Vector3(), yaw: 0, flash: 0, dead: false, stun: 0, kb: new THREE.Vector3(), moves: B.moves, up: 0, phase: 0 };
  if (B.ev !== undefined) e.coreC = fxC.clone();
  if (B.ev2 !== undefined) { e.coreC = fxC.clone(); ff2SpawnBoss(B, e); }
  enemies.push(e); G.boss = e; G.bossT0 = G.time;
  $('boss').classList.add('on'); $('bossn').textContent = B.name;
  fx.ring(p, 1, 22, 1.4, accentHot); audio.warn(); banner(B.name, B.ev2 !== undefined ? 'FROSTFALL II BOSS' : B.ev !== undefined ? 'FROSTFALL BOSS' : 'BOSS'); hint(B.ev2 !== undefined ? FF2_HINT[B.ev2] : B.ev !== undefined ? EV_HINT[B.ev] : 'Purple spikes can\'t be slashed, and bosses fire them if you stay close. Keep moving away from the laser: it jams your Hold charge.');
  audio.setKey(G.act, 1);
  return e;
}

/* ---------- orbs, shockwaves ---------- */
const ON = 320;
const orbM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), ON);
orbM.frustumCulled = false; orbM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); orbM.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(orbM);
const hardM = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ color: HARD, fog: false }), ON);
hardM.frustumCulled = false; hardM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(hardM);
const orbs = []; for (let i = 0; i < ON; i++) orbs.push({ a: false, p: new THREE.Vector3(), v: new THREE.Vector3(), l: 0, friend: false, frozen: false, dmg: 8, r: .36 });
let oi = 0;
function orb(p, v, dmg = 8, hard = false) { const o = orbs[oi]; oi = (oi + 1) % ON; o.a = true; o.chill = false; o.hard = hard; o.r = hard ? .62 : .36; o.turn = 0; o.hang = 0; o.p.copy(p); o.v.copy(v); o.l = 7; o.friend = false; o.frozen = false; o.dmg = dmg * DIFF[G.diff].dmg; return o; }
const waves = [];
const orbC = new THREE.Color(), fxC = new THREE.Color();
const BOSS_FX = [
  { c: 0xffc46a, orb: 'bead', tg: 0 }, { c: 0xff4a1c, orb: 'blade', tg: -7 }, { c: 0xb8f0ff, orb: 'ring', tg: 0 }, { c: 0x9fe8ff, orb: 'shard', tg: 6 }, { c: 0xff8a3c, orb: 'cube', tg: 5 },
  { c: 0xfff04a, orb: 'petal', tg: 0 }, { c: 0x3cf0d8, orb: 'bead', tg: -8 }, { c: 0x9dff3a, orb: 'cube', tg: 0 }, { c: 0xe8eef8, orb: 'bead', tg: 9 }, { c: 0xffd98a, orb: 'hand', tg: 0 },
  { c: 0xa8ecff, orb: 'icicle', tg: -4 }, { c: 0xdcecff, orb: 'hail', tg: -10 }, { c: 0x8affc8, orb: 'flake', tg: 0 }, { c: 0x6fd0ff, orb: 'icicle', tg: -6 }, { c: 0xffd2a8, orb: 'drop', tg: -9 },
];
const MODE = () => ((G.act >= MAIN && G.act < MAIN + 5) || G.act >= MAIN + 6 ? 10 : G.act % 10);
const ORBG = {
  bead: new THREE.IcosahedronGeometry(1, 1), blade: new THREE.OctahedronGeometry(1).scale(.3, 2.1, .3), ring: new THREE.TorusGeometry(1, .24, 6, 18).rotateX(Math.PI / 2),
  shard: new THREE.TetrahedronGeometry(1.25).scale(.6, 1.7, .6), cube: new THREE.BoxGeometry(1.3, 1.3, 1.3), petal: new THREE.OctahedronGeometry(1).scale(.95, 1.5, .16), hand: new THREE.BoxGeometry(.2, 3, .2),
  icicle: new THREE.ConeGeometry(.5, 2.6, 5), hail: new THREE.DodecahedronGeometry(1.05), flake: new THREE.OctahedronGeometry(1).scale(1.5, 1.5, .14), drop: new THREE.IcosahedronGeometry(1, 1).scale(.78, 1.35, .78),
};
const PAT = `float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n1(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float pat(int m,float x,float y,float t){float a;
 if(m==0){float k=step(.8,fract(x*.45));a=exp(-y*4.)+k*(1.-y)*1.3;}
 else if(m==1){float h=.42+.5*n1(vec2(x*1.1,t*4.));a=smoothstep(h,h-.45,y)*(.7+.6*n1(vec2(x*2.,y*3.-t*6.)));}
 else if(m==2){a=pow(.5+.5*sin(y*17.-t*12.+sin(x*.5)*2.),3.)*(1.-y)*1.5;}
 else if(m==3){float k=abs(fract(x*.32)-.5)*2.;float d=k-y;a=smoothstep(-.02,.04,d)*.42+exp(-d*d*220.)*1.3;}
 else if(m==4){a=n1(vec2(x*.8,y*3.-t*2.2))*(1.-y)*1.6+exp(-y*6.)*.4;}
 else if(m==5){float k=fract(x*.7+t*2.);float d=k-y;a=smoothstep(-.01,.03,d)*.35+exp(-d*d*180.)*1.2;}
 else if(m==6){float h=.56+.2*sin(x*.6+t*4.)+.1*sin(x*1.7-t*6.);float d=h-y;a=smoothstep(-.02,.1,d)*.4+exp(-d*d*150.)*1.1;}
 else if(m==7){a=step(.5,n1(vec2(floor(x*2.5),floor(y*9.)+floor(t*16.))))*(1.-y*.6)*1.2;}
 else if(m==8){a=smoothstep(.74,.15,y)*.55+exp(-pow((y-.74)*12.,2.))*.9+pow(.5+.5*sin(x*.4-t*3.),8.)*.5;}
 else if(m==9){float k=step(.92,fract(x*.21));float k2=step(.86,fract(x*1.05));a=k*1.5+k2*step(y,.35)+exp(-y*5.)*.45;}
 else{float k=abs(fract(x*.55)-.5)*2.;float h=.2+.6*k*k*(.55+.45*n1(vec2(floor(x*.55),3.)));float d=h-y;a=smoothstep(-.01,.05,d)*.45+exp(-d*d*300.)*1.4+exp(-y*7.)*.3+step(.985,n1(vec2(x*9.,t*20.)))*(1.-y);}
 return a;}`;
const waveG = new THREE.CylinderGeometry(1, 1, 1.2, 96, 1, true);
const waveMat = (col, mode) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  uniforms: { uC: { value: col.clone() }, uA: { value: 1 }, uM: { value: mode }, uT: beamT, uS: { value: 90 } },
  vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform vec3 uC;uniform float uA,uT,uS;uniform int uM;varying vec2 vU;${PAT}
   void main(){float a=pat(uM,vU.x*uS,vU.y,uT)*uA;gl_FragColor=vec4((uC+vec3(.5)*a*a)*a,clamp(a,0.,1.));}`,
});
function shockwave(p, speed, max, dmg, tall = false, r0 = .5) { const m = new THREE.Mesh(waveG, waveMat(tall ? HARD : fxC, MODE())); m.position.set(p.x, tall ? 1.2 : .6, p.z); scene.add(m); waves.push({ tall, m, c: p.clone(), r: r0, speed, max, dmg: dmg * DIFF[G.diff].dmg, hit: false }); }
const tele = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false, fog: false }));
tele.rotation.x = -Math.PI / 2; tele.position.y = .05; tele.visible = false; scene.add(tele);

/* ---------- combat ---------- */
const nums = [];
function number(p, txt, big = false, col = '#fff') { if (nums.length > 60) nums.shift(); nums.push({ p: p.clone(), txt, t: 0, big, col, dx: rnd(-22, 22) }); }
function addTrauma(x) { trauma = Math.min(1, trauma + x); }
function aimDir(out) { return out.set(0, 0, -1).applyQuaternion(camera.quaternion); }
function center(e, out) { return out.set(e.p.x, e.p.y + e.cy, e.p.z); }

function addStyle(x) { style = clamp(style + x, 0, 125); comboT = 3; if (style >= 110) achieve('ss'); }
function damage0(e, amt, opt = {}) {
  if (e.dead || e.spawn > 0) return false;
  if (e.under && !opt.strike) return false;
  if (e.type === 'bulwark' && !opt.strike && !opt.ignoreShield) {
    v1.set(P.pos.x - e.p.x, 0, P.pos.z - e.p.z).normalize();
    if (v1.dot(v2.set(Math.sin(e.yaw), 0, Math.cos(e.yaw))) > .25) {
      audio.block(); center(e, v3); v3.addScaledVector(v1, 1.6); fx.spark(v3, 10, WHITE, 8, .08); number(v3, 'BLOCKED', false, '#9fd8ff');
      return false;
    }
  }
  if (e.type === 'knight' && !e.shieldOff) {
    if (opt.strike) breakKnight(e);
    else { v1.set(P.pos.x - e.p.x, 0, P.pos.z - e.p.z).normalize(); if (v1.dot(v2.set(Math.sin(e.yaw), 0, Math.cos(e.yaw))) > .45) { e.blocks = (e.blocks || 0) + 1; if (e.blocks >= 14) { breakKnight(e); return false; } audio.block(); center(e, v3); v3.addScaledVector(v1, 1.6); fx.spark(v3, 10, CHILLC, 8, .08); number(v3, 'BLOCKED', false, '#9fd8ff'); return false; } }
  }
  if (e.type === 'wraith' && e.ghost && !opt.strike) amt *= .25;
  if (e.frozenT > 0) amt *= 1.25;
  if (e.ev2 === 2) amt *= e.vulT > 0 ? 2 : e.crownUp ? .5 : 1;
  if (e.ev2 === 0 && e.shallow) amt *= .55;
  if (e.ev2 === 1) {
    if (e.echoT > 0) e.echoT = Math.min(e.echoT, .01);
    if (!inLight(e.p.x, e.p.z, e.r * .5) || e.parts.lb.position.y < -3) { // only the light can hurt it
      if (!opt.tick && G.t - (e.immT || -9) > .3) { e.immT = G.t; number(center(e, new THREE.Vector3()), 'DARK', false, '#7d8aa0'); fx.spark(v1.set(e.p.x, 5, e.p.z), 6, RIMC, 3, .08, 0, .4); if (!G.llHint) { G.llHint = 1; hint('Lightless only takes damage in the <b>light</b>. Lure it to a lit crystal — the light burns it.'); } }
      return false;
    }
    amt *= 1.25;
  }
  if (e.boss !== undefined && !opt.strike && !opt.remote) amt *= P.S.bossDmg;
  if (e.puppet) { // the partner's screen owns this boss: show the hit here and send it over
    e.flash = 1; e.bodies.forEach(m => { m.material = flashMat; }); e.flashT = .05; e.lastHit = G.t; e.hp = Math.max(1, e.hp - amt);
    number(center(e, new THREE.Vector3()), Math.round(amt), amt >= 120); addStyle(opt.strike ? 1.4 : 2.6); G.score += Math.round(amt * mult());
    net.send({ t: 'dmg', i: G.duo.bossI, a: Math.round(amt), s: !!opt.strike }); return true;
  }
  if (amt >= 500) achieve('heavy');
  e.hp -= amt; e.flash = 1; e.bodies.forEach(m => { m.material = flashMat; }); e.flashT = .05;
  if (!e.boss && e.hp < e.maxHp * .7) e.stun = Math.max(e.stun, .08);
  const c = center(e, new THREE.Vector3());
  if (opt.tick) { e.numAcc = (e.numAcc || 0) + amt; if (G.t - (e.numT || -9) > .35 || e.hp <= 0) { number(c, Math.round(e.numAcc), e.numAcc >= 120); e.numAcc = 0; e.numT = G.t; } }
  else number(c, Math.round(amt), amt >= 120);
  if (amt > G.bestHit) G.bestHit = Math.round(amt);
  if (!opt.remote) { addStyle(opt.strike ? 1.4 : 2.6); G.score += Math.round(amt * mult()); }
  $('xh').classList.remove('hit'); void $('xh').offsetWidth; $('xh').classList.add('hit');
  if (e.hp <= 0) kill(e, opt);
  return true;
}
const mult = () => 1 + rankIdx() * .5;
function rankIdx() { return style >= 110 ? 5 : style >= 85 ? 4 : style >= 62 ? 3 : style >= 40 ? 2 : style >= 18 ? 1 : 0; }
function breakKnight(e) {
  e.shieldOff = true; e.parts.shield.visible = false; audio.shatter(8); center(e, v1); v1.y += .3;
  fx.burst(v1, 26, CHILLC, 12, .24); fx.spark(v1, 24, SNOWC, 9, .1, 6, .7); number(v1, 'SHIELD BROKEN', true, '#9fd8ff'); e.st = 'rest'; e.t = .6;
}
function kill(e, opt = {}) {
  e.dead = true; const S = P.S;
  G.kills++; combo++; comboT = 3; addStyle(7); if (combo >= 20) achieve('combo20');
  achieve('first'); lifeKills++; if (lifeKills % 10 === 0) store.set('lifekills', lifeKills); if (lifeKills >= 1000) { store.set('lifekills', lifeKills); achieve('k1000'); } if (lifeKills >= 5000) achieve('k5000');
  if (snap && opt.strike) { snap.kills = (snap.kills || 0) + 1; if (snap.kills >= 5) achieve('chain'); }
  G.score += Math.round(e.score * mult());
  const c = center(e, new THREE.Vector3());
  if (e.boss !== undefined) { bossDeath(e, c); return; }
  const col = accentHot;
  const sliced = (opt.blade || opt.strike) && !opt.gun;
  if (isFF2() && opt.strike && e.boss === undefined && !G.noSplit && e.type !== 'echo') freezeStatue(e);
  else if (sliced) {
    const n = opt.cutN ? opt.cutN.clone() : new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
    sliceEnemy(e, n, c); fx.burst(c, 9, col, 10, .2, opt.dir || null);
  } else { fx.burst(c, 40, col, 12, .2, opt.dir || null); fx.burst(c, 10, col, 8, .32, opt.dir || null); }
  fx.burst(c, 6, ICE, 15, .14); fx.spark(c, 18, col, 13, .1); fx.streak(c, 26, v1.set(0, .3, 0), 1, col, 30, .4, .03); fx.star(c, 8, col, .2); fx.flash(c, col, 34, .22);
  fx.ring(e.p, .3, 4.5, .35, col);
  if (G.event) { fx.burst(c, 10, CHILLC, 12, .17); fx.spark(c, 18, SNOWC, 7, .08, 3, 1); fx.ring(e.p, .2, 3, .3, CHILLC); }
  audio.kill();
  gainMeter(opt.blade ? 12 : opt.strike && !opt.gun ? 7 : 1.5);
  P.hp = Math.min(S.maxHp, P.hp + 2.5);
  if (opt.strike) {
    if (S.steal) P.hp = Math.min(S.maxHp, P.hp + S.steal);
    if (S.chain) { fx.ring(c, .5, 9, .4, ICE); fx.airCrack(c, 5, 3, .03, .8); enemies.forEach(o => { if (!o.dead && o !== e && o.p.distanceTo(e.p) < 8) { o.hp -= 40 * S.chain; o.flash = 1; if (o.hp <= 0) kill(o, { strike: true }); } }); }
  } else if (opt.blade && S.reloadKill) { P.ammo = magOf(); P.reload = 0; }
  if (opt.reap) { P.hp = Math.min(S.maxHp, P.hp + 4); fx.spark(c, 8, ICE, 4, .08, -3, .6); }
  if (!e.statue) scene.remove(e.o);
  if (e.type === 'lantern') G.darkK = Math.min(.36, (G.darkK || 0) + .12);
  if (e.type === 'frag' && !G.noSplit) { for (let i = 0; i < 3; i++) { const a = i * 2.09 + rnd(.5), f = spawn('flake', new THREE.Vector3(e.p.x + Math.cos(a) * 1.4, 0, e.p.z + Math.sin(a) * 1.4)); f.spawn = .35; f.kb.set(Math.cos(a) * 9, 0, Math.sin(a) * 9); } fx.burst(c, 14, CHILLC, 10, .16); }
  if (!snap && aliveCount() === 0 && G.pulse >= G.pulses.length) { killSlow = 1.1; }
  else if (!snap) { killSlow = Math.max(killSlow, .12); hitstop = Math.max(hitstop, .045); }
}
const aliveCount = () => enemies.reduce((n, e) => n + (e.dead ? 0 : 1), 0);
function bossDeath(e, c) {
  if (e.duo) { duoBossDeath(e, c); return; }
  G.bossReward = true;
  if (G.speedrun) { const el = $('srsplit'); el.textContent = `${ACTS[G.act].tag} · ${srFmt(G.srT * 1000)}`; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
  if (G.act === 0) achieve('boss1');
  if (G.time - (G.bossT0 || 0) < 30) achieve('quick');
  if (G.event) { achieve('evboss'); if (!G.bossHit) achieve('evghost'); }
  if (!G.bossHit) achieve('nohit');
  if (!G.bossShot) achieve('blade');
  if (G.oneHp) achieve('oneboss');
  if (isFF2()) { earn(40 + (G.act - FF2) * 15); ev2BossDone(G.act - FF2); fx.spark(c, 160, SNOWC, 16, .16, 3, 2.2); enemies.forEach(o => { if (o.type === 'echo') echoPoof(o); }); }
  else if (G.event) { earn(25 + (G.act - MAIN) * 10); if (evOk()) { const k = G.act - MAIN, t = G.time - (G.bossT0 || 0); if (!G.bossHit) ev.boss[k] = 1; if (!ev.bossT[k] || t < ev.bossT[k]) ev.bossT[k] = Math.round(t * 10) / 10; evCheck(); } fx.spark(c, 160, SNOWC, 16, .16, 3, 2.2); }
  else earn(15 + G.act * 5);
  hideLaser(); resetOrbs(); afterSnap = 2.2; addTrauma(1); G.boss = null; $('boss').classList.remove('on'); P.hp = P.S.maxHp;
  audio.shatter(30); audio.setKey(G.act, 0);
  for (let i = 0; i < 6; i++) setTimeout(() => { const q = c.clone().add(new THREE.Vector3(rnd(-4, 4), rnd(-3, 3), rnd(-4, 4))); fx.airCrack(q, 8, 8, .06, 1.4); fx.burst(q, 40, accentHot, 18, .55); fx.spark(q, 50, ICE, 22, .16); fx.flash(q, ICE, 200, .4); }, i * 90);
  orbs.forEach(o => { o.a = false; }); floorShock(e.p, 2.2); crackTarget = 0; crackV = .9; shatterV = 1; rippleT = 0; rippleAmt = .06; invertT = .08;
  e.parts.beams.forEach(b => { b.visible = false; }); tele.visible = false;
  fx.star(c, 44, ICE, .5); fx.streak(c, 160, v1.set(0, .1, 0), 1, accentHot, 46, .9, .05);
  scene.remove(e.o);
  G.noSplit = true; enemies.forEach(o => { if (!o.dead && o !== e) { o.hp = 0; kill(o, { strike: true }); } }); G.noSplit = false;
}
const BOSS_CAP = Infinity; // main game: a big enough Aftershock can take a boss down in one go
// Frostfall bosses wear an ice ward: one Aftershock can only take 20% of their health
const bossCap = e => (e && (e.ev !== undefined || e.ev2 !== undefined) ? .2 : e && e.duo ? .15 : BOSS_CAP);
const jamK = () => (P.slowT > 0 ? .12 : 1);
function gainMeter(x) { if (G.duo && G.duo.role === 'guest') { net.send({ t: 'gain', x: x * P.S.meterGain * jamK() }); return; } P.meter = Math.min(P.S.maxMeter, P.meter + x * P.S.meterGain * jamK()); }
function floorShock(p, str) { const s = shock[shockI]; shockI = (shockI + 1) % 4; s.set(p.x, p.z, G.t, str); }

/* stored hits */
function addStrike(target, point, dmg, type, orbRef, cutN = null) {
  if (strikes.length >= 110) return;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(6), rnd(6), rnd(6)));
  strikes.push({ cutN, t: target, local: point.clone().sub(target ? target.p : new THREE.Vector3()), world: point.clone(), quat: q, len: type === 'shot' ? rnd(.7, 1) : rnd(1.3, 2.3), age: 0, dmg, type, orb: orbRef });
  fx.spark(point, 5, ICE, 4, .06, 0, .6); fx.airCrack(point, 2, .8, .012, 2.2, 0);
  audio.hit(1.6);
}
function startHold() {
  achieve('hold');
  holding = true; audio.hold(true); $('app').classList.add('holding'); post.uHoldR.value = 0; rippleT = 0; rippleAmt = .018;
}
function releaseHold() {
  holding = false; $('app').classList.remove('holding');
  if (apHas('paradox') && !G.duo) { G.debt = 4; $('app').classList.add('debt'); }
  fx.thawArcs(); fx.thawTracers();
  P.uses++; P.useT = 4;
  if (P.uses >= P.S.holdUses) { P.uses = 0; P.useT = 0; P.qCd = P.S.qCd; } else P.qCd = .35;
  if (!strikes.length) { audio.hold(false); return; }
  const n = strikes.length;
  snap = { dealt: new Map(), echoes: [], boss: 0, phase: 0, t: 0, i: 0, n, gap: clamp(.5 / n, .018, .075), next: 0, sum: 0 };
  $('app').classList.add('snapping');
  audio.mute(true); audio.crack();
  crackTarget = .26; invertT = .05; addTrauma(.25);
  // centre the crack on where the hits are
  const a = new THREE.Vector3(); strikes.forEach(s => a.add(s.world)); a.divideScalar(n).project(camera);
  if (a.z < 1) snapCenter.set(clamp(a.x * .5 + .5, .25, .75), clamp(a.y * .5 + .5, .25, .75)); else snapCenter.set(.5, .5);
}
const tA2 = new THREE.Color();
function detonate(s, i) {
  const S = P.S, m = (1 + Math.min(i, 22) * .07) * S.strikeMul;
  const p = s.world;
  if (s.type === 'orb') {
    const o = s.orb; o.frozen = false; o.friend = true; o.l = 4;
    let best = null, bd = 1e9; enemies.forEach(e => { if (e.dead) return; const d = e.p.distanceTo(o.p); if (d < bd) { bd = d; best = e; } });
    if (best) o.v.copy(center(best, v1)).sub(o.p).normalize().multiplyScalar(58); o.dmg = 55 * m;
  } else if (s.t && !s.t.dead) {
    let dmg = s.dmg * m * (s.echoHit ? S.echo : 1);
    s.t.stun = Math.max(s.t.stun, .5);
    if (s.t.boss !== undefined) { const take = Math.min(dmg, Math.max(s.t.maxHp * bossCap(s.t) - snap.boss, s.t.maxHp * .002)); snap.boss += take; dmg = take; }
    s.t.kb.addScaledVector(v1.copy(s.t.p).sub(P.pos).setY(0).normalize(), 3.5);
    damage(s.t, dmg, { strike: true, gun: s.type === 'shot', cutN: s.cutN || undefined });
    snap.sum += dmg;
    if (s.echoHit) { fx.star(p, 2.4, tA2.copy(ICE).multiplyScalar(.6), .1); fx.streak(p, 5, v1.set(0, 0, 0), 1, ICE, 18, .22); audio.hit(1.9); return; }
    snap.dealt.set(s.t, (snap.dealt.get(s.t) || 0) + dmg);
  }
  fx.airCrack(p, 2 + (i % 2), 1.7 + Math.min(i, 20) * .1, .018, .7);
  if (i < 16 || i % 2) { fx.streak(p, 7, v1.set(0, 0, 0), 1, ICE, 26, .28); fx.burst(p, 3, ICE, 9, .12); }
  fx.star(p, 3.4, ICE, .1); cutScreen(.7);
  if (i % 3 === 0) fx.flash(p, ICE, 26, .12);
  audio.strike(i); addTrauma(.09);
}
function updateSnap(dt) {
  const s = snap; s.t += dt;
  if (s.phase === 0) { if (s.t > .3) { s.phase = 1; s.t = 0; s.next = 0; } return; }
  if (s.phase === 1) {
    s.next -= dt;
    while (s.next <= 0 && s.i < strikes.length) {
      detonate(strikes[s.i], s.i); s.i++; s.next += s.gap;
      crackTarget = .26 + .62 * s.i / s.n;
    }
    for (let k = s.echoes.length - 1; k >= 0; k--) { const q = s.echoes[k]; q.t -= dt; if (q.t <= 0) { s.echoes.splice(k, 1); detonate(q.s, q.i); } }
    if (s.i >= strikes.length && !s.echoes.length) { s.phase = 2; s.t = 0; finale(); }
    return;
  }
  if (s.t > .12) { snap = null; $('app').classList.remove('snapping'); }
}
function finale() {
  if (snap.n >= 10) achieve('a10'); if (snap.n >= 25) achieve('a25'); if (snap.n >= 50) achieve('a50'); if (snap.n >= 75) achieve('a75'); if (snap.sum >= 10000) achieve('dmg10k');
  if (G.event && evOk() && snap.n > ev.stack) { ev.stack = snap.n; evCheck(); }
  if (inv.eq.fx === 'hoarfrost' && owned('fx', 'hoarfrost')) { audio.chime(); const q = v1.copy(camera.position).addScaledVector(aimDir(v2), 11); fx.spark(q, 40 + Math.min(snap.n, 40), SNOWC, 10, .07, 1.5, 1.8); }
  const n = snap.n, S = P.S, k = clamp(.45 + n / 10, .45, 1);
  audio.mute(false); audio.hold(false); audio.shatter(n);
  crackV = k; crackTarget = 0; shatterV = k; rippleT = 0; rippleAmt = .045 * k + .01; invertT = .07;
  addTrauma(.8 * k + .2); afterSnap = .55 + k * .6; P.inv = Math.max(P.inv, G.boss ? .3 : .6);
  floorShock(P.pos, 1 + k); fx.ring(P.pos, 1, 34, 1, ICE); fx.ring(P.pos, .5, 20, .7, WHITE);
  const dir = aimDir(new THREE.Vector3()), eye = camera.position;
  fx.airCrack(v1.copy(eye).addScaledVector(dir, 10), 8, 9 * k + 3, .035, 1.1);
  const wave = (18 + n * 5) * S.shock, gunOnly = strikes.every(s => s.type === 'shot');
  enemies.forEach(e => {
    if (e.dead) return; const d = e.p.distanceTo(P.pos); if (d > 26) return;
    e.kb.add(v1.copy(e.p).sub(P.pos).setY(0).normalize().multiplyScalar(lerp(30, 8, d / 26) * k * (e.boss !== undefined ? 0 : 1)));
    { let w = wave * (1 - d / 40); if (e.boss !== undefined) w = Math.min(w, Math.max(e.maxHp * bossCap(e) - snap.boss, 0)); if (w > 0) damage(e, w, { strike: true, gun: gunOnly }); } e.stun = Math.max(e.stun, .9);
  });
  orbs.forEach(o => { if (o.a && !o.friend && !o.hard && o.p.distanceTo(P.pos) < 26) { fx.spark(o.p, 5, accentHot, 7, .1); o.a = false; } });
  if (G.boss && G.boss.ev !== undefined && snap.boss >= G.boss.maxHp * .195) { const b = G.boss; attackName('ICE WARD'); fx.ring(b.p, b.r + 1, b.r + 5, .6, CHILLC); fx.spark(v1.set(b.p.x, 5.5 + b.up, b.p.z), 40, SNOWC, 10, .12, 0, .7); audio.freeze(); }
  if (n > G.bestChain) G.bestChain = n;
  const total = Math.round(snap.sum);
  if (n >= 3) { $('after').innerHTML = `<b>${n} HIT${n > 1 ? 'S' : ''}</b><span>${total.toLocaleString()} DAMAGE</span>`; $('after').classList.remove('on'); void $('after').offsetWidth; $('after').classList.add('on'); }
  if (snap.sum >= 10000) achieve('dmg10k');
  if (S.echo > 0 && !G.boss) G.echoBreak = { t: .6, k, dealt: snap.dealt, echo: S.echo };
  else if (S.echo > 0) G.echoBreak = { t: .6, k, dealt: snap.dealt, echo: S.echo, boss: snap.boss };
  strikes = []; fx.drawStrikes(strikes, 0);
}
function echoBreak(eb) {
  // the second, smaller blast: the cracks split into more pieces and break again
  const k = eb.k * .65;
  audio.shatter(6); fineT = 1; if (inv.eq.fx === 'hoarfrost' && owned('fx', 'hoarfrost')) { audio.chime(); fx.spark(v1.copy(camera.position).addScaledVector(aimDir(v2), 10), 30, SNOWC, 8, .07, 1.5, 1.5); } shatterV = Math.max(shatterV, k * .8); rippleT = 0; rippleAmt = .03 * k + .006; invertT = .04;
  addTrauma(.45 * k + .1); floorShock(P.pos, .6 + k); fx.ring(P.pos, .8, 22, .8, ICE);
  const dir = aimDir(new THREE.Vector3());
  fx.airCrack(v1.copy(camera.position).addScaledVector(dir, 9), 10, 6 * k + 2, .022, .9);
  let bossLeft = eb.boss !== undefined && G.boss ? Math.max(G.boss.maxHp * bossCap(G.boss) * eb.echo - 0, 0) : 0;
  for (const [e, dealt] of eb.dealt) {
    if (e.dead || dealt <= 0) continue; let d = dealt * eb.echo;
    if (e.boss !== undefined) { d = Math.min(d, bossLeft); bossLeft -= d; if (d <= 0) continue; }
    const c = center(e, new THREE.Vector3()); fx.star(c, 5, ICE, .14); fx.streak(c, 10, v2.set(0, 0, 0), 1, ICE, 20, .26);
    if (e.boss === undefined) e.kb.add(v2.copy(e.p).sub(P.pos).setY(0).normalize().multiplyScalar(8));
    damage(e, d, { strike: true });
  }
}
let fineT = 0;

function cutScreen(amt, angle) {
  const a = angle ?? rnd(-.9, .9); post.uCut.value.set(-Math.sin(a), Math.cos(a), rnd(-.12, .12)); G.cut = Math.max(G.cut || 0, amt);
}
function slash() {
  const S = P.S, wk = curM(), W = MELEE[wk];
  P.step = G.t - P.lastSlash > (wk === 'mace' ? 1.2 : .75) ? 0 : (P.step + 1) % 3; P.lastSlash = G.t; P.slashN = (P.slashN || 0) + 1;
  const twin = S.twin && P.slashN % 5 === 0;
  const third = P.step === 2 && !holding;
  P.slashCd = (holding ? .16 : third ? .42 : .28) * S.swing * (holding ? Math.sqrt(W.cd) : W.cd); P.side *= -1; P.swing = 1;
  const spin = third && wk === 'scythe', slam = third && (wk === 'mace' || wk === 'windburst');
  // Windburst: a hit while falling (before you land) smashes harder the further you fell
  const fallH = (P.peak || 0) - P.pos.y, windK = wk === 'windburst' && !P.grounded && P.vel.y < -1.5 && fallH > .7 ? Math.min(1.6 + fallH * .45, 6) : 0; let windHit = false;
  const roll = spin ? P.side * .08 : third ? (P.side * .12 + 1.45) : P.side * rnd(.12, .5);
  P.roll = roll;
  const hitDmg = (third ? S.blade * 1.6 : S.blade) * W.dmg * (P.grounded ? 1 : S.airBlade), rangeX = (third ? 1.4 : 0) + W.range + (spin ? 1 : 0);
  const frostB = skinOn('bs');
  if (spin) { for (let i = 0; i < 3; i++) later(i * .05, () => fx.arc(roll + i * .05, P.side, holding, 1.55 + i * .12, true, false)); fx.ring(v1.copy(P.pos).setY(.9), 1, S.range + rangeX + 1, .3, ICE); audio.reap(); }
  else fx.arc(roll, third ? -1 : P.side, holding, (third ? 1.28 : 1) * W.arc, third, frostB);
  if (twin) later(.09, () => fx.arc(-roll, third ? 1 : -P.side, false, (third ? 1.2 : .95) * W.arc, true, frostB));
  if (wk === 'mace' || wk === 'windburst' || wk === 'greatsword') audio.mace(third); else audio.slash(P.side > 0 ? 1 : 0, third);
  addTrauma(third ? .16 : .05); fovKick = Math.max(fovKick, third ? 5 : 1.6);
  const cutN = new THREE.Vector3(-Math.sin(roll), Math.cos(roll), 0).applyQuaternion(camera.quaternion);
  const tang = new THREE.Vector3(Math.cos(roll), Math.sin(roll), 0).applyQuaternion(camera.quaternion).multiplyScalar(P.side);
  const eye = camera.position, dir = aimDir(new THREE.Vector3());
  const flat = v2.set(dir.x, 0, dir.z).normalize().clone();
  if (frostB) { // Frostbite leaves a line of ice crystals hanging along the cut
    for (let i = -2; i <= 2; i++) { const q = eye.clone().addScaledVector(dir, 2.4 + Math.abs(i) * .15).addScaledVector(tang, i * .55 * (third ? 1.3 : 1)); fx.burst(q, 2, CHILLC, 2.5, .07, tang); fx.spark(q, 3, SNOWC, 1.5, .05, 1.2, .8); }
    audio.frostSlash();
  }
  let hit = 0;
  for (const e of enemies) {
    if (e.dead || e.spawn > 0 || e.under) continue;
    if (e.type === 'drifter' && P.pos.y < 1.4) continue; // it floats out of reach unless you jump
    const to = new THREE.Vector3(e.p.x - P.pos.x, 0, e.p.z - P.pos.z), d = to.length();
    if (d - e.r > S.range + rangeX) continue;
    if (d > .01 && to.normalize().dot(flat) < (spin ? -1.01 : S.cone + W.cone)) continue;
    if (e.boss !== undefined && P.pos.y > 12) continue;
    const c = center(e, new THREE.Vector3());
    if (e.boss !== undefined) c.set(e.p.x, Math.min(P.pos.y + 1.7, 7), e.p.z).addScaledVector(to, -Math.min(e.r, d));
    hit++;
    if (holding) { addStrike(e, c, S.blade * W.dmg, 'slash', null, cutN); gainMeter(.8); fx.star(c, 2.6, ICE, .1); }
    else {
      const mo = { dir: flat, blade: true, cutN, ignoreShield: wk === 'mace' || wk === 'windburst' || !!windK, reap: wk === 'scythe' };
      // daggers stab twice as hard from behind, and their third stab is a flurry
      const back = wk === 'dagger' && e.boss === undefined && Math.sin(e.yaw) * (P.pos.x - e.p.x) + Math.cos(e.yaw) * (P.pos.z - e.p.z) < 0, hd = hitDmg * (back ? 2 : 1) * (windK || 1);
      if (wk === 'claws') P.hp = Math.min(S.maxHp, P.hp + 1.3);
      if (windK) windHit = true;
      if (back) { number(v3.copy(c).setY(c.y + 1), 'BACKSTAB', false, '#ffd36a'); }
      if (third && (wk === 'dagger' || wk === 'claws')) for (const t of [.07, .14]) later(t, () => { if (!e.dead && damage(e, hd * .6, mo)) { fx.star(center(e, v3), 2.6, ICE, .08, rnd(3)); audio.cut(); } });
      if (twin) later(.09, () => { if (!e.dead && damage(e, hd, mo)) { const q = center(e, new THREE.Vector3()); fx.star(q, 4, ICE, .12, -roll); audio.cut(); } });
      if (damage(e, hd, mo)) {
        if (wk === 'mace' || wk === 'windburst') { fx.burst(c, 6, accentHot, 9, .2); fx.ring(c, .2, 2.4, .22, ICE); if (e.boss === undefined) e.stun = Math.max(e.stun, .6); }
        fx.spark(c, 8, ICE, 10, .08, 8); fx.burst(c, 3, accentHot, 8, .14, flat); fx.star(c, third ? 5 : 3.2, ICE, .12, roll);
        if (frostB) { fx.burst(c, 7, CHILLC, 10, .15, tang); fx.spark(c, 10, SNOWC, 6, .06, 2, .9); }
        fx.streak(c, 13, tang, .4, ICE, 28, .24); fx.streak(c, 8, tang.clone().negate(), .4, accentHot, 18, .2);
        audio.hit(1); audio.cut(); gainMeter(e.boss !== undefined ? 4 : 5);
        cutScreen(e.dead || third ? 1 : .42, roll);
        if (e.boss === undefined) e.kb.addScaledVector(flat, (third ? 16 : 9) * (wk === 'mace' || wk === 'windburst' || wk === 'greatsword' ? 1.8 : wk === 'scythe' ? .6 : 1));
      }
    }
  }
  // deflect
  for (const o of orbs) {
    if (!o.a || o.friend || o.frozen || o.hard) continue;
    const to = v1.copy(o.p).sub(eye), d = to.length();
    if (d > S.range + 1.2 || to.normalize().dot(dir) < .35) continue;
    hit++;
    if (o.nid && G.duo) net.send({ t: 'orbx', id: o.nid });
    if (holding) { o.frozen = true; addStrike(null, o.p, 0, 'orb', o); }
    else {
      G.deflects = (G.deflects || 0) + 1; if (G.deflects >= 15) achieve('deflect');
      o.friend = true; o.v.copy(dir).multiplyScalar(52); o.dmg = 55; o.l = 3;
      audio.deflect(); fx.spark(o.p, 14, ICE, 9, .1); fx.ring(o.p, .1, 2.6, .3, ICE); gainMeter(4);
      hitstop = Math.max(hitstop, .05);
    }
  }
  lastAtk.k = 'slash'; lastAtk.t = G.t; ff2Hit(eye, flat, S.range + rangeX + 1, spin ? -1.01 : Math.min(S.cone + W.cone, .3));
  if (hit && !holding) { hitstop = Math.max(hitstop, third ? .09 : .055); addTrauma(third ? .24 : .14); }
  if (windHit) windburst(windK, flat);
  if (third && wk === 'greatsword') { // a shockwave races along the ground ahead of the cleave
    const o = v1.copy(P.pos).setY(0).clone(), dir = flat.clone();
    for (let i = 1; i <= 6; i++) later(.05 + i * .06, () => {
      const q = o.clone().addScaledVector(dir, 1.5 + i * 1.8); if (G.walk && G.walk.open && !inWalk(q.x, q.z, 0)) return;
      fx.burst(v2.copy(q).setY(.3), 8, accentHot, 8, .2, UPV); fx.ring(q, .2, 2.4, .25, ICE); floorShock(q, .25); if (i === 1) audio.mace(true);
      for (const e of enemies) { if (e.dead || e.spawn > 0 || e.under) continue; if (Math.hypot(e.p.x - q.x, e.p.z - q.z) < 2.2 + e.r) { if (holding) addStrike(e, center(e, new THREE.Vector3()), S.blade * .9, 'slash'); else damage(e, S.blade * 1.1, { dir, blade: true }); } }
    });
  }
  if (third && wk === 'spear') { P.dashDir.copy(flat); P.dashT = .2; P.inv = Math.max(P.inv, .25); audio.dash(); fovKick = Math.max(fovKick, 7); }
  if (slam) { // the mace's third swing slams the ground: a wide shockwave in front of you
    const at = v1.copy(P.pos).addScaledVector(flat, 2.4).setY(0).clone(), R2 = 6.5;
    later(.1, () => {
      fx.ring(at, .4, R2, .45, ICE); fx.ring(at, .2, R2 * .6, .3, accentHot); fx.airCrack(v2.copy(at).setY(.3), 7, 3.5, .03, 1); fx.burst(v2.copy(at).setY(.4), 26, accentHot, 13, .22); fx.spark(at, 30, ICE, 12, .1, 14);
      floorShock(at, 1.6); audio.slam(); addTrauma(.4); fovKick = Math.max(fovKick, 6); hitstop = Math.max(hitstop, .08);
      for (const e of enemies) {
        if (e.dead || e.spawn > 0 || e.under) continue;
        const d = Math.hypot(e.p.x - at.x, e.p.z - at.z); if (d - e.r > R2) continue;
        const c = center(e, new THREE.Vector3());
        if (holding) { addStrike(e, c, S.blade * W.dmg * .8, 'slash'); continue; }
        if (damage(e, S.blade * W.dmg * 1.1 * (1 - d / (R2 + e.r) * .4), { ignoreShield: true, dir: flat })) { if (e.boss === undefined) { e.stun = Math.max(e.stun, .9); e.kb.add(v2.set(e.p.x - at.x, 0, e.p.z - at.z).normalize().multiplyScalar(14)); e.kb.y = 0; } }
      }
    });
  }
  if (third && wk === 'katana') { // the third swing throws a flying cut
    const m = cresPool[cresI]; cresI = (cresI + 1) % cresPool.length;
    // the crescent copies the angle of the swing you just made, tipped forward like the slash arc, and flies out
    const v = new THREE.Vector3().copy(dir).setY(0).normalize();
    m.quaternion.copy(camera.quaternion); m.rotateZ(roll); m.rotateX(-1.02);
    const Z = new THREE.Vector3(0, 0, 1).applyQuaternion(m.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(m.quaternion);
    m.position.copy(camera.position).addScaledVector(v, .6).addScaledVector(up, -1.2); m.visible = true; m.scale.setScalar(.7);
    crescents.push({ m, l: .46, dir: up, v: v.multiplyScalar(36), n: Z, hit: new Set() });
  }
}
const crescents = [];
// the flying cut: a faint see-through crescent that sails forward
const cresGeo = new THREE.RingGeometry(1.7, 2.15, 56, 1, Math.PI * .18, Math.PI * .64);
const cresPool = Array.from({ length: 4 }, () => {
  const m = new THREE.Mesh(cresGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uA: { value: 0 }, uC: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float uA;uniform vec3 uC;varying vec2 vP;void main(){float r=length(vP),a=atan(vP.y,vP.x);float t=smoothstep(.56,1.,a)*smoothstep(2.58,2.,a);float band=1.-abs((r-1.925)/.225);float c=pow(band,2.)*t;gl_FragColor=vec4((uC*.45+vec3(.5))*c*uA,c*uA);}',
  }));
  m.visible = false; m.frustumCulled = false; scene.add(m); return m;
});
let cresI = 0;
function updateCrescents(dt) {
  for (let i = crescents.length - 1; i >= 0; i--) {
    const a = crescents[i]; if (!a.v || a.l <= 0 || !a.hit) { crescents.splice(i, 1); continue; }
    a.m.position.addScaledVector(a.v, dt); a.l -= dt; const p = a.m.position.clone().addScaledVector(a.dir || UPV, 1.925 * a.m.scale.x);
    a.m.scale.setScalar(Math.min(a.m.scale.x + dt * 3, 1.15)); a.m.material.uniforms.uA.value = Math.min(1, a.l / .2) * .8;
    a.m.material.uniforms.uC.value.copy(ICE);
    if (a.l <= 0) { a.m.visible = false; continue; }
    if (Math.random() < .5) fx.spark(p, 1, ICE, 2, .05, 0, .25);
    if (skinOn('bs') && Math.random() < .6) fx.burst(p, 1, CHILLC, 2, .09);
    for (const e of enemies) {
      if (e.dead || e.spawn > 0 || a.hit.has(e)) continue;
      if (Math.hypot(e.p.x - p.x, e.p.z - p.z) < e.r + 2.6) {
        a.hit.add(e); const c = center(e, new THREE.Vector3());
        if (damage(e, P.S.blade * .8, { blade: true, ignoreShield: true, cutN: a.n.clone() })) { fx.star(c, 5, ICE, .13); fx.streak(c, 10, a.v.clone().normalize(), .5, ICE, 26, .22); audio.cut(); }
      }
    }
    if (pillars.some(q => Math.hypot(q.x - p.x, q.z - p.z) < q.r + .4)) { fx.spark(p, 8, ICE, 6, .06, 0, .3); a.l = 0; a.m.visible = false; }
  }
}
function rayHit(o, d, max, skip) {
  let best = null, bt = max;
  for (const e of enemies) {
    if (e.dead || e.spawn > 0 || e.under || (skip && skip.has(e))) continue;
    const c = center(e, v3), R = e.r * (e.boss !== undefined ? 1.35 : 1.3);
    if (e.boss !== undefined && e.cy > 2.5) {
      // tall bosses are a standing column: hit anywhere from their feet to the top of their head
      const dd2 = d.x * d.x + d.z * d.z; if (dd2 < 1e-6) continue; const t2 = ((c.x - o.x) * d.x + (c.z - o.z) * d.z) / dd2;
      if (t2 < 0) continue; const px = o.x + d.x * t2 - c.x, pz = o.z + d.z * t2 - c.z, y = o.y + d.y * t2, tt = t2 * Math.sqrt(dd2 + d.y * d.y) / Math.sqrt(dd2 + d.y * d.y);
      if (tt > bt) continue; if (px * px + pz * pz < R * R && y > -.5 && y < e.p.y + e.cy * 2 + 1) { bt = tt; best = e; } continue;
    }
    v1.copy(c).sub(o); const t = v1.dot(d); if (t < 0 || t > bt) continue;
    const dd = v1.lengthSq() - t * t;
    const hh = e.type === 'boss' ? 0 : (Math.abs((o.y + d.y * t) - c.y) < 2 ? 1 : 0);
    const flat = (hh ? (() => { const px = o.x + d.x * t - c.x, pz = o.z + d.z * t - c.z; return px * px + pz * pz; })() : dd);
    if (flat < R * R) { bt = t; best = e; }
  }
  const dl = Math.hypot(d.x, d.z) || 1e-5, dx = d.x / dl, dz = d.z / dl;
  for (const p of pillars) {
    const lx = p.x - o.x, lz = p.z - o.z, tc = lx * dx + lz * dz; if (tc < 0) continue;
    const q = lx * lx + lz * lz - tc * tc; if (q > p.r * p.r * .8) continue;
    const t = (tc - Math.sqrt(p.r * p.r * .8 - q)) / dl;
    if (t < bt) { bt = t; best = null; }
  }
  return { e: best, t: bt };
}
function shoot() {
  const S = P.S;
  if (P.reload > 0) return;
  if (P.ammo <= 0) { audio.empty(); P.reload = reloadOf(); return; }
  if (G.boss) G.bossShot = true; G.gunUsed = true;
  const rif = curR() === 'rifle';
  P.ammo--;
  if (rif) { P.shotCd = holding ? .25 : .105; P.recoil = .42; P.bloom = Math.min((P.bloom || 0) + .0045, .034); fovKick = Math.max(fovKick, .8); addTrauma(.035); muzzle.intensity = 45; audio.rifle(); P.pitch = Math.min(P.pitch + .0035, 1.45); }
  else { P.shotCd = holding ? .22 : .5; P.recoil = 1; fovKick = Math.max(fovKick, 3); addTrauma(.2); muzzle.intensity = 90; audio.shot(); }
  const eye = camera.position, dir = aimDir(new THREE.Vector3());
  const glac = skinOn('gs'), lan = skinOn('lan'); lastAtk.k = 'shot'; lastAtk.t = G.t; if (lan) G.lanHeat = Math.min(1, (G.lanHeat || 0) + .3);
  if (rif) { const mz = v1.set(-.3, -.19, -1.25).applyQuaternion(camera.quaternion).add(eye); fx.star(mz, 1.4, ICE, .05); fx.streak(mz, 5, dir, .15, ICE, 30, .08, .012); }
  else { const mz = v1.set(-.3, -.2, -1.1).applyQuaternion(camera.quaternion).add(eye); fx.star(mz, 3, ICE, .08); fx.streak(mz, 12, dir, .22, ICE, 34, .14, .018); if (glac) { fx.spark(mz, 12, SNOWC, 5, .05, 0, .35); fx.burst(mz, 4, CHILLC, 6, .05, dir); } }
  const rt = v2.set(1, 0, 0).applyQuaternion(camera.quaternion).clone(), up = v3.set(0, 1, 0).applyQuaternion(camera.quaternion).clone();
  const per = new Map(), from = v1.set(-.25, -.17, -.8).applyQuaternion(camera.quaternion).add(eye).clone();
  const nP = rif ? 1 : S.pellets, pDmg = rif ? S.pellet * 1.3 * (S.pellets / 8) : S.pellet;
  for (let i = 0; i < nP; i++) {
    const sp = rif ? .006 + P.bloom : i === 0 ? 0 : S.spread, a = rnd(6.283), r = Math.sqrt(rnd(1)) * sp;
    const d = dir.clone().addScaledVector(rt, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
    const skip = new Set(); let t = 90, passes = S.pierce ? 3 : 1;
    while (passes-- > 0) {
      const h = rayHit(eye, d, 90, skip); t = h.t;
      if (h.e) { skip.add(h.e); per.set(h.e, (per.get(h.e) || 0) + 1); } else break;
    }
    const end = eye.clone().addScaledVector(d, t);
    if (i === 0) ff2Hit(eye, d, t);
    if (lan) fireball(from, end, t < 89, rif ? .085 : .045); else if (glac) bolt(from, end, t < 89); else fx.tracer(from, end, holding);
    if (t < 89) { fx.streak(end, 4, d.clone().negate(), .8, ICE, 14, .2, .016); fx.star(end, 1.1, ICE, .07); }
  }
  for (const [e, n] of per) {
    const c = center(e, new THREE.Vector3()), dmg = n * pDmg;
    if (holding) addStrike(e, c.addScaledVector(dir, -e.r), dmg * .55, 'shot');
    else if (damage(e, dmg, { dir, gun: true })) { fx.spark(c, rif ? 4 : 8 + n * 2, ICE, 10, .1); audio.hit(rif ? .6 : .8); if (e.boss === undefined) e.kb.addScaledVector(dir, rif ? .5 : n * 2.4); if (!rif) hitstop = Math.max(hitstop, .03); }
  }
}
// Flamethrower: hold to pour fire into a short cone. Burns, melts orbs, thaws chill. Fuel refills when you stop; overheats when empty.
const burning = new Set();
function flameTick(real, down) {
  const S = P.S;
  if (P.reload > 0 || !down || P.ammo <= 0) { P.flameIdle = (P.flameIdle || 0) + real; if (P.reload <= 0 && P.flameIdle > .35) P.ammo = Math.min(100, P.ammo + 38 * real); return; }
  P.flameIdle = 0; G.gunUsed = true; if (G.boss) G.bossShot = true; lastAtk.k = 'shot'; lastAtk.t = G.t;
  P.ammo -= 27 * real;
  if (P.ammo <= 0) { P.ammo = 0; P.reload = reloadOf(); audio.heat(); const mz = v1.set(-.3, -.22, -.95).applyQuaternion(camera.quaternion).add(camera.position); fx.jet(mz, 14, UPV, 2, new THREE.Color(.6, .6, .65), 3, .25, .9, 4, -2); return; }
  const eye = camera.position, dir = aimDir(new THREE.Vector3());
  const mz = v1.set(-.3, -.22, -1.02).applyQuaternion(camera.quaternion).add(eye).clone();
  P.recoil = Math.max(P.recoil, .18); muzzle.intensity = 60 + Math.random() * 30;
  fx.jet(mz, 3, dir, 2.2, FIRE2, 17, .11, .32, 5, -4); fx.jet(mz, 3, dir, 3.4, FIREC, 15, .17, .46, 6, -6);
  if (Math.random() < .3) fx.spark(mz, 1, FIRE2, 6, .05, -2, .5);
  if (P.chill > 0) P.chill = Math.max(0, P.chill - real * 3);
  P.flameT = (P.flameT || 0) - real; if (P.flameT > 0) return; P.flameT = .08;
  audio.flame();
  const flat = v2.set(dir.x, 0, dir.z).normalize().clone(), dmg = S.pellet * .6 * (S.pellets / 8), RANGE = 7.5;
  for (const e of enemies) {
    if (e.dead || e.spawn > 0 || e.under) continue;
    const to = v3.set(e.p.x - P.pos.x, 0, e.p.z - P.pos.z), d = to.length();
    if (d - e.r > RANGE || (d > .01 && to.normalize().dot(flat) < .8)) continue;
    if (e.boss === undefined && rayHit(eye, center(e, new THREE.Vector3()).sub(eye).normalize(), d + 3).e !== e) continue; // behind a pillar or another enemy
    const c = center(e, new THREE.Vector3());
    if (holding) { if (!(e.fStore > G.t - .35)) { e.fStore = G.t; addStrike(e, c, dmg * 3, 'shot'); } continue; }
    if (damage(e, dmg, { gun: true, dir: flat, fire: true, tick: true })) { e.burn = 2.5; e.burnD = S.pellet * (e.boss !== undefined ? .12 : .25) * (S.pellets / 8); burning.add(e); if (Math.random() < .4) fx.spark(c, 2, FIREC, 5, .1, -4, .5); }
  }
  for (const o of orbs) {
    if (!o.a || o.friend || o.hard) continue;
    const to = v3.copy(o.p).sub(eye), d = to.length();
    if (d < 6.5 && to.normalize().dot(dir) > .78) { fx.jet(o.p, 6, UPV, 3, FIREC, 2, .2, .5, 3, -3); o.a = false; if (o.nid && G.duo) net.send({ t: 'orbx', id: o.nid }); gainMeter(1.5); }
  }
}
function updateBurn(dt) {
  for (const e of burning) {
    if (e.dead || !(e.burn > 0)) { burning.delete(e); continue; }
    e.burn -= dt; e.burnT = (e.burnT || 0) - dt;
    if (Math.random() < dt * 14) fx.jet(v1.set(e.p.x + rnd(-e.r, e.r) * .6, e.p.y + e.cy + rnd(-.6, .6), e.p.z + rnd(-e.r, e.r) * .6), 1, UPV, .6, FIREC, 2.5, .2, .5, 3, -3);
    if (e.burnT <= 0) { e.burnT = .25; damage(e, e.burnD, { gun: true, fire: true, tick: true }); }
  }
}
// Railbow: hold to charge, let go to fire a bolt that pierces every enemy in a line
function railTick(real, down) {
  if (P.reload > 0) { P.charge = 0; return; }
  if (down && P.ammo > 0 && P.shotCd <= 0) {
    if (!P.charge) { P.charge = .001; audio.railCharge(); }
    const was = P.charge; P.charge = Math.min(1, P.charge + real / .85);
    if (was < 1 && P.charge >= 1) { audio.railFull(); const q = v1.set(-.3, -.17, -.9).applyQuaternion(camera.quaternion).add(camera.position); fx.star(q, 1.6, RAILC, .12); }
  } else if (!down && P.charge > 0) { fireRail(Math.max(P.charge, .15)); P.charge = 0; }
}
function fireRail(k) {
  const S = P.S; if (G.boss) G.bossShot = true; G.gunUsed = true;
  P.ammo--; P.shotCd = .42; P.recoil = .5 + k * .7; fovKick = Math.max(fovKick, 1 + k * 4); addTrauma(.06 + k * .2); muzzle.intensity = 50 + k * 90; audio.rail(k);
  const eye = camera.position, dir = aimDir(new THREE.Vector3()), dmg = S.pellet * (S.pellets / 8) * (3 + 11 * k * k), full = k >= .98;
  const from = v1.set(-.25, -.15, -.95).applyQuaternion(camera.quaternion).add(eye).clone(), skip = new Set(); let t = 90;
  for (let i = 0; i < 14; i++) { const h = rayHit(eye, dir, 90, skip); t = h.t; if (!h.e) break; skip.add(h.e); }
  const end = eye.clone().addScaledVector(dir, t);
  if (skinOn('lan')) fireball(from, end, t < 89, .06 + k * .07); else { fx.tracer(from, end, holding, .05 + k * .05); if (k > .5) later(.03, () => fx.tracer(from, end, holding, .03)); } ff2Hit(eye, dir, t); lastAtk.k = 'shot'; lastAtk.t = G.t;
  for (let d = 1.5; d < t; d += 1.6) fx.spark(v2.copy(eye).addScaledVector(dir, d), 2, RAILC, 1.5 + k * 2, .06, 0, .3 + k * .3);
  fx.star(end, 2 + k * 2, RAILC, .1); if (t < 89) fx.ring(end, .1, 1 + k * 2, .25, RAILC);
  for (const e of skip) {
    const c = center(e, new THREE.Vector3());
    if (holding) { addStrike(e, c.addScaledVector(dir, -e.r), dmg * .6, 'shot'); continue; }
    if (damage(e, dmg, { dir, gun: true, ignoreShield: full })) { fx.streak(c, 10, dir, .3, RAILC, 30, .2); fx.spark(c, 8, RAILC, 9, .08); audio.hit(1); if (e.boss === undefined) e.kb.addScaledVector(dir, 3 + k * 8); hitstop = Math.max(hitstop, .02 + k * .04); }
  }
  // the bolt's head stays behind (stuck in the first enemy it hit, or where it landed) and detonates a moment later
  const first = [...skip].find(e => !e.dead), at = first ? center(first, new THREE.Vector3()).addScaledVector(dir, -first.r * .6) : end.clone();
  railCharge(at, first, k, dmg * (.45 + .4 * k));
}
const RCHARGE = [], rcGeo = new THREE.OctahedronGeometry(1);
function railCharge(at, e, k, dmg) {
  const lan = skinOn('lan'), col = lan ? LAMPC : RAILC, m = new THREE.Mesh(rcGeo, new THREE.MeshBasicMaterial({ color: col.clone() })); m.scale.set(.12, .22, .12).multiplyScalar(1 + k * .6); m.position.copy(at); scene.add(m);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .04, 4, 24), new THREE.MeshBasicMaterial({ color: col.clone(), transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false })); ring.position.copy(at); scene.add(ring);
  RCHARGE.push({ m, ring, e, local: e ? at.clone().sub(e.p) : null, p: at.clone(), k, dmg, t: .65, T: .65, col, R: 3 + k * 3.5 });
}
function updateRailCharges(dt) {
  for (let i = RCHARGE.length - 1; i >= 0; i--) {
    const c = RCHARGE[i]; c.t -= dt;
    if (c.e && !c.e.dead) c.p.copy(c.e.p).add(c.local);
    const q = 1 - c.t / c.T, beep = Math.sin(q * q * 40) > 0; c.m.position.copy(c.p); c.m.rotation.y += dt * 12; c.m.material.color.copy(beep ? WHITE : c.col);
    c.ring.position.copy(c.p); c.ring.quaternion.copy(camera.quaternion); c.ring.scale.setScalar(c.R * (1 - q) + .2); c.ring.material.opacity = .25 + q * .6;
    if (c.t > 0) continue;
    scene.remove(c.m); scene.remove(c.ring); c.ring.geometry.dispose(); RCHARGE.splice(i, 1);
    // DETONATION: everything in the blast takes damage that falls off toward the edge, and gets thrown back
    audio.nade(); addTrauma(.18 + c.k * .15); fx.ring(c.p, .2, c.R, .35, c.col); fx.ring(c.p, .1, c.R * .6, .25, WHITE); fx.spark(c.p, 24 + Math.round(c.k * 20), c.col, 12, .1, -6, .6); fx.burst(c.p, 8, c.col, 9, .12); fx.star(c.p, 3 + c.k * 3, c.col, .14);
    for (const e of enemies) {
      if (e.dead || e.spawn > 0 || e.under) continue; const ec = center(e, new THREE.Vector3()), d = ec.distanceTo(c.p) - e.r; if (d > c.R) continue;
      const amt = c.dmg * (1 - Math.max(0, d) / c.R * .6), away = ec.clone().sub(c.p).setY(0).normalize();
      if (holding) { addStrike(e, ec, amt * .6, 'shot'); continue; }
      if (damage(e, amt, { dir: away, gun: true }) && e.boss === undefined) e.kb.addScaledVector(away, 6 + c.k * 8);
    }
  }
}
/* ---------- Webslinger: V swings from pillars (or the sky), F fires a web that pins enemies ---------- */
const webRope = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, 1, 5, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.55, 1.65) }));
webRope.frustumCulled = false; webRope.visible = false; scene.add(webRope);
const webBallGeo = new THREE.IcosahedronGeometry(.2, 1), webMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.75, 1.85), wireframe: true });
const webCageMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.35, 1.45), wireframe: true, transparent: true, opacity: .8 });
const webs = [], cages = [], WEBC = new THREE.Color(2, 2.05, 2.2);
const handPos = out => out.set(-.32, -.22, -.7).applyQuaternion(camera.quaternion).add(camera.position);
function webAnchor() {
  const eye = camera.position, dir = aimDir(new THREE.Vector3());
  const dl = Math.hypot(dir.x, dir.z) || 1e-5, dx = dir.x / dl, dz = dir.z / dl; let best = null, bt = 52;
  for (const p of pillars) {
    const lx = p.x - eye.x, lz = p.z - eye.z, tc = lx * dx + lz * dz; if (tc < 0) continue;
    const q = lx * lx + lz * lz - tc * tc; if (q > p.r * p.r) continue;
    const t = (tc - Math.sqrt(p.r * p.r - q)) / dl; if (t > bt) continue;
    const y = eye.y + dir.y * t; if (y > 26) continue;
    bt = t; best = eye.clone().addScaledVector(dir, t); best.y = clamp(y, 4, 20);
  }
  if (best) return best;
  if (dir.y < -.2) return null;
  const q = eye.clone().addScaledVector(dir, 22); q.y = Math.max(q.y, 13); const r = Math.hypot(q.x, q.z); if (r > ARENA && !(G.walk && G.walk.big)) { q.x *= ARENA / r; q.z *= ARENA / r; }
  return q;
}
function webTick(dtP, f) {
  const down = act('swing') && G.mode === 'play' && !snap;
  if (down && !P.web && !P.webLock) {
    P.webLock = true; const a = webAnchor();
    if (a) {
      const h = v1.set(P.pos.x, P.pos.y + 1.7, P.pos.z);
      P.web = { a, L: Math.max(4, h.distanceTo(a) * .8) }; P.grounded = false; P.pos.y = Math.max(P.pos.y, .06); P.vel.addScaledVector(v2.copy(a).sub(h).normalize(), 13); P.vel.y = Math.max(P.vel.y, 7); P.fling = true;
      audio.web(); fx.spark(a, 10, WEBC, 5, .07, 6, .5); fx.ring(a, .1, 1.2, .2, WEBC);
    } else audio.empty();
  }
  if (!act('swing')) P.webLock = false;
  if (P.web && !down) { P.web = null; P.vel.y += 6; P.vel.x *= 1.12; P.vel.z *= 1.12; audio.dash(); }
  if (P.web) {
    P.fling = true;
    // pump the swing with forward, reel in a little, and keep the camera kick tied to speed
    if (f > 0) { const fw = aimDir(v2); fw.y = 0; fw.normalize(); P.vel.addScaledVector(fw, 16 * dtP); }
    P.web.L = Math.max(5, P.web.L - (P.web.L > 9 ? 7 : 2) * dtP);
    const sp = P.vel.length(); if (sp > 40) P.vel.multiplyScalar(40 / sp); fovKick = Math.max(fovKick, Math.min(sp * .22, 8));
  }
}
function webConstrain() {
  if (!P.web) return;
  const h = v1.set(P.pos.x, P.pos.y + 1.7, P.pos.z), d = h.distanceTo(P.web.a);
  if (d > P.web.L) { const n = v2.copy(h).sub(P.web.a).divideScalar(d); h.copy(P.web.a).addScaledVector(n, P.web.L); P.pos.set(h.x, h.y - 1.7, h.z); const vr = P.vel.dot(n); if (vr > 0) P.vel.addScaledVector(n, -vr); }
}
function drawWeb() {
  if (!P.web) { webRope.visible = false; return; }
  const a = handPos(v1), b = P.web.a, len = a.distanceTo(b);
  webRope.visible = true; webRope.position.copy(a).add(b).multiplyScalar(.5); webRope.scale.set(1, len, 1);
  webRope.quaternion.setFromUnitVectors(UPV, v2.copy(b).sub(a).normalize());
}
function shootWeb() {
  P.webCd = .65; audio.webShot();
  const dir = aimDir(new THREE.Vector3()), m = new THREE.Mesh(webBallGeo, webMat); handPos(m.position); m.frustumCulled = false; scene.add(m);
  webs.push({ m, v: dir.multiplyScalar(46), l: 1.1 });
}
function updateWebs(dt, real) {
  if (WEB) { P.webCd = (P.webCd || 0) - real; if (act('web') && P.webCd <= 0 && G.mode === 'play' && !snap && !P.down) shootWeb(); }
  for (let i = webs.length - 1; i >= 0; i--) {
    const w = webs[i]; w.l -= dt; w.m.position.addScaledVector(w.v, dt); w.m.rotation.x += dt * 9; w.m.rotation.y += dt * 7; w.m.scale.setScalar(Math.min(1 + (1.1 - w.l) * 3, 2.2));
    const p = w.m.position; let hit = null;
    for (const e of enemies) { if (e.dead || e.spawn > 0 || e.under) continue; if (center(e, v1).distanceTo(p) < e.r + .6 || (e.boss === undefined && Math.hypot(e.p.x - p.x, e.p.z - p.z) < e.r + .4 && p.y < e.p.y + e.cy * 2 + .5)) { hit = e; break; } }
    const wall = p.y < 0 || pillars.some(q => Math.hypot(q.x - p.x, q.z - p.z) < q.r);
    if (hit || wall || w.l <= 0) {
      fx.spark(p, 16, WEBC, 7, .07, 8, .5); fx.ring(p, .1, 1.6, .25, WEBC); scene.remove(w.m); webs.splice(i, 1);
      if (hit) {
        const S = P.S, c = center(hit, new THREE.Vector3()), dmg = S.pellet * 1.6 * (S.pellets / 8);
        if (holding) addStrike(hit, c, dmg, 'shot'); else damage(hit, dmg, { gun: true });
        audio.webHit();
        if (!hit.dead) {
          if (hit.boss === undefined) { hit.stun = Math.max(hit.stun, 2.2); hit.v.set(0, 0, 0); }
          const old = cages.find(x => x.e === hit); if (old) old.t = hit.boss === undefined ? 2.2 : .8;
          else { const cm = new THREE.Mesh(new THREE.IcosahedronGeometry(hit.r * 1.15, 1), webCageMat); cm.position.y = hit.cy; cm.frustumCulled = false; hit.o.add(cm); cages.push({ e: hit, m: cm, t: hit.boss === undefined ? 2.2 : .8 }); }
        }
      }
    }
  }
  for (let i = cages.length - 1; i >= 0; i--) { const c = cages[i]; c.t -= dt; c.m.rotation.y += dt * .6; if (c.t <= 0 || c.e.dead) { c.e.o.remove(c.m); c.m.geometry.dispose(); cages.splice(i, 1); } }
}
// Grenade Launcher: lob a grenade that bursts on impact
const nades = [], nadeGeo = new THREE.IcosahedronGeometry(.16, 0), nadeMat = new THREE.MeshStandardMaterial({ color: 0x3a4232, metalness: .6, roughness: .4, flatShading: true, emissive: 0x1a2a10 });
function fireNade() {
  const S = P.S; if (P.reload > 0) return; if (P.ammo <= 0) { audio.empty(); P.reload = reloadOf(); return; }
  P.ammo--; P.shotCd = holding ? .3 : .55; P.recoil = .9; addTrauma(.12); fovKick = Math.max(fovKick, 2); muzzle.intensity = 60; audio.nade(); G.gunUsed = true; if (G.boss) G.bossShot = true; lastAtk.k = 'shot'; lastAtk.t = G.t;
  const dir = aimDir(new THREE.Vector3()), from = v1.set(-.3, -.18, -1).applyQuaternion(camera.quaternion).add(camera.position).clone();
  const m = new THREE.Mesh(nadeGeo, nadeMat); m.position.copy(from); scene.add(m); const glow = new THREE.Mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: accentHot.clone() })); glow.scale.setScalar(.06); m.add(glow);
  nades.push({ m, v: dir.multiplyScalar(30).add(new THREE.Vector3(0, 4.5, 0)), l: 1.6, held: holding });
  if (curRG && curRG.userData.drum) curRG.userData.drum.rotation.z += 1.047;
  fx.spark(from, 8, accentHot, 5, .07, 0, .3);
}
function updateNades(dt) {
  for (let i = nades.length - 1; i >= 0; i--) {
    const n = nades[i], p = n.m.position; n.v.y -= 22 * dt; p.addScaledVector(n.v, dt); n.l -= dt; n.m.rotation.x += dt * 10;
    if (Math.random() < .5) fx.spark(p, 1, WHITE, .5, .05, 0, .3);
    const hitE = enemies.some(e => !e.dead && e.spawn <= 0 && !e.under && center(e, v1).distanceTo(p) < e.r + .5);
    if (p.y <= .15 || n.l <= 0 || hitE || pillars.some(q => Math.hypot(q.x - p.x, q.z - p.z) < q.r)) { nades.splice(i, 1); scene.remove(n.m); boom(p.clone(), n.held); }
  }
}
function boom(p, held) {
  const S = P.S, R2 = 5.2, dmg = S.pellet * 5.5 * (S.pellets / 8);
  audio.slam(); addTrauma(.3); floorShock(p, .6); fx.flash(p, accentHot, 90, .25); fx.burst(p, 26, accentHot, 14, .24); fx.spark(p, 40, WHITE, 12, .1, 8, .6); fx.ring(v1.copy(p).setY(.1), .4, R2, .35, accentHot); fx.jet(p, 14, UPV, 4, new THREE.Color(.5, .5, .55), 3, .4, 1, 4, -2);
  for (const e of enemies) {
    if (e.dead || e.spawn > 0 || e.under) continue;
    const d = center(e, v1).distanceTo(p) - e.r; if (d > R2) continue;
    const k = 1 - Math.max(0, d) / R2 * .5, c = center(e, new THREE.Vector3());
    if (holding || held) addStrike(e, c, dmg * k * .6, 'shot');
    else if (damage(e, dmg * k, { gun: true, dir: v2.copy(c).sub(p).normalize() })) { if (e.boss === undefined) e.kb.add(v2.copy(e.p).sub(p).setY(0).normalize().multiplyScalar(10)); }
  }
  ff2Hit(p, UPV, R2, -1.01);
}
// Arc Caster: lightning that jumps from the enemy nearest your aim to three more close by
function fireArc() {
  const S = P.S; if (P.reload > 0) return; if (P.ammo <= 0) { audio.empty(); P.reload = reloadOf(); return; }
  const eye = camera.position, dir = aimDir(new THREE.Vector3());
  let best = null, bs = -1;
  for (const e of enemies) { if (e.dead || e.spawn > 0 || e.under) continue; const c = center(e, v1), d = c.distanceTo(eye); if (d > 24) continue; const k = v2.copy(c).sub(eye).normalize().dot(dir); if (k > .93 && k - d * .002 > bs && rayHit(eye, v2, d + 1).e === e) { bs = k - d * .002; best = e; } }
  P.ammo--; P.shotCd = holding ? .25 : .32; P.recoil = .35; muzzle.intensity = 70; audio.zap(); G.gunUsed = true; if (G.boss) G.bossShot = true; lastAtk.k = 'shot'; lastAtk.t = G.t;
  const from = v1.set(-.3, -.15, -1.05).applyQuaternion(camera.quaternion).add(eye).clone();
  if (!best) { const end = eye.clone().addScaledVector(dir, 12); bolt3(from, end); ff2Hit(eye, dir, 12); return; }
  const hitSet = new Set([best]); let cur = best, a = from, dmg = S.pellet * 2.6 * (S.pellets / 8);
  for (let j = 0; j < 4 && cur; j++) {
    const c = center(cur, new THREE.Vector3()); bolt3(a, c);
    if (holding) addStrike(cur, c, dmg * .55, 'shot'); else if (damage(cur, dmg, { gun: true })) { fx.spark(c, 10, ARCC, 8, .08, 0, .3); if (cur.boss === undefined) cur.stun = Math.max(cur.stun, .12); }
    a = c; dmg *= .8; let nx = null, nd = 7.5;
    for (const e of enemies) { if (e.dead || e.spawn > 0 || e.under || hitSet.has(e)) continue; const d = center(e, v2).distanceTo(c); if (d < nd) { nd = d; nx = e; } }
    if (nx) hitSet.add(nx); cur = nx;
  }
}
const ARCC = new THREE.Color(1.4, 1.9, 3);
function bolt3(a, b) {
  // a jagged lightning line made of short tracers
  const n = 5, pts = [a.clone()]; for (let i = 1; i < n; i++) { const q = a.clone().lerp(b, i / n); q.x += rnd(-.35, .35); q.y += rnd(-.35, .35); q.z += rnd(-.35, .35); pts.push(q); } pts.push(b.clone());
  for (let i = 0; i < n; i++) fx.tracer(pts[i], pts[i + 1], true);
  fx.star(b, 1.6, ARCC, .08);
}
function windburst(k, flat) {
  // the smash: a burst of wind around you, everything nearby takes a share, and you are launched back into the air
  const S = P.S, at = v1.copy(P.pos).setY(.3).clone(), R2 = 4 + k * .6, W = MELEE.windburst;
  audio.windburst(k); addTrauma(.25 + k * .08); hitstop = Math.max(hitstop, .06 + k * .015); fovKick = Math.max(fovKick, 6 + k);
  fx.ring(at, .4, R2, .4, WHITE); fx.ring(at, .2, R2 * .6, .3, ICE); for (let i = 0; i < 4; i++) fx.jet(at, 8, v2.set(Math.cos(i * 1.57), .3, Math.sin(i * 1.57)), 2, new THREE.Color(1.8, 2.4, 2.6), 14, .18, .5, 4, -1);
  fx.spark(at, 30, WHITE, 10, .08, -4, .6); floorShock(v3.copy(at).setY(0), .5 + k * .1);
  for (const e of enemies) { if (e.dead || e.spawn > 0 || e.under) continue; const d = Math.hypot(e.p.x - at.x, e.p.z - at.z); if (d - e.r > R2) continue; const c = center(e, new THREE.Vector3()); if (holding) { addStrike(e, c, S.blade * W.dmg * k * .4, 'slash'); continue; } if (damage(e, S.blade * W.dmg * k * .45 * (1 - d / (R2 + e.r) * .4), { ignoreShield: true, dir: flat }) && e.boss === undefined) e.kb.add(v2.set(e.p.x - at.x, 0, e.p.z - at.z).normalize().multiplyScalar(12)); }
  P.vel.y = 17 + Math.min(k, 4); P.peak = P.pos.y; P.jumps = Math.min(P.jumps, 1); P.slashCd = Math.min(P.slashCd, .25);
  number(v3.copy(at).setY(at.y + 2.5), `WINDBURST ×${k.toFixed(1)}`, true, '#bff4ff');
}
// Ice Thrower: like the flamethrower, but it freezes instead of burning
const frosted = new Set();
function iceTick(real, down) {
  const S = P.S;
  if (P.reload > 0 || !down || P.ammo <= 0) { P.flameIdle = (P.flameIdle || 0) + real; if (P.reload <= 0 && P.flameIdle > .35) P.ammo = Math.min(100, P.ammo + 38 * real); return; }
  P.flameIdle = 0; G.gunUsed = true; if (G.boss) G.bossShot = true; lastAtk.k = 'shot'; lastAtk.t = G.t;
  P.ammo -= 25 * real;
  if (P.ammo <= 0) { P.ammo = 0; P.reload = reloadOf(); audio.heat(); return; }
  const eye = camera.position, dir = aimDir(new THREE.Vector3()), mz = v1.set(-.3, -.22, -1.02).applyQuaternion(camera.quaternion).add(eye).clone();
  P.recoil = Math.max(P.recoil, .15); muzzle.intensity = 40;
  fx.jet(mz, 3, dir, 2, new THREE.Color(1.6, 2.2, 2.6), 16, .12, .4, 5, -1); fx.jet(mz, 2, dir, 3.2, new THREE.Color(.5, 1.1, 1.8), 13, .2, .55, 6, -1);
  P.flameT = (P.flameT || 0) - real; if (P.flameT > 0) return; P.flameT = .09; audio.frost();
  const flat = v2.set(dir.x, 0, dir.z).normalize().clone(), dmg = S.pellet * .52 * (S.pellets / 8);
  for (const e of enemies) {
    if (e.dead || e.spawn > 0 || e.under) continue;
    const to = v3.set(e.p.x - P.pos.x, 0, e.p.z - P.pos.z), d = to.length();
    if (d - e.r > 7.5 || (d > .01 && to.normalize().dot(flat) < .8)) continue;
    if (e.boss === undefined && rayHit(eye, center(e, new THREE.Vector3()).sub(eye).normalize(), d + 3).e !== e) continue;
    const c = center(e, new THREE.Vector3());
    if (holding) { if (!(e.fStore > G.t - .35)) { e.fStore = G.t; addStrike(e, c, dmg * 3, 'shot'); } continue; }
    if (damage(e, dmg, { gun: true, dir: flat, tick: true })) { e.frost = Math.min(1.2, (e.frost || 0) + (e.boss !== undefined ? .025 : .12)); frosted.add(e); if (e.frost >= 1 && !(e.frozenT > 0)) freezeEnemy(e); }
  }
  for (const o of orbs) { if (!o.a || o.friend || o.hard) continue; const to = v3.copy(o.p).sub(eye), d = to.length(); if (d < 6.5 && to.normalize().dot(dir) > .78) { fx.spark(o.p, 6, ICE, 3, .08, 0, .4); o.a = false; if (o.nid && G.duo) net.send({ t: 'orbx', id: o.nid }); } }
}
function freezeEnemy(e) {
  e.frozenT = e.boss !== undefined ? .8 : 1.6; if (e.boss === undefined) e.stun = Math.max(e.stun, e.frozenT); e.frost = 0; audio.freeze();
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(e.r * 1.35, 0), statueMat); m.position.y = e.cy; m.scale.y = Math.max(1, e.cy / e.r * .8); e.o.add(m); e.iceShell = m;
  center(e, v1); fx.spark(v1, 14, ICE, 4, .1, 0, .6); if (!(G.t - (G.frzTxt || -9) < 1.2)) { G.frzTxt = G.t; number(v1.setY(v1.y + 1.2), 'FROZEN', false, '#bfe6ff'); }
}
function updateFrost(dt) {
  for (const e of frosted) {
    if (e.dead) { frosted.delete(e); continue; }
    if (e.frozenT > 0) { e.frozenT -= dt; if (e.frozenT <= 0 && e.iceShell) { e.o.remove(e.iceShell); e.iceShell.geometry.dispose(); e.iceShell = null; fx.spark(center(e, v1), 10, ICE, 5, .1, 4, .5); audio.crack(); } }
    else { e.frost = Math.max(0, (e.frost || 0) - dt * .35); if (e.frost <= 0) frosted.delete(e); }
  }
}
// Chakram: throw a ring that cuts on the way out and on the way back
const chaks = [];
function fireChak() {
  if (P.ammo <= 0) { audio.empty(); return; }
  P.ammo--; P.shotCd = .28; P.recoil = .6; audio.reap(); G.gunUsed = true; if (G.boss) G.bossShot = true; lastAtk.k = 'shot'; lastAtk.t = G.t;
  const dir = aimDir(new THREE.Vector3()), from = v1.set(-.3, -.15, -.9).applyQuaternion(camera.quaternion).add(camera.position).clone();
  const m = (curRG || chakG).clone(); m.traverse(o => { o.layers.set(0); o.visible = true; }); m.scale.setScalar(4); m.position.copy(from); m.rotation.set(-Math.PI / 2, 0, 0); scene.add(m);
  chaks.push({ m, v: dir.multiplyScalar(36), t: 0, back: false, hit: new Set(), held: holding });
}
function updateChaks(dt) {
  const S = P.S, dmg = S.pellet * 2.6 * (S.pellets / 8);
  for (let i = chaks.length - 1; i >= 0; i--) {
    const c = chaks[i], p = c.m.position; c.t += dt; c.m.rotation.z += dt * 30;
    if (!c.back && (c.t > .5 || pillars.some(q => Math.hypot(q.x - p.x, q.z - p.z) < q.r) || (G.walk && G.walk.open && !inWalk(p.x, p.z, -1.5)))) { c.back = true; c.hit.clear(); audio.tick(true); }
    if (c.back) { const to = v1.set(P.pos.x, P.pos.y + 1.2, P.pos.z).sub(p), d = to.length(); c.v.lerp(to.normalize().multiplyScalar(40), clamp(dt * 8, 0, 1)); if (d < 1.3 || c.t > 3) { scene.remove(c.m); chaks.splice(i, 1); P.ammo = Math.min(magOf(), P.ammo + 1); audio.tick(false); continue; } }
    p.addScaledVector(c.v, dt); if (Math.random() < .6) fx.spark(p, 1, ICE, .5, .05, 0, .25);
    for (const e of enemies) {
      if (e.dead || e.spawn > 0 || e.under || c.hit.has(e)) continue;
      const cc = center(e, v2); if (cc.distanceTo(p) > e.r + .8) continue; c.hit.add(e);
      if (holding) addStrike(e, cc.clone(), dmg * .6, 'shot'); else if (damage(e, dmg, { gun: true, dir: c.v.clone().normalize() })) { fx.spark(cc, 8, ICE, 7, .08, 0, .3); audio.cut(); }
    }
  }
}
function hurt(d, src) {
  if (G.god || P.down) return false;
  if (P.inv > 0 || snap || G.mode !== 'play') return false;
  if (P.dashT > 0) { return false; }
  G.roomHit = true; if (G.boss) G.bossHit = true;
  P.hp -= d * (G.duo ? .85 : 1 + (chapter() - 1) * (G.event ? .022 : .018)) * P.S.armor; P.inv = .5; hurtFlash = 1; addTrauma(.55); style = Math.max(0, style - 22); audio.hurt();
  if (src) { const a = Math.atan2(src.x - P.pos.x, src.z - P.pos.z) - P.yaw; showDir(a); }
  if (P.hp <= 0) { P.hp = 0; die(); }
  return true;
}
function chill(t = 1.4) { if (G.god) return; G.roomChill = true; if (!(P.chill > 0)) { audio.freeze(); fx.ring(P.pos, 3, .4, .4, CHILLC); } P.chill = Math.max(P.chill || 0, t); }
function showDir(a) { const el = $('dir'); el.style.transform = `translate(-50%,-50%) rotate(${Math.PI - a}rad)`; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }

/* ---------- enemy AI ---------- */
function steer(e, tx, tz, speed, dt) {
  if (G.walk && G.walk.open && e.boss === undefined && Math.hypot(tx - P.pos.x, tz - P.pos.z) < 14) { e.navT = (e.navT || 0) - dt; if (e.navT <= 0) { e.navT = .3; e.nav = navPoint(e.p.x, e.p.z, tx, tz); } if (e.nav) { tx = e.nav.x; tz = e.nav.z; } }
  let dx = tx - e.p.x, dz = tz - e.p.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  let sx = 0, sz = 0;
  for (const o of enemies) { if (o === e || o.dead) continue; const ax = e.p.x - o.p.x, az = e.p.z - o.p.z, d = Math.hypot(ax, az), m = e.r + o.r + .8; if (d < m && d > .01) { sx += ax / d * (m - d); sz += az / d * (m - d); } }
  for (const p of pillars) { const ax = e.p.x - p.x, az = e.p.z - p.z, d = Math.hypot(ax, az), m = p.r + e.r + 1.6; if (d < m && d > .01) { const w = (m - d) * 1.6; sx += ax / d * w - az / d * w * .8; sz += az / d * w + ax / d * w * .8; } }
  e.v.x = lerp(e.v.x, (dx + sx * .55) * speed, clamp(dt * 7, 0, 1)); e.v.z = lerp(e.v.z, (dz + sz * .55) * speed, clamp(dt * 7, 0, 1));
}
function moveEnemy(e, dt) {
  const sl = e.frozenT > 0 ? .05 : e.frost > 0 ? 1 - Math.min(e.frost, 1) * .55 : 1;
  e.p.x += (e.v.x * sl + e.kb.x) * dt; e.p.z += (e.v.z * sl + e.kb.z) * dt;
  e.kb.multiplyScalar(Math.exp(-dt * 6));
  for (const p of pillars) { const ax = e.p.x - p.x, az = e.p.z - p.z, d = Math.hypot(ax, az), m = p.r + e.r; if (d < m && d > .01) { e.p.x = p.x + ax / d * m; e.p.z = p.z + az / d * m; } }
  if (HOLES.length && e.boss === undefined) pushHoles(e.p, e.r);
  const r = Math.hypot(e.p.x, e.p.z), LM = lim() - 1; if (r > LM && !(G.walk && G.walk.big && G.walk.open && e.boss === undefined)) { e.p.x *= LM / r; e.p.z *= LM / r; } if (G.walk && G.walk.open && e.boss === undefined) clampWalk(e.p, e.r * .8);
}
function faceYaw(e, x, z, k, dt) { const t = Math.atan2(x - e.p.x, z - e.p.z); let d = t - e.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); e.yaw += d * clamp(k * dt, 0, 1); }
function updateEnemy(e, dt) {
  e.flash = Math.max(0, e.flash - dt * 6 - (dt > 0 ? .02 : 0));
  if (e.flashT > 0) { e.flashT -= G.lastReal || .016; if (e.flashT <= 0) e.bodies.forEach(m => { m.material = m.userData.base || glassMat; }); }
  e.core.color.copy(e.coreC || accentHot).lerp(WHITE, e.flash);
  if (e.spawn > 0) { e.spawn -= dt; const k = 1 - Math.max(e.spawn, 0) / (e.boss !== undefined ? 1.6 : .75); e.o.scale.setScalar(k * k * (3 - 2 * k) * (1 + (1 - k) * .4)); e.o.position.copy(e.p); return; }
  e.o.scale.setScalar(1 + e.flash * .08);
  e.phase += dt;
  if (e.duo) { if (e.puppet) duoPuppet(e, dt); else duoAI(e, dt); return; }
  if (e.ev2 !== undefined) { ff2BossTick(e, dt); return; }
  if (e.boss !== undefined) { bossAI(e, dt); return; }
  if (e.stun > 0) { e.stun -= dt; e.v.multiplyScalar(Math.exp(-dt * 10)); moveEnemy(e, dt); place(e); return; }
  const dist = Math.hypot(P.pos.x - e.p.x, P.pos.z - e.p.z); e.t -= dt;
  if (G.hunt && e.boss === undefined && dist > 11 && e.st !== 'lunge' && e.st !== 'bite') { // the last few come to you
    if (e.type === 'mimic' && e.st === 'hide') { e.st = 'chase'; e.t = 99; e.bt = .5; e.maxHp2 = undefined; }
    if (e.parts.twirl) e.parts.twirl.rotation.y += dt * 1.6;
    steer(e, P.pos.x, P.pos.z, Math.max(e.speed, 5) * 1.35, dt); faceYaw(e, P.pos.x, P.pos.z, 8, dt); moveEnemy(e, dt); place(e); return;
  }
  if (FF2_TYPES.has(e.type)) { if (e.parts.twirl) e.parts.twirl.rotation.y += dt * 1.6; ff2Enemy(e, dt, dist); if (!e.dead) { moveEnemy(e, dt); place(e); } return; }
  if (e.parts.twirl) e.parts.twirl.rotation.y += dt * (e.st === 'cast' ? 9 : 2.4);
  if (e.type === 'shard' || e.type === 'frag') {
    if (e.st === 'move') { steer(e, P.pos.x, P.pos.z, e.speed, dt); faceYaw(e, P.pos.x, P.pos.z, 10, dt); if (dist < 3.4) { e.st = 'wind'; e.t = .48; } }
    else if (e.st === 'wind') { e.v.multiplyScalar(Math.exp(-dt * 12)); faceYaw(e, P.pos.x, P.pos.z, 6, dt); e.parts.l.position.z = e.parts.r.position.z = lerp(1, .2, e.t / .48); e.core.color.lerp(WHITE, 1 - e.t / .48); if (e.t <= 0) { e.st = 'hit'; e.t = .32; const d = v1.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)); e.v.copy(d).multiplyScalar(22); e.didHit = false; } }
    else if (e.st === 'hit') { e.v.multiplyScalar(Math.exp(-dt * 7)); if (!e.didHit && dist < 2.5 && P.pos.y < 4.5) { e.didHit = true; hurt(e.dmg * DIFF[G.diff].dmg, e.p); } if (e.t <= 0) { e.st = 'rest'; e.t = .55; } }
    else { e.v.multiplyScalar(Math.exp(-dt * 8)); e.parts.l.position.z = e.parts.r.position.z = .2; if (e.t <= 0) e.st = 'move'; }
  } else if (e.type === 'sentinel') {
    const want = dist > 19 ? 1 : dist < 11 ? -1 : 0;
    const tx = e.p.x + (P.pos.x - e.p.x) / (dist || 1) * want * 4 + Math.cos(e.phase * .7) * 3, tz = e.p.z + (P.pos.z - e.p.z) / (dist || 1) * want * 4 + Math.sin(e.phase * .7) * 3;
    steer(e, tx, tz, e.speed, dt); faceYaw(e, P.pos.x, P.pos.z, 7, dt);
    e.parts.ring.rotation.y += dt * 2; e.parts.ring2.rotation.z += dt * 3;
    if (e.t <= .55) e.core.color.lerp(WHITE, 1 - e.t / .55);
    if (e.t <= 0) {
      e.t = rnd(1.8, 2.7); center(e, v1); audio.orb();
      for (let i = -1; i <= 1; i++) { v2.copy(leadAim(v1, 19)).multiplyScalar(19).applyAxisAngle(UPV, i * .17); orb(v1, v2, e.dmg); }
    }
  } else if (e.type === 'wisp' || e.type === 'flake') {
    if (e.st === 'move') { steer(e, P.pos.x, P.pos.z, e.speed, dt); if (dist < 2.2) { e.st = 'blow'; e.t = .26; } }
    else { e.v.multiplyScalar(Math.exp(-dt * 8)); e.core.color.copy(WHITE); e.o.scale.setScalar(1 + (1 - e.t / .26) * .7); if (e.t <= 0) { center(e, v1); fx.burst(v1, 12, accentHot, 12, .2); fx.ring(e.p, .3, 4, .3, accentHot); fx.flash(v1, accentHot, 50, .2); audio.hit(.5); if (dist < 3.4 && P.pos.y < 6) hurt(e.dmg * DIFF[G.diff].dmg, e.p); e.dead = true; scene.remove(e.o); } }
  } else if (e.type === 'lancer') {
    if (e.st === 'move') { steer(e, P.pos.x + Math.cos(e.phase) * 5, P.pos.z + Math.sin(e.phase) * 5, e.speed, dt); faceYaw(e, P.pos.x, P.pos.z, 9, dt); if (e.t <= 0 && dist < 22) { e.st = 'aim'; e.t = .85; e.parts.line.visible = true; audio.warn(); } }
    else if (e.st === 'aim') { e.v.multiplyScalar(Math.exp(-dt * 10)); if (e.t > .2) faceYaw(e, P.pos.x, P.pos.z, 12, dt); e.parts.line.material.opacity = .3 + Math.sin(e.t * 40) * .25 + .25; if (e.t <= 0) { e.st = 'dash'; e.t = .5; e.parts.line.visible = false; e.didHit = false; e.v.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(40); audio.dash(); } }
    else if (e.st === 'dash') { if (!e.didHit && dist < 2.5 && P.pos.y < 3) { e.didHit = true; hurt(e.dmg * DIFF[G.diff].dmg, e.p); } center(e, v1); fx.spark(v1, 1, accentHot, 2, .1, 0, .35); if (e.t <= 0) { e.st = 'rest'; e.t = 1; } }
    else { e.v.multiplyScalar(Math.exp(-dt * 8)); if (e.t <= 0) { e.st = 'move'; e.t = rnd(1, 2.4); } }
  } else if (e.type === 'bulwark') {
    steer(e, P.pos.x, P.pos.z, dist < 3 ? 0 : e.speed, dt); faceYaw(e, P.pos.x, P.pos.z, 1.5, dt);
    if (e.st === 'move' && dist < 4.3) { e.st = 'wind'; e.t = .7; }
    if (e.st === 'wind') { e.core.color.lerp(WHITE, 1 - e.t / .7); if (e.t <= 0) { e.st = 'rest'; e.t = 1.4; if (dist < 6 && P.pos.y < 2.2) hurt(e.dmg * DIFF[G.diff].dmg, e.p); fx.ring(e.p, .5, 6, .3, accentHot); audio.slam(); } }
    if (e.st === 'rest' && e.t <= 0) e.st = 'move';
  } else if (e.type === 'blinker') {
    e.parts.a.rotation.y += dt * 4; e.parts.b.rotation.x += dt * 5;
    faceYaw(e, P.pos.x, P.pos.z, 8, dt); e.v.multiplyScalar(Math.exp(-dt * 6));
    if (e.t <= 0) {
      if (e.st === 'move') {
        center(e, v1); fx.spark(v1, 20, accentHot, 8, .1, 0, .45);
        const t = rnd(6.28), r = rnd(6, 11); let x = P.pos.x + Math.cos(t) * r, z = P.pos.z + Math.sin(t) * r;
        const q = Math.hypot(x, z); if (q > ARENA - 2) { x *= (ARENA - 2) / q; z *= (ARENA - 2) / q; }
        e.p.set(x, 0, z); center(e, v1); fx.spark(v1, 20, accentHot, 8, .1, 0, .45); e.st = 'aim'; e.t = .7;
      } else { center(e, v1); audio.orb(); v2.copy(leadAim(v1, 26)).multiplyScalar(26); orb(v1, v2, e.dmg); e.st = 'move'; e.t = rnd(1.5, 2.8); }
    }
  } else if (e.type === 'rime') {
    const want = dist > 21 ? 1 : dist < 12 ? -1 : 0;
    const tx = e.p.x + (P.pos.x - e.p.x) / (dist || 1) * want * 4 + Math.cos(e.phase * .6) * 4, tz = e.p.z + (P.pos.z - e.p.z) / (dist || 1) * want * 4 + Math.sin(e.phase * .6) * 4;
    faceYaw(e, P.pos.x, P.pos.z, 6, dt); e.parts.halo.rotation.z += dt * 2;
    if (e.st === 'move') { steer(e, tx, tz, e.speed, dt); if (e.t <= 0 && dist < 32) { e.st = 'cast'; e.t = .8; fx.ring(e.p, .3, 3, .8, CHILLC); } }
    else if (e.st === 'cast') {
      e.v.multiplyScalar(Math.exp(-dt * 8)); e.core.color.lerp(WHITE, 1 - e.t / .8); if (Math.random() < .4) { center(e, v1); fx.spark(v1.setY(v1.y + 1.4), 2, CHILLC, 3, .08, -2, .4); }
      if (e.t <= 0) { center(e, v1); v1.y += 1.3; audio.orb(); for (const k of [-1, 0, 1]) { const o = orb(v1, leadAim(v1, 12).applyAxisAngle(UPV, k * .3).multiplyScalar(12), e.dmg); o.chill = true; o.r = .55; o.l = 5; } e.st = 'move'; e.t = rnd(2.6, 3.6); }
    }
  } else if (e.type === 'glider') {
    if (e.st === 'move') {
      steer(e, P.pos.x + Math.cos(e.phase * .8) * 11, P.pos.z + Math.sin(e.phase * .8) * 11, e.speed, dt); faceYaw(e, e.p.x + e.v.x, e.p.z + e.v.z, 6, dt);
      if (e.t <= 0 && dist < 22) { e.st = 'aim'; e.t = .7; e.parts.line.visible = true; e.curve = rnd(-1.1, 1.1); audio.warn(); }
    } else if (e.st === 'aim') {
      e.v.multiplyScalar(Math.exp(-dt * 10)); if (e.t > .2) faceYaw(e, P.pos.x, P.pos.z, 12, dt); e.parts.line.material.opacity = .25 + Math.abs(Math.sin(e.t * 30)) * .4;
      e.parts.body.rotation.z = Math.sin(e.t * 40) * .06;
      if (e.t <= 0) { e.st = 'glide'; e.t = 1; e.parts.line.visible = false; e.didHit = false; e.v.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(29); audio.dash(); }
    } else if (e.st === 'glide') {
      e.v.applyAxisAngle(UPV, e.curve * dt); e.yaw = Math.atan2(e.v.x, e.v.z); e.parts.body.rotation.z = -e.curve * .35;
      e.trT = (e.trT || 0) - dt; if (e.trT <= 0) { e.trT = .045; iceTrail(e.p.x, e.p.z); }
      if (Math.random() < .5) fx.spark(v1.set(e.p.x, .2, e.p.z), 2, SNOWC, 5, .1, 5, .4);
      if (!e.didHit && dist < 1.9 && P.pos.y < 2.4) { e.didHit = true; if (hurt(e.dmg * DIFF[G.diff].dmg, e.p)) chill(1.2); }
      if (e.t <= 0) { e.st = 'rest'; e.t = .8; }
    } else { e.v.multiplyScalar(Math.exp(-dt * 4)); e.parts.body.rotation.z *= .9; if (e.t <= 0) { e.st = 'move'; e.t = rnd(1, 2.2); } }
  } else if (e.type === 'spire') {
    const b = e.parts.body;
    if (e.st === 'move') { e.st = 'under'; e.t = rnd(.6, 1.2); e.under = true; b.position.y = -5; const a = rnd(6.283), r = rnd(8, 14); e.dest = new THREE.Vector3(clamp(P.pos.x + Math.cos(a) * r, -30, 30), 0, clamp(P.pos.z + Math.sin(a) * r, -30, 30)); }
    if (e.st === 'under') {
      v2.copy(e.dest).sub(e.p).setY(0); const l = v2.length(); if (l > .3) e.v.copy(v2).multiplyScalar(Math.min(14, l * 3) / l); else e.v.set(0, 0, 0);
      if (dt > 0 && Math.random() < .6) { fx.spark(v1.set(e.p.x + rnd(-.6, .6), .1, e.p.z + rnd(-.6, .6)), 2, CHILLC, 2, .12, -3, .5); if (Math.random() < .2) fx.ring(e.p, .2, 1.6, .3, CHILLC); }
      if ((e.t <= 0 && l < 1.5) || e.t < -2.5) { e.st = 'rise'; e.t = .5; e.v.set(0, 0, 0); audio.crack(); fx.ring(e.p, 2.5, .3, .5, CHILLC); }
    } else if (e.st === 'rise') {
      b.position.y = lerp(-5, 0, 1 - (e.t / .5) ** 2); if (e.t <= 0) { b.position.y = 0; e.under = false; e.st = 'aim'; e.t = .9; e.parts.line.visible = true; fx.burst(v1.set(e.p.x, .5, e.p.z), 14, CHILLC, 9, .2, UPV); audio.warn(); }
    } else if (e.st === 'aim') {
      faceYaw(e, P.pos.x, P.pos.z, 10, dt); e.core.color.lerp(WHITE, 1 - e.t / .9); e.parts.line.material.opacity = .2 + Math.abs(Math.sin(e.t * 26)) * .45;
      if (e.t <= 0) { e.parts.line.visible = false; e.st = 'fire'; e.c = 3; e.t = 0; }
    } else if (e.st === 'fire') {
      if (e.t <= 0) { e.c--; e.t = .16; center(e, v1); v1.y += .3; audio.orb(); const o = orb(v1, leadAim(v1, 30, .9).multiplyScalar(30), e.dmg); o.l = 3; o.chill = true; if (e.c <= 0) { e.st = 'up'; e.t = 1.5; } }
    } else if (e.st === 'up') { if (e.t <= 0) { e.st = 'sink'; e.t = .45; audio.crack(); } }
    else if (e.st === 'sink') { b.position.y = lerp(0, -5, 1 - e.t / .45); if (e.t <= 0) { e.st = 'move'; } }
  } else if (e.type === 'drifter') {
    const a = e.phase * .7; steer(e, P.pos.x + Math.cos(a) * 4.5, P.pos.z + Math.sin(a) * 4.5, e.st === 'drop' ? 1 : e.speed, dt);
    e.parts.shadow.material.opacity = .4 + Math.sin(e.phase * 4) * .15;
    if (e.st === 'move' && e.t <= 0) { e.st = 'drop'; e.t = .75; e.tx = P.pos.x + P.vel.x * .6; e.tz = P.pos.z + P.vel.z * .6; fx.ring(v1.set(e.tx, .05, e.tz), 3.2, .4, .75, CHILLC); audio.warn(); }
    else if (e.st === 'drop') {
      e.core.color.lerp(WHITE, 1 - e.t / .75);
      if (e.t <= 0) { audio.orb(); for (let i = 0; i < 6; i++) { const q = i / 6 * 6.283, r = i ? 2.2 : 0; const o = orb(v1.set(e.tx + Math.cos(q) * r, 6.5 + rnd(1), e.tz + Math.sin(q) * r), v2.set(0, -17, 0), e.dmg); o.chill = true; o.l = 2; } e.st = 'move'; e.t = rnd(2.4, 3.3); }
    }
  } else if (e.type === 'warden') {
    if (e.st === 'move') { steer(e, P.pos.x, P.pos.z, dist < 3 ? 0 : e.speed, dt); faceYaw(e, P.pos.x, P.pos.z, 2.5, dt); e.lift = lerp(e.lift || 0, 0, clamp(dt * 6, 0, 1)); if (dist < 7 && e.t <= 0) { e.st = 'wind'; e.t = .95; fx.ring(e.p, 6.5, .6, .95, CHILLC); audio.warn(); } }
    else if (e.st === 'wind') {
      e.v.multiplyScalar(Math.exp(-dt * 10)); e.lift = (1 - e.t / .95) * 1.5; e.core.color.lerp(WHITE, 1 - e.t / .95);
      if (e.t <= 0) {
        e.st = 'rest'; e.t = 1.6; e.lift = 0; audio.slam(); addTrauma(dist < 14 ? .35 : .12); floorShock(e.p, .5);
        fx.ring(e.p, .5, 7, .35, CHILLC); fx.spark(v1.copy(e.p).setY(.3), 40, CHILLC, 12, .12, 6, .7); fx.burst(v1, 10, CHILLC, 9, .2, UPV);
        if (dist < 4.6 && P.pos.y < 2.2) hurt(e.dmg * DIFF[G.diff].dmg, e.p);
        shockwave(e.p, 15, 19, 11);
      }
    } else { e.v.multiplyScalar(Math.exp(-dt * 6)); if (e.t <= 0) { e.st = 'move'; e.t = rnd(.5, 1.3); } }
  }
  moveEnemy(e, dt); place(e);
}
function place(e) { e.o.position.set(e.p.x, Math.sin(e.phase * 2.4) * .1 + (e.lift || 0), e.p.z); e.o.rotation.y = e.yaw; }

function bossAI(e, dt) {
  const prt = e.parts, hpK = e.hp / e.maxHp, rate = hpK < .5 ? 1.45 : 1.15;
  dt *= rate; e.t -= dt;
  // stand next to a boss and it answers with bullets you can't slash
  { const near = Math.hypot(P.pos.x - e.p.x, P.pos.z - e.p.z) < 10.5, nd = e.ev !== undefined ? Math.max(dt, (G.lastReal || 0) * .7) : dt;
    e.near = near ? (e.near || 0) + nd : Math.max(0, (e.near || 0) - nd * .6); e.novaCd = (e.novaCd || 0) - dt;
    if (e.novaT > 0) { e.novaT -= dt; e.core.color.copy(HARD); if (e.novaT <= 0) nova(e); }
    else if (e.near > 1 && e.novaCd <= 0 && e.st !== 'slamUp' && e.st !== 'slamDown' && e.st !== 'laser' && e.st !== 'laserw' && e.st !== 'count' && e.st !== 'stolen' && e.st !== 'roll' && e.st !== 'zero' && e.st !== 'whiteout') { e.novaT = .5; e.near = 0; e.novaCd = 2.4; audio.warn(); fx.ring(e.p, 13, 1, .5, HARD); } }
  if (prt.rings) prt.rings.forEach((r, i) => { r.rotation.x += dt * (.5 + i * .3); r.rotation.y += dt * (.8 - i * .25); });
  if (prt.hg) prt.hg.rotation.z -= dt * 1.2;
  prt.body.rotation.y += dt * .8; prt.body.rotation.x = Math.sin(e.phase) * .1;
  if (e.boss === 1) prt.body.rotation.z += dt * .9;
  e.yaw = Math.atan2(P.pos.x - e.p.x, P.pos.z - e.p.z);
  const origin = new THREE.Vector3(e.p.x, 5.5 + e.up, e.p.z);
  const aimAt = () => new THREE.Vector3(P.pos.x, P.pos.y + 1.2, P.pos.z).sub(origin).normalize();
  sigUpdate(e, dt, hpK, origin);
  if (e.ev !== undefined) {
    evAnim(e, dt, hpK); evSig(e, dt, hpK, origin);
    // frost aura: hugging a Frostfall boss chills and hurts, and holding time does not stop it
    const pd = Math.hypot(P.pos.x - e.p.x, P.pos.z - e.p.z), R = e.r + 3; e.auraT = (e.auraT || 0) - (G.lastReal || 0);
    if (e.parts.aura) { e.parts.aura.material.opacity = (pd < R + 4 ? .5 : .22) + Math.sin(G.t * 5) * .08; e.parts.aura.position.y = .06 - e.o.position.y; }
    if (pd < R && P.pos.y < 7 && e.auraT <= 0 && G.mode === 'play' && !snap) { e.auraT = .85; if (hurt(7 * D(), e.p)) { chill(1); fx.ring(P.pos, 2, .3, .3, CHILLC); } }
  }
  if (e.st === 'idle') {
    const tx = Math.sin(e.phase * .5) * 9, tz = Math.cos(e.phase * .37) * 9;
    steer(e, tx, tz, e.speed, dt);
    e.p.x += e.v.x * dt; e.p.z += e.v.z * dt;
    if (e.t <= 0) { const m = e.moves[e.i++ % e.moves.length]; startMove(e, m, hpK); }
  } else if (e.st === 'fan') {
    e.v.multiplyScalar(.9);
    if (e.t <= 0) {
      e.c--; e.t = .42; audio.orb(); const base = aimAt(), n = e.boss + 5;
      for (let i = 0; i < n; i++) orb(origin, base.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (i - (n - 1) / 2) * .19 + (e.c % 2) * .09).multiplyScalar(20), 11);
      if (e.c <= 0) { e.st = 'idle'; e.t = 1.4; }
    }
  } else if (e.st === 'hardfan') {
    if (e.t <= 0) {
      e.c--; e.t = .55; audio.orb(); const base = leadAim(origin, 23, .3), n = 7;
      for (let i = 0; i < n; i++) orb(origin, base.clone().applyAxisAngle(UPV, (i - 3) * .2).multiplyScalar(23), 14, true);
      if (e.c <= 0) { e.st = 'idle'; e.t = 1.2; }
    }
  } else if (e.st === 'rain') {
    if (e.t <= 0) {
      e.c--; e.t = .17; const a = rnd(6.283), r = e.c % 3 === 0 ? 0 : rnd(2, 8);
      const x = clamp(P.pos.x + P.vel.x * .45 + Math.cos(a) * r, -ARENA, ARENA), z = clamp(P.pos.z + P.vel.z * .45 + Math.sin(a) * r, -ARENA, ARENA);
      v1.set(x, 0, z); fx.ring(v1, 2.4, .5, .72, HARD); orb(v1.setY(17), v2.set(0, -24, 0), 14, true);
      if (e.c <= 0) { e.st = 'idle'; e.t = 1.1; }
    }
  } else if (e.st === 'ring') {
    if (e.t <= 0) {
      e.c--; e.t = .8; audio.orb(); const n = 30, g = rnd(n);
      for (let i = 0; i < n; i++) { if (Math.abs(i - g) < 2.5) continue; const a = i / n * 6.283; orb(v1.set(e.p.x, 1.4, e.p.z), v2.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(15), 12); orb(v1.set(e.p.x, 3.7, e.p.z), v2.set(Math.cos(a + .1), 0, Math.sin(a + .1)).multiplyScalar(15), 12); }
      if (e.c <= 0) { e.st = 'idle'; e.t = 1.5; }
    }
  } else if (e.st === 'sweepw') {
        if (e.t <= 0) { e.st = 'sweep'; e.t = 6; audio.slam(); addTrauma(.35); prt.beams.forEach((b, i) => { if (b.visible) sweepLook(b, i % 2 === 1, false); }); }
    prt.beams.forEach((b, i) => { if (b.visible) b.rotation.y = e.ang + i / e.c * 6.283; });
  } else if (e.st === 'sweep') {
    e.ang += dt * e.dirA * (1.05 + e.boss * .1);
    prt.beams.forEach((b, i) => {
      if (!b.visible) return; const a = e.ang + i / e.c * 6.283; b.rotation.y = a;
      const dx = P.pos.x - e.p.x, dz = P.pos.z - e.p.z, f = dx * Math.sin(a) + dz * Math.cos(a), s = Math.abs(dx * Math.cos(a) - dz * Math.sin(a));
      if (f > 0 && f < 42 && s < .95 && P.pos.y < (i % 2 ? 1.7 : 1.1)) hurt(20 * DIFF[G.diff].dmg, e.p);
      const col = i % 2 ? HARD : fxC;
      for (let q = 0; q < 3; q++) { const k = rnd(3, 40); v1.set(e.p.x + Math.sin(a) * k, .15, e.p.z + Math.cos(a) * k); fx.spark(v1, 1, col, 0, .17, 0, .9); if (q === 0) fx.streak(v1, 2, v2.set(-Math.cos(a) * e.dirA, .5, Math.sin(a) * e.dirA), .35, col, 16, .3); }
      if (dt > 0 && Math.random() < .35) { v1.set(e.p.x + Math.sin(a) * 40, .6, e.p.z + Math.cos(a) * 40); fx.star(v1, 5, col, .12); }
    });
    if (e.t <= 0) { prt.beams.forEach(b => { b.visible = false; }); e.st = 'idle'; e.t = 1.2; }
  } else if (e.st === 'laserw') {
    e.v.multiplyScalar(.9); e.core.color.copy(HARD);
    aimLaser(e, (e.t > .3 ? 26 : 0) * dt / rate); drawLaser(e, .1 + (1.25 - e.t) * .1, 1, 1);
    reticle.material.uniforms.uS.value = .35 + clamp(e.t / 1.25, 0, 1) * .65;
    if (Math.random() < .5) fx.star(lzO, 4 + (1.25 - e.t) * 7, HARD, .1);
    fx.streak(lzO, 2, v1.copy(lzD).multiplyScalar(-1), .9, HARD, 9, .22);
    if (e.t <= 0) { e.st = 'laser'; e.t = 3.4 + e.boss * .5; e.lz = 0; G.laserOn = true; audio.slam(); addTrauma(.45); fx.star(lzO, 16, HARD, .25); }
  } else if (e.st === 'laser') {
    e.lz = (e.lz || 0) + dt; e.v.multiplyScalar(.9); e.core.color.copy(HARD).lerp(WHITE, .5 + Math.sin(G.t * 40) * .5);
    const r = aimLaser(e, Math.min(2 + e.lz * 7, 7.4 + e.boss * .7) * dt / rate);
    drawLaser(e, .82 + Math.sin(G.t * 53) * .09, 0, 1); reticle.material.uniforms.uS.value = .32;
    laserHit(); trauma = Math.max(trauma, .16);
    v1.copy(lzD).multiplyScalar(-1).setY(.6);
    fx.streak(lzE, 3, v1, .8, HARD, 20, .32); fx.spark(lzE, 2, WHITE, 8, .1, 8, .4);
    if (!r.hitP) fx.spark(v2.copy(lzE).setY(.12), 1, HARD, 0, .3, 0, 1.3);
    if (Math.random() < .55) fx.star(lzE, 5.5, HARD, .1);
    if (Math.random() < .14) fx.ring(lzE, .4, 5, .4, HARD);
    if (Math.random() < .5) fx.star(lzO, 7, WHITE, .08);
    fx.flash(lzE, HARD, 30, .08);
    if (e.t <= 0) { hideLaser(); e.st = 'idle'; e.t = 1.2; }
  } else if (e.st === 'slamUp') {
    e.up = lerp(e.up, 16, clamp(dt * 3, 0, 1));
    const k = clamp(e.t / 1.15, 0, 1);
    e.p.x = lerp(e.p.x, P.pos.x, clamp(dt * 5 * (k > .3 ? 1 : 0), 0, 1)); e.p.z = lerp(e.p.z, P.pos.z, clamp(dt * 5 * (k > .3 ? 1 : 0), 0, 1));
    tele.visible = true; tele.position.x = e.p.x; tele.position.z = e.p.z; const s = 7 * (1 - k * .55); tele.scale.set(s, s, 1); tele.material.color.copy(fxC);
    if (e.t <= 0) { e.st = 'slamDown'; e.t = .2; }
  } else if (e.st === 'slamDown') {
    e.up = lerp(e.up, -3.2, clamp(dt * 18, 0, 1));
    if (e.t <= 0) {
      tele.visible = false; audio.slam(); addTrauma(.75); slamFx(e); floorShock(e.p, 1);
      if (Math.hypot(P.pos.x - e.p.x, P.pos.z - e.p.z) < 6.5 && P.pos.y < 14) hurt(26 * DIFF[G.diff].dmg, e.p);
      shockwave(e.p, 24, ARENA * 1.1, 16); setTimeout(() => { if (!e.dead && G.mode === 'play') shockwave(e.p, 19, ARENA * 1.1, 16, true); }, 550);
      e.st = 'recover'; e.t = 1.5;
    }
  } else if (e.st === 'recover') { e.up = lerp(e.up, 0, clamp(dt * 3, 0, 1)); if (e.t <= 0) { e.st = 'idle'; e.t = .6; } }
  else if (e.st === 'summon') {
    if (e.t <= 0) {
      const pool = e.ev !== undefined ? EV_SUMMON[e.ev] : e.boss === 0 ? ['shard', 'shard', 'wisp', 'wisp', 'sentinel'] : e.boss === 1 ? ['lancer', 'shard', 'shard', 'blinker', 'wisp', 'wisp'] : ['blinker', 'blinker', 'lancer', 'bulwark', 'sentinel', 'wisp', 'wisp'];
      if (aliveCount() < 12) pool.forEach(t => spawn(t));
      e.st = 'idle'; e.t = 2;
    }
  }
  const s = 1 + Math.sin(e.phase * 1.7) * .4;
  prt.spin.position.y = 5.5 + e.up + s * .5;
  e.o.position.set(e.p.x, 0, e.p.z);
}
const UPV = new THREE.Vector3(0, 1, 0);
function leadAim(from, speed, k = .8) {
  const t = P.pos.distanceTo(from) / speed * k;
  return new THREE.Vector3(P.pos.x + P.vel.x * t, P.pos.y + 1.2, P.pos.z + P.vel.z * t).sub(from).normalize();
}
function nova(e) {
  audio.slam(); addTrauma(.3); fx.ring(e.p, 1, 15, .5, HARD); fx.flash(v1.set(e.p.x, 3, e.p.z), HARD, 90, .3);
  const n = 18, gap = rnd(n);
  for (const y of [1.4, 3.7]) for (let i = 0; i < n; i++) {
    if (Math.abs(i - gap) < 1.6) continue; const a = i / n * 6.283, c = Math.cos(a), s = Math.sin(a);
    orb(v1.set(e.p.x + c * e.r, y, e.p.z + s * e.r), v2.set(c, 0, s).multiplyScalar(17), 14, true);
  }
}
function slamFx(e) {
  const k = MODE(), c = v1.set(e.p.x, .4, e.p.z).clone(), up = new THREE.Vector3(0, 1, 0);
  fx.flash(c, fxC, 60, .3); fx.ring(e.p, 1, 16, .55, fxC); fx.star(c.clone().setY(2), 8, fxC, .2);
  if (k === 0) { for (let i = 0; i < 4; i++) fx.ring(e.p, 1 + i * 2, 7 + i * 3, .4 + i * .14, fxC); fx.spark(c, 30, fxC, 16, .12, 14, .6); }
  else if (k === 1) { fx.streak(c, 70, up, .7, fxC, 34, .7, .05); fx.spark(c, 70, fxC, 18, .17, -8, 1.1); }
  else if (k === 2) { for (let i = 0; i < 6; i++) fx.ring(c.clone().setY(.3 + i * .9), 3, 12 - i, .7, fxC); }
  else if (k === 3) { fx.burst(c, 46, fxC, 21, .46); fx.streak(c, 34, up, .45, WHITE, 28, .4, .04); }
  else if (k === 4) { fx.spark(c, 120, new THREE.Color(.7, .62, .55), 13, .34, -3, 1.6); fx.spark(c, 40, fxC, 22, .14, 10, .7); }
  else if (k === 5) { [0, 1.57, .78, 2.35].forEach(a => { for (const s of [1, -1]) fx.streak(c, 12, new THREE.Vector3(Math.cos(a) * s, .05, Math.sin(a) * s), .03, fxC, 48, .42, .07); }); }
  else if (k === 6) { fx.streak(c, 90, up, .55, fxC, 30, .8, .05); fx.burst(c, 34, fxC, 15, .24, up); fx.ring(e.p, 3, 13, .9, WHITE); }
  else if (k === 7) { fx.airCrack(c.clone().setY(3), 13, 11, .05, .8); fx.spark(c, 50, fxC, 22, .1, 0, .4); }
  else if (k === 8) { fx.burst(c, 64, new THREE.Color(1.4, 1.5, 1.7), 17, .3, up); fx.ring(e.p, 2, 9, .8, WHITE); }
  else if (k === 10) { fx.burst(c, 50, CHILLC, 16, .34, up); fx.spark(c, 90, SNOWC, 11, .14, 2, 1.8); for (let i = 0; i < 3; i++) fx.ring(e.p, 1 + i * 2, 9 + i * 4, .5 + i * .15, i ? fxC : WHITE); bloomRing(e.p, null, 10, 0); }
  else { for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; fx.streak(c.clone().add(new THREE.Vector3(Math.cos(a) * 3, 0, Math.sin(a) * 3)), 7, new THREE.Vector3(Math.cos(a), .04, Math.sin(a)), .02, fxC, 40, .45, .06); } fx.ring(e.p, 12, 1, .6, WHITE); }
}
/* ---------- signature boss attacks ---------- */
const timed = [], hazards = [], SIG = { icefall: 'ICEFALL', bloom: 'GLACIAL BLOOM', hail: 'HAILSTORM', whiteout: 'WHITEOUT', harmony: 'HARMONY', requiem: 'REQUIEM', roll: 'AVALANCHE', glacier: 'GLACIER WALL', melt: 'MELTWATER', zero: 'ABSOLUTE ZERO', swing: 'DEATH SWING', storm: 'BLADE STORM', toll: 'THE TOLL', lines: 'FAULT LINES', sectors: 'BURNING HOURS', cross: 'CROSS CUT', tide: 'THE TIDE', blink: 'FALSE IMAGES', stolen: 'STOLEN TIME', rewind: 'REWIND', count: 'COUNTDOWN' };
const later = (t, fn) => timed.push({ t, fn });
function clearSig() { timed.length = 0; hazards.forEach(h => h.end && h.end()); hazards.length = 0; P.slowMove = 0; G.bossHold = 0; G.whiteout = 0; $('cd').classList.remove('on'); }
function updateSig(dt) {
  for (let i = timed.length - 1; i >= 0; i--) { const q = timed[i]; q.t -= dt; if (q.t <= 0) { timed.splice(i, 1); q.fn(); } }
  for (let i = hazards.length - 1; i >= 0; i--) if (hazards[i].up(dt) === false) { hazards[i].end && hazards[i].end(); hazards.splice(i, 1); }
}
const seenAnn = new Set(store.get('annSeenList', []));
function handleAnns(j) {
  if (!j) return;
  if (j.kicked || (j.in === false && !j.banned)) { location.reload(); return; }
  const list = Array.isArray(j.announce) ? j.announce : [];
  const live = new Set(list.map(a => a.id));
  if (G.noticeId && !live.has(G.noticeId)) { $('notice').classList.remove('on'); G.noticeId = null; }
  noticeQ.splice(0, noticeQ.length, ...noticeQ.filter(q => !q.id || live.has(q.id)));
  for (const a of list) if (!seenAnn.has(a.id)) { seenAnn.add(a.id); notice('ANNOUNCEMENT', a.text, a.id); }
  store.set('annSeenList', [...seenAnn].filter(id => live.has(id)));
  if (j.ver && j.ver !== document.querySelector('meta[name="as-ver"]').content && !G.verWarned) { G.verWarned = true; notice('UPDATE AVAILABLE', 'A new version is out. Refresh the page when you get a chance.'); }
}
const noticeQ = [];
function notice(title, text, id = null) {
  noticeQ.push({ title, text, id }); if (!$('notice').classList.contains('on')) nextNotice();
}
function nextNotice() {
  const q = noticeQ.shift(), n = $('notice'); if (!q) { n.classList.remove('on'); G.noticeId = null; return; }
  n.querySelector('small').textContent = q.title; n.querySelector('b').textContent = q.text; G.noticeId = q.id;
  n.classList.add('on'); audio.ui(); clearTimeout(G.noticeT); G.noticeT = setTimeout(nextNotice, 7000);
}
function oldNotice(title, text) {
  const n = $('notice'); n.querySelector('small').textContent = title; n.querySelector('b').textContent = text;
  n.classList.add('on'); audio.ui(); clearTimeout(G.noticeT); G.noticeT = setTimeout(() => n.classList.remove('on'), 9000);
}
function attackName(t) { const a = $('atk'); a.textContent = t; a.classList.remove('on'); void a.offsetWidth; a.classList.add('on'); }
const D = () => DIFF[G.diff].dmg, UP3 = new THREE.Vector3(0, 1, 0);
const round = (e, gap, rest, fn) => { if (e.t > 0) return; e.c--; e.t = gap; fn(e.c); if (e.c <= 0) { e.st = 'idle'; e.t = rest; } };
const flatMat = op => new THREE.MeshBasicMaterial({ color: fxC.clone(), transparent: true, opacity: op, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
function startSwing() {
  const a = Math.atan2(P.pos.z, P.pos.x), strip = new THREE.Mesh(new THREE.PlaneGeometry(76, 5.4), flatMat(.18));
  strip.rotation.set(-Math.PI / 2, 0, -a); strip.position.y = .07; scene.add(strip);
  const w = mesh(GEO.octa, glassMat, [2.5, 3.2, 2.5]); const co = mesh(GEO.octa, new THREE.MeshBasicMaterial({ color: fxC.clone() }), [1.1, 1.5, 1.1]); w.add(co); scene.add(w);
  let T = -.85, hit = false;
  hazards.push({
    up(dt) {
      T += dt; const k = T < 0 ? 0 : T / 1.3, s = 37 * Math.cos(Math.PI * Math.min(k, 1));
      strip.material.opacity = T < 0 ? .12 + Math.abs(Math.sin(T * 12)) * .14 : .3 * (1 - k);
      w.position.set(Math.cos(a) * s, 1.8 + (s / 37) ** 2 * 11, Math.sin(a) * s); w.rotation.y += dt * 8;
      if (T > 0) { fx.streak(w.position, 2, v1.set(0, .2, 0), .8, fxC, 12, .35, .04); if (Math.abs(s) < 4 && Math.random() < .4) { audio.slam(); } if (!hit && w.position.distanceTo(v1.set(P.pos.x, P.pos.y + 1, P.pos.z)) < 3.9) { hit = true; hurt(20 * D(), w.position); } }
      return k < 1;
    },
    end() { scene.remove(strip, w); strip.geometry.dispose(); strip.material.dispose(); co.material.dispose(); },
  });
}
function eruptLine(e, angle) {
  const dx = Math.cos(angle), dz = Math.sin(angle);
  for (let i = 1; i <= 14; i++) {
    const p = new THREE.Vector3(e.p.x + dx * i * 2.8, .15, e.p.z + dz * i * 2.8); if (Math.hypot(p.x, p.z) > ARENA) break;
    later(i * .035, () => fx.spark(p, 5, fxC, 1.2, .24, 0, 1));
    later(.95 + i * .04, () => { fx.streak(p, 9, UP3, .22, WHITE, 30, .34, .05); fx.burst(p, 3, fxC, 12, .22, UP3); if (i % 4 === 0) audio.crack(); if (Math.hypot(P.pos.x - p.x, P.pos.z - p.z) < 1.9 && P.pos.y < 8) hurt(15 * D(), p); });
  }
}
function burnSlices(flip) {
  const n = 12, w = 6.283 / n, ang = i => i * w;
  for (let i = flip ? 1 : 0; i < n; i += 2) {
    const a0 = ang(i), m = new THREE.Mesh(new THREE.RingGeometry(3, ARENA, 18, 1, a0, w), flatMat(.14)); m.rotation.x = -Math.PI / 2; m.position.y = .06; scene.add(m);
    let T = 0;
    hazards.push({
      up(dt) {
        T += dt;
        if (T < 1) m.material.opacity = .1 + Math.abs(Math.sin(T * 13)) * .14;
        else {
          m.material.opacity = .62 * (1 - (T - 1) / 1.3 * .6);
          const th = a0 + rnd(w), r = rnd(4, ARENA); fx.spark(v1.set(Math.cos(th) * r, .15, -Math.sin(th) * r), 2, fxC, 2, .2, -9, .8);
          const pa = (Math.atan2(-P.pos.z, P.pos.x) + 6.283) % 6.283, pr = Math.hypot(P.pos.x, P.pos.z);
          if (pa >= a0 && pa < a0 + w && pr > 3 && P.pos.y < 2.6) hurt(13 * D());
        }
        return T < 2.3;
      },
      end() { scene.remove(m); m.geometry.dispose(); m.material.dispose(); },
    });
  }
}
function crossCut() {
  const c = P.pos.clone(), base = rnd(1.57);
  for (const a of [base, base + 1.5708]) {
    const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), mat = tubeMat(fxC), m = new THREE.Mesh(TUBE, mat); mat.uniforms.uM.value = 5; mat.uniforms.uDash.value = 1; mat.uniforms.uLen.value = 100;
    m.quaternion.setFromUnitVectors(UP3, d); m.position.set(c.x, 1, c.z); m.scale.set(.12, 110, .12); m.frustumCulled = false; scene.add(m);
    let T = 0, did = false;
    hazards.push({
      up(dt) {
        T += dt;
        if (T >= .8 && !did) {
          did = true; mat.uniforms.uDash.value = 0; m.scale.set(1.15, 110, 1.15); audio.cut(); addTrauma(.3); cutScreen(1, a);
          fx.streak(v1.copy(c).setY(1), 16, d, .05, WHITE, 44, .35, .05); fx.streak(v1, 16, v2.copy(d).negate(), .05, WHITE, 44, .35, .05);
          const px = P.pos.x - c.x, pz = P.pos.z - c.z; if (Math.abs(px * d.z - pz * d.x) < 1.5 && P.pos.y < 7) hurt(18 * D(), c);
        }
        if (did) mat.uniforms.uA.value = Math.max(0, 1 - (T - .8) / .3);
        return T < 1.1;
      },
      end() { scene.remove(m); mat.dispose(); },
    });
  }
}
function stolenTime() {
  P.slowMove = 2.4; G.bossHold = 1.8; audio.hold(true); later(1.75, () => audio.hold(false)); addTrauma(.3); fx.ring(P.pos, 16, 3, .7, HARD);
  const c = P.pos.clone();
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * 6.283 + rnd(.1), r = rnd(8, 12), p = new THREE.Vector3(c.x + Math.cos(a) * r, rnd(.9, 3.5), c.z + Math.sin(a) * r);
    if (pillars.some(q => Math.hypot(q.x - p.x, q.z - p.z) < q.r + .5)) continue;
    const o = orb(p, v1.set(0, 0, 0), 13, true); o.hang = 1.75 + i * .012;
  }
}
const pHist = [];
function ghost() {
  const core = new THREE.MeshBasicMaterial({ color: fxC.clone() }), g2 = new THREE.Group(), b = mesh(GEO.octa, glassMat, [.55, 1.15, .55], [0, 1.15, 0]); g2.add(b, mesh(GEO.octa, core, [.2, .3, .2], [0, 1.5, 0])); scene.add(g2);
  let T = 0, cd = 0;
  hazards.push({
    up(dt) {
      T += dt; cd -= dt; const t = G.t - 2.5; let f = pHist[0]; for (let i = pHist.length - 1; i >= 0; i--) if (pHist[i].t <= t) { f = pHist[i]; break; }
      if (f) { g2.position.set(f.x, f.y, f.z); fx.spark(v1.set(f.x, f.y + 1, f.z), 1, fxC, .6, .1, 0, .6); if (T > .8 && cd <= 0 && Math.hypot(P.pos.x - f.x, P.pos.z - f.z) < 1.3 && Math.abs(P.pos.y - f.y) < 2) { cd = 1; hurt(14 * D(), g2.position); } }
      return T < 9;
    },
    end() { scene.remove(g2); core.dispose(); },
  });
}
function sigUpdate(e, dt, hpK, origin) {
  if (e.st === 'swing') round(e, 2.5, 1, () => startSwing());
  else if (e.st === 'storm') round(e, 1.7, 1.2, c => { audio.orb(); addTrauma(.2); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + c * .26, o = orb(v1.set(e.p.x, 1.6 + (i % 2) * 1.9, e.p.z), v2.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(26), 14, true); o.turn = .95; o.l = 3; } });
  else if (e.st === 'toll') round(e, .8, 1.1, c => { const tall = c % 2 === 0; shockwave(e.p, 23, ARENA * 1.1, 13, tall); audio.bell(); addTrauma(.2); for (let i = 0; i < 3; i++) fx.ring(v1.set(e.p.x, 1 + i * 2, e.p.z), 3, 10, .6, tall ? HARD : fxC); });
  else if (e.st === 'lines') round(e, 1.9, 1, () => { const a = Math.atan2(P.pos.z - e.p.z, P.pos.x - e.p.x); audio.warn(); [-.5, -.25, 0, .25, .5].forEach(o => eruptLine(e, a + o)); });
  else if (e.st === 'sectors') round(e, 2.4, 1, c => { audio.warn(); burnSlices(c % 2 === 1); });
  else if (e.st === 'cross') round(e, 1.25, 1, () => { audio.warn(); crossCut(); });
  else if (e.st === 'tide') round(e, 1.8, 1.2, c => { const a = e.ang + (c % 2) * 3.1416, far = 78, p = new THREE.Vector3(Math.cos(a) * far, 0, Math.sin(a) * far); shockwave(p, 22, far + 46, 14, c === 0, far - 42); audio.warn(); });
  else if (e.st === 'blink') round(e, .85, 1.1, () => {
    fx.spark(origin, 34, fxC, 12, .12, 0, .5); const a = rnd(6.283), r = rnd(6, 24); e.p.set(Math.cos(a) * r, 0, Math.sin(a) * r); audio.orb(); fx.ring(e.p, 8, 1, .3, fxC);
    for (let i = 0; i < 18; i++) { const t = i / 18 * 6.283; orb(v1.set(e.p.x, 1.5, e.p.z), v2.set(Math.cos(t), 0, Math.sin(t)).multiplyScalar(17), 11); }
  });
  else if (e.st === 'stolen') { if (e.t <= 0) { e.st = 'idle'; e.t = 1.4; } }
  else if (e.st === 'count') {
    e.core.color.copy(HARD).lerp(WHITE, .5 + Math.sin(G.t * 16) * .5); $('cd').textContent = Math.max(0, Math.ceil(e.t));
    if (e.cd0 - e.hp >= e.maxHp * .08) { $('cd').classList.remove('on'); e.st = 'recover'; e.t = 2.6; e.up = 0; attackName('COUNTDOWN BROKEN'); achieve('count'); audio.shatter(14); fx.star(origin, 18, ICE, .3); crackV = .6; shatterV = .6; addTrauma(.5); }
    else if (e.t <= 0) { $('cd').classList.remove('on'); e.st = 'idle'; e.t = 1.5; audio.shatter(24); addTrauma(1); floorShock(e.p, 2); fx.ring(e.p, 1, 40, .8, HARD); fx.star(origin, 34, HARD, .4); fx.streak(origin, 100, UP3, 1, HARD, 44, .7, .05); hurt(55 * D(), e.p); }
  }
}
function startMove(e, m, hpK) {
  if (SIG[m]) attackName(SIG[m]);
  if (EVM[m]) { evStart(e, m, hpK); return; }
  if (m === 'swing') { e.st = m; e.c = hpK < .5 ? 4 : 3; e.t = .7; audio.warn(); }
  if (m === 'storm') { e.st = m; e.c = 3; e.t = .7; audio.warn(); }
  if (m === 'toll') { e.st = m; e.c = hpK < .5 ? 7 : 5; e.t = .7; audio.bell(); }
  if (m === 'lines') { e.st = m; e.c = 3; e.t = .5; }
  if (m === 'sectors') { e.st = m; e.c = hpK < .5 ? 4 : 3; e.t = .5; }
  if (m === 'cross') { e.st = m; e.c = hpK < .5 ? 5 : 3; e.t = .5; }
  if (m === 'tide') { e.st = m; e.c = 4; e.t = .4; e.ang = rnd(6.283); }
  if (m === 'blink') { e.st = m; e.c = hpK < .5 ? 6 : 4; e.t = .4; }
  if (m === 'stolen') { e.st = m; e.t = 3; stolenTime(); }
  if (m === 'rewind') { e.st = 'idle'; e.t = 1.6; ghost(); audio.warn(); }
  if (m === 'count') { e.st = 'count'; e.t = 9; e.cd0 = e.hp; e.up = 0; $('cd').classList.add('on'); audio.warn(); }
  if (m === 'laser') { e.st = 'laserw'; e.t = 1.25; audio.laserCharge(); e.aim = new THREE.Vector3(P.pos.x + rnd(-7, 7), P.pos.y + 1, P.pos.z + rnd(-7, 7)); }
  if (m === 'hardfan') { e.st = 'hardfan'; e.c = hpK < .5 ? 4 : 3; e.t = .5; audio.warn(); }
  if (m === 'rain') { e.st = 'rain'; e.c = hpK < .5 ? 18 : 12; e.t = .3; audio.warn(); }
  if (m === 'fan') { e.st = 'fan'; e.c = hpK < .5 ? 5 : 3; e.t = .45; }
  if (m === 'ring') { e.st = 'ring'; e.c = hpK < .5 ? 4 : 2; e.t = .5; }
  if (m === 'summon') { e.st = 'summon'; e.t = .8; audio.warn(); }
  if (m === 'slam') { e.st = 'slamUp'; e.t = 1.15; audio.warn(); }
  if (m === 'sweep') {
    e.st = 'sweepw'; e.t = 1.2; e.ang = rnd(6.28); e.dirA = Math.random() < .5 ? 1 : -1; e.c = e.boss === 0 ? 1 : e.boss + 1; audio.warn();
    e.parts.beams.forEach((b, i) => { b.visible = i < e.c; sweepLook(b, i % 2 === 1, true); });
  }
}

/* ---------- FROSTFALL: event bosses ---------- */
const EV_SUMMON = [['frag', 'frag', 'flake', 'flake', 'glider'], ['frag', 'rime', 'flake', 'flake', 'drifter'], ['rime', 'spire', 'frag', 'glider', 'flake'], ['warden', 'frag', 'frag', 'glider', 'flake', 'flake'], ['warden', 'rime', 'spire', 'drifter', 'frag', 'flake', 'flake']];
const EVM = { icefall: 1, bloom: 1, hail: 1, whiteout: 1, harmony: 1, requiem: 1, roll: 1, glacier: 1, melt: 1, zero: 1 };
const ICICLE_G = new THREE.ConeGeometry(.55, 3.4, 5), RING_G = new THREE.RingGeometry(.86, 1, 48), DISC_G = new THREE.CircleGeometry(1, 40), WATER_G = new THREE.CircleGeometry(ARENA, 72), QE = new THREE.Quaternion(), AXE = new THREE.Vector3();
const angD = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
function buildEvBoss(k, parts, core) {
  const B = parts.body;
  if (k === 0) { // The Rime Herald: a tall spire with a crown of icicles, a halo and a ring of hanging icicles
    B.add(mesh(GEO.octa, glassMat, [1.7, 5.4, 1.7]), mesh(GEO.octa, core, [.5, 1.5, .5]));
    for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283, m = mesh(GEO.spike, glassMat, [.45, 2.2, .45], [Math.cos(t) * 1.3, 3.6, Math.sin(t) * 1.3]); m.rotation.set(Math.sin(t) * .45, 0, -Math.cos(t) * .45); B.add(m); }
    const halo = mesh(GEO.torus, core, [2.3, 2.3, 2.3], [0, 4.9, 0]); halo.rotation.x = Math.PI / 2; B.add(halo);
    parts.orbit = new THREE.Group(); parts.spin.add(parts.orbit);
    for (let i = 0; i < 8; i++) { const t = i / 8 * 6.283, m = mesh(GEO.spike, glassMat, [.38, 2, .38], [Math.cos(t) * 4.6, 0, Math.sin(t) * 4.6]); m.rotation.x = Math.PI; parts.orbit.add(m); }
  } else if (k === 1) { // Hailstorm: a storm core inside three belts of hail
    B.add(mesh(GEO.dodeca, glassMat, [2.4, 2.4, 2.4]), mesh(GEO.ico, core, [1, 1, 1]));
    parts.belts = [];
    for (let j = 0; j < 3; j++) {
      const g = new THREE.Group(), n = 12 + j * 3; g.rotation.set(j * .7 + .3, 0, j * .5);
      for (let i = 0; i < n; i++) { const t = i / n * 6.283, r = 3.8 + j * 1.1, s = rnd(.25, .55), m = mesh(GEO.box, glassMat, [s, s, s], [Math.cos(t) * r, rnd(-.3, .3), Math.sin(t) * r]); m.rotation.set(rnd(3), rnd(3), 0); g.add(m); }
      parts.spin.add(g); parts.belts.push(g);
    }
  } else if (k === 2) { // The Frozen Choir: three singing crystals
    parts.trio = [];
    for (let i = 0; i < 3; i++) { const g = new THREE.Group(), t = i / 3 * 6.283; g.position.set(Math.cos(t) * 2.4, 0, Math.sin(t) * 2.4); g.add(mesh(GEO.octa, glassMat, [.95, 3.4, .95]), mesh(GEO.octa, core, [.3, .9, .3])); B.add(g); parts.trio.push(g); }
    B.add(mesh(GEO.ico, core, [.55, .55, .55]));
    parts.rings = []; for (let i = 0; i < 2; i++) { const r = mesh(GEO.torus, core, [3.6 + i * 1.2, 3.6 + i * 1.2, 3.6 + i * 1.2]); parts.spin.add(r); parts.rings.push(r); }
  } else if (k === 3) { // Avalanche: a jagged boulder of packed ice
    B.add(mesh(GEO.ico, glassMat, [3.1, 2.8, 3.1]), mesh(GEO.dodeca, core, [.9, .9, .9]));
    for (let i = 0; i < 13; i++) { const d = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), m = mesh(GEO.spike, glassMat, [.7, rnd(1.6, 2.6), .7]); m.position.copy(d).multiplyScalar(2.6); m.quaternion.setFromUnitVectors(UPV, d); B.add(m); }
  } else { // The Thaw: a heart of ice inside a shell that melts away
    parts.heart = mesh(GEO.ico, core, [1.1, 1.1, 1.1]); B.add(mesh(GEO.ico, glassMat, [2.1, 2.1, 2.1]), parts.heart);
    parts.shell = new THREE.Group(); parts.spin.add(parts.shell); parts.plates = [];
    for (let i = 0; i < 12; i++) {
      const y = (i + .5) / 12 * 2 - 1, q = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(i * 2.4) * q, y, Math.sin(i * 2.4) * q);
      const m = mesh(GEO.hex, glassMat, [1.05, .22, 1.05]); m.quaternion.setFromUnitVectors(UPV, d); m.position.copy(d).multiplyScalar(3.4); m.userData.d = d; parts.shell.add(m); parts.plates.push(m);
    }
  }
}
function evAnim(e, dt, hpK) {
  const p = e.parts;
  if (p.orbit) { p.orbit.rotation.y -= dt * .9; p.orbit.position.y = Math.sin(e.phase * 1.3) * .4; }
  if (p.belts) p.belts.forEach((b, i) => { b.rotation.y += dt * (1.3 - i * .3) * (i % 2 ? -1 : 1) * (e.st === 'hail' ? 3 : 1); });
  if (p.trio) p.trio.forEach((g, i) => { g.position.y = Math.sin(e.phase * 2 + i * 2.1) * .8; const s = 1 + (e.sing || 0) * .3 * Math.max(0, Math.sin(G.t * 22 + i * 2)); g.scale.set(s, 1, s); });
  if (p.shell) {
    p.shell.rotation.y += dt * .4; p.shell.rotation.x += dt * .17; const out = hpK < .5 ? 1 : 0;
    p.plates.forEach((m, i) => { m.position.copy(m.userData.d).multiplyScalar(3.4 + out * (1.4 + Math.sin(e.phase * 2 + i) * .7)); });
    p.heart.scale.setScalar(1.1 * (1 + Math.sin(e.phase * (out ? 7 : 4)) * .12));
    if (dt > 0 && Math.random() < .35) fx.spark(v1.set(e.p.x + rnd(-3, 3), 5.5 + e.up + rnd(-2, 2), e.p.z + rnd(-3, 3)), 1, fxC, .5, .1, 9, .9);
  }
  e.sing = Math.max(0, (e.sing || 0) - dt * 2);
}
/* icicles that fall where rings mark the floor */
function icicleDrop(x, z, delay) {
  const ring = new THREE.Mesh(RING_G, flatMat(0)), fill = new THREE.Mesh(DISC_G, flatMat(0)), glow = new THREE.MeshBasicMaterial({ color: fxC.clone() });
  for (const m of [ring, fill]) { m.rotation.x = -Math.PI / 2; m.position.set(x, .06, z); scene.add(m); } ring.scale.setScalar(2.3);
  const ic = mesh(ICICLE_G, glassMat); ic.rotation.x = Math.PI; ic.visible = false; const inner = new THREE.Mesh(ICICLE_G, glow); inner.scale.set(.35, .8, .35); ic.add(inner); scene.add(ic);
  let T = -delay, hit = false;
  hazards.push({
    up(dt) {
      T += dt; if (T < 0) return true;
      ring.material.opacity = T < .95 ? .25 + Math.abs(Math.sin(T * 14)) * .3 : Math.max(0, .5 - (T - .95) * 1.5);
      fill.scale.setScalar(2.3 * clamp(T / .95, 0, 1)); fill.material.opacity = T < .95 ? .14 : 0;
      if (T > .55 && T < .95) { const f = (T - .55) / .4; ic.visible = true; ic.position.set(x, lerp(26, 1.7, f * f), z); }
      if (T >= .95 && !hit) {
        hit = true; ic.position.set(x, 1.7, z); audio.hit(.6); v1.set(x, .6, z);
        fx.burst(v1, 16, CHILLC, 11, .2, UPV); fx.spark(v1, 22, SNOWC, 9, .1, 8, .6); fx.ring(v1, .4, 3.4, .35, fxC); floorShock(v1, .25);
        if (Math.hypot(P.pos.x - x, P.pos.z - z) < 2.3 && P.pos.y < 3) hurt(16 * D(), v1);
      }
      if (hit) { const q = Math.max(0, 1 - (T - .95) / .9); ic.scale.set(q, 1, q); }
      return T < 1.9;
    },
    end() { scene.remove(ring, fill, ic); ring.material.dispose(); fill.material.dispose(); glow.dispose(); },
  });
}
function icefallWave() {
  audio.icefall(); const px = P.pos.x + P.vel.x * .45, pz = P.pos.z + P.vel.z * .45;
  for (let i = 0; i < 5; i++) {
    const a = rnd(6.283), r = i === 0 ? 0 : rnd(4, 12); let x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
    const q = Math.hypot(x, z); if (q > ARENA - 2) { x *= (ARENA - 2) / q; z *= (ARENA - 2) / q; }
    icicleDrop(x, z, i * .07);
  }
}
/* a ring of ice spikes bursting outward, with one gap */
function bloomRing(p, gap, maxR = ARENA + 3, dmg = 16) {
  const N = 60, mat = new THREE.MeshBasicMaterial({ color: fxC.clone().multiplyScalar(.85) }), im = new THREE.InstancedMesh(GEO.spike, mat, N);
  im.frustumCulled = false; scene.add(im);
  const c = p.clone(); let r = 1.5, hit = false, T = 0;
  hazards.push({
    up(dt) {
      T += dt; r += 15 * dt; const fade = clamp((maxR - r) / 4, 0, 1), grow = Math.min(1, T * 6);
      for (let i = 0; i < N; i++) {
        const a = i / N * 6.283; let h = (1.15 + .55 * Math.sin(i * 7.3)) * fade * grow;
        if (gap !== null && angD(a, gap) < .3) h = 0;
        QE.setFromAxisAngle(AXE.set(-Math.sin(a), 0, Math.cos(a)), -.32); MM.compose(v1.set(c.x + Math.cos(a) * r, h * .42, c.z + Math.sin(a) * r), QE, v2.set(.55, Math.max(h, .001), .55)); im.setMatrixAt(i, MM);
      }
      im.instanceMatrix.needsUpdate = true;
      if (dt > 0 && Math.random() < .7) { const a = rnd(6.283); fx.spark(v1.set(c.x + Math.cos(a) * r, .3, c.z + Math.sin(a) * r), 2, SNOWC, 3, .1, 4, .5); }
      const d = Math.hypot(P.pos.x - c.x, P.pos.z - c.z), inGap = gap !== null && angD(Math.atan2(P.pos.z - c.z, P.pos.x - c.x), gap) < .26;
      if (dmg && !hit && Math.abs(d - r) < 1 && P.pos.y < 1.5 && !inGap) { hit = true; hurt(dmg * D(), c); }
      return r < maxR;
    },
    end() { scene.remove(im); mat.dispose(); im.dispose(); },
  });
}
/* Hailstorm */
function hailTick(e, c) {
  for (let k = 0; k < 2; k++) {
    const a = rnd(6.283), r = k === 0 && c % 4 === 0 ? rnd(0, 2) : rnd(0, 15), tx = P.pos.x + Math.cos(a) * r, tz = P.pos.z + Math.sin(a) * r;
    const o = orb(v1.set(tx - e.wx * 11, 20, tz - e.wz * 11), v2.set(e.wx * 12, -22, e.wz * 12), 10); o.chill = true; o.l = 3; o.r = .42;
  }
  if (c % 6 === 0) audio.orb();
}
function whiteoutBlink(e, c) {
  const o0 = new THREE.Vector3(e.p.x, 5.5 + e.up, e.p.z); fx.spark(o0, 30, SNOWC, 10, .14, 0, .6);
  const a = rnd(6.283), r = rnd(10, 22); e.p.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  const o = new THREE.Vector3(e.p.x, 5.5 + e.up, e.p.z); fx.star(o, 12, fxC, .6); fx.flash(o, fxC, 140, .5); audio.warn();
  later(.4, () => {
    if (e.dead) return; audio.orb(); fx.star(o, 8, WHITE, .2); const base = leadAim(o, 21, .6);
    for (let i = 0; i < 9; i++) orb(o, base.clone().applyAxisAngle(UPV, (i - 4) * .13).multiplyScalar(21), 12);
  });
  if (c === 0) later(1, () => { G.whiteout = 0; });
}
/* The Frozen Choir */
function harmony() {
  const c = P.pos.clone(), a0 = rnd(6.283), R0 = 15, w = (Math.random() < .5 ? 1 : -1) * .45, pts = [0, 1, 2].map(() => new THREE.Vector3());
  const cms = [], verts = [0, 1, 2].map(() => { const g = mesh(GEO.octa, glassMat, [.6, 1.6, .6]), cm = new THREE.Mesh(GEO.octa, new THREE.MeshBasicMaterial({ color: fxC.clone() })); cm.scale.set(.25, .6, .25); g.add(cm); cms.push(cm); scene.add(g); return g; });
  const edges = [0, 1, 2].map(() => { const mat = tubeMat(fxC); mat.uniforms.uM.value = MODE(); const m = new THREE.Mesh(TUBE, mat); m.frustumCulled = false; scene.add(m); return m; });
  let T = 0, cd = 0, rang = false;
  hazards.push({
    up(dt) {
      T += dt; cd -= dt; const live = T > .9, k = clamp((T - .9) / 3.1, 0, 1), R = lerp(R0, .6, k * k * (3 - 2 * k));
      if (live && !rang) { rang = true; audio.bell(); }
      for (let i = 0; i < 3; i++) { const a = a0 + i * 2.094 + T * w; pts[i].set(c.x + Math.cos(a) * R, 0, c.z + Math.sin(a) * R); verts[i].position.set(pts[i].x, 1.4 + Math.sin(T * 6 + i) * .2, pts[i].z); verts[i].rotation.y += dt * 3; }
      for (let i = 0; i < 3; i++) {
        const A = pts[i], B2 = pts[(i + 1) % 3], m = edges[i], u = m.material.uniforms; v1.copy(B2).sub(A); const L = Math.max(v1.length(), .01);
        m.position.copy(A).add(B2).multiplyScalar(.5).setY(1.1); m.quaternion.setFromUnitVectors(UPV, v1.normalize()); const wd = live ? .3 : .07; m.scale.set(wd, L, wd);
        u.uLen.value = L; u.uDash.value = live ? 0 : 1; u.uA.value = live ? 1 : .55;
        if (live && cd <= 0 && P.pos.y < 2.2) {
          const ax = P.pos.x - A.x, az = P.pos.z - A.z, bx = B2.x - A.x, bz = B2.z - A.z, t = clamp((ax * bx + az * bz) / (bx * bx + bz * bz || 1), 0, 1), dx = ax - bx * t, dz = az - bz * t;
          if (dx * dx + dz * dz < .64 && hurt(16 * D(), m.position)) cd = .7;
        }
      }
      if (live && dt > 0 && Math.random() < .7) { const i = Math.floor(rnd(3)); fx.spark(v1.copy(pts[i]).lerp(pts[(i + 1) % 3], rnd(1)).setY(1.1), 1, fxC, 1.5, .12, 0, .4); }
      return T < 4.2;
    },
    end() { verts.forEach(g => scene.remove(g)); cms.forEach(m => m.material.dispose()); edges.forEach(m => { scene.remove(m); m.material.dispose(); }); },
  });
}
/* Avalanche */
function rollStrip(e) {
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flatMat(.15)); strip.position.y = .07; scene.add(strip); e.strip = strip;
  hazards.push({ up() { return e.st === 'roll' && !e.dead; }, end() { scene.remove(strip); strip.geometry.dispose(); strip.material.dispose(); if (e.strip === strip) e.strip = null; } });
}
function rollUpdate(e, dt) {
  const prt = e.parts, strip = e.strip;
  if (e.rp === 'aim') {
    e.up = lerp(e.up, -2.2, clamp(dt * 4, 0, 1));
    if (e.t > .3) e.rd = Math.atan2(P.pos.z - e.p.z, P.pos.x - e.p.x);
    if (strip) { const L = 64; strip.position.set(e.p.x + Math.cos(e.rd) * L / 2, .07, e.p.z + Math.sin(e.rd) * L / 2); strip.rotation.set(-Math.PI / 2, 0, -e.rd); strip.scale.set(L, e.r * 2 + .6, 1); strip.material.opacity = .1 + Math.abs(Math.sin(e.t * 14)) * .16; }
    e.rollA += dt * 3; prt.spin.quaternion.setFromAxisAngle(AXE.set(Math.sin(e.rd), 0, -Math.cos(e.rd)), e.rollA);
    if (Math.random() < .5) fx.spark(v1.set(e.p.x, .2, e.p.z), 2, SNOWC, 5, .12, 4, .5);
    if (e.t <= 0) { e.rp = 'go'; e.t = 2.4; e.rollHit = false; audio.slam(); addTrauma(.3); }
  } else {
    const sp = 27, dx = Math.cos(e.rd), dz = Math.sin(e.rd); e.p.x += dx * sp * dt; e.p.z += dz * sp * dt;
    e.rollA += sp * dt / e.r; prt.spin.quaternion.setFromAxisAngle(AXE.set(dz, 0, -dx), e.rollA);
    if (strip) strip.material.opacity *= Math.exp(-dt * 3);
    fx.spark(v1.set(e.p.x, .3, e.p.z), 4, SNOWC, 7, .14, 6, .7); if (Math.random() < .3) fx.burst(v1, 2, CHILLC, 6, .2, UPV);
    const pd = Math.hypot(P.pos.x - e.p.x, P.pos.z - e.p.z); if (pd < 14) trauma = Math.max(trauma, .18);
    if (!e.rollHit && pd < e.r + 1 && P.pos.y < 4.5 && hurt(19 * D(), e.p)) e.rollHit = true;
    const wall = Math.hypot(e.p.x, e.p.z) > ARENA - 3, rock = pillars.find(q => Math.hypot(q.x - e.p.x, q.z - e.p.z) < q.r + e.r * .8);
    if (wall || rock || e.t <= 0) {
      if (wall) { const q = Math.hypot(e.p.x, e.p.z); e.p.x *= (ARENA - 3) / q; e.p.z *= (ARENA - 3) / q; }
      if (rock) { e.p.x -= dx * 1.5; e.p.z -= dz * 1.5; }
      audio.slam(); addTrauma(.35); fx.ring(e.p, 1, 11, .5, fxC); floorShock(e.p, .8); fx.burst(v1.set(e.p.x, 1, e.p.z), 24, CHILLC, 14, .3, UPV);
      shockwave(e.p, 18, 14, 12);
      e.c--; if (e.c <= 0) { e.st = 'recover'; e.t = 1.4; prt.spin.quaternion.identity(); } else { e.rp = 'aim'; e.t = .75; }
    }
  }
}
function glacierWall(gaps) {
  const c = P.pos.clone(), gw = .4, segs = [], meshes = [], s = [...gaps].sort((a, b) => a - b);
  // Three measures a cylinder's angle as atan2(x, z); gaps are kept in that same measure
  for (let i = 0; i < s.length; i++) { const a0 = s[i] + gw, a1 = (i + 1 < s.length ? s[i + 1] : s[0] + 6.283) - gw; segs.push([a0, a1 - a0]); }
  const mats = [];
  for (const [t0, tl] of segs) { const mat = waveMat(fxC, MODE()), m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 3.6, 72, 1, true, t0, tl), mat); m.position.set(c.x, 1.8, c.z); scene.add(m); meshes.push(m); mats.push(mat); }
  let T = 0, r = 34, hit = false;
  hazards.push({
    up(dt) {
      T += dt; r = T < 1.2 ? 34 : 34 - (T - 1.2) * 7;
      for (const m of meshes) { m.scale.set(Math.max(r, .1), 1, Math.max(r, .1)); m.material.uniforms.uA.value = T < 1 ? .2 + Math.abs(Math.sin(T * 12)) * .2 : 1; }
      if (dt > 0) for (const g of s) for (const sd of [-1, 1]) if (Math.random() < .4) { const a = g + sd * gw; fx.streak(v1.set(c.x + Math.sin(a) * r, .2, c.z + Math.cos(a) * r), 1, UPV, .05, WHITE, 14, .4, .03); }
      if (T > 1 && !hit) {
        const d = Math.hypot(P.pos.x - c.x, P.pos.z - c.z), pa = Math.atan2(P.pos.x - c.x, P.pos.z - c.z), inGap = s.some(g => angD(pa, g) < gw * .85);
        if (Math.abs(d - r) < .9 && P.pos.y < 3.4 && !inGap && hurt(18 * D(), c)) hit = true;
      }
      return r > 1;
    },
    end() { meshes.forEach(m => { scene.remove(m); m.geometry.dispose(); }); mats.forEach(m => m.dispose()); },
  });
}
/* The Thaw */
function meltPulse() {
  const mat = new THREE.MeshBasicMaterial({ color: fxC.clone().multiplyScalar(.5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const m = new THREE.Mesh(WATER_G, mat); m.rotation.x = -Math.PI / 2; m.position.y = .08; scene.add(m);
  let T = 0, did = false, ticks = 0;
  hazards.push({
    up(dt) {
      T += dt;
      if (T < 1.05) {
        mat.opacity = (.05 + T * .14) * (.6 + .4 * Math.abs(Math.sin(T * 9)));
        const tk = Math.floor(T / .35); if (tk >= ticks && tk < 3) { audio.tick(tk === 2); ticks = tk + 1; fx.ring(v1.set(P.pos.x, .1, P.pos.z), 4 - tk, .5, .3, fxC); }
      } else if (!did) {
        did = true; mat.opacity = .6; audio.slam(); addTrauma(.3); floorShock(P.pos, 1.2);
        for (let i = 0; i < 24; i++) fx.spark(v1.set(P.pos.x + rnd(-25, 25), .2, P.pos.z + rnd(-25, 25)), 3, SNOWC, 3, .2, -5, 1.1);
        if (P.pos.y < .45 && hurt(15 * D())) chill(1.5);
      } else mat.opacity *= Math.exp(-dt * 4);
      return T < 1.8;
    },
    end() { scene.remove(m); mat.dispose(); },
  });
}
function absoluteZero() {
  chill(2.6); G.bossHold = 2.2; audio.hold(true); later(2.1, () => audio.hold(false)); audio.freeze(); addTrauma(.3); fx.ring(P.pos, 18, 2, .8, CHILLC);
  const c = P.pos.clone();
  [[9, 20, 1.9, 1.2], [14, 26, 2.9, 2.6]].forEach(([r, n, hang, y]) => {
    const gap = rnd(n);
    for (let i = 0; i < n; i++) {
      if (Math.abs(i - gap) < 2.6) continue; const a = i / n * 6.283, p = new THREE.Vector3(c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r);
      if (Math.hypot(p.x, p.z) > ARENA + 4 || pillars.some(q => Math.hypot(q.x - p.x, q.z - p.z) < q.r + .5)) continue;
      const o = orb(p, v1.set(0, 0, 0), 13, true); o.hang = hang + i * .004;
    }
  });
}
function evStart(e, m, hpK) {
  const low = hpK < .5;
  if (m === 'icefall') { e.st = m; e.c = low ? 4 : 3; e.t = .4; audio.warn(); }
  else if (m === 'bloom') { e.st = m; e.c = low ? 4 : 3; e.t = .5; audio.warn(); }
  else if (m === 'hail') { e.st = m; e.c = low ? 55 : 42; e.t = .5; const a = rnd(6.283); e.wx = Math.cos(a); e.wz = Math.sin(a); audio.warn(); }
  else if (m === 'whiteout') { e.st = m; e.c = low ? 5 : 4; e.t = .9; G.whiteout = 1; audio.warn(); }
  else if (m === 'harmony') { e.st = m; e.c = low ? 2 : 1; e.t = .3; }
  else if (m === 'requiem') { e.st = m; e.c = low ? 28 : 22; e.t = .4; e.ang = rnd(6.283); e.dirA = Math.random() < .5 ? 1 : -1; }
  else if (m === 'roll') { e.st = 'roll'; e.c = low ? 2 : 2; e.rp = 'aim'; e.t = .95; e.rollA = 0; e.rd = Math.atan2(P.pos.z - e.p.z, P.pos.x - e.p.x); rollStrip(e); audio.warn(); }
  else if (m === 'glacier') { e.st = m; e.c = 2; e.t = .3; audio.warn(); }
  else if (m === 'melt') { e.st = m; e.c = low ? 3 : 2; e.t = .3; }
  else if (m === 'zero') { e.st = 'zero'; e.t = 3.2; absoluteZero(); }
}
function evSig(e, dt, hpK) {
  const low = hpK < .5;
  if (e.st === 'icefall') round(e, 1.05, 1.1, () => icefallWave());
  else if (e.st === 'bloom') round(e, .85, 1.3, () => { audio.crack(); addTrauma(.15); fx.ring(e.p, 1, 8, .4, fxC); bloomRing(e.p, rnd(6.283)); });
  else if (e.st === 'hail') round(e, .075, 1.2, c => hailTick(e, c));
  else if (e.st === 'whiteout') round(e, 1.15, 1, c => whiteoutBlink(e, c));
  else if (e.st === 'harmony') round(e, 2.3, 1, () => { e.sing = 1; harmony(); });
  else if (e.st === 'requiem') round(e, .1, 1.2, c => {
    const n = 3; e.ang += .3 * e.dirA; e.sing = 1;
    for (let i = 0; i < n; i++) { const a = e.ang + i * 6.283 / n; orb(v1.set(e.p.x, c % 2 ? 1.3 : 2.9, e.p.z), v2.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(13), 11); }
    if (c % 3 === 0) audio.orb();
  });
  else if (e.st === 'roll') rollUpdate(e, dt);
  else if (e.st === 'glacier') round(e, 3.1, 1, () => { const a = rnd(6.283); glacierWall(low ? [a] : [a, a + Math.PI]); });
  else if (e.st === 'melt') round(e, 1.6, 1.2, () => meltPulse());
  else if (e.st === 'zero') { if (e.t <= 0) { e.st = 'idle'; e.t = 1.2; } }
}

/* ---------- FROSTFALL: ice trails, Glacier bolts ---------- */
const TRAIL_N = 160, trailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(.35, .6, .85), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const trailM = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 7).rotateX(-Math.PI / 2), trailMat, TRAIL_N); trailM.frustumCulled = false; scene.add(trailM);
const trail2 = []; let trI = 0; for (let i = 0; i < TRAIL_N; i++) { trail2.push({ x: 0, z: 0, l: 0, r: 1 }); trailM.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); }
function iceTrail(x, z) { const t = trail2[trI]; trI = (trI + 1) % TRAIL_N; t.x = x; t.z = z; t.l = 4; t.r = rnd(.9, 1.3); t.rot = rnd(6.28); }
function updateTrail(dt) {
  let on = false;
  for (let i = 0; i < TRAIL_N; i++) {
    const t = trail2[i]; if (t.l <= 0) continue; t.l -= dt; on = true;
    const k = t.l <= 0 ? 0 : Math.min(1, t.l / .8, (4 - t.l) * 8);
    MM.compose(v1.set(t.x, .035, t.z), QE.setFromAxisAngle(UPV, t.rot), v2.set(t.r * k, 1, t.r * k)); trailM.setMatrixAt(i, MM);
    if (k > .5 && P.grounded && G.mode === 'play' && Math.hypot(P.pos.x - t.x, P.pos.z - t.z) < t.r) chill(.6);
  }
  if (on) trailM.instanceMatrix.needsUpdate = true;
}
function clearTrail() { RCHARGE.forEach(c => { scene.remove(c.m); scene.remove(c.ring); }); RCHARGE.length = 0; fbs.forEach((b, i) => { b.on = false; fbM.setMatrixAt(i, ZERO); }); fbM.instanceMatrix.needsUpdate = true; trail2.forEach((t, i) => { t.l = 0; trailM.setMatrixAt(i, ZERO); }); trailM.instanceMatrix.needsUpdate = true; bolts.forEach((b, i) => { b.on = false; boltM.setMatrixAt(i, ZERO); }); boltM.instanceMatrix.needsUpdate = true; }
const BOLT_N = 96, boltM = new THREE.InstancedMesh(new THREE.ConeGeometry(.045, .7, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 2.1, 2.8), fog: false }), BOLT_N);
boltM.frustumCulled = false; scene.add(boltM); const bolts = []; let boI = 0;
for (let i = 0; i < BOLT_N; i++) { bolts.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), t: 0, d: 1, on: false, hit: false }); boltM.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); }
function bolt(a, b, hit) { const o = bolts[boI]; boI = (boI + 1) % BOLT_N; o.a.copy(a); o.b.copy(b); o.t = 0; o.d = Math.max(a.distanceTo(b) / 150, .02); o.on = true; o.hit = hit; }
// Lantern skin: shots fly as little fireballs, sized to the gun's own bullet
const FB_N = 96, fbM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, .5), fog: false }), FB_N);
fbM.frustumCulled = false; scene.add(fbM); const fbs = []; let fbI = 0;
for (let i = 0; i < FB_N; i++) { fbs.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), t: 0, d: 1, on: false, hit: false, s: .06 }); fbM.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); }
function fireball(a, b, hit, size) { const o = fbs[fbI]; fbI = (fbI + 1) % FB_N; o.a.copy(a); o.b.copy(b); o.t = 0; o.d = Math.max(a.distanceTo(b) / 95, .02); o.on = true; o.hit = hit; o.s = size; }
function updateFireballs(dt) {
  let on = false;
  for (let i = 0; i < FB_N; i++) {
    const o = fbs[i]; if (!o.on) continue; on = true; o.t += dt; const k = o.t / o.d;
    if (k >= 1) { o.on = false; fbM.setMatrixAt(i, ZERO); if (o.hit) { fx.spark(o.b, 4 + Math.round(o.s * 40), LAMPC, 5, .07 + o.s * .4, -2, .4); fx.ring(o.b, .1, o.s * 9, .25, FIRE2); } continue; }
    v1.copy(o.a).lerp(o.b, k); const fl = o.s * (1 + Math.sin(G.t * 40 + i) * .15); QE.identity(); MM.compose(v1, QE, v3.set(fl, fl, fl)); fbM.setMatrixAt(i, MM);
    if (Math.random() < .5) fx.spark(v1, 1, Math.random() < .5 ? LAMPC : FIREC, .6, o.s * .9, 1.5, .25 + Math.random() * .2);
  }
  if (on) fbM.instanceMatrix.needsUpdate = true;
}
function updateBolts(dt) {
  let on = false;
  for (let i = 0; i < BOLT_N; i++) {
    const o = bolts[i]; if (!o.on) continue; on = true; o.t += dt; const k = o.t / o.d;
    if (k >= 1) { o.on = false; boltM.setMatrixAt(i, ZERO); if (o.hit) { fx.burst(o.b, 3, CHILLC, 6, .09); fx.spark(o.b, 5, SNOWC, 5, .06, 4, .4); } continue; }
    v1.copy(o.a).lerp(o.b, k); v2.copy(o.b).sub(o.a).normalize(); QE.setFromUnitVectors(UPV, v2); MM.compose(v1, QE, v3.set(1, 1 + (1 - k) * .6, 1)); boltM.setMatrixAt(i, MM);
    if (Math.random() < .25) fx.spark(v1, 1, CHILLC, .4, .05, 0, .25);
  }
  if (on) boltM.instanceMatrix.needsUpdate = true;
}
const skinOn = k => (k === 'nf' ? meleeSkin() === 'nightfall' : k === 'lan' ? gunSkin() === 'lantern' : k === 'bs' ? meleeSkin() === 'frostbite' : gunSkin() === 'glacier');

/* ---------- FROSTFALL: quests and rewards ---------- */
const ev = Object.assign({ reach: 0, won: false, boss: [0, 0, 0, 0, 0], bossT: [0, 0, 0, 0, 0], stack: 0, done: {}, seen: false, fresh: [] }, store.get('ev', {}));
// time limits for the Flash Freeze quests, in seconds (measured from the boss appearing, paused time not counted)
const EV_TIME = [40, 55, 65, 75, 105];
const EV_BOSS_TXT = ['The Rime Herald', 'Hailstorm', 'The Frozen Choir', 'Avalanche', 'The Thaw'];
const EV_DEF = {
  journey: { name: 'JOURNEY', goals: [5, 10, 15, 20, 25], rew: [25, 40, 60, 90], items: ['hoarfrost'], txt: (g, i) => (i < 4 ? `Reach Chapter ${g}` : 'Beat The Thaw on Chapter 25'), met: (g, i) => (i < 4 ? ev.reach >= g : ev.won), prog: () => (ev.won ? 'Event beaten' : `Best: Chapter ${ev.reach}`) },
  untouched: { name: 'FLASH FREEZE', goals: [0, 1, 2, 3, 4], rew: [30, 50, 75, 110], items: ['frostbite', 'glacier'], txt: g => `Beat ${EV_BOSS_TXT[g]} in under ${EV_TIME[g]} seconds`, met: g => !!ev.bossT[g] && ev.bossT[g] <= EV_TIME[g], prog: () => `Best: ${ev.bossT.map((t, i) => (t ? Math.ceil(t) + 's' : '-')).join(' / ')}` },
  avalanche: { name: 'AVALANCHE', goals: [15, 25, 35, 45, 60], rew: [20, 35, 55, 80], items: ['frost'], txt: g => `Land ${g} stored hits in one Aftershock`, met: g => ev.stack >= g, prog: () => `Best: ${ev.stack} hits` },
};
const EV_ITEM = { hoarfrost: { name: 'Hoarfrost', kind: 'SHATTER EFFECT', q: 'journey' }, frostbite: { name: 'Frostbite', kind: 'BLADE SKIN', q: 'untouched' }, glacier: { name: 'Glacier', kind: 'GUN SKIN', q: 'untouched' }, frost: { name: 'Frostbloom', kind: 'COLOUR', q: 'avalanche' } };
const evHas = id => OWNER || (EV_ITEM[id].p2 ? (EV_ITEM[id].q === 'all' ? !!ev2.done.all : !!ev2.done[EV_ITEM[id].q + '-4']) : !!ev.done[EV_ITEM[id].q + '-4']);
const evOk = () => !G.devRun && !G.runMaxed && !G.god && (G.speed || 1) === 1;
const evCount = () => Object.keys(EV_DEF).reduce((n, k) => n + EV_DEF[k].goals.filter((g, i) => ev.done[k + '-' + i]).length, 0);
function evCheck() {
  for (const key in EV_DEF) {
    const d = EV_DEF[key];
    d.goals.forEach((g, i) => {
      const id = key + '-' + i; if (ev.done[id] || !d.met(g, i)) return;
      ev.done[id] = Date.now();
      if (i < 4) { inv.shards += d.rew[i]; G.earned = (G.earned || 0) + d.rew[i]; store.set('shards', inv.shards); evPop('QUEST COMPLETE', d.txt(g, i), `${octa('#fff')}+${d.rew[i]}`); }
      else { ev.fresh.push(...d.items); evPop('REWARD UNLOCKED', d.items.map(x => EV_ITEM[x].name).join(' + '), `${ICON.flake}${d.items.map(x => EV_ITEM[x].kind).join(' + ')}`, true); }
    });
  }
  store.set('ev', ev);
}
const evQ = []; let evBusy = false;
function evPop(small, big, extra, reward = false) { evQ.push({ small, big, extra, reward }); if (!evBusy) evNext(); }
function evNext() {
  const q = evQ.shift(), el = $('evpop'); if (!q) { evBusy = false; return; } evBusy = true;
  el.className = q.reward ? 'rw' : ''; el.innerHTML = `<small>${q.small}</small><b>${q.big}</b><span>${q.extra}</span>`; void el.offsetWidth; el.classList.add('on');
  if (q.reward) audio.chime(); else audio.pick();
  setTimeout(evNext, q.reward ? 4600 : 3600);
}
const ICON = {
  flake: '<svg class="ic" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7"/><path d="m9 3.5 3 2.5 3-2.5M9 20.5l3-2.5 3 2.5M4 10.5l3.6-.6L6.3 6.5M20 13.5l-3.6.6 1.3 3.4M4 13.5l3.6.6-1.3 3.4M20 10.5l-3.6-.6 1.3-3.4"/></g></svg>',
  blade: '<svg class="ic" viewBox="0 0 24 48"><path d="M10 34 9.4 30l-1.6-.6 1.2-1.2-1.6-2.6 1.6-.8-1.4-3.2 1.6-.6-1.6-3.4 1.8-.6-1.4-3.8 2-.6L12 4l2.2 9.4V34Z" fill="rgba(170,225,255,.35)" stroke="currentColor" stroke-width="1"/><path d="M12 8v25" stroke="#fff" stroke-width=".8"/><path d="m6 35 6-1.6 6 1.6M12 35v9" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>',
  katana: '<svg class="ic" viewBox="0 0 24 48"><path d="M11 34c.5-10 1-19 3-29-2.5 9-4 19-4.6 29Z" fill="rgba(255,255,255,.2)" stroke="currentColor" stroke-width="1"/><path d="M7 34.5h10M12 35v9" stroke="currentColor" stroke-width="1.6"/></svg>',
  gun: '<svg class="ic" viewBox="0 0 48 24"><path d="M4 8h22v6H11l-2 7H5l1.6-7H4Z" fill="rgba(255,255,255,.12)" stroke="currentColor" stroke-width="1.2"/><path d="M26 10h14" stroke="currentColor" stroke-width="2.2"/></svg>',
  glacier: '<svg class="ic" viewBox="0 0 48 24"><path d="M4 8h16l3-3 3 3v6H11l-2 7H5l1.6-7H4Z" fill="rgba(170,225,255,.3)" stroke="currentColor" stroke-width="1.2"/><path d="M26 9.5h13M26 12.5h13" stroke="currentColor" stroke-width="1.2"/><path d="m39 7 5 4-5 4" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="23" cy="10.5" r="1.6" fill="#fff"/></svg>',
  mace: '<svg class="ic" viewBox="0 0 24 48"><path d="M12 18v24" stroke="currentColor" stroke-width="2.4"/><path d="M10.5 36h3v6h-3Z" fill="currentColor"/><path d="M7 7h10v10H7Z" fill="rgba(255,255,255,.16)" stroke="currentColor" stroke-width="1.3"/><path d="M3.5 10h3.5v4H3.5ZM17 10h3.5v4H17ZM10 3.5h4V7h-4Z" fill="currentColor"/><path d="M10.5 10.5h3v3h-3Z" fill="#fff"/></svg>',
  scythe: '<svg class="ic" viewBox="0 0 24 48"><path d="M16 46 14.5 5" stroke="currentColor" stroke-width="1.8"/><path d="M14.6 6C9 2.5 3.5 6 1.5 15 5 9.5 9 8.4 14.7 9.6Z" fill="rgba(255,255,255,.16)" stroke="currentColor" stroke-width="1.1"/><path d="M1.5 15C5 9.5 9 8.4 14.7 9.6" stroke="#fff" stroke-width=".9" fill="none"/></svg>',
  rifle: '<svg class="ic" viewBox="0 0 48 24"><path d="M2 9h8l2-2h17v6H13l-2 7H7l1.6-7H2Z" fill="rgba(255,255,255,.12)" stroke="currentColor" stroke-width="1.2"/><path d="M29 9.6h15" stroke="currentColor" stroke-width="2"/><path d="M18 13l-1.2 6.5h3.6L21.6 13" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M15 5h7" stroke="currentColor" stroke-width="1.6"/></svg>',
  flame: '<svg class="ic" viewBox="0 0 48 24"><path d="M4 8h20v6H11l-2 7H5l1.6-7H4Z" fill="rgba(255,255,255,.12)" stroke="currentColor" stroke-width="1.2"/><circle cx="16" cy="17" r="3" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M24 9.5h6v3h-6" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M31 11c5-5 8-2 13-4-3 2-2 3 1 4-3 1-4 2-1 4-5-2-8 1-13-4Z" fill="#ff8a30" stroke="#ffc04a" stroke-width=".8"/></svg>',
  railbow: '<svg class="ic" viewBox="0 0 48 24"><path d="M4 10.5h28v3H12l-2 7H6l1.5-7H4Z" fill="rgba(255,255,255,.12)" stroke="currentColor" stroke-width="1.2"/><path d="M33 2q-5 10 0 20" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M33 2 24 12l9 10" fill="none" stroke="#9fe0ff" stroke-width=".8"/><path d="M20 12h24m0 0-3-2m3 2-3 2" stroke="#fff" stroke-width="1.1" fill="none"/></svg>',
  claws: '<svg class="ic" viewBox="0 0 24 48"><path d="M7 30h10v8H7Z" fill="rgba(255,255,255,.15)" stroke="currentColor" stroke-width="1.2"/><path d="M8.5 30c-1-8 0-14 2-19M12 30c-.6-9 .4-15 2.4-21M15.5 30c-.2-8 .8-13 2.6-18" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  greatsword: '<svg class="ic" viewBox="0 0 24 48"><path d="M9.5 33V7L12 2l2.5 5v26Z" fill="rgba(255,255,255,.2)" stroke="currentColor" stroke-width="1.1"/><path d="M12 8v23" stroke="#fff" stroke-width=".9"/><path d="M4 33.5h16M12 34v10" stroke="currentColor" stroke-width="1.8"/></svg>',
  windburst: '<svg class="ic" viewBox="0 0 24 48"><path d="M12 18v26" stroke="currentColor" stroke-width="2"/><path d="M12 4l6 6-6 7-6-7Z" fill="rgba(160,240,255,.3)" stroke="currentColor" stroke-width="1.2"/><path d="M2 11c4-4 7 3 10-1M22 9c-4 4-7-3-10 1" fill="none" stroke="#bff4ff" stroke-width="1"/></svg>',
  ice: '<svg class="ic" viewBox="0 0 48 24"><path d="M4 8h20v6H11l-2 7H5l1.6-7H4Z" fill="rgba(255,255,255,.12)" stroke="currentColor" stroke-width="1.2"/><circle cx="16" cy="17" r="3" fill="none" stroke="#9fdcff" stroke-width="1.2"/><path d="M24 9.5h6v3h-6" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M38 11h8M42 7v8M39 8l6 6M45 8l-6 6" stroke="#bfe6ff" stroke-width="1"/></svg>',
  chakram: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.5" fill="none" stroke="#9fdcff" stroke-width=".8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" stroke="currentColor" stroke-width="1.3"/></svg>',
  dagger: '<svg class="ic" viewBox="0 0 24 48"><path d="M10.6 30c-.2-8 .6-14 3-20-1 7-1.2 13-.8 20Z" fill="rgba(255,255,255,.2)" stroke="currentColor" stroke-width="1.1"/><path d="M7.5 30.5h9M12 31v7" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="40" r="2" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
  spear: '<svg class="ic" viewBox="0 0 24 48"><path d="M12 14v32" stroke="currentColor" stroke-width="1.6"/><path d="M12 2c3 4 3 8 0 12-3-4-3-8 0-12Z" fill="rgba(255,255,255,.2)" stroke="currentColor" stroke-width="1.1"/><path d="M10.5 15.5h3M10.5 17h3" stroke="#fff" stroke-width=".9"/></svg>',
  grenade: '<svg class="ic" viewBox="0 0 48 24"><path d="M8 7h22v6H14l-2 7H8l1.6-7H8Z" fill="rgba(255,255,255,.1)" stroke="currentColor" stroke-width="1.2"/><path d="M30 8.5h10v3H30" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="19" cy="15.5" r="4" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="44" cy="6" r="2.2" fill="#ffb050"/></svg>',
  arc: '<svg class="ic" viewBox="0 0 48 24"><path d="M4 9h20v5H11l-2 7H5l1.6-7H4Z" fill="rgba(255,255,255,.1)" stroke="currentColor" stroke-width="1.2"/><path d="M12 7v-2M16 7v-2M20 7v-2" stroke="#c88040" stroke-width="2"/><path d="M24 10h4l3-3 2 5 3-4 2 4 4-3" fill="none" stroke="#9fd0ff" stroke-width="1.3"/></svg>',
  crack: '<svg class="ic" viewBox="0 0 24 24"><path d="M12 12 4 5m8 7 9-4m-9 4-1 10m1-10 7 7m-7-7-8 4M7.5 8.2 5 9.5m12-3.6 1 2.2m-7.6 9.3-2.4 1.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  hoar: '<svg class="ic" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M12 1.5v21M2.9 6.75l18.2 10.5M2.9 17.25 21.1 6.75"/><path d="m10 4 2 2 2-2m-4 16 2-2 2 2M4.7 9.6 7.4 9l-.8-2.7m12.7 8.1-2.7.6.8 2.7M4.7 14.4l2.7.6-.8 2.7m12.7-8.1-2.7-.6.8-2.7"/><path d="m10.6 8 1.4 1 1.4-1m-2.8 8 1.4-1 1.4 1" stroke-width=".9"/></g></svg>',
};
const frostOct = `<svg class="oct" viewBox="0 0 24 34"><path d="M12 1 23 17 12 33 1 17ZM1 17H23M12 1V33" fill="none" stroke="url(#fg)" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
function renderEvBtn() {
  $('evp').textContent = ff2Open() ? `${evCount() + ev2Count()} / 30 QUESTS` : `${evCount()} / 15 QUESTS`;
  $('evnew').textContent = ev.fresh.length ? 'REWARD' : 'NEW'; $('evnew').style.display = !ev.seen || ev.fresh.length ? '' : 'none';
}
function renderEvent() {
  ev.seen = true; store.set('ev', ev); renderEvBtn();
  const finals = { journey: [['Hoarfrost', 'SHATTER EFFECT', ICON.hoar]], untouched: [['Frostbite', 'BLADE SKIN', ICON.blade], ['Glacier', 'GUN SKIN', ICON.glacier]], avalanche: [['Frostbloom', 'COLOUR', frostOct]] };
  $('evq').innerHTML = Object.entries(EV_DEF).map(([key, d]) => {
    const n = d.goals.filter((g, i) => ev.done[key + '-' + i]).length;
    const rows = d.goals.map((g, i) => { const done = !!ev.done[key + '-' + i], cur = !done && d.goals.slice(0, i).every((x, j) => ev.done[key + '-' + j]); return `<div class="eqr${done ? ' done' : ''}${cur ? ' cur' : ''}${i === 4 ? ' fin' : ''}"><i>${done ? '&#10003;' : i + 1}</i><span>${d.txt(g, i)}</span><em>${i < 4 ? octa(done ? '#9fdcff' : '#fff') + d.rew[i] : ICON.flake}</em></div>`; }).join('');
    const fin = finals[key].map(([nm, kind, ic]) => `<div class="eqf${n === 5 ? ' got' : ''}">${ic}<div><b>${nm}</b><small>${kind}</small></div></div>`).join('');
    return `<div class="eql"><div class="eqh"><b>${d.name}</b><span>${n} / 5</span></div><div class="eqbar"><i style="transform:scaleX(${n / 5})"></i></div><p class="eqp">${d.prog()}</p>${rows}<div class="eqfin"><small>FINAL REWARD</small>${fin}</div></div>`;
  }).join('');
  $('evnote').textContent = OWNER ? 'You own every event reward. Quests still track your real progress.' : 'Plays on the difficulty and mode picked on the home screen. Quests don\'t count in runs that use dev tools.';
}
function renderEvShop() {
  const lock = id => { const q = EV_ITEM[id].q; if (EV_ITEM[id].p2) return q === 'all' ? 'Finish all 15 Part II quests' : `${EV2_DEF[q].name} quest 5: ${EV2_DEF[q].goals[4][0]}`; return q === 'journey' ? 'Journey quest 5: beat The Thaw' : q === 'untouched' ? 'Flash Freeze quest 5: beat The Thaw in under 105 seconds' : 'Avalanche quest 5: land 60 stored hits'; };
  const item = (k, id, name, kind, icon) => { const own = owned(k, id), on = inv.eq[k] === id, fresh = ev.fresh.includes(id); return `<button class="evi${on ? ' on' : ''}${own ? '' : ' lock'}" data-ek="${k}" data-id="${id}">${fresh ? '<em class="nb">NEW</em>' : ''}<div class="evic">${icon}</div><b>${name}</b><small>${kind}</small><span>${on ? 'EQUIPPED' : own ? 'EQUIP' : 'LOCKED'}</span>${own ? '' : `<p>${EV_ITEM[id] ? lock(id) : ''}</p>`}</button>`; };
  $('tev').innerHTML = `<h3>COLOUR</h3><div class="evrow">${item('b', 'frost', 'Frostbloom', 'BLADE COLOUR', frostOct)}${item('s', 'frost', 'Frostbloom', 'SHATTER COLOUR', frostOct)}</div>
    <h3>SHATTER EFFECT</h3><div class="evrow">${item('fx', 'glass', 'Glass', 'DEFAULT', ICON.crack)}${item('fx', 'hoarfrost', 'Hoarfrost', 'ICE CRACKS', ICON.hoar)}</div>
    <h3>MELEE SKIN</h3><div class="evrow">${item('bs', 'katana', 'Default', 'NO SKIN', ICON.katana)}${item('bs', 'frostbite', 'Frostbite', 'ALL MELEE', ICON.blade)}</div>
    <h3>GUN SKIN</h3><div class="evrow">${item('gs', 'scatter', 'Default', 'NO SKIN', ICON.gun)}${item('gs', 'glacier', 'Glacier', 'ALL GUNS', ICON.glacier)}</div>
    ${ff2Open() ? `<h3 class="p2h">PART II · THE LONG NIGHT</h3><div class="evrow">${item('b', 'midnight', 'Midnight', 'BLADE COLOUR', midOct)}${item('s', 'midnight', 'Midnight', 'SHATTER COLOUR', midOct)}${item('b', 'lanternc', 'Lantern', 'BLADE COLOUR', lanOct)}${item('s', 'lanternc', 'Lantern', 'SHATTER COLOUR', lanOct)}${item('b', 'aurora', 'Aurora', 'BLADE COLOUR', aurOct)}${item('s', 'aurora', 'Aurora', 'SHATTER COLOUR', aurOct)}</div>
    <div class="evrow" style="margin-top:8px">${item('bs', 'nightfall', 'Nightfall', 'ALL MELEE', ICON.nightfall)}${item('gs', 'lantern', 'Lantern', 'ALL GUNS', ICON.lantern)}${item('fx', 'aurorab', 'Aurora Break', 'SHATTER EFFECT', ICON.aurorab)}</div>` : ''}`;
  $('tev').querySelectorAll('.evi').forEach(b => {
    b.onclick = () => {
      const k = b.dataset.ek, id = b.dataset.id; if (!owned(k, id)) { audio.empty(); return; }
      inv.eq[k] = id; store.set('eq', inv.eq); ev.fresh = ev.fresh.filter(x => x !== id); store.set('ev', ev); audio.pick(); applyColours(); applySkins(); renderShop(); renderEvBtn();
    };
  });
}
function shopTab(t) {
  G.shopTab = t; for (const [k, id] of [['std', 'tstd'], ['wp', 'twp'], ['case', 'tcase'], ['ap', 'tap'], ['ev', 'tev']]) $(id).style.display = t === k ? '' : 'none';
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('sel', b.dataset.tab === t));
  $('tabnew').style.display = ev.fresh.length ? '' : 'none';
}
function evWin() {
  clearRun();
  if (evOk()) { ev.won = true; evCheck(); } achieve('evwin');
  store.set('lifekills', lifeKills);
  G.mode = 'win'; unlock(); clearWorld(); $('wstats').innerHTML = endStats();
  $('wt').textContent = 'WINTER BREAKS'; $('wsub').textContent = 'You beat The Thaw and finished Frostfall.'; $('endless').style.display = 'none'; $('again2').textContent = 'PLAY EVENT AGAIN';
  showOnly('win'); $('hud').classList.remove('on'); audio.clear(); audio.chime(); if (G.speedrun) $('again2').textContent = 'RUN AGAIN'; srFinish('frost');
}
/* ---------- speedrun ---------- */
function srFmt(ms) { ms = Math.max(0, Math.round(ms)); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s2 = (ms % 60000 / 1000).toFixed(2).padStart(5, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s2}` : `${m}:${s2}`; }
let srBoard = null, srCat = 'main';
async function srLoad() { try { const j = await (await fetch('/api/speedrun', { cache: 'no-store' })).json(); srBoard = j.board || null; } catch { srBoard = null; } renderSR(); }
function renderSR() {
  document.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('sel', b.dataset.src === srCat));
  const list = srBoard ? srBoard[srCat] || [] : null, me = PL ? PL.name.toLowerCase() : '';
  $('srlist').innerHTML = !list ? '<p class="dnote">The leaderboard is unavailable right now.</p>' : !list.length ? '<p class="dnote">No times yet. Be the first.</p>'
    : list.map((r, i) => `<div class="srr${i < 3 ? ' g' + (i + 1) : ''}${r.lower === me ? ' me' : ''}"><i>#${i + 1}</i><b>${r.name.replace(/[<>&]/g, '')}</b><span>${srFmt(r.ms)}</span></div>`).join('');
  const mine = list && list.find(r => r.lower === me); $('srme').textContent = mine ? `YOUR BEST · ${srFmt(mine.ms)}` : '';
}
function openSR() { audio.init(); audio.ui(); showOnly('srs'); renderSR(); srLoad(); }
async function startSpeedrun(cat) {
  G.lastSR = cat; G.diff = 'normal'; G.oneHp = false;
  if (cat === 'frost') playEvent(); else newGame(false);
  G.speedrun = cat; G.srT = 0; G.srBad = false; G.srTicket = null; clearRun();
  try { const r = await fetch('/api/speedrun', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start', cat }) }); const j = await r.json(); if (r.ok && G.speedrun === cat) G.srTicket = j.ticket; } catch { /* offline: the run plays but cannot be saved */ }
}
async function srFinish(cat) {
  const el = $('wsr'); el.innerHTML = '';
  if (G.speedrun !== cat) return;
  const ms = Math.round(G.srT * 1000), t = srFmt(ms); G.speedrun = null; $('srt').classList.remove('on');
  if (G.devRun || G.runMaxed || G.srBad) { el.innerHTML = `${t}<small>NOT SAVED · DEV TOOLS OR MAXED STATS WERE ON</small>`; return; }
  if (!G.srTicket) { el.innerHTML = `${t}<small>NOT SAVED · COULD NOT REACH THE SERVER</small>`; return; }
  el.innerHTML = `${t}<small>SAVING…</small>`;
  try {
    const r = await fetch('/api/speedrun', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'finish', cat, ms, ticket: G.srTicket }) }), j = await r.json();
    if (!r.ok) { el.innerHTML = `${t}<small>NOT SAVED · ${String(j.error || 'ERROR').toUpperCase()}</small>`; return; }
    srBoard = j.board; el.innerHTML = `${t}<small>${j.best ? `NEW BEST · #${j.rank} ON THE LEADERBOARD` : `YOUR BEST IS ${srFmt(j.prev)}`}</small>`;
  } catch { el.innerHTML = `${t}<small>NOT SAVED · COULD NOT REACH THE SERVER</small>`; }
}

/* ---------- shards and colours ---------- */
const COLOURS = [
  { id: 'white', name: 'White', c: [1.9, 1.9, 2], p: 25 }, { id: 'ice', name: 'Ice', c: [1.3, 2.1, 2.9], p: 25 }, { id: 'mint', name: 'Mint', c: [.9, 2.7, 1.7], p: 40 },
  { id: 'rose', name: 'Rose', c: [2.8, 1, 1.7], p: 40 }, { id: 'ember', name: 'Ember', c: [2.9, 1.1, .35], p: 60 }, { id: 'gold', name: 'Gold', c: [2.7, 2, .6], p: 80 },
  { id: 'violet', name: 'Violet', c: [1.6, .8, 3], p: 100 }, { id: 'crimson', name: 'Crimson', c: [3, .3, .4], p: 150 }, { id: 'prism', name: 'Prism', c: [2, 2, 2], p: 300 },
  { id: 'frost', name: 'Frostbloom', c: [1.4, 2.3, 2.95], p: 0, ev: true },
  { id: 'midnight', name: 'Midnight', c: [.4, .6, 2.2], p: 0, ev: true, anim: true }, { id: 'lanternc', name: 'Lantern', c: [3, 2, .7], p: 0, ev: true, anim: true }, { id: 'aurora', name: 'Aurora', c: [.8, 2.6, 1.5], p: 0, ev: true, anim: true },
  // Colour Case only
  { id: 'slate', name: 'Slate', c: [1.15, 1.4, 1.75], cs: 'c' }, { id: 'moss', name: 'Moss', c: [1, 2.1, .75], cs: 'c' }, { id: 'sand', name: 'Sand', c: [2.6, 2.05, 1.15], cs: 'c' },
  { id: 'toxic', name: 'Toxic', c: [1.5, 3, .25], cs: 'r' }, { id: 'sunset', name: 'Sunset', c: [3, 1.35, 1.05], cs: 'r' }, { id: 'ocean', name: 'Ocean', c: [.25, 1.5, 3], cs: 'r' },
  { id: 'obsidian', name: 'Obsidian', c: [.9, .62, 1.35], cs: 'e' }, { id: 'bloodmoon', name: 'Blood Moon', c: [2.7, .18, .22], cs: 'e', anim: true },
  { id: 'galaxy', name: 'Galaxy', c: [1.4, .8, 3], cs: 'l', anim: true }, { id: 'solar', name: 'Solar', c: [3, 2, .5], cs: 'l', anim: true },
];
const ANIM = new Set(['prism', 'frost', 'galaxy', 'solar', 'bloodmoon', 'midnight', 'lanternc', 'aurora']);
const FREE = { b: 'white', s: 'ice', fx: 'glass', bs: 'katana', gs: 'scatter', mw: 'katana', rw: 'scatter' };
const inv = { spare: store.get('spare', {}), shards: store.get('shards', 0), own: { b: [], s: [], w: [], ...store.get('own', {}) }, eq: { ...FREE, ...store.get('eq', {}) } };
const PL = window.AS_PLAYER || null, OWNER = !!(PL && PL.owner);
const owned = (k, id) => { if (id === 'windburst') return WB_OK; if (OWNER || id === FREE[k]) return true; if (EV_ITEM[id]) return evHas(id); const l = inv.own[k === 'mw' || k === 'rw' ? 'w' : k]; return !!(l && l.includes(id)); };
const octa = col => `<svg class="oct" viewBox="0 0 24 34"><path d="M12 1 23 17 12 33 1 17ZM1 17H23M12 1V33" fill="none" stroke="${col}" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
const css = c => { const m = Math.max(...c); return `rgb(${c.map(x => Math.round(x / m * 255)).join(',')})`; };
const tA = new THREE.Color(), tB = new THREE.Color(), tN = new THREE.Color();
function paint(blade, shatter) {
  bladeC.copy(blade); ICE.copy(shatter);
  { const on = inv.eq.s === 'prism'; post.uRain.value = on ? 1 : 0; floorU.uRain.value = on ? 1 : 0; fx.setRainbow(on); }
  tA.copy(blade).multiplyScalar(.42); fx.setTint(shatter, tA); ribbon.material.uniforms.uC.value.copy(tA);
  tN.copy(shatter).multiplyScalar(1 / Math.max(shatter.r, shatter.g, shatter.b)); post.uSC.value.copy(tN); floorU.uSC.value.copy(tN);
  post.uIce.value = inv.eq.fx === 'hoarfrost' && owned('fx', 'hoarfrost') ? 1 : 0; post.uAurB.value = inv.eq.fx === 'aurorab' && owned('fx', 'aurorab') ? 1 : 0;
}
// Frostbloom drifts between pale ice and lavender, with a cold sparkle
function frostCol(fast, out = new THREE.Color()) {
  const k = .5 + .5 * Math.sin(G.t * (fast ? 1.7 : 1)), sp = Math.pow(Math.max(0, Math.sin(G.t * 2.3 + (fast ? 1 : 0))), 22) * .9;
  return out.setRGB(lerp(1.15, 2.1, k) + sp, lerp(2.4, 1.7, k) + sp, 2.95 + sp * .4);
}
function caseCol(id, fast, out = new THREE.Color()) {
  const t = G.t * (fast ? 1.6 : 1);
  if (id === 'galaxy') { const k = .5 + .5 * Math.sin(t * .9), sp = Math.pow(Math.max(0, Math.sin(t * 3.1)), 30) * 1.2; return out.setRGB(lerp(1.7, .45, k) + sp, lerp(.45, 1.2, k) + sp, 3 + sp * .3); }
  if (id === 'solar') { const k = .5 + .5 * Math.sin(t * 2.2), f = Math.pow(Math.max(0, Math.sin(t * 5.3)), 8) * .6; return out.setRGB(3, lerp(1.25, 2.3, k) + f, lerp(.2, .9, k) + f); }
  if (id === 'midnight') { const sp = Math.pow(Math.max(0, Math.sin(t * 2.7)), 26) * 1.6 + Math.pow(Math.max(0, Math.sin(t * 4.1 + 1)), 30) * 1.2; return out.setRGB(.32 + sp, .5 + sp, 2.1 + sp * .4); }
  if (id === 'lanternc') { const f = .9 + .1 * Math.sin(t * 7) * Math.sin(t * 3.1); return out.setRGB(3 * f, 1.95 * f, .65 * f); }
  if (id === 'aurora') { const k = .5 + .5 * Math.sin(t * .8); return out.setRGB(lerp(.45, 2, k), lerp(2.7, .8, k), lerp(1.3, 2.8, k)); }
  const k = .5 + .5 * Math.sin(t * 1.4); return out.setRGB(lerp(1.4, 3, k), lerp(.06, .3, k), lerp(.08, .3, k)); // blood moon
}
const colOf = (id, fast) => ['galaxy', 'solar', 'bloodmoon', 'midnight', 'lanternc', 'aurora'].includes(id) ? caseCol(id, fast) : id === 'prism' ? new THREE.Color().setHSL(fast ? G.t * 1.4 % 1 : G.t * .22 % 1, 1, fast ? .55 : .5).multiplyScalar(2.6) : id === 'frost' ? frostCol(fast) : new THREE.Color(...COLOURS.find(c => c.id === id).c);
function applyColours() {
  for (const k of ['b', 's']) if (!owned(k, inv.eq[k])) inv.eq[k] = FREE[k];
  for (const k of ['fx', 'bs', 'gs', 'mw', 'rw']) if (!owned(k, inv.eq[k])) inv.eq[k] = FREE[k];
  paint(colOf(inv.eq.b, false), colOf(inv.eq.s, true));
}
/* ---------- achievements ---------- */
const ACH = [
  ['first', 'First Cut', 'Kill an enemy.', 5],
  ['hold', 'Held Breath', 'Stop time for the first time.', 5],
  ['a10', 'Aftershock', 'Land 10 stored hits in one Aftershock.', 15],
  ['a25', 'Shattered Air', 'Land 25 stored hits in one Aftershock.', 30],
  ['a50', 'Quake', 'Land 50 stored hits in one Aftershock.', 75],
  ['chain', 'Domino', 'Kill 5 enemies with one Aftershock.', 20],
  ['heavy', 'Heavy Hand', 'Deal 500 damage in a single hit.', 20],
  ['deflect', 'Return to Sender', 'Knock back 15 orbs in one run.', 15],
  ['ss', 'Style Points', 'Reach SS rank.', 25],
  ['clean', 'Untouched', 'Clear a room without getting hit.', 10],
  ['boss1', 'Pendulum Stopped', 'Beat the first boss.', 15],
  ['nohit', 'Ghost', 'Beat a boss without getting hit.', 60],
  ['blade', 'Steel Only', 'Beat a boss without firing your gun.', 35],
  ['count', 'Not Today', 'Break the Countdown.', 40],
  ['half', 'Halfway There', 'Reach Chapter 25.', 50],
  ['win', 'Time Resumes', 'Beat the Last Second.', 120],
  ['hard', 'Hardened', 'Beat the game on Hard.', 200],
  ['oneboss', 'Glass Heart', 'Beat a boss in 1 HP mode.', 50],
  ['onewin', 'Perfect Second', 'Beat the game in 1 HP mode.', 400],
  ['k1000', 'Thousand Cuts', 'Kill 1,000 enemies in total.', 60],
  ['collect', 'Collector', 'Buy 5 colours in the Armoury.', 30],
  ['case1', 'Unboxed', 'Open your first case.', 10],
  ['legend', 'Jackpot', 'Pull a Legendary from a case.', 60],
  ['arsenal', 'Full Arsenal', 'Own every weapon.', 80],
  ['a75', 'Fault Line', 'Land 75 stored hits in one Aftershock.', 150],
  ['dmg10k', 'Ten Thousand', 'Deal 10,000 damage with one Aftershock.', 50],
  ['combo20', 'Flurry', 'Kill 20 enemies in one combo.', 40],
  ['quick', 'Quick Hands', 'Beat a boss in under 30 seconds.', 50],
  ['nogun', 'Blade Runner', 'Reach Chapter 10 without firing your gun.', 45],
  ['up20', 'Fully Loaded', 'Hold 20 upgrades in one run.', 40],
  ['gold4', 'Golden Hour', 'Take 4 boss rewards in one run.', 40],
  ['k5000', 'Five Thousand Cuts', 'Kill 5,000 enemies in total.', 150],
  ['evboss', 'First Frost', 'Beat a Frostfall boss.', 25],
  ['warm', 'Warm Blood', 'Clear a Frostfall chapter without getting chilled.', 25],
  ['evghost', 'Snow Ghost', 'Beat a Frostfall boss without taking damage.', 60],
  ['evwin', 'Winter Breaks', 'Beat Frostfall.', 120],
].map(([id, name, d, r]) => ({ id, name, d, r }));
const got = store.get('ach', {}); let lifeKills = store.get('lifekills', 0);
function achieve(id) {
  if (got[id] || G.runMaxed || G.devRun || G.god || (G.speed || 1) !== 1) return;
  const a = ACH.find(x => x.id === id); if (!a) return;
  got[id] = Date.now(); store.set('ach', got);
  inv.shards += a.r; store.set('shards', inv.shards); G.earned = (G.earned || 0) + a.r;
  const el = $('ach'); el.innerHTML = `<small>ACHIEVEMENT</small><b>${a.name}</b><span>${octa('#fff')}+${a.r}</span>`;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); audio.pick();
}
function renderAch() {
  const n = ACH.filter(a => got[a.id]).length; $('achn').textContent = `${n} / ${ACH.length} UNLOCKED`;
  $('achlist').innerHTML = ACH.map(a => `<div class="ac${got[a.id] ? ' got' : ''}"><b>${a.name}</b><span>${a.d}</span><i>${octa(got[a.id] ? '#fff' : '#5d6b7c')}${a.r}</i></div>`).join('');
  $('achnote').textContent = G.runMaxed || (OWNER && G.maxed) ? 'Achievements are off while MAXED STATS is on.' : a0();
}
const a0 = () => `Total kills: ${lifeKills.toLocaleString()}`;
function earn(n) {
  n = Math.round(n * (G.diff === 'hard' ? 1.5 : 1) * (G.oneHp ? 2 : 1)); if (n <= 0) return 0;
  inv.shards += n; G.earned = (G.earned || 0) + n; store.set('shards', inv.shards);
  const t = $('toast'); t.innerHTML = `${octa('#fff')}+${n}`; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
  return n;
}
function buy(k, id) {
  const c = COLOURS.find(x => x.id === id);
  if ((c.ev || c.cs) && !owned(k, id)) { audio.empty(); return false; }
  if (!owned(k, id)) { if (inv.shards < c.p) { audio.empty(); return false; } inv.shards -= c.p; inv.own[k].push(id); store.set('shards', inv.shards); store.set('own', inv.own); audio.pick(); if (inv.own.b.length + inv.own.s.length >= 5) achieve('collect'); } else audio.ui();
  inv.eq[k] = id; store.set('eq', inv.eq); applyColours(); renderShop(); return true;
}
function renderShop() {
  $('bal').innerHTML = `${octa('#fff')}${OWNER ? 'UNLIMITED' : inv.shards.toLocaleString()} SHARDS`; $('mbal').innerHTML = $('bal').innerHTML;
  for (const k of ['b', 's']) {
    const el = $(k === 'b' ? 'gb' : 'gs'); el.innerHTML = '';
    for (const c of COLOURS) {
      if (c.ev) continue;
      const b = document.createElement('button'), own = owned(k, c.id), on = inv.eq[k] === c.id;
      b.className = 'col' + (on ? ' on' : '') + (!own && (c.cs || inv.shards < c.p) ? ' poor' : '') + (c.cs ? ' cs r-' + c.cs : ''); b.dataset.c = k + '-' + c.id;
      b.innerHTML = `${c.id === 'prism' ? octa('url(#pg)') : octa(css(c.c))}<b>${c.name}</b><span>${on ? 'EQUIPPED' : own ? 'OWNED' : c.cs ? 'COLOUR CASE' : c.p}</span>`;
      b.onclick = () => buy(k, c.id); el.appendChild(b);
    }
  }
  renderEvShop(); renderWeapons(); renderCases(); renderAppraise(); $('tabnew').style.display = ev.fresh.length ? '' : 'none';
}
/* ---------- weapons tab and cases ---------- */
const RAR = { m: ['MYTHIC', '#ff5a7a'], d: ['DEFAULT', '#8ea4b8'], c: ['COMMON', '#9fb0c2'], r: ['RARE', '#4b8bff'], e: ['EPIC', '#b45bff'], l: ['LEGENDARY', '#ffc23a'] };
/* ---------- appraisals: a random trait rolled onto each weapon, 50 shards a roll ---------- */
const APPR = {
  dull: { n: 'Dull', r: 'c', d: .9, t: '−10% damage' },
  clumsy: { n: 'Clumsy', r: 'c', s: .9, t: '−10% attack speed' },
  balanced: { n: 'Balanced', r: 'c', d: 1.05, t: '+5% damage' },
  keen: { n: 'Keen', r: 'r', d: 1.12, t: '+12% damage' },
  swift: { n: 'Swift', r: 'r', s: 1.12, t: '+12% attack speed' },
  heavy: { n: 'Heavy', r: 'r', d: 1.3, s: .85, t: '+30% damage, −15% attack speed' },
  vampiric: { n: 'Vampiric', r: 'e', t: 'Hits heal you for 3% of the damage they deal' },
  executioner: { n: 'Executioner', r: 'e', t: '+60% damage to enemies under 35% health' },
  frenzied: { n: 'Frenzied', r: 'e', t: 'Each hit in quick succession adds +3% attack speed, up to +36%' },
  godly: { n: 'Godly', r: 'l', d: 1.22, s: 1.15, t: '+22% damage, +15% attack speed' },
  stormcaller: { n: 'Stormcaller', r: 'l', t: 'Every 6th hit calls lightning down on the target for 3× damage' },
  shattering: { n: 'Shattering', r: 'l', d: 1.08, t: '+8% damage. Kills explode and hit everything within 6 m for 60% of the killing blow' },
  paradox: { n: 'Paradox', r: 'm', t: 'Every hit lands a second time half a second later, at full damage', bad: 'Time Debt: after every Hold, the world runs 35% faster for 4 seconds' },
  lastbreath: { n: 'Last Breath', r: 'm', t: 'The lower your health, the harder you hit: up to 4× damage near 1 HP', bad: 'Your health can never go above half' },
};
const APPR_W = { c: 55, r: 30, e: 12, l: 2.9, m: .1 }, APPR_COST = 50;
const apprW = id => APPR_W[APPR[id].r] / Object.values(APPR).filter(a => a.r === APPR[id].r).length;
inv.appr = store.get('appr', {});
function rollAppr() { let x = Math.random() * 100; for (const id in APPR) { x -= apprW(id); if (x <= 0) return id; } return 'balanced'; }
const apprId = h => inv.appr[h === 'm' ? curM() : curR()];
const apHas = id => inv.appr[curM()] === id || inv.appr[curR()] === id;
function apSpeed(h) {
  const id = apprId(h), A = APPR[id]; if (!A) return 1; let s = A.s || 1;
  if (id === 'frenzied' && G.frz && G.frz[h] && G.t - G.frz[h].t < 1.5) s *= 1 + .03 * G.frz[h].n;
  return s;
}
function damage(e, amt, opt = {}) {
  if (opt.remote || opt.ap) return damage0(e, amt, opt);
  const h = opt.gun ? 'r' : 'm', id = apprId(h), A = APPR[id];
  if (!A) return damage0(e, amt, opt);
  amt *= A.d || 1;
  if (id === 'executioner' && e.hp < e.maxHp * .35) amt *= 1.6;
  if (id === 'lastbreath') amt *= 1 + 3 * clamp(1 - P.hp / P.S.maxHp, 0, 1) ** 1.5;
  const hit = damage0(e, amt, opt); if (!hit) return hit;
  if (id === 'vampiric' && !P.down) P.hp = Math.min(P.S.maxHp, P.hp + Math.min(12, amt * .03));
  else if (id === 'frenzied') { const f = G.frz || (G.frz = {}), q = f[h] || (f[h] = { n: 0, t: -9 }); q.n = G.t - q.t < 1.5 ? Math.min(12, q.n + 1) : 1; q.t = G.t; }
  else if (id === 'stormcaller' && !opt.tick) {
    G.stormN = (G.stormN || 0) + 1;
    if (G.stormN % 6 === 0 && !e.dead) {
      const c = center(e, new THREE.Vector3()), top = c.clone().add(new THREE.Vector3(rnd(-2, 2), 16, rnd(-2, 2))), mid = c.clone().lerp(top, .5).add(new THREE.Vector3(rnd(-1.5, 1.5), 0, rnd(-1.5, 1.5)));
      fx.tracer(top, mid, false, .09); fx.tracer(mid, c, false, .09); fx.flash(c, ARCC, 120, .2); fx.spark(c, 18, ARCC, 12, .1, 8, .45); fx.star(c, 4, ARCC, .1); audio.zap();
      damage0(e, amt * 2, { strike: opt.strike, gun: opt.gun, ignoreShield: true, ap: 1 });
    }
  }
  else if (id === 'shattering' && e.dead) {
    const c = center(e, new THREE.Vector3()); fx.ring(c, .5, 6, .4, fxC); fx.burst(c, 22, ICE, 12, .25); audio.crack();
    for (const o of enemies) if (o !== e && !o.dead && Math.hypot(o.p.x - e.p.x, o.p.z - e.p.z) < 6 + o.r) damage0(o, amt * .6, { ignoreShield: true, strike: opt.strike, ap: 1 });
  }
  else if (id === 'paradox' && !opt.tick && !opt.echo) later(.5, () => { if (e.dead) return; const c = center(e, new THREE.Vector3()); fx.star(c, 3.4, HARD, .12); fx.spark(c, 8, HARD, 7, .08, 0, .35); damage0(e, amt, { strike: opt.strike, gun: opt.gun, ignoreShield: opt.ignoreShield, ap: 1, echo: true }); });
  return hit;
}
function apprLine(id, big) {
  const A = APPR[id]; if (!A) return '<span class="apnone">NOT APPRAISED</span>';
  return `<span class="aptag" style="--rc:${RAR[A.r][1]}">${A.n.toUpperCase()} · ${RAR[A.r][0]}</span>${big ? `<p>${A.t}</p>${A.bad ? `<p class="apbad">DRAWBACK: ${A.bad}</p>` : ''}` : ''}`;
}
let apRolling = false;
function renderAppraise() {
  const list = [...Object.keys(MELEE).filter(id => (id !== 'windburst' || WB_OK) && owned('mw', id)).map(id => ['mw', id]), ...Object.keys(RANGED).filter(id => owned('rw', id)).map(id => ['rw', id])];
  if (!G.apSel || !list.some(([, id]) => id === G.apSel)) G.apSel = curM();
  const sel = G.apSel, W = W_OF(sel), A = APPR[inv.appr[sel]], poor = !OWNER && inv.shards < APPR_COST;
  const odds = ['c', 'r', 'e', 'l', 'm'].map(r => `<div class="aprar" style="--rc:${RAR[r][1]}"><h5>${RAR[r][0]} <b>${APPR_W[r]}%</b></h5>${Object.entries(APPR).filter(([, a]) => a.r === r).map(([, a]) => `<div><b>${a.n}</b><small>${a.t}${a.bad ? ` <i>· ${a.bad}</i>` : ''}</small></div>`).join('')}</div>`).join('');
  $('tap').innerHTML = `<div class="apmain" style="--rc:${A ? RAR[A.r][1] : '#8ea4b8'}"><div class="apic">${ICON[sel === 'scatter' ? 'gun' : sel] || ICON.katana}</div><div class="apinfo"><small>${MELEE[sel] ? 'MELEE · RIGHT HAND' : 'RANGED · LEFT HAND'}</small><h4 id="apname">${A ? A.n + ' ' : ''}${W.name}</h4><div id="apres">${apprLine(inv.appr[sel], true)}</div></div>
    <button class="btn main${poor ? ' poor' : ''}" id="apgo">APPRAISE · ${OWNER ? 'FREE' : `${octa('#0b1018')}${APPR_COST}`}</button></div>
    <p class="dnote">Appraising rolls a random trait onto this weapon and replaces the one it has. Some are bad. Mythic traits are 0.1% and come with a drawback.</p>
    <div class="aplist">${list.map(([k, id]) => { const a = APPR[inv.appr[id]]; return `<button class="apw${id === sel ? ' on' : ''}" data-ap="${id}" style="--rc:${a ? RAR[a.r][1] : 'rgba(255,255,255,.15)'}"><div class="apwi">${ICON[id === 'scatter' ? 'gun' : id] || ICON.katana}</div><b>${W_OF(id).name}</b><small>${a ? a.n.toUpperCase() : '—'}</small></button>`; }).join('')}</div>
    <h3>ALL TRAITS</h3><div class="apodds">${odds}</div>`;
  $('tap').querySelectorAll('.apw').forEach(b => { b.onclick = () => { if (apRolling) return; G.apSel = b.dataset.ap; audio.ui(); renderAppraise(); }; });
  $('apgo').onclick = () => appraise(sel);
}
function appraise(id) {
  if (apRolling) return;
  if (!OWNER && inv.shards < APPR_COST) { audio.empty(); return; }
  if (!OWNER) { inv.shards -= APPR_COST; store.set('shards', inv.shards); $('bal').innerHTML = `${octa('#fff')}${inv.shards.toLocaleString()} SHARDS`; $('mbal').innerHTML = $('bal').innerHTML; }
  const res = rollAppr(), keys = Object.keys(APPR).filter(k => APPR[k].r !== 'm'), box = $('tap').querySelector('.apmain'); apRolling = true; $('apgo').classList.add('poor');
  let n = 0; const steps = 16;
  const tick = () => {
    if (n < steps) {
      const k = keys[Math.floor(Math.random() * keys.length)], a = APPR[k]; box.style.setProperty('--rc', RAR[a.r][1]); $('apres').innerHTML = apprLine(k, false); audio.tick(); n++;
      setTimeout(tick, 45 + n * n * 1.4); return;
    }
    inv.appr[id] = res; store.set('appr', inv.appr); apRolling = false; const A = APPR[res];
    if (A.r === 'm') { audio.shatter(30); audio.chime(); } else if (A.r === 'l') { audio.chime(); audio.pick(); } else if (A.r === 'e') audio.chime(); else audio.pick();
    renderAppraise(); renderWeapons(); const m = $('tap').querySelector('.apmain'); m.classList.add('apflash', 'ap-' + A.r);
  };
  tick();
}
const REFUND = { c: 15, r: 35, e: 60, l: 100 };
const SELL = { r: 25, e: 55, l: 110 }; // spare weapons sell for a fraction of what a case costs
const CASES = {
  weapon: { name: 'Weapon Case', price: 150, tint: '#ff9a3a', blurb: 'New weapons for both hands.', items: [
    { t: 'sh', r: 'c', w: 50, min: 35, max: 85 },
    ...['rifle', 'flame', 'arc', 'ice'].map(id => ({ t: 'w', k: 'rw', id, r: 'r', w: 8.5 })), ...['dagger'].map(id => ({ t: 'w', k: 'mw', id, r: 'r', w: 8.5 })),
    ...['mace', 'scythe', 'spear', 'greatsword'].map(id => ({ t: 'w', k: 'mw', id, r: 'e', w: 2.2 })), ...['grenade', 'chakram'].map(id => ({ t: 'w', k: 'rw', id, r: 'e', w: 2.2 })),
    { t: 'w', k: 'rw', id: 'railbow', r: 'l', w: .9 }, { t: 'w', k: 'mw', id: 'claws', r: 'l', w: .9 }] },
  colour: { name: 'Colour Case', price: 100, tint: '#7ad8ff', blurb: 'Colours you cannot buy. Each one works on your blade and your shatter.', items: [
    ...['slate', 'moss', 'sand'].map(id => ({ t: 'c', id, r: 'c', w: 18 })), ...['toxic', 'sunset', 'ocean'].map(id => ({ t: 'c', id, r: 'r', w: 10 })),
    ...['obsidian', 'bloodmoon'].map(id => ({ t: 'c', id, r: 'e', w: 6 })), ...['galaxy', 'solar'].map(id => ({ t: 'c', id, r: 'l', w: 2 }))] },
};
const W_OF = id => MELEE[id] || RANGED[id];
function itemView(it, n) {
  if (it.t === 'sh') return { name: `${n || `${it.min}–${it.max}`} Shards`, sub: 'SHARDS', icon: octa('#fff') };
  if (it.t === 'w') return { name: W_OF(it.id).name, sub: it.k === 'mw' ? 'MELEE · RIGHT HAND' : 'RANGED · LEFT HAND', icon: ICON[it.id] };
  const c = COLOURS.find(x => x.id === it.id); return { name: c.name, sub: c.anim ? 'ANIMATED COLOUR' : 'COLOUR', icon: octa(css(c.c)) };
}
const itemOwned = it => it.t === 'w' ? owned(it.k, it.id) : it.t === 'c' ? owned('b', it.id) : false;
function renderWeapons() {
  const card = (k, id, W) => {
    const own = owned(k, id), on = inv.eq[k] === id, r = W.r || 'd', labs = k === 'mw' ? ['DAMAGE', 'SPEED', 'REACH'] : ['DAMAGE', 'FIRE RATE', 'RANGE'], sp = inv.spare[id] || 0;
    const sell = sp && SELL[r] ? `<em class="wsell" data-sell="${id}">${sp} SPARE · SELL ${octa('#fff')}${SELL[r]}</em>` : '';
    return `<button class="wpi${on ? ' on' : ''}${own ? '' : ' lock'}" data-wk="${k}" data-id="${id}" style="--rc:${RAR[r][1]}"><div class="wpic">${ICON[id === 'scatter' ? 'gun' : id] || ICON.katana}</div><div class="wpt"><b>${APPR[inv.appr[id]] ? APPR[inv.appr[id]].n + ' ' : ''}${W.name}</b><small>${W.kind}</small><small><em>${RAR[r][0]}</em>${APPR[inv.appr[id]] ? ` · <em style="color:${RAR[APPR[inv.appr[id]].r][1]}">${APPR[inv.appr[id]].n.toUpperCase()}</em>` : ''}</small></div><span>${on ? 'EQUIPPED' : own ? 'EQUIP' : 'LOCKED'}</span>
      <div class="wpb">${W.bars.map((v, i) => `<div><small>${labs[i]}</small><i>${[0, 1, 2, 3, 4].map(j => `<u class="${j < v ? 'f' : ''}"></u>`).join('')}</i></div>`).join('')}</div><p>${W.desc}${own ? '' : ' <em>Find it in the Weapon Case.</em>'}</p>${sell}</button>`;
  };
  const show = ([id]) => id !== 'windburst' || WB_OK;
  $('twp').innerHTML = `<h3>MELEE · RIGHT HAND</h3><div class="wprow">${Object.entries(MELEE).filter(show).map(([id, W]) => card('mw', id, W)).join('')}</div>
    <h3>RANGED · LEFT HAND</h3><div class="wprow">${Object.entries(RANGED).map(([id, W]) => card('rw', id, W)).join('')}</div>
    <p class="dnote">Every weapon gets stronger with the same upgrades, and the event skins change the look of whichever weapon you hold. Duplicate weapons from cases become spares you can sell.</p>`;
  $('twp').querySelectorAll('.wsell').forEach(b => { b.onclick = evt => { evt.stopPropagation(); const id = b.dataset.sell, W = MELEE[id] || RANGED[id]; if (!(inv.spare[id] > 0)) return; inv.spare[id]--; store.set('spare', inv.spare); if (!OWNER) { inv.shards += SELL[W.r]; store.set('shards', inv.shards); } audio.chime(); renderShop(); }; });
  $('twp').querySelectorAll('.wpi').forEach(b => { b.onclick = () => { const k = b.dataset.wk, id = b.dataset.id; if (!owned(k, id)) { audio.empty(); shopTab('case'); return; } inv.eq[k] = id; store.set('eq', inv.eq); audio.pick(); applySkins(); renderShop(); }; });
}
function renderCases() {
  $('tcase').innerHTML = Object.entries(CASES).map(([key, C]) => {
    const tot = C.items.reduce((a, b) => a + b.w, 0), poor = !OWNER && inv.shards < C.price;
    const rows = C.items.map(it => { const v = itemView(it); return `<div class="cit" style="--rc:${RAR[it.r][1]}"><div class="citic">${v.icon}</div><b>${v.name}</b><small>${RAR[it.r][0]}</small><span>${(it.w / tot * 100).toFixed(it.w / tot < .1 ? 1 : 0)}%</span>${itemOwned(it) ? '<em>OWNED</em>' : ''}</div>`; }).join('');
    return `<div class="case" style="--ct:${C.tint}"><div class="caseart"><div class="cbox"><i></i><i></i><b>${C.name.split(' ')[0].toUpperCase()}</b></div></div><div class="casei"><h4>${C.name}</h4><p>${C.blurb}</p><div class="crates">${['c', 'r', 'e', 'l', 'm'].filter(r => C.items.some(it => it.r === r)).map(r => { const p = C.items.filter(it => it.r === r).reduce((s, it) => s + it.w, 0) / tot * 100; return `<span style="--rc:${RAR[r][1]}"><b>${p < 10 ? p.toFixed(1) : p.toFixed(0)}%</b>${RAR[r][0]}</span>`; }).join('')}</div><button class="btn main copen${poor ? ' poor' : ''}" data-case="${key}">OPEN · ${OWNER ? 'FREE' : `${octa('#0b1018')}${C.price}`}</button></div><div class="cits">${rows}</div></div>`;
  }).join('') + `<p class="dnote">Duplicates turn into shards: Common ${REFUND.c}, Rare ${REFUND.r}, Epic ${REFUND.e}, Legendary ${REFUND.l}.</p>`;
  $('tcase').querySelectorAll('.copen').forEach(b => { b.onclick = () => openCase(b.dataset.case); });
}
function rollItem(C) { let r = Math.random() * C.items.reduce((a, b) => a + b.w, 0); for (const it of C.items) { r -= it.w; if (r <= 0) return it; } return C.items[0]; }
let caseAnim = null;
function openCase(key) {
  const C = CASES[key]; if (caseAnim) return;
  if (!OWNER) { if (inv.shards < C.price) { audio.empty(); return; } inv.shards -= C.price; store.set('shards', inv.shards); }
  audio.init(); audio.ui();
  // the result is decided and saved before the spin, so closing early never loses it
  const win = rollItem(C); let n = 0, dup = false;
  if (win.t === 'sh') n = Math.round(rnd(win.min, win.max));
  else if (win.t === 'w' && itemOwned(win)) { dup = true; inv.spare[win.id] = (inv.spare[win.id] || 0) + 1; store.set('spare', inv.spare); }
  else if (itemOwned(win)) { dup = true; n = REFUND[win.r]; }
  else if (win.t === 'w') inv.own.w.push(win.id);
  else { inv.own.b.push(win.id); inv.own.s.push(win.id); }
  if (n && !OWNER) inv.shards += n;
  store.set('shards', inv.shards); store.set('own', inv.own);
  const opened = store.get('cases', 0) + 1; store.set('cases', opened); achieve('case1'); if (win.r === 'l') achieve('legend');
  if (inv.own.w.length >= 14) achieve('arsenal');
  // the strip: random fills, the winner at a fixed slot, and the odd near miss beside it
  const N = 60, WIN = 50, tiles = Array.from({ length: N }, () => rollItem(C));
  tiles[WIN] = win; if (Math.random() < .35) { const rare = C.items.filter(x => x.r === 'l' || x.r === 'e'); tiles[WIN + (Math.random() < .5 ? 1 : -1)] = rare[Math.floor(Math.random() * rare.length)]; }
  const strip = $('cstrip'); strip.innerHTML = tiles.map((it, i) => { const v = itemView(it, i === WIN ? n && !dup ? n : 0 : 0); return `<div class="ct" style="--rc:${RAR[it.r][1]}"><div class="ctic">${v.icon}</div><b>${v.name}</b><small>${RAR[it.r][0]}</small></div>`; }).join('');
  $('ctitle').textContent = C.name.toUpperCase(); $('cres').className = ''; $('cres').innerHTML = ''; $('cbtns').classList.remove('on');
  $('caseo').classList.add('on'); $('caseo').style.setProperty('--ct', C.tint);
  const TW = 140, vw = $('cwin').clientWidth, end = WIN * TW + TW / 2 - vw / 2 + rnd(-52, 52), dur = 5.6;
  const t0 = performance.now(); let lastI = -1;
  const done = () => {
    caseAnim = null; strip.style.transform = `translateX(${-end}px)`; strip.children[WIN].classList.add('win');
    const v = itemView(win, win.t === 'sh' ? n : 0), rc = RAR[win.r][1];
    $('cres').className = 'on r-' + win.r; $('cres').style.setProperty('--rc', rc);
    $('cres').innerHTML = `<div class="crb">${v.icon}</div><small>${RAR[win.r][0]}</small><b>${v.name}</b><span>${win.t === 'sh' ? `+${n} SHARDS` : dup ? (win.t === 'w' ? 'DUPLICATE · ADDED TO SPARES (SELL IN WEAPONS)' : `ALREADY OWNED · +${n} SHARDS`) : win.t === 'w' ? 'NEW WEAPON · EQUIP IT IN WEAPONS' : 'NEW COLOUR · WORKS ON BLADE AND SHATTER'}</span>`;
    $('cbtns').classList.add('on'); $('cagain').innerHTML = `OPEN ANOTHER · ${OWNER ? 'FREE' : `${octa('#0b1018')}${C.price}`}`; $('cagain').dataset.case = key;
    $('cagain').classList.toggle('poor', !OWNER && inv.shards < C.price);
    if (win.r === 'l') { audio.chime(); audio.pick(); } else if (win.r === 'e') { audio.chime(); } else audio.pick();
    renderShop();
  };
  const step = now => {
    if (!caseAnim) return;
    const k = Math.min((now - t0) / 1000 / dur, 1), x = end * (1 - Math.pow(1 - k, 4.2));
    strip.style.transform = `translateX(${-x}px)`;
    const i = Math.floor((x + vw / 2) / TW); if (i !== lastI) { lastI = i; if (k < .995) audio.tick(false); }
    if (k >= 1) { done(); return; }
    requestAnimationFrame(step);
  };
  caseAnim = { done }; requestAnimationFrame(step);
}
$('cwin').onclick = () => { if (caseAnim) caseAnim.done(); };
$('cagain').onclick = () => { const k = $('cagain').dataset.case; $('caseo').classList.remove('on'); openCase(k); };
$('cdone').onclick = () => { if (caseAnim) caseAnim.done(); $('caseo').classList.remove('on'); audio.ui(); };
function renderBinds() {
  const el = $('binds'); el.innerHTML = '';
  for (const n in BIND_NAMES) {
    const row = document.createElement('div'); row.className = 'bind'; row.innerHTML = `<span>${BIND_NAMES[n]}</span>`;
    for (const i of [0, 1]) {
      const b = document.createElement('button'), wait = G.rebind && G.rebind.a === n && G.rebind.i === i;
      b.className = 'kb' + (wait ? ' wait' : ''); b.dataset.b = n + i; b.textContent = wait ? 'PRESS A KEY' : binds[n][i] ? keyName(binds[n][i]) : '—';
      b.onclick = () => { G.rebind = { a: n, i }; renderBinds(); }; row.appendChild(b);
    }
    el.appendChild(row);
  }
  document.querySelectorAll('[data-k]').forEach(s => { if (binds[s.dataset.k] || s.dataset.k === 'move') s.textContent = kl(s.dataset.k); });
}

/* ---------- dev tools (Honk only) ---------- */
const MOVE_NAMES = { fan: 'Orb Fan', laser: 'Tracking Laser', slam: 'Slam', hardfan: 'Spike Fan', ring: 'Orb Rings', rain: 'Purple Rain', summon: 'Summon', sweep: 'Sweep Beams', ...Object.fromEntries(Object.entries({ swing: 1, storm: 1, toll: 1, lines: 1, sectors: 1, cross: 1, tide: 1, blink: 1, stolen: 1, rewind: 1, count: 1 }).map(([k]) => [k, null])) };
function jumpTo(c, evRun = false) {
  c = clamp(Math.round(c) || 1, 1, evRun === 2 ? FF2_CH : evRun ? EV_CH : CHAPTERS);
  newGame(evRun); G.devRun = true; clearWorld();
  G.act = (evRun === 2 ? FF2 : evRun ? MAIN : 0) + Math.floor((c - 1) / 5); G.room = (c - 1) % 5;
  buildArena(G.act); audio.setKey(G.act, 0); P.pos.set(0, 0, 18); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = 0;
  startRoom();
}
function renderDev() {
  $('dgod').classList.toggle('sel', !!G.god); $('dgod').textContent = `GOD MODE: ${G.god ? 'ON' : 'OFF'}`;
  document.querySelectorAll('[data-sp]').forEach(b => b.classList.toggle('sel', +b.dataset.sp === (G.speed || 1)));
  $('dspw').style.display = G.mode === 'pause' ? '' : 'none'; $('dgot').textContent = '';
  $('dfps').classList.toggle('sel', !!G.fps); $('dfps').textContent = `FPS INFO: ${G.fps ? 'ON' : 'OFF'}`;
  const b = G.boss && !G.boss.dead ? G.boss : null, sel = $('dmove');
  $('dbossw').style.display = G.mode === 'pause' ? '' : 'none';
  $('dclear').style.display = G.mode === 'pause' ? '' : 'none';
  if (b) {
    sel.innerHTML = [...new Set(b.moves)].filter(m => m !== 'none').map(m => `<option value="${m}">${MOVE_NAMES[m] || SIG[m]}</option>`).join('');
    $('dfire').disabled = false; $('dbossn').textContent = b.name;
  } else { sel.innerHTML = '<option>No boss in this room</option>'; $('dfire').disabled = true; $('dbossn').textContent = 'Jump to a boss chapter (5, 10, 15...) to test attacks.'; }
  $('devq').textContent = `Event quests done: ${evCount()} / 15 · best chapter ${ev.reach} · best Aftershock ${ev.stack}`;
}
let fpsN2 = 0, fpsT2 = 0;
function updateFps(real) {
  const el = $('fps'); if (!G.fps) { el.style.display = 'none'; return; }
  el.style.display = ''; fpsN2++; fpsT2 += real;
  if (fpsT2 >= .5) {
    el.textContent = `${Math.round(fpsN2 / fpsT2 * (G.speed || 1))} FPS${(G.speed || 1) !== 1 ? ' · SPEED ' + G.speed + 'x' : ''} · QUALITY ${['HIGH', 'MEDIUM', 'LOW', 'LOWEST'][view.quality()]} · ${aliveCount()} ENEMIES · CH ${chapter()}${G.god ? ' · GOD' : ''}`;
    fpsN2 = 0; fpsT2 = 0;
  }
}

/* ---------- flow ---------- */
function banner(t, sub) { const b = $('banner'); b.innerHTML = `<small>${sub}</small><b>${t}</b>`; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); }
function hint(html) { const h = $('hint'); h.innerHTML = html.replace(/\{(\w+)\}/g, (m, k) => kf(k)); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); }
function clearWorld() {
  enemies.forEach(e => scene.remove(e.o)); enemies.length = 0; orbs.forEach(o => { o.a = false; });
  waves.forEach(w => scene.remove(w.m)); waves.length = 0; clearTrail(); G.echoBreak = null; fineT = 0; hideLaser(); resetOrbs(); tele.visible = false; strikes = []; holding = false; snap = null; crackTarget = 0; crackV = 0; shatterV = 0;
  $('app').classList.remove('holding', 'snapping'); G.boss = null; $('boss').classList.remove('on');
  clearStatues(); clearSig(); G.waitExit = null; G.holeOpen = false; G.portalOpen = false; G.tilt = 0; G.eclipseK = 0; enemies.length = 0;
}
function resetPlayer() {
  P.S = BASE(); if (G.oneHp) P.S.maxHp = 1; P.hp = P.S.maxHp; P.meter = 100; P.ammo = magOf(); P.charge = 0; P.bloom = 0; burning.clear(); nades.forEach(n => scene.remove(n.m)); nades.length = 0; chaks.forEach(c => scene.remove(c.m)); chaks.length = 0; frosted.clear(); P.web = null; P.fling = false; webs.forEach(w => scene.remove(w.m)); webs.length = 0; cages.length = 0; P.pos.set(0, 0, 18); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = 0; P.reload = 0; P.dashT = 0; P.inv = 0; P.qCd = 0; P.slowT = 0; P.uses = 0; P.useT = 0; P.dashN = 1; P.dashCd = 0; P.dashGap = 0; P.chill = 0; P.slowMove = 0;
}
function newGame(evRun = false) {
  audio.init(); audio.startMusic(); audio.setKey(0, 0);
  Object.assign(G, { event: evRun === 2 ? 2 : !!evRun, whiteout: 0, act: evRun === 2 ? FF2 : evRun ? MAIN : 0, lim: ARENA, limT: 0, room: 0, score: 0, kills: 0, time: 0, bestChain: 0, bestHit: 0, endless: 0, taken: {}, list: [], clearT: 0, earned: 0, deflects: 0, speedrun: null, srT: 0, srBad: false, srTicket: null, bossReward: false, freePicks: 0, golds: 0, gunUsed: false, devRun: false, runMaxed: OWNER && G.maxed });
  style = 0; combo = 0; ff2.drop = null; ff2.port = null; post.uWhite.value = 0; post.uDark.value = 0; clearWorld(); resetPlayer();
  if (OWNER && G.maxed) {
    for (const u of UPGRADES) {
      if (G.oneHp && (u.id === 'hp' || u.id === 'steal')) continue;
      const n = u.once ? 1 : u.max || 4;
      for (let i = 0; i < n; i++) { u.f(P.S, P); G.taken[u.id] = n; G.list.push(u.id); }
    }
    P.hp = P.S.maxHp; P.ammo = magOf(); P.meter = P.S.maxMeter; P.dashN = P.S.dashes;
  }
  buildArena(G.act); audio.setKey(G.act, 0); showOnly(null); $('hud').classList.add('on');
  G.mode = 'play'; lock(); startRoom();
}
/* ---------- resume a run after a reload ----------
   A checkpoint is saved at the start of every room and whenever the upgrade screen opens, so closing or reloading the tab
   brings you back to that point (Duo, speedruns and dev jumps are not saved). Dying, winning or quitting to the menu clears it. */
const RUN_KEY = 'run', RUN_MAX_AGE = 12 * 3600e3;
function runSaveable() { return !G.duo && !G.speedrun && !G.devRun && ['play', 'clear', 'upgrade'].includes(G.mode); }
function saveRun(pick) {
  if (!runSaveable()) return;
  store.set(RUN_KEY, { v: 1, at: Date.now(), ev: G.event, act: G.act, room: G.room, endless: G.endless, oneHp: !!G.oneHp, diff: G.diff, list: G.list.slice(), golds: G.golds || 0,
    hp: Math.max(1, Math.round(P.hp)), meter: P.meter, score: G.score, kills: G.kills, time: G.time, earned: G.earned, bestChain: G.bestChain, bestHit: G.bestHit, gunUsed: G.gunUsed, runMaxed: !!G.runMaxed,
    pick: !!pick, bossReward: !!G.bossReward, freePicks: G.freePicks || 0, freeTotal: G.freeTotal || 0 });
}
function clearRun() { store.set(RUN_KEY, null); }
function savedRun() { const sv = store.get(RUN_KEY, null); if (!sv || sv.v !== 1 || Date.now() - sv.at > RUN_MAX_AGE) return null; if (sv.ev === 2 && !ff2Open()) return null; return sv; }
function runLabel(sv) {
  const ch = sv.ev === 2 ? (sv.act - FF2) * 5 + sv.room + 1 : sv.ev ? (sv.act - MAIN) * 5 + sv.room + 1 : sv.act * 5 + sv.room + 1;
  const where = sv.endless ? `Endless · wave ${sv.endless}` : `${sv.ev === 2 ? 'Frostfall II' : sv.ev ? 'Frostfall' : 'Main game'} · Chapter ${ch} · ${ACTS[sv.act] ? ACTS[sv.act].name : ''}`;
  const mins = Math.max(1, Math.round((Date.now() - sv.at) / 60000));
  return { where, extra: `${sv.oneHp ? '1 HP · ' : ''}${DIFF[sv.diff] ? DIFF[sv.diff].label[0] + DIFF[sv.diff].label.slice(1).toLowerCase() : ''} · ${sv.score.toLocaleString()} points · ${sv.list.length} upgrades · left ${mins < 60 ? mins + ' min' : Math.round(mins / 60) + ' h'} ago` };
}
function showResume() {
  const sv = savedRun(), box = $('resumebox'); if (!sv || !box) { if (box) box.classList.remove('on'); return; }
  const L = runLabel(sv); $('rswhere').textContent = L.where; $('rsextra').textContent = L.extra; box.classList.add('on');
}
function resumeRun() {
  const sv = savedRun(); $('resumebox').classList.remove('on'); if (!sv) return;
  setDiff(sv.diff in DIFF ? sv.diff : 'normal'); setMode(!!sv.oneHp);
  newGame(sv.ev === 2 ? 2 : !!sv.ev); clearWorld();
  // rebuild the build exactly: fresh stats, then every upgrade in the order it was taken
  resetPlayer(); G.taken = {}; G.list = [];
  for (const id of sv.list) { const u = UPGRADES.find(x => x.id === id) || FILLER.find(x => x.id === id); if (!u) continue; u.f(P.S, P); G.taken[id] = (G.taken[id] || 0) + 1; G.list.push(id); }
  P.dashN = P.S.dashes; P.ammo = magOf(); P.hp = Math.min(P.S.maxHp, sv.hp); P.meter = Math.min(P.S.maxMeter, sv.meter);
  Object.assign(G, { act: sv.act, room: sv.room, endless: sv.endless || 0, score: sv.score, kills: sv.kills, time: sv.time, earned: sv.earned, bestChain: sv.bestChain, bestHit: sv.bestHit, gunUsed: sv.gunUsed, runMaxed: sv.runMaxed, golds: sv.golds, freePicks: sv.freePicks, freeTotal: sv.freeTotal, bossReward: sv.bossReward });
  buildArena(G.act); audio.setKey(G.act, 0); P.pos.set(0, 0, 18); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = 0;
  // on a walled Part II route, put you back where that stretch begins, with the gates behind you already open
  const W = G.walk, rm = sv.pick ? sv.room + 1 : sv.room;
  if (W && W.big && rm > 0 && rm < 4) { walkStage(rm); W.gates.forEach(g => { if (g.go) { g.melt = 1; drawGate(g); } }); const nd = W.nodes[Math.min(rm + 1, W.nodes.length - 1)], nx = W.nodes[Math.min(rm + 2, W.nodes.length - 1)]; P.pos.set(nd.x, 0, nd.z); P.yaw = Math.atan2(-(nx.x - nd.x), -(nx.z - nd.z)); }
  if (sv.pick) { G.mode = 'upgrade'; if (W) walkStage(Math.min(sv.room + 1, 4)); showUpgrades(); }
  else if (sv.freePicks > 0) { startRoom(); G.freePicks = sv.freePicks; showUpgrades(); }
  else { G.mode = 'play'; showOnly(null); lock(); startRoom(); }
  banner('RUN RESUMED', runLabel(sv).where.toUpperCase());
}
function startRoom() {
  G.pulse = 0; G.clearT = 0; G.roomChill = false; G.roomHit = false; G.bossHit = false; G.bossShot = false;
  if (!G.endless && !G.event && chapter() >= 25) achieve('half');
  if (!G.endless && chapter() >= 10 && !G.gunUsed) achieve('nogun');
  if (G.event === true && evOk() && chapter() > ev.reach) { ev.reach = chapter(); evCheck(); }
  if (isFF2()) { G.darkK = 0; clearStatues(); ff2Stage(); if (evOk() && chapter() > ev2.reach) { ev2.reach = chapter(); ev2Check(); } }
  if (G.endless) {
    const n = 2 + (G.endless >> 1), t = MAIN_TYPES; G.pulses = [];
    for (let i = 0; i < 3; i++) { const p = {}; for (let k = 0; k < n + 3; k++) { const y = t[Math.floor(rnd(t.length))]; p[y] = (p[y] || 0) + 1 + Math.floor(rnd(2)); } G.pulses.push(p); }
    G.pulses.bossIdx = G.endless % 4 === 0 ? (G.act) : undefined;
    banner(`WAVE ${G.endless}`, 'ENDLESS');
    if (G.pulses.bossIdx !== undefined) { G.pulses = []; spawnBoss(G.act); }
    roomLabel(); saveRun(); return;
  }
  if (G.walk) { walkStage(G.room); if (G.room === 0 && !G.endless) { P.pos.set(G.walk.start.x, P.pos.y, G.walk.start.z); P.yaw = Math.atan2(-(G.walk.nodes[1].x - G.walk.start.x), -(G.walk.nodes[1].z - G.walk.start.z)); } }
  if (G.room >= 4) { G.pulses = []; spawnBoss(G.act); roomLabel(); saveRun(); return; }
  G.pulses = isFF2() ? genFF2Room(chapter()) : G.event ? genEvRoom(chapter()) : (ROOMS[G.act] && ROOMS[G.act][G.room]) || genRoom(chapter());
  if (G.room === 0) { banner(ACTS[G.act].name, ACTS[G.act].tag); }
  roomLabel(); saveRun();
}
function roomLabel() { if (G.duo) { $('room').textContent = `DUO BOSS RUSH · BOSS ${Math.max(1, G.duo.bossI + 1)}/${DUO_BOSSES.length} · WITH ${(net.partner || 'PARTNER').toUpperCase()}`; return; } $('room').textContent = (G.oneHp ? '1 HP · ' : '') + (isFF2() ? 'FROSTFALL II · ' : G.event ? 'FROSTFALL · ' : '') + (G.endless ? `ENDLESS · WAVE ${G.endless}` : `${ACTS[G.act].tag} · CHAPTER ${chapter()}/${isFF2() ? FF2_CH : G.event ? EV_CH : CHAPTERS}${G.room >= 4 ? ' · BOSS' : ''}`); }
function pulse() {
  const k = `${G.act}-${G.room}-${G.pulse}`; if (HINTS[k] && !G.event) hint(HINTS[k]);
  const p = G.pulses[G.pulse++];
  if (isFF2() && p) { for (const t of Object.keys(FF2_TIPS)) if (p[t] && !store.get('ff2h_' + t, false)) { store.set('ff2h_' + t, true); hint(FF2_TIPS[t]); break; } }
  if (G.event === true && p) { G.evHinted = G.evHinted || {}; for (const t of ['frag', 'rime', 'glider', 'spire', 'drifter', 'warden']) if (p[t] && !G.evHinted[t] && !store.get('evh_' + t, false)) { G.evHinted[t] = 1; store.set('evh_' + t, true); hint(EV_TIPS[t]); break; } }
  for (const t in p) for (let i = 0; i < p[t]; i++) spawn(t);
}
function roomClear() {
  if (!G.roomHit && G.room < 4) achieve('clean');
  if (G.event && !G.roomChill && G.room < 4) achieve('warm');
  if (isFF2() && G.room < 4) { if (G.act === FF2 + 2 && !G.roomChill && evOk()) { ev2.warmRooms++; ev2Check(); } }
  if (G.walk && G.room < 3) { walkStage(G.room + 1); audio.crack(); later(.3, () => audio.groan && audio.groan()); }
  G.mode = 'clear'; G.clearT = 1.3; audio.clear(); gainMeter(35); if (G.room < 4) earn(1);
  P.hp = Math.min(P.S.maxHp, P.hp + 20 + P.S.mend);
  banner(G.room >= 4 ? 'BOSS DOWN' : 'ROOM CLEAR', `${G.score.toLocaleString()} POINTS`);
}
function showUpgrades() {
  G.mode = 'upgrade'; unlock(); showOnly('up');
  const bossPick = !!G.bossReward;
  const ok = u => { if (G.oneHp && ['hp', 'steal', 'mend'].includes(u.id)) return false; const n = G.taken[u.id] || 0; return (u.once ? n < 1 : u.max ? n < u.max : n < 4); };
  let pool = UPGRADES.filter(u => ok(u) && !!u.boss === bossPick);
  if (bossPick && pool.length < 3) pool = pool.concat(UPGRADES.filter(u => ok(u) && !u.boss));
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd(i + 1));[pool[i], pool[j]] = [pool[j], pool[i]]; }
  const ch = []; const seen = new Set(); for (const u of pool) { if (seen.has(u.tag)) continue; seen.add(u.tag); ch.push(u); if (ch.length === 3) break; }
  for (const u of pool) if (ch.length < 3 && !ch.includes(u)) ch.push(u);
  if (ch.length < 3) ch.push(...FILLER.filter(u => !ch.includes(u)).slice(0, 3 - ch.length));
  G.choices = ch; saveRun(!G.freePicks);
  $('up').classList.toggle('bossup', bossPick);
  $('uptitle').textContent = G.freePicks ? `HEAD START · ${(G.freeTotal || 2) + 1 - G.freePicks} / ${G.freeTotal || 2}` : bossPick ? 'BOSS REWARD' : 'TAKE ONE';
  $('cards').innerHTML = ch.map((u, i) => `<button class="card${u.boss ? ' gold' : ''}" data-i="${i}"><i>${u.boss ? 'BOSS REWARD · ' : ''}${u.tag}</i><b>${u.name}</b><span>${u.d}</span><kbd>${i + 1}</kbd></button>`).join('');
  $('cards').querySelectorAll('.card').forEach(b => { b.onclick = () => pick(+b.dataset.i); });
  audio.ui();
}
function pick(i) {
  if (G.mode !== 'upgrade') return; const u = G.choices[i]; if (!u) return;
  u.f(P.S, P); G.taken[u.id] = (G.taken[u.id] || 0) + 1; G.list.push(u.id); if (u.id === 'dash2') P.dashN++; P.ammo = magOf(); P.reload = 0; audio.pick();
  if (u.boss) { G.golds = (G.golds || 0) + 1; if (G.golds >= 4) achieve('gold4'); } if (G.list.length >= 20) achieve('up20');
  if (G.freePicks > 0) { G.freePicks--; if (G.freePicks > 0) { showUpgrades(); return; } G.bossReward = false; if (G.duo) { duoReady(); return; } showOnly(null); G.mode = 'play'; lock(); return; }
  if (G.duo) { G.bossReward = false; duoReady(); return; }
  G.bossReward = false; showOnly(null); advance();
}
// Frostfall starts you with two free upgrades so the first boss is fair
function playEvent() { newGame(true); if (!G.runMaxed) { G.freePicks = 2; G.freeTotal = 2; showUpgrades(); } }
function advance() {
  if (G.endless) { G.endless++; G.act = (G.act + (G.endless % 4 === 1 ? 1 : 0)) % MAIN; }
  else { G.room++; if (G.room > 4) { G.room = 0; G.act++; if (isFF2() && G.act >= FF2 + 3) { ev2Win(); return; } if (G.event === true && G.act >= MAIN + 5) { evWin(); return; } if (!G.event && G.act >= MAIN) { win(); return; } } }
  const change = G.room === 0 || G.endless;
  G.mode = 'play'; lock();
  if (change && isFF2()) { ff2Exit(); return; }
  if (change && !(G.endless && G.endless % 4 !== 1)) {
    G.mode = 'trans'; G.fadeTo = 1;
    G.fadeCb = () => { clearWorld(); buildArena(G.act); audio.setKey(G.act, 0); P.pos.set(0, 0, 18); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = 0; G.mode = 'play'; G.fadeTo = 0; startRoom(); };
  } else startRoom();
}
function endStats() {
  const bk = G.event ? (G.oneHp ? 'evbest1hp' : 'evbest') : G.oneHp ? 'best1hp' : 'best', best = store.get(bk, 0); const isBest = G.score > best; if (isBest) store.set(bk, G.score);
  const m = Math.floor(G.time / 60), s = String(Math.floor(G.time % 60)).padStart(2, '0');
  return `<div><b>${G.score.toLocaleString()}</b><span>${isBest ? 'NEW BEST' : 'SCORE'}</span></div><div><b>${G.kills}</b><span>KILLS</span></div><div><b>${G.bestChain}</b><span>BIGGEST AFTERSHOCK</span></div><div><b>${m}:${s}</b><span>TIME</span></div><div><b>${G.earned || 0}</b><span>SHARDS</span></div>`;
}
function die() {
  if (G.duo) { // in Duo you go down, and your partner can still win and revive you
    P.down = true; P.hp = 0; if (holding) releaseHold(); strikes = []; fx.drawStrikes(strikes, 0); P.vel.set(0, 0, 0);
    audio.shatter(10); crackV = .7; shatterV = .6; banner('YOU ARE DOWN', `${(net.partner || 'YOUR PARTNER').toUpperCase()} CAN STILL WIN`); return;
  }
  store.set('lifekills', lifeKills); if (!G.duo) clearRun();
  if (G.speedrun) { G.speedrun = null; $('srt').classList.remove('on'); }
  G.mode = 'dead'; holding = false; strikes = []; $('app').classList.remove('holding'); audio.hold(false); audio.stopMusic(); audio.shatter(10);
  const c = camera.position.clone(); fx.airCrack(v1.copy(aimDir(v2)).multiplyScalar(5).add(c), 14, 12, .05, 2.2);
  crackV = .9; shatterV = .8; G.deathT = 1.3;
}
function win() {
  clearRun();
  achieve('win'); if (G.diff === 'hard') achieve('hard'); if (G.oneHp) achieve('onewin');
  store.set('lifekills', lifeKills);
  G.mode = 'win'; unlock(); clearWorld(); $('wstats').innerHTML = endStats();
  $('wt').textContent = 'TIME RESUMES'; $('wsub').textContent = 'You beat the Last Second.'; $('endless').style.display = G.speedrun ? 'none' : ''; $('again2').textContent = G.speedrun ? 'RUN AGAIN' : 'NEW RUN'; showOnly('win'); srFinish('main'); $('hud').classList.remove('on'); audio.clear(); menuBest();
}
function showOnly(id) { if (id === 'menu' || id === 'shop') renderShop(); if (id === 'menu') renderEvBtn(); if (id === 'achs') renderAch(); ['menu', 'up', 'pause', 'over', 'win', 'how', 'shop', 'keys', 'achs', 'dev', 'evs', 'srs', 'duo'].forEach(n => $(n).classList.toggle('on', n === id)); $('c').style.cursor = id ? 'default' : 'none'; }
function lock() { try { const r = $('c').requestPointerLock?.(); if (r && r.catch) r.catch(() => { }); } catch { /* falls back to plain mouse movement */ } }
function unlock() { try { document.exitPointerLock?.(); } catch { /* nothing to release */ } }
function pause(fromNet) { if (G.mode !== 'play' && G.mode !== 'clear') return; if (G.duo && fromNet !== true) net.send({ t: 'pause' }); G.prev = G.mode; G.mode = 'pause'; clearKeys(); audio.stopMusic(); unlock(); renderPauseUps(); showOnly('pause'); }
function renderPauseUps() {
  const all = [...UPGRADES, ...FILLER], n = {}; (G.list || []).forEach(id => { n[id] = (n[id] || 0) + 1; });
  const ids = Object.keys(n).sort((a, b) => (all.find(u => u.id === b).boss ? 1 : 0) - (all.find(u => u.id === a).boss ? 1 : 0));
  $('pupt').textContent = `YOUR UPGRADES · ${G.list ? G.list.length : 0}`;
  $('pups').innerHTML = ids.length ? ids.map(id => { const u = all.find(x => x.id === id); return `<div class="pu${u.boss ? ' gold' : ''}" title="${u.d}"><i>${u.tag}</i><b>${u.name}${n[id] > 1 ? ` <em>×${n[id]}</em>` : ''}</b><span>${u.d}</span></div>`; }).join('') : '<p class="dnote">No upgrades yet. Clear a room to pick one.</p>';
}
function resume(fromNet) {
  if (G.mode !== 'pause') return; if (G.duo && fromNet !== true) net.send({ t: 'resume' }); G.mode = G.prev; showOnly(null); audio.startMusic(); lock();
  if (G.pendingMove && G.boss && !G.boss.dead) { const b = G.boss; b.st = 'idle'; startMove(b, G.pendingMove, b.hp / b.maxHp); G.devRun = true; }
  G.pendingMove = null;
}
function menuBest() { const k = G.oneHp ? 'best1hp' : 'best', b = store.get(k, 0); $('best').textContent = b ? `${G.oneHp ? '1 HP ' : ''}BEST ${b.toLocaleString()}` : ''; }
function toMenu() { if (['play', 'clear', 'upgrade', 'pause'].includes(G.mode) && !G.duo) clearRun(); if (G.duo || net.role) { G.duo = null; netClose(); duoAvatar(false); $('pbar').style.display = 'none'; $('again').textContent = 'TRY AGAIN'; } unlock(); clearWorld(); audio.stopMusic(); $('hud').classList.remove('on'); G.mode = 'menu'; G.event = false; G.speedrun = null; post.uDark.value = 0; post.uWhite.value = 0; ff2.drop = null; ff2.port = null; G.lim = ARENA; G.tilt = 0; setDiff(store.get('diff', 'normal')); setMode(!!store.get('onehp', false)); showOnly('menu'); menuBest(); buildArena(0); }
function menuArena(a) { if (G.arenaA !== a) buildArena(a); }
function openEvent() { audio.init(); audio.ui(); renderEvent2(); showOnly('evs'); menuArena(MAIN + Math.floor(G.t / 20) % 5); }

/* ---------- input ---------- */
function press(code) {
  if (G.mode !== 'play') return;
  if (binds.jump.includes(code)) jump();
  if (binds.dash.includes(code)) dash();
  if (binds.reload.includes(code) && !['flame', 'ice', 'chakram'].includes(curR()) && P.ammo < magOf() && P.reload <= 0) { P.reload = reloadOf(); P.charge = 0; audio.reload(); }
  if (binds.hold.includes(code) && P.qCd > 0) audio.empty();
}
const clearKeys = () => { for (const k in keys) keys[k] = false; };
function setBind(code) {
  const r = G.rebind; G.rebind = null;
  if (code) { for (const n in binds) binds[n] = binds[n].map(c => (c === code ? '' : c)); binds[r.a][r.i] = code; store.set('binds', binds); }
  renderBinds();
}
addEventListener('keydown', e => {
  if (G.rebind) { e.preventDefault(); setBind(e.code === 'Escape' ? null : e.code); return; }
  if (['Space', 'Tab', 'ShiftLeft', 'ShiftRight'].includes(e.code) || (G.mode === 'play' && Object.values(binds).flat().includes(e.code))) e.preventDefault();
  if (e.repeat) return; keys[e.code] = true;
  if (G.mode === 'upgrade' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) pick(+e.code.slice(5) - 1);
  press(e.code);
  if (e.code === 'KeyP') { if (G.mode === 'pause') resume(); else pause(); }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { clearKeys(); pause(); });
addEventListener('mousedown', e => {
  if (G.rebind) { e.preventDefault(); setBind('Mouse' + e.button); return; }
  if (e.target.closest && e.target.closest('button,input')) return;
  if (G.mode === 'play' && !document.pointerLockElement) lock();
  keys['Mouse' + e.button] = true; press('Mouse' + e.button);
});
addEventListener('mouseup', e => { keys['Mouse' + e.button] = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (G.mode !== 'play' && G.mode !== 'clear') return;
  const s = .0021 * G.sens;
  P.yaw -= e.movementX * s; P.pitch = clamp(P.pitch - e.movementY * s, -1.5, 1.5);
});
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && (G.mode === 'play' || G.mode === 'clear')) pause(); });

function heavyLanding(h) {
  const S = P.S, r = 5 + S.pound * 1.5, dmg = (14 + h * 5) * S.pound;
  audio.slam(); addTrauma(.35); fx.ring(P.pos, .5, r, .4, ICE); fx.ring(P.pos, .3, r * .6, .3, WHITE); floorShock(P.pos, .6); fx.spark(v1.copy(P.pos).setY(.2), 30, ICE, 12, .1, 10, .5);
  for (const e of enemies) {
    if (e.dead || e.spawn > 0) continue; const d = Math.hypot(e.p.x - P.pos.x, e.p.z - P.pos.z); if (d > r + e.r) continue;
    if (e.boss === undefined) { e.kb.add(v1.set(e.p.x - P.pos.x, 0, e.p.z - P.pos.z).normalize().multiplyScalar(14)); e.stun = Math.max(e.stun, .4); }
    damage(e, dmg, { ignoreShield: true });
  }
}
function jump() { if (P.jumps < P.S.jumps) { P.vel.y = P.S.jumpV; P.jumps++; P.grounded = false; audio.jump(); if (P.jumps > 1) fx.ring(P.pos, .2, 2.6, .25, ICE); } }
function dash() {
  if (P.dashN <= 0 || P.dashGap > 0 || snap) return;
  const f = (act('forward') ? 1 : 0) - (act('back') ? 1 : 0), s = (act('right') ? 1 : 0) - (act('left') ? 1 : 0);
  const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
  P.dashDir.set(-sy * (f || (s ? 0 : 1)) + cy * s, 0, -cy * (f || (s ? 0 : 1)) - sy * s).normalize();
  P.dashT = .17; P.dashN--; P.dashGap = .2; if (P.dashCd <= 0) P.dashCd = P.S.dashCd; P.cutSet.clear(); fovKick = 11; audio.dash(); fx.ring(P.pos, .4, 4, .3, ICE); fx.streak(v1.copy(P.pos).setY(.5), 20, P.dashDir.clone().negate(), .5, ICE, 22, .28);
}

/* ---------- main update ---------- */
function updatePlayer(dtP, real) {
  const S = P.S;
  if (P.down) { // downed: no moving or attacking, but the host still runs the shared Hold bar for the partner
    P.vel.set(0, 0, 0); P.swing = 0;
    if (G.duo && G.duo.role === 'guest') { duoGuestHold(false); return; }
    if (G.duo) { const want = !!G.duo.guestWant; if (P.qCd > 0) P.qCd -= real; if (P.useT > 0) { P.useT -= real; if (P.useT <= 0) P.uses = 0; }
      if (!holding && !snap && want && P.meter >= S.holdCost && P.qCd <= 0) { P.meter -= S.holdCost; startHold(); }
      if (holding) { P.meter -= S.drain * real; if (!want || P.meter <= 0) { P.meter = Math.max(P.meter, 0); releaseHold(); } } else P.meter = Math.min(S.maxMeter, P.meter + 1.6 * real * S.meterGain); }
    return;
  }
  const f = (act('forward') ? 1 : 0) - (act('back') ? 1 : 0), s = (act('right') ? 1 : 0) - (act('left') ? 1 : 0);
  const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw); let wx = -sy * f + cy * s, wz = -cy * f - sy * s; const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
  if (P.slowMove > 0) P.slowMove -= real;
  if (P.chill > 0) P.chill -= real;
  const spd = (P.slowMove > 0 ? 5.2 : 10.5) * S.moveSpd * (P.chill > 0 ? .6 : 1), ctl = P.grounded ? 13 : 5;
  if (WEB) webTick(dtP, f);
  if (P.fling && (!P.grounded || P.web)) { if (f || s) { P.vel.x += wx * 9 * dtP; P.vel.z += wz * 9 * dtP; } } // keep swing momentum in the air
  else { P.fling = false; P.vel.x = lerp(P.vel.x, wx * spd, clamp(ctl * dtP, 0, 1)); P.vel.z = lerp(P.vel.z, wz * spd, clamp(ctl * dtP, 0, 1)); }
  if (P.dashT > 0) {
    P.dashT -= dtP; P.fling = false; P.vel.x = P.dashDir.x * 34; P.vel.z = P.dashDir.z * 34; P.vel.y = Math.max(P.vel.y, 0);
    v1.copy(P.pos).setY(1.2); fx.spark(v1, 3, ICE, 2, .1, 0, .4);
    if (S.dashCut) for (const e of enemies) {
      if (e.dead || e.spawn > 0 || P.cutSet.has(e)) continue;
      if (Math.hypot(e.p.x - P.pos.x, e.p.z - P.pos.z) < e.r + 2) {
        P.cutSet.add(e); const c = center(e, new THREE.Vector3());
        if (holding) addStrike(e, c, S.blade, 'slash'); else { damage(e, S.blade, { ignoreShield: true }); fx.spark(c, 14, ICE, 10, .1); audio.hit(1.2); }
      }
    }
  }
  P.vel.y -= 28 * dtP;
  if (S.glide && !P.grounded && P.vel.y < -2.5 && act('jump')) { P.vel.y = Math.max(P.vel.y, -3.4); if (Math.random() < .3) fx.spark(v1.copy(P.pos).setY(P.pos.y + .2), 1, ICE, 1, .08, 0, .5); }
  if (!P.grounded) P.peak = Math.max(P.peak || 0, P.pos.y); else P.peak = 0;
  P.pos.addScaledVector(P.vel, dtP); webConstrain();
  if (P.pos.y <= 0) { if (!P.grounded && P.vel.y < -9) { audio.land(); addTrauma(.08); if (S.pound && P.peak > 2.6) heavyLanding(P.peak); } P.pos.y = 0; P.vel.y = 0; P.grounded = true; P.jumps = 0; } else P.grounded = false;
  for (const p of pillars) { const ax = P.pos.x - p.x, az = P.pos.z - p.z, d = Math.hypot(ax, az), m = p.r + .55; if (d < m && d > .001) { P.pos.x = p.x + ax / d * m; P.pos.z = p.z + az / d * m; } }
  if (HOLES.length) pushHoles(P.pos, .45);
  const r = Math.hypot(P.pos.x, P.pos.z), LM = lim() - .8; if (r > LM && !(G.walk && G.walk.big && G.walk.open)) { P.pos.x *= LM / r; P.pos.z *= LM / r; } if (G.walk && G.walk.open) clampWalk(P.pos, .8);
  if (P.grounded && l > .5 && (f || s)) P.bob += dtP * 11;

  P.slashCd -= real * apSpeed('m'); P.shotCd -= real * apSpeed('r'); P.inv -= real; P.dashGap -= real;
  if (P.dashN > S.dashes) P.dashN = S.dashes;
  if (P.dashN < S.dashes) { P.dashCd -= real; if (P.dashCd <= 0) { P.dashN++; P.dashCd = P.dashN < S.dashes ? S.dashCd : 0; } } else P.dashCd = 0;
  for (let i = 0; i < 3; i++) { const d = $('d' + i); d.style.display = i < S.dashes ? '' : 'none'; d.classList.toggle('f', i < P.dashN); }
  if (apHas('lastbreath') && P.hp > P.S.maxHp * .5) P.hp = P.S.maxHp * .5;
  if (P.reload > 0) { P.reload -= real; if (P.reload <= 0) { P.ammo = magOf(); audio.reload(); } }
  else if (P.ammo <= 0 && !['flame', 'ice', 'chakram'].includes(curR())) { P.reload = reloadOf(); }
  P.bloom = Math.max(0, (P.bloom || 0) - real * (act('shoot') ? .01 : .08));
  if (!snap) {
    if (act('slash') && P.slashCd <= 0) slash();
    const rw = curR(), sd = act('shoot');
    if (rw === 'flame') flameTick(real, sd); else if (rw === 'railbow') railTick(real, sd);
    else if (rw === 'ice') iceTick(real, sd);
    else if (rw === 'grenade' || rw === 'arc' || rw === 'chakram') { if (sd && P.shotCd <= 0) (rw === 'grenade' ? fireNade : rw === 'arc' ? fireArc : fireChak)(); }
    else if (sd && P.shotCd <= 0) shoot();
  } else P.charge = 0;
  // Hold (in Duo the bar is shared: the host runs it for both players)
  if (G.duo && G.duo.role === 'guest') { duoGuestHold(act('hold')); if (P.slowT > 0) P.slowT -= real; if (!holding) P.meter = Math.min(S.maxMeter, P.meter); return; }
  const want = act('hold') || !!(G.duo && G.duo.guestWant);
  if (!want) holdLock = false;
  if (P.slowT > 0) P.slowT -= real;
  if (P.useT > 0) { P.useT -= real; if (P.useT <= 0) P.uses = 0; }
  if (P.qCd > 0) { P.qCd -= real * (P.slowT > 0 ? .35 : 1); if (P.qCd <= 0) { P.qCd = 0; if (P.uses === 0) audio.ready(); $('mw').classList.remove('flash'); void $('mw').offsetWidth; $('mw').classList.add('flash'); } }
  if (isFF2()) {
    // Frostbitten Hold: no Hold bar in Part II. Holding time bites into your health instead (it never takes your last few points)
    P.meter = S.maxMeter;
    if (!holding && !snap && want && !holdLock && P.hp > 16 && P.qCd <= 0) { P.hp -= S.holdCost * .4; startHold(); }
    if (holding) { P.hp -= S.drain * .3 * real; if (!want || P.hp <= 8) { P.hp = Math.max(P.hp, 8); if (want) holdLock = true; releaseHold(); } }
    return;
  }
  if (!holding && !snap && want && !holdLock && P.meter >= S.holdCost && P.qCd <= 0) { P.meter -= S.holdCost; startHold(); }
  if (holding) {
    P.meter -= S.drain * real;
    if (!want || P.meter <= 0) { P.meter = Math.max(P.meter, 0); if (want) holdLock = true; releaseHold(); }
  } else P.meter = Math.min(S.maxMeter, P.meter + 1.6 * real * S.meterGain * jamK());
}

function updateOrbs(dt) {
  for (let i = 0; i < ON; i++) {
    const o = orbs[i];
    if (!o.a) { orbM.setMatrixAt(i, ZERO); hardM.setMatrixAt(i, ZERO); continue; }
    if (o.hang > 0) { o.hang -= dt; if (o.hang <= 0) { o.v.set(P.pos.x, P.pos.y + 1, P.pos.z).sub(o.p).normalize().multiplyScalar(25); audio.orb(); } }
    if (o.turn > 0) { o.turn -= dt; if (o.turn <= 0) o.v.multiplyScalar(-1.3); }
    if (!o.frozen) { o.p.addScaledVector(o.v, dt); o.l -= dt; }
    if (o.hard && o.p.y < .1) fx.spark(o.p, 8, HARD, 6, .09);
    if (o.l <= 0 || o.p.y < 0 || Math.hypot(o.p.x, o.p.z) > ARENA + 6) { if (o.chill && o.p.y < 0) fx.spark(v1.copy(o.p).setY(.1), 4, CHILLC, 4, .08, 6, .4); o.a = false; continue; }
    if (!o.frozen) for (const p of pillars) if (Math.hypot(o.p.x - p.x, o.p.z - p.z) < p.r) { fx.spark(o.p, 6, o.friend ? ICE : accentHot, 6, .08); o.a = false; break; }
    if (!o.a) continue;
    if (o.friend) {
      for (const e of enemies) { if (e.dead || e.spawn > 0) continue; if (center(e, v1).distanceTo(o.p) < e.r + .9 || (e.boss === undefined && Math.hypot(e.p.x - o.p.x, e.p.z - o.p.z) < e.r + .6)) { damage(e, o.dmg, { strike: true }); fx.spark(o.p, 16, ICE, 11, .1); fx.flash(o.p, ICE, 50, .15); o.a = false; break; } }
    } else if (!o.frozen && G.mode === 'play' && !(o.hard && P.dashT > 0) && Math.hypot(o.p.x - P.pos.x, o.p.z - P.pos.z) < 1 + (o.hard ? .15 : 0) && o.p.y > P.pos.y - .2 && o.p.y < P.pos.y + 2.1) { if (hurt(o.dmg, o.p) && o.chill) chill(); o.a = false; continue; }
    if (o.hard) { QH.setFromEuler(EH.set(G.t * 5 + i, G.t * 7, 0)); MM.compose(o.p, QH, v1.set(o.r * .8, o.r * 1.5, o.r * .8)); hardM.setMatrixAt(i, MM); orbM.setMatrixAt(i, ZERO); continue; }
    hardM.setMatrixAt(i, ZERO);
    QH.setFromUnitVectors(UPV, v2.copy(o.v).normalize());
    if (orbM.geometry === ORBG.cube || orbM.geometry === ORBG.petal || orbM.geometry === ORBG.flake || orbM.geometry === ORBG.hail) QH.multiply(Q2.setFromEuler(EH.set(G.t * 6 + i, G.t * 4, 0)));
    MM.compose(o.p, QH, v1.setScalar(o.r * (1 + Math.sin(G.t * 19 + i) * .1))); orbM.setMatrixAt(i, MM);
    orbM.setColorAt(i, o.friend || o.frozen ? ICE : o.chill ? CHILLO : orbC);
    if (G.orbT !== null && G.orbT !== undefined && !o.friend && !o.frozen && dt > 0 && (i + G.frameN) % 7 === 0) fx.spark(o.p, 1, orbC, .6, .07, G.orbT, .5);
  }
  hardM.instanceMatrix.needsUpdate = true; orbM.instanceMatrix.needsUpdate = true; if (orbM.instanceColor) orbM.instanceColor.needsUpdate = true;
}
const beamT = { value: 0 };
const tubeMat = c => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  uniforms: { uC: { value: c.clone() }, uA: { value: 1 }, uLen: { value: 40 }, uDash: { value: 0 }, uT: beamT, uM: { value: 0 } },
  vertexShader: 'varying vec3 vN,vV;varying vec2 vU;void main(){vU=uv;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-mv.xyz;gl_Position=projectionMatrix*mv;}',
  fragmentShader: `uniform vec3 uC;uniform float uA,uLen,uDash,uT;uniform int uM;varying vec3 vN,vV;varying vec2 vU;${PAT}
   void main(){float f=abs(dot(normalize(vN),normalize(vV)));float l=vU.y*uLen;
    float sp=.72+.28*sin(l*1.5+uT*38.+vU.x*12.566);float pu=pow(.5+.5*sin(l*.34+uT*17.),5.);
    float a=pow(f,2.2)*(sp+pu*.8);vec3 c=uC*a+vec3(.95,.9,1.)*pow(f,7.)*(1.1+pu);
    if(uM==0){float b=pow(.5+.5*sin(uT*12.),4.);c*=.55+b*.9;}
    else if(uM==1){c*=.55+1.1*n1(vec2(l*.8-uT*16.,vU.x*8.));}
    else if(uM==2){c*=.3+1.5*pow(.5+.5*sin(l*2.2-uT*26.),6.);}
    else if(uM==3){c=uC*pow(f,8.)*1.5+vec3(1.)*pow(f,20.)*1.6;}
    else if(uM==4){c*=.5+1.6*step(.72,n1(vec2(l*2.5-uT*20.,vU.x*16.)));}
    else if(uM==5){c=uC*smoothstep(.55,.15,f)*1.4*sp+vec3(1.)*pow(f,14.)*.9;}
    else if(uM==6){c*=.6+.7*pow(.5+.5*sin(l*.7+sin(vU.x*6.283+uT*3.)*3.-uT*10.),2.);}
    else if(uM==7){c*=step(.42,n1(vec2(floor(l*1.4),floor(uT*18.))));}
    else if(uM==8){c=uC*pow(f,1.2)*.5+vec3(.95)*pow(f,5.)*1.5;}
    else if(uM==9){c*=.2+1.3*step(.5,fract(l*.32-uT*2.5));}
    else{c*=.55+.8*pow(n1(vec2(l*3.-uT*7.,vU.x*10.)),2.)+.9*step(.92,n1(vec2(l*9.,uT*30.)));}
    if(uDash>.5)c*=step(.42,fract(l*.55+uT*7.));
    gl_FragColor=vec4(c*uA,clamp(a,0.,1.)*uA);}`,
});
const curtainMat = c => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  uniforms: { uC: { value: c.clone() }, uA: { value: 1 }, uH: { value: 2 }, uT: beamT, uM: { value: 0 } },
  vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform vec3 uC;uniform float uA,uH,uT;uniform int uM;varying vec2 vU;${PAT}
   void main(){float x=vU.x,y=vU.y;float pu=pow(.5+.5*sin(x*44.-uT*15.),7.);
   float a=(pat(uM,x*42.+uT*-5.,y,uT)*.72+pu*(1.-y*.75)*.65)*smoothstep(1.,.93,x)*smoothstep(0.,.04,x)*uA;
   gl_FragColor=vec4((uC*.8+vec3(.9)*pu*exp(-y*3.))*a,clamp(a,0.,1.));}`,
});
const CURT = new THREE.PlaneGeometry(42, 1), TUBE = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true);
function makeSweep(o) {
  const g = new THREE.Group(), cu = curtainMat(accentHot), tu = tubeMat(accentHot);
  const a = new THREE.Mesh(CURT, cu), b = new THREE.Mesh(CURT, cu), t = new THREE.Mesh(TUBE, tu);
  for (const [m, x] of [[a, -.85], [b, .85]]) { m.rotation.y = -Math.PI / 2; m.position.set(x, .5, 21); g.add(m); }
  t.rotation.x = Math.PI / 2; t.position.set(0, .55, 21); t.scale.set(.5, 42, .5); g.add(t);
  g.userData = { a, b, t, cu, tu }; g.visible = false; o.add(g); return g;
}
function sweepLook(b, tall, warn) {
  const d = b.userData, h = tall ? 2.5 : 1.6, col = tall ? HARD : fxC;
  [d.a, d.b].forEach(m => { m.scale.y = h; m.position.y = h / 2; });
  d.cu.uniforms.uC.value.copy(col); d.tu.uniforms.uC.value.copy(col); d.cu.uniforms.uH.value = h; d.cu.uniforms.uM.value = MODE(); d.tu.uniforms.uM.value = MODE();
  d.cu.uniforms.uA.value = warn ? .16 : 1; d.tu.uniforms.uA.value = warn ? .6 : 1; d.tu.uniforms.uDash.value = warn ? 1 : 0;
  const r = warn ? .07 : .58; d.t.scale.set(r, 42, r);
}
/* tracking laser */
const laser = new THREE.Group(); laser.visible = false; scene.add(laser);
const lzTube = new THREE.Mesh(TUBE, tubeMat(HARD));  laser.add(lzTube); lzTube.frustumCulled = false;
const reticle = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: beamT, uC: { value: HARD.clone() }, uS: { value: 1 } },
  vertexShader: 'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform vec3 uC;uniform float uT,uS;varying vec2 v;void main(){float r=length(v),a=atan(v.y,v.x)+uT*2.6;
   float rg=smoothstep(.03,.0,abs(r-uS*.86));float ti=step(.72,fract(a*1.91))*smoothstep(.05,.0,abs(r-uS*.62));float cr=smoothstep(.06,0.,r);
   float f=rg+ti+cr;gl_FragColor=vec4(uC*f,clamp(f,0.,1.));}`,
}));
reticle.rotation.x = -Math.PI / 2; reticle.scale.set(11, 11, 1); reticle.visible = false; scene.add(reticle);
const lzO = new THREE.Vector3(), lzD = new THREE.Vector3(), lzE = new THREE.Vector3();
function resetOrbs() { orbM.geometry = ORBG.bead; orbC.copy(accentHot); G.orbT = null; clearSig(); }
function hideLaser() { hideDeep(); laser.visible = false; reticle.visible = false; G.laserOn = false; }
function aimLaser(e, step) {
  const q = v1.set(P.pos.x, P.pos.y + 1, P.pos.z).sub(e.aim), l = q.length();
  if (l > .001) e.aim.addScaledVector(q, Math.min(1, step / l));
  lzO.set(e.p.x, e.parts.spin.position.y, e.p.z); lzD.copy(e.aim).sub(lzO).normalize();
  let t = lzD.y < -.01 ? Math.min(-lzO.y / lzD.y, 80) : 80, hitP = false;
  const dl = Math.hypot(lzD.x, lzD.z) || 1e-5, dx = lzD.x / dl, dz = lzD.z / dl;
  for (const p of pillars) {
    const lx = p.x - lzO.x, lz = p.z - lzO.z, tc = lx * dx + lz * dz; if (tc < 0) continue;
    const q2 = lx * lx + lz * lz - tc * tc; if (q2 > p.r * p.r * .8) continue;
    const th = (tc - Math.sqrt(p.r * p.r * .8 - q2)) / dl; if (th < t) { t = th; hitP = true; }
  }
  lzE.copy(lzO).addScaledVector(lzD, t);
  lzTube.position.copy(lzO).addScaledVector(lzD, t / 2); lzTube.quaternion.setFromUnitVectors(UPV, lzD);
  lzTube.material.uniforms.uLen.value = t;
  return { t, hitP };
}
function drawLaser(e, w, dash, a) {
  laser.visible = true; lzTube.scale.set(w, Math.max(lzO.distanceTo(lzE), .1), w);
  lzTube.material.uniforms.uDash.value = dash; lzTube.material.uniforms.uA.value = a;
  reticle.visible = lzE.y < .6; reticle.position.set(lzE.x, .07, lzE.z);
}
function laserHit() {
  const t = clamp(v1.set(P.pos.x, P.pos.y + 1, P.pos.z).sub(lzO).dot(lzD), 0, lzO.distanceTo(lzE));
  if (lzO.clone().addScaledVector(lzD, t).distanceTo(v1.set(P.pos.x, P.pos.y + 1, P.pos.z)) > 1.15) return;
  if (P.inv > 0 || P.dashT > 0 || snap || G.god) return;
  hurt(9 * DIFF[G.diff].dmg, lzO);
  P.slowT = 5; audio.jam(); post.uHoldR.value = 0;
  v1.copy(camera.position).addScaledVector(aimDir(v2), 2); fx.streak(v1, 24, v3.set(0, 0, 0), 1, HARD, 18, .3); fx.star(v1, 6, HARD, .2);
}
const Q2 = new THREE.Quaternion(), QH = new THREE.Quaternion(), EH = new THREE.Euler(), MM = new THREE.Matrix4(), QI = new THREE.Quaternion(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

function updateWaves(dt) {
  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i]; w.r += w.speed * dt; w.m.scale.set(w.r, w.tall ? 2 : 1, w.r); w.m.material.uniforms.uA.value = 1 - (w.r / w.max) ** 3;
    const d = Math.hypot(P.pos.x - w.c.x, P.pos.z - w.c.z);
    if (!w.hit && Math.abs(d - w.r) < 1 && P.pos.y < (w.tall ? 1.7 : 1.05)) { w.hit = true; hurt(w.dmg, w.c); }
    if (w.r >= w.max) { scene.remove(w.m); w.m.material.dispose(); waves.splice(i, 1); }
  }
}
function updateCamera(real) {
  camera.position.set(P.pos.x, P.pos.y + 1.7 + Math.sin(P.bob) * .045, P.pos.z);
  trauma = Math.max(0, trauma - real * 1.7);
  const t = trauma * trauma, n = G.t * 37;
  G.tiltV = lerp(G.tiltV || 0, G.tilt ? G.tilt * Math.sin(G.t * 1.7) : 0, clamp(real * 3, 0, 1));
  camera.rotation.set(P.pitch + Math.sin(n) * t * .05, P.yaw + Math.sin(n * 1.3 + 2) * t * .05, Math.sin(n * .9 + 5) * t * .07 + G.tiltV);
  fovKick = Math.max(0, fovKick - real * 28);
  const fov = 84 + fovKick + (holding ? -6 : 0) + (snap && snap.phase < 2 ? -9 : 0);
  if (Math.abs(camera.fov - fov) > .05) { camera.fov = lerp(camera.fov, fov, clamp(real * 12, 0, 1)); camera.updateProjectionMatrix(); }
  // viewmodel
  const before = P.swing, stp = P.step === 2 && curM() !== 'scythe' ? 2 : 0; P.swing = Math.max(0, P.swing - real * (holding ? 7 : P.step === 2 ? 3.6 : 4.4)); P.recoil = Math.max(0, P.recoil - real * 7);
  if (before > 0) for (let i = 1; i <= 4; i++) { poseBlade(lerp(before, P.swing, i / 4), P.side, stp); if (P.swing > .26) pushTrail(); }
  poseBlade(P.swing, P.side, stp);
  if (curM() === 'spear') { const k = P.swing, th = Math.sin(clamp(1 - k, 0, 1) * Math.PI) * (k > 0 ? 1 : 0); bladeRoot.rotation.set(-1.3 + th * .1, -.12 - th * .05, -.25 + th * .2); bladeRoot.position.set(.34 - th * .2, -.38 + th * .08, -.5 - th * .7); }
  drawTrail(real); if (WEB) drawWeb();
  bladeRoot.position.y += Math.sin(P.bob) * .012;
  gunRoot.rotation.x = P.recoil * .5; gunRoot.position.set(-.34, -.3 + Math.cos(P.bob * .5) * .008, -.56 + P.recoil * .13);
  if (P.reload > 0) gunRoot.position.y -= Math.sin(clamp(P.reload / 1.15, 0, 1) * Math.PI) * .22;
  muzzle.intensity *= .72;
  bladeGlow.color.copy(bladeC).multiplyScalar(holding ? 1.5 : 1);
  vmT.value = G.t; iceGlow.value.copy(bladeC).multiplyScalar(holding ? 1.6 : 1);
  if (frostG.visible) { frostMotes.children.forEach((m, i) => { m.position.set(Math.cos(G.t * 1.6 + i * 1.57) * .13, .3 + i * .28, Math.sin(G.t * 1.6 + i * 1.57) * .06); m.rotation.y += real * 3; });
    if (G.mode === 'play' && Math.random() < real * 14) { bladeRoot.updateMatrixWorld(); const q = bladeRoot.localToWorld(v1.set(rnd(-.04, .05), rnd(.2, 1.5), 0)); fx.spark(q, 1, SNOWC, .25, .025, -.4, .9); } }
  if (curR() === 'flame' && curRG) { const f = act('shoot') && P.ammo > 0 && P.reload <= 0 && G.mode === 'play'; curRG.userData.pilot.scale.setScalar((f ? 1.6 : 1) * (.8 + Math.random() * .4)); curRG.position.x = f ? rnd(-.003, .003) : 0; }
  if (curR() === 'railbow' && curRG) {
    const RU = curRG.userData, railLimbs = RU.limbs, railString = RU.string, railBolt = RU.bolt, railG = curRG;
    const k = P.charge || 0, a = .28 + k * .42, nz = -.1 + k * .2; railLimbs.forEach(l => { l.rotation.y = -l.userData.sx * a; });
    const pa = railString.geometry.attributes.position.array, tip = sx => [sx * .03 + sx * Math.cos(a) * .24, .01, -.3 + Math.sin(a) * .24];
    pa.set([...tip(-1), 0, .012, nz, ...tip(1)]); railString.geometry.attributes.position.needsUpdate = true;
    railBolt.visible = P.ammo > 0 && P.reload <= 0 && P.shotCd < .2; railBolt.position.z = -.24 + k * .2; railBolt.scale.setScalar(1 + k * .25 + (k >= 1 ? Math.sin(G.t * 40) * .08 : 0));
    railG.position.x = k >= 1 ? rnd(-.002, .002) : 0;
  }
  if (skinOn('nf') && P.swing > .25 && G.mode === 'play') { bladeRoot.updateMatrixWorld(); for (let i = 0; i < 2; i++) { const q = bladeRoot.localToWorld(v1.copy(tipL).multiplyScalar(rnd(.4, 1))); fx.spark(q, 1, STARC, .6, .04, 0, .5 + Math.random() * .5); } }
  tickSkins(real); if (skinOn('lan')) G.lanHeat = Math.max(0, (G.lanHeat || 0) - real * .5);
  if (lanternG.visible) { const f = lanternCore.userData.f; f.scale.set(.028, .04, .028).multiplyScalar(1 + G.lanHeat * .6 + Math.sin(G.t * 13) * .06); f.material.color.copy(LAMPC).multiplyScalar(.7 + G.lanHeat * .9); }
  if (curM() === 'windburst' && curMG) curMG.userData.fans.forEach((w, i) => { w.rotation.z += real * (6 + i * 3) * (i ? -1 : 1); w.material.opacity = .35 + (!P.grounded && P.vel.y < -1.5 && (P.peak || 0) - P.pos.y > .7 ? .5 : 0); });
  if (curR() === 'chakram' && curRG) curRG.children.forEach(c => { c.visible = P.ammo > 0; });
  if (curR() === 'arc' && curRG) curRG.userData.coils.forEach((c, i) => { c.rotation.z += real * (3 + P.recoil * 30) * (i % 2 ? -1 : 1); });
  if (glacierG.visible) { glacierCore.rotation.y += real * (2.5 + P.recoil * 30); glacierCoils.forEach((m, i) => { m.rotation.z += real * (1.5 + P.recoil * 20) * (i % 2 ? -1 : 1); m.scale.setScalar(1 + P.recoil * .5 * (1 - i * .25)); }); }
}
const hud = { hp: $('hpf'), hpLag: $('hpl'), meter: $('mf'), stored: $('stored'), ammo: $('ammo'), score: $('score'), rank: $('rank'), rankb: $('rankf'), boss: $('bossf'), mw: $('mw') };
const RANKS = ['D', 'C', 'B', 'A', 'S', 'SS'];
let lastAmmo = -1, lagHp = 100;
const huntEls = [];
function updateHunt() {
  const box = $('hunt'); if (!box) return;
  const list = G.hunt ? enemies.filter(e => !e.dead && e.boss === undefined && !(e.spawn > 0)).slice(0, 3) : [];
  while (huntEls.length < list.length) { const d = document.createElement('div'); d.className = 'ha'; d.innerHTML = '<i></i><small></small>'; box.appendChild(d); huntEls.push(d); }
  huntEls.forEach((el, i) => {
    const e = list[i]; if (!e) { el.style.display = 'none'; return; }
    const d = Math.hypot(e.p.x - P.pos.x, e.p.z - P.pos.z); v1.set(e.p.x, e.p.y + 1, e.p.z).applyMatrix4(camera.matrixWorldInverse);
    const a = Math.atan2(v1.x, -v1.z), onScreen = v1.z < 0 && Math.abs(a) < .5;
    if (onScreen && d < 14) { el.style.display = 'none'; return; }
    el.style.display = ''; const R = Math.min(innerWidth, innerHeight) * .3;
    el.style.transform = `translate(${Math.sin(a) * R}px,${-Math.cos(a) * R}px)`; el.firstChild.style.transform = `rotate(${a}rad)`;
    el.lastChild.textContent = Math.round(d) + 'm';
  });
}
function updateHUD(real) {
  const S = P.S, hpK = P.hp / S.maxHp; hud.hp.style.transform = `scaleX(${hpK})`; lagHp = lerp(lagHp, hpK, clamp(real * 3, 0, 1)); hud.hpLag.style.transform = `scaleX(${lagHp})`;
  updateHunt(); hud.mw.style.display = isFF2() ? 'none' : ''; { const ql = $('ql'), t = isFF2() ? 'HOLD · Q · COSTS HP' : 'HOLD · Q'; if (ql.textContent !== t) ql.textContent = t; }
  hud.meter.style.transform = `scaleX(${P.meter / S.maxMeter})`; hud.mw.classList.toggle('low', P.meter < P.S.holdCost && !holding && P.qCd <= 0);
  hud.mw.classList.toggle('cd', P.qCd > .4); for (let i = 0; i < 4; i++) { const pe = $('p' + i); pe.style.display = i < P.S.holdUses ? '' : 'none'; pe.classList.toggle('f', P.qCd <= .4 ? i < P.S.holdUses - P.uses : false); } hud.mw.classList.toggle('jam', P.slowT > 0);
  $('ql').textContent = P.slowT > 0 ? `HOLD JAMMED ${P.slowT.toFixed(1)}` : P.qCd > 0 ? `COOLDOWN ${P.qCd.toFixed(1)}` : `HOLD · ${kf('hold')}`;
  $('ql').classList.toggle('jam', P.slowT > 0);
  const rw = curR(), mag = magOf(), key = rw + Math.round(P.ammo) * 100 + mag + (P.reload > 0 ? 100000 : 0) + Math.round((P.charge || 0) * 20) * 1e6;
  if (key !== lastAmmo) {
    lastAmmo = key;
    hud.ammo.innerHTML = P.reload > 0 ? `<em>${rw === 'flame' || rw === 'ice' ? 'OVERHEATED' : 'RELOADING'}</em>`
      : rw === 'flame' || rw === 'ice' ? `<span class="fuel${rw === 'ice' ? ' icef' : ''}"><i style="transform:scaleX(${P.ammo / 100})"></i></span>`
      : rw === 'rifle' ? `<span class="amn">${P.ammo}<small>/${mag}</small></span>`
      : Array.from({ length: mag }, (_, i) => `<u class="${i < P.ammo ? 'f' : ''}"></u>`).join('') + (rw === 'railbow' ? `<span class="fuel chg${P.charge >= 1 ? ' full' : ''}"><i style="transform:scaleX(${P.charge || 0})"></i></span>` : '');
  }
  hud.score.textContent = G.score.toLocaleString();
  const r = rankIdx(), base = [0, 18, 40, 62, 85, 110][r], next = [18, 40, 62, 85, 110, 125][r];
  hud.rank.textContent = RANKS[r]; hud.rank.className = 'r' + r; hud.rankb.style.transform = `scaleX(${clamp((style - base) / (next - base), 0, 1)})`;
  hud.stored.textContent = strikes.length ? `×${strikes.length}` : '';
  $('chillt').classList.toggle('on', P.chill > 0 && G.mode === 'play');
  if (G.duo) { $('pf').style.transform = `scaleX(${clamp(remote.hp / (remote.maxHp || 100), 0, 1)})`; $('pname').textContent = `${(net.partner || 'PARTNER').toUpperCase()}${remote.down ? ' · DOWN' : ''}`; }
  if (G.boss) hud.boss.style.transform = `scaleX(${Math.max(G.boss.hp, 0) / G.boss.maxHp})`;
  { const bt = $('btimer'), on = G.event && G.boss && (G.boss.ev !== undefined || G.boss.ev2 !== undefined); bt.style.display = on ? '' : 'none';
    G.frozenShow = isFF2() ? G.frozenShow : 0; $('frz').classList.toggle('on', (G.frozenShow || 0) > 0 && G.frozenN > 0); if (G.frozenShow > 0) $('frz').textContent = `FROZEN ×${G.frozenN}`; else G.frozenN = 0;
    if (on) { const t = G.time - (G.bossT0 || 0), goal = G.boss.ev2 !== undefined ? FF2_TIME[G.boss.ev2] : EV_TIME[G.boss.ev]; bt.textContent = `${Math.floor(t)}s · GOAL ${goal}s`; bt.classList.toggle('late', t > goal); } }
}
const ov = $('ov'), g2 = ov.getContext('2d');
function drawOverlay(real) {
  const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  if (ov.width !== Math.floor(W * dpr)) { ov.width = W * dpr; ov.height = H * dpr; }
  g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, W, H);
  g2.textAlign = 'center';
  for (let i = nums.length - 1; i >= 0; i--) {
    const n = nums[i]; n.t += real; if (n.t > .75) { nums.splice(i, 1); continue; }
    v1.copy(n.p).project(camera); if (v1.z > 1) continue;
    const x = (v1.x * .5 + .5) * W + n.dx * n.t, y = (-v1.y * .5 + .5) * H - 16 - n.t * 42;
    const sz = (n.big ? 30 : 17) * (1 + Math.max(0, .13 - n.t) * 5);
    g2.font = `800 ${sz}px "Avenir Next",Inter,"Segoe UI",Helvetica,Arial,sans-serif`;
    g2.globalAlpha = clamp((.75 - n.t) * 4, 0, 1); g2.lineWidth = 3; g2.strokeStyle = 'rgba(0,0,0,.55)'; g2.strokeText(n.txt, x, y); g2.fillStyle = n.big ? '#bfeaff' : n.col; g2.fillText(n.txt, x, y);
  }
  g2.globalAlpha = 1;
}

let last = performance.now(), menuA = 0;
const TEST = location.search.includes('test');
function frame(now) {
  if (TEST) return;
  requestAnimationFrame(frame);
  const real = Math.min((now - last) / 1000, .05); last = now;
  step(real);
  composer.render(real);
  if (!G.readyFired) { G.readyFired = true; dispatchEvent(new Event('as-ready')); }
  if (G.mode === 'play') {
    fpsT += real; fpsN++;
    // aim for 60 fps: if it keeps running under ~54, render at a lower resolution (straight away if it is far under)
    if (fpsT >= 2) { const f = fpsN / fpsT; fpsSlow = f < 54 ? fpsSlow + (f < 36 ? 2 : 1) : 0; if (fpsSlow >= 2) { if (view.lowerQuality()) composer.render(0); fpsSlow = 0; } fpsT = 0; fpsN = 0; }
  }
}
function step(real) {
  if (G.duo) duoTick(real);
  if (G.speedrun) {
    if (['play', 'clear', 'upgrade', 'trans'].includes(G.mode)) G.srT += real;
    if ((G.speed || 1) !== 1 || G.god) G.srBad = true;
    const el = $('srt'); el.classList.add('on'); el.classList.toggle('bad', !!(G.srBad || G.devRun || G.runMaxed)); el.textContent = srFmt(G.srT * 1000);
  } else $('srt').classList.remove('on');
  real *= G.speed || 1;
  if (G.boss && G.boss.boss !== undefined) { pHist.push({ t: G.t, x: P.pos.x, y: P.pos.y, z: P.pos.z }); if (pHist.length > 420) pHist.shift(); }
  G.t += real; G.lastReal = real; G.frameN = (G.frameN || 0) + 1;
  if (ANIM.has(inv.eq.b) || ANIM.has(inv.eq.s)) paint(colOf(inv.eq.b, false), colOf(inv.eq.s, true)); beamT.value = G.t; audio.laser(G.laserOn && G.mode === 'play');
  const playing = G.mode === 'play' || G.mode === 'clear' || G.mode === 'dead' || G.mode === 'trans';
  let target = 1;
  if (holding) target = P.S.holdScale;
  if (snap && snap.phase < 2) target = .012;
  if (afterSnap > 0) { afterSnap -= real; target = Math.min(target, afterSnap > .25 ? .1 : .5); }
  if (killSlow > 0) { killSlow -= real; target = Math.min(target, killSlow > .6 ? .16 : .4); }
  if (hitstop > 0) { hitstop -= real; target = Math.min(target, .05); }
  if (G.debt > 0) { if (!holding) { G.debt -= real; target *= 1.35; } if (G.debt <= 0 || G.mode !== 'play') { G.debt = 0; $('app').classList.remove('debt'); } }
  if (G.mode === 'dead') target = .1;
  worldScale = target < worldScale ? target : lerp(worldScale, target, clamp(real * 9, 0, 1));
  const dtW = playing ? real * worldScale : (G.mode === 'menu' ? real * .5 : 0);

  if (G.mode === 'play' || G.mode === 'clear') {
    G.time += real;
    const dtP = snap ? 0 : real * (hitstop > 0 ? .25 : 1);
    updatePlayer(dtP, real);
    if (snap) updateSnap(real);
    for (let i = enemies.length - 1; i >= 0; i--) { const e = enemies[i]; if (e.dead) { if (e.boss !== undefined || !strikes.some(s => s.t === e)) enemies.splice(i, 1); continue; } updateEnemy(e, (e.ev !== undefined || e.ev2 !== undefined) && G.mode === 'play' ? Math.max(dtW, real * .33) : dtW); }
    strikes.forEach(s => { s.age += real; if (s.t && !s.t.dead) s.world.copy(s.t.p).add(s.local); });
    fx.drawStrikes(strikes, G.t);
    updateSig(G.boss && (G.boss.ev !== undefined || G.boss.ev2 !== undefined) ? Math.max(dtW, real * .33) : dtW); if (isFF2()) { G.houndTok = (G.houndTok || 0) - dtW; G.frozenShow = (G.frozenShow || 0) - real; updateStatues(dtW); ff2ExitTick(real); updateHoles(dtW); } updateOrbs(dtW); updateWaves(dtW); updateCrescents(dtW); updateBurn(dtW); updateNades(dtW); updateFrost(dtW); updateChaks(holding ? real : dtW); updateWebs(dtW, real); updateHalves(dtW); updateTrail(dtW); updateBolts(dtW); updateFireballs(dtW); updateRailCharges(dtW);
    comboT -= real; if (comboT <= 0) { combo = 0; style = Math.max(0, style - real * 7); }
    { const few = G.event && G.mode === 'play' && !G.boss && !G.waitExit && aliveCount() > 0 && aliveCount() <= 3; G.huntT = few ? (G.huntT || 0) + real : 0; G.hunt = G.huntT > 1.5; }
    if (G.mode === 'play' && !snap && !holding && !G.duo && !G.waitExit) {
      if (aliveCount() === 0) {
        if (G.pulse < G.pulses.length) pulse();
        else if (afterSnap <= 0 && killSlow <= 0 && !G.echoBreak) { if (waves.length) { /* wait */ } roomClear(); }
      } else if (aliveCount() <= 2 && G.pulse < G.pulses.length && G.pulse > 0) { pulse(); }
    }
    if (G.mode === 'clear') { G.clearT -= real; if (G.clearT <= 0) { const c = chapter(); if (!G.endless && c > 10 && c % 2 && G.room < 4) advance(); else showUpgrades(); } }
    updateCamera(real); updateHUD(real);
  } else if (G.mode === 'dead') {
    updateOrbs(dtW); enemies.forEach(e => { if (!e.dead) updateEnemy(e, dtW); }); updateCamera(real);
    camera.rotation.z += (1.3 - G.deathT) * .2;
    G.deathT -= real;
    if (G.deathT <= 0) { G.mode = 'over'; unlock(); $('ostats').innerHTML = endStats(); showOnly('over'); $('hud').classList.remove('on'); }
  } else if (G.mode === 'menu') {
    menuA += real * .07; camera.position.set(Math.cos(menuA) * 13, 2.6 + Math.sin(menuA * 2) * .6, Math.sin(menuA) * 13);
    camera.fov = 62; camera.updateProjectionMatrix(); camera.lookAt(0, 6, 0);
    vm.visible = false;
  } else if (G.mode === 'trans') { if (!ff2TransTick(real)) updateCamera(real); }
  if (isFF2() && G.arenaA >= FF2 && G.mode !== 'menu') ff2Ambient(real, dtW);
  if (G.walk && G.mode !== 'menu') walkTick(real);
  if (G.mode !== 'menu') vm.visible = G.mode !== 'win' && G.mode !== 'over';
  drawOverlay(real); updateFps(real);

  // fade
  G.fade += clamp(G.fadeTo - G.fade, -real * 1.8, real * 1.8);
  if (G.fadeTo === 1 && G.fade >= 1 && G.fadeCb) { const c = G.fadeCb; G.fadeCb = null; c(); }

  // world + post
  fx.update(dtW, real, holding, camera.position);
  view.skyU.uTime.value = G.t; floorU.uTime.value = G.t; view.sky.position.copy(camera.position);
  if (floaters) {
    const d = floaters.userData.d; const dt = dtW;
    for (let i = 0; i < d.length; i++) { const f = d[i]; f.t += f.sp * dt; f.q = f.q || new THREE.Quaternion(); QI2.setFromAxisAngle(f.ax, dt * .25); f.q.multiply(QI2); MM.compose(v1.set(Math.cos(f.t) * f.r, f.y, Math.sin(f.t) * f.r), f.q, v2.setScalar(f.s)); floaters.setMatrixAt(i, MM); }
    floaters.instanceMatrix.needsUpdate = true;
  }
  arena.children.forEach(c => { if (c.userData.spin) c.rotation.z += c.userData.spin * dtW; });
  if (G.bossHold > 0) G.bossHold -= real;
  G.fogK = lerp(G.fogK || 0, G.whiteout && G.mode !== 'menu' ? 1 : 0, clamp(real * 2.2, 0, 1));
  { const fd = .016 + G.fogK * .062 + (G.arenaA === MAIN + 7 ? .012 : 0); scene.fog.density = fd; floorU.uFogD.value = fd; if (G.arenaA !== undefined) { scene.fog.color.setHex(ACTS[G.arenaA].fog).lerp(WOUT, G.fogK * .85); floorU.uFog.value.copy(scene.fog.color); } }
  post.uFrost.value = lerp(post.uFrost.value, P.chill > 0 && (G.mode === 'play' || G.mode === 'clear') ? 1 : 0, clamp(real * (P.chill > 0 ? 7 : 2.5), 0, 1));
  const hk = (holding || (snap && snap.phase < 2) || G.bossHold > 0) ? 1 : 0;
  post.uHold.value = lerp(post.uHold.value, hk, clamp(real * (hk ? 16 : 7), 0, 1));
  if (G.echoBreak) { G.echoBreak.t -= real; crackTarget = Math.max(crackTarget, G.echoBreak.k * .85); if (G.echoBreak.t <= 0) { const eb = G.echoBreak; G.echoBreak = null; crackTarget = 0; if (G.mode === 'play' || G.mode === 'clear') echoBreak(eb); } }
  fineT = Math.max(0, fineT - real * .7); post.uFine.value = fineT > 0 ? Math.min(1, fineT * 3) : 0;
  crackV = lerp(crackV, crackTarget, clamp(real * (crackTarget > crackV ? 18 : 1.9), 0, 1));
  shatterV = Math.max(0, shatterV - real * (shatterV > .6 ? 1.3 : .95));
  post.uCrack.value = crackV < .004 ? 0 : crackV; post.uShatter.value = shatterV ** 1.4;
  post.uCenter.value.lerp(snapCenter, clamp(real * 18, 0, 1));
  rippleT += real * 1.3; post.uRipple.value = rippleT; rippleAmt *= Math.exp(-real * 3); post.uRippleAmt.value = rippleAmt;
  hurtFlash = Math.max(0, hurtFlash - real * 2.6);
  const low = G.mode === 'play' ? clamp(1 - P.hp / P.S.maxHp / .3, 0, 1) * (.3 + Math.sin(G.t * 6) * .1) : 0;
  post.uHurt.value = Math.max(hurtFlash, low);
  { const hd = hk ? 1 : -1; post.uHoldR.value = clamp(post.uHoldR.value + hd * real * (hk ? 4.2 : 5), 0, 2.2); }
  G.cut = Math.max(0, (G.cut || 0) - real * 11); post.uCutAmt.value = G.cut;
  post.uLines.value = lerp(post.uLines.value, P.dashT > 0 ? 1 : holding ? .1 : 0, clamp(real * 20, 0, 1));
  view.bloom.strength = afterSnap > 0 ? .2 : .34;
  post.uDash.value = lerp(post.uDash.value, P.dashT > 0 ? 1 : 0, clamp(real * 22, 0, 1));
  invertT -= real; post.uInvert.value = invertT > 0 ? 1 : 0;
  post.uTime.value = G.t; post.uFade.value = G.fade;
}
const QI2 = new THREE.Quaternion(), WOUT = new THREE.Color(.62, .7, .8);

/* ---------- DUO BOSS RUSH ---------- */
// Two players, linked directly (PeerJS). The host runs the bosses; every attack is sent as a small event so both
// screens draw the same thing and each player checks hits against themselves. One Hold bar is shared: the host owns it.
const DUO_TEST = location.search.includes('duotest'), RIFT = MAIN + 5;
const net = { conn: null, open: false, peer: null, role: null, partner: '', send(o) { if (this.open && this.conn) { try { this.conn.send(o); } catch { /* dropped */ } } } };
const remote = { pos: new THREE.Vector3(0, 0, 14), tgt: new THREE.Vector3(0, 0, 14), yaw: 0, sw: 0, hp: 100, maxHp: 100, down: false, mesh: null, blade: null };
const myName = () => (PL ? PL.name : 'Player');
function netClose() { clearTimeout(net.wait); if (net.mq) { net.mq.forEach(cl => { try { cl.close(); } catch { /* gone */ } }); net.mq = null; } net.mqUp = false; for (const k of ['relayH', 'relayG']) { if (net[k] && net[k] !== net.conn) try { net[k].close(); } catch { /* gone */ } net[k] = null; } net.tries = 0; net.run = (net.run || 0) + 1; if (net.role === 'host' && G.duoCode && !DUO_TEST) SIGP('close', { code: G.duoCode }).catch(() => {}); try { if (net.conn) net.conn.close(); } catch { /* gone */ } Object.assign(net, { conn: null, open: false, peer: null, role: null, partner: '' }); }
function netWire(c, isOpen = false) {
  net.conn = c;
  const opened = () => { if (net.conn !== c) return; net.open = true; clearTimeout(net.wait); net.send({ t: 'hello', name: myName() }); renderDuo(); };
  c.on('open', opened); if (isOpen) opened();
  c.on('data', m => { try { duoMsg(m); } catch (err) { console.error(err); } });
  const gone = () => {
    if (net.conn !== c) return;
    // a join that never finished: the host keeps the room open, the guest gets told and can retry
    if (!net.open) { net.conn = null; if (net.role === 'host') duoStatus('A join attempt failed. Ask your partner to press JOIN again.'); else duoRetry(); return; }
    duoLost();
  };
  c.on('close', gone); c.on('error', gone);
}
// free STUN servers to find a direct route, plus public TURN relays for networks that block direct connections
const ICE_SRV = { iceServers: [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
] };
// test transport: two tabs of the same page talk over a BroadcastChannel instead of the internet
function bcConn(code, me) {
  const bc = new BroadcastChannel('as-duo-' + code), h = {}, other = me === 'h' ? 'g' : 'h';
  bc.onmessage = ev => { const m = ev.data; if (m.to !== me) return; if (m.open) { if (h.open) h.open(); if (m.ask) bc.postMessage({ to: other, open: 1 }); return; } if (h.data) h.data(m.d); };
  return { on(k, f) { h[k] = f; }, send(d) { bc.postMessage({ to: other, d }); }, close() { bc.close(); }, knock() { bc.postMessage({ to: other, open: 1, ask: 1 }); } };
}
const CODE_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// Our own matchmaking: the players swap connection details through /api/duo (no outside server), then talk directly over WebRTC.
const SIGP = async (op, body) => { const r = await fetch('/api/duo', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, ...body }) }); const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'Server error ' + r.status); e.status = r.status; throw e; } return j; };
const SIGGET = async code => { const r = await fetch('/api/duo?code=' + code + '&t=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Server error ' + r.status); return j.room; };
const iceDone = pc => new Promise(ok => { if (pc.iceGatheringState === 'complete') return ok(); const t = setTimeout(ok, 3500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); });
// a WebRTC data channel dressed up with the same on/send/close shape the game already uses
function rtcConn(pc, dc) {
  const h = {}; let shut = false;
  const fire = (k, v) => { if (h[k]) h[k](v); };
  dc.onopen = () => fire('open'); dc.onmessage = ev => { try { fire('data', JSON.parse(ev.data)); } catch { /* bad packet */ } };
  dc.onclose = () => { if (!shut) fire('close'); };
  pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState) && !shut) fire('error'); };
  return { pc, on(k, f) { h[k] = f; }, send(o) { if (dc.readyState === 'open') dc.send(JSON.stringify(o)); }, close() { shut = true; try { dc.close(); } catch { /* gone */ } try { pc.close(); } catch { /* gone */ } } };
}
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
const newCode = () => Array.from({ length: 5 }, () => CODE_CH[Math.floor(rnd(CODE_CH.length))]).join('');
function duoRetry() {
  if (net.role !== 'guest' || net.open) return;
  net.tries = (net.tries || 0) + 1;
  if (net.tries <= 2) { duoStatus(`Connecting… (try ${net.tries + 1})`); try { if (net.conn) net.conn.close(); } catch { /* gone */ } net.conn = null; setTimeout(() => duoDial(), 600); }
  else duoStatus(RELAY ? 'Could not reach your partner. Check the code and that they are still on the HOST screen.' : 'Could not reach your partner. Check the code. If the connection check below shows every relay ✗, your network blocks online play.');
}
// guest: make an offer, post it, wait for the host's answer
async function duoDial() {
  if (net.role !== 'guest' || net.open) return;
  const run = net.run = (net.run || 0) + 1, code = G.duoCode, id = Math.random().toString(36).slice(2, 10);
  try {
    const room = await SIGGET(code); if (net.run !== run) return;
    if (!room) { duoStatus('No game with that code. Check it, and that your partner is still on the HOST screen.'); return; }
    const pc = new RTCPeerConnection(ICE_SRV), dc = pc.createDataChannel('duo', { ordered: true }), c = rtcConn(pc, dc); netWire(c);
    await pc.setLocalDescription(await pc.createOffer()); await iceDone(pc); if (net.run !== run) return;
    await SIGP('offer', { code, id, sdp: JSON.stringify(pc.localDescription) }); duoStatus('Waiting for the host…');
    clearTimeout(net.wait); net.wait = setTimeout(() => { if (!net.open && net.role === 'guest' && net.run === run) duoRetry(); }, 25000);
    for (let i = 0; i < 40 && net.run === run && !net.open; i++) {
      await sleep(1200); const r2 = await SIGGET(code).catch(() => null);
      if (r2 && r2.id === id && r2.answer) { await pc.setRemoteDescription(JSON.parse(r2.answer)); duoStatus('Connecting…'); return; }
    }
  } catch (err) { if (net.run === run) duoStatus(/sign in/i.test(err.message) ? 'Sign in to play online.' : 'Could not reach the online server. Try again.'); }
}
// host: open a room, wait for an offer, answer it; a newer offer (the guest retrying) replaces the old attempt
async function duoListen() {
  const run = net.run = (net.run || 0) + 1; let seen = '';
  while (net.role === 'host' && net.run === run) {
    if (!net.open) {
      const room = await SIGGET(G.duoCode).catch(() => undefined);
      if (room === null) { try { await SIGP('host', { code: G.duoCode }); } catch { /* try again */ } }
      else if (room && room.offer && room.id !== seen) {
        seen = room.id; duoStatus(`${room.guest || 'Your partner'} is connecting…`);
        try {
          if (net.conn) try { net.conn.close(); } catch { /* gone */ }
          const pc = new RTCPeerConnection(ICE_SRV); let c = null;
          pc.ondatachannel = ev => { c = rtcConn(pc, ev.channel); netWire(c); };
          net.conn = { close() { try { pc.close(); } catch { /* gone */ } } };
          await pc.setRemoteDescription(JSON.parse(room.offer)); await pc.setLocalDescription(await pc.createAnswer()); await iceDone(pc);
          await SIGP('answer', { code: G.duoCode, id: room.id, sdp: JSON.stringify(pc.localDescription) });
        } catch { duoStatus('A join attempt failed. Ask your partner to press JOIN again.'); }
      }
    }
    await sleep(net.open ? 4000 : 1500);
  }
}
// ---- relay: when school or home networks block direct connections, both players connect out to a small WebSocket
// relay server instead (duo-relay/ in the repo, set as DUO_RELAY on Vercel). The game tries the relay first and
// falls back to a direct connection if the relay is missing or unreachable.
const RELAY = (() => { let u = String(window.AS_RELAY || '').trim(); if (!u) return ''; if (!/^wss?:\/\//.test(u)) u = 'wss://' + u.replace(/^https?:\/\//, ''); return u.replace(/\/+$/, ''); })();
function relayConn(code, role) {
  const h = {}; let shut = false, opened = false; const fire = (k, v) => { if (h[k]) h[k](v); };
  let ws; try { ws = new WebSocket(`${RELAY}/?room=${code}&role=${role}&name=${encodeURIComponent(myName())}`); } catch { setTimeout(() => fire('error', 'down'), 0); return { relay: true, on(k, f) { h[k] = f; }, send() {}, close() {} }; }
  const c = { relay: true, err: '', on(k, f) { h[k] = f; }, send(o) { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }, close() { shut = true; try { ws.close(); } catch { /* gone */ } } };
  ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m && m.sys) { if (m.sys === 'open') { opened = true; if (m.other) net.partner = m.other; fire('open'); } else if (m.sys === 'gone') fire('close'); else if (m.sys === 'hosting') fire('hosting'); else if (m.sys === 'error') { c.err = m.msg; fire('error', m.msg); } return; }
    fire('data', m); };
  ws.onclose = () => { if (!shut) fire(opened ? 'close' : 'error', c.err || 'down'); };
  ws.onerror = () => { /* onclose follows */ };
  return c;
}
function hostRelay(tries = 0) {
  if (!RELAY || net.role !== 'host' || net.open) return;
  const c = relayConn(G.duoCode, 'h'), code = G.duoCode; net.relayH = c; let paired = false;
  c.on('hosting', () => { net.relayUp = true; duoStatus('Waiting for your partner to join…'); });
  c.on('open', () => { if (net.open || net.role !== 'host') { c.close(); return; } paired = true; if (net.conn && net.conn !== c) try { net.conn.close(); } catch { /* gone */ } netWire(c, true); });
  const down = () => { if (paired || net.role !== 'host' || G.duoCode !== code || net.relayH !== c) return; net.relayUp = false; if (tries < 4) setTimeout(() => hostRelay(tries + 1), 1500 * (tries + 1)); };
  c.on('error', down); c.on('close', down);
}
function joinRelay() {
  const c = relayConn(G.duoCode, 'g'); net.relayG = c; let done = false;
  const direct = () => { if (done) return; done = true; c.close(); if (net.role === 'guest' && !net.open) mqJoin(); };
  c.on('open', () => { if (done) return; done = true; netWire(c, true); });
  c.on('error', direct); c.on('close', direct);
  clearTimeout(net.wait); net.wait = setTimeout(direct, 8000);
}
// ---- public relays: free public MQTT brokers (no sign-up, no server of our own) pass Duo messages when a network blocks
// direct connections. The host listens on every broker it can reach; the guest tries them one by one, then falls back to direct.
// (test.mosquitto.org was dropped: the owner's network blocks it, while EMQX and HiveMQ get through)
const MQ_BROKERS = window.AS_MQ || ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const MQ_PRE = 'aftershock-duo/v1/';
// a minimal MQTT 3.1.1 client over WebSocket: connect, subscribe, publish (QoS 0), keep-alive
function mqClient(url, onMsg) {
  const te = new TextEncoder(), td = new TextDecoder(), h = {}; let ws, buf = new Uint8Array(0), ping, pid = 1;
  const str = s2 => { const b = te.encode(s2); return [b.length >> 8, b.length & 255, ...b]; };
  const pkt = (type, body) => { const len = []; let n = body.length; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; len.push(d); } while (n > 0); return new Uint8Array([type, ...len, ...body]); };
  const c = { url, ok: false, on(k, f) { h[k] = f; },
    sub(topic) { if (ws && ws.readyState === 1) { pid = (pid % 65000) + 1; ws.send(pkt(0x82, [pid >> 8, pid & 255, ...str(topic), 0])); } },
    pub(topic, msg) { if (TEST && window.__mqDrop && Math.random() < window.__mqDrop) return; if (ws && ws.readyState === 1) { const t = str(topic), m = te.encode(msg); const body = new Uint8Array(t.length + m.length); body.set(t); body.set(m, t.length); ws.send(pkt(0x30, body)); } },
    close() { clearInterval(ping); try { if (ws.readyState === 1) ws.send(new Uint8Array([0xe0, 0])); ws.close(); } catch { /* gone */ } } };
  try { ws = new WebSocket(url, ['mqtt']); } catch { setTimeout(() => h.down && h.down(), 0); return c; }
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => { ws.send(pkt(0x10, [...str('MQTT'), 4, 2, 0, 45, ...str('as' + Math.random().toString(36).slice(2, 12))])); };
  ws.onmessage = ev => {
    const nb = new Uint8Array(ev.data), all = new Uint8Array(buf.length + nb.length); all.set(buf); all.set(nb, buf.length); buf = all;
    for (;;) {
      if (buf.length < 2) break; let mul = 1, len = 0, i = 1, d; do { if (i >= buf.length) return; d = buf[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
      if (buf.length < i + len) break; const hdr = buf[0], type = hdr >> 4, body = buf.slice(i, i + len); buf = buf.slice(i + len);
      if (type === 2) { if (body[1] === 0) { c.ok = true; ping = setInterval(() => { if (ws.readyState === 1) ws.send(new Uint8Array([0xc0, 0])); }, 20000); h.up && h.up(); } else ws.close(); }
      else if (type === 3) { const tl = (body[0] << 8) | body[1], topic = td.decode(body.subarray(2, 2 + tl)); const at = 2 + tl + (hdr & 6 ? 2 : 0); try { onMsg(topic, JSON.parse(td.decode(body.subarray(at)))); } catch { /* not ours */ } }
    }
  };
  ws.onclose = () => { clearInterval(ping); const was = c.ok; c.ok = false; h.down && h.down(was); };
  ws.onerror = () => { /* onclose follows */ };
  return c;
}
// one Duo link over a broker, shaped like the other connections (on/send/close)
// One Duo link over a broker. Public brokers drop or throttle clients that publish lots of small packets, so nothing is
// published straight away: ~15 times a second one packet goes out holding the newest position/boss/hold state (only the
// latest of each counts) plus every other message, which is numbered and resent until the other side acknowledges it,
// so boss spawns, hits and attack effects are never lost.
const MQ_LIVE = new Set(['st', 'bs', 'hold']);
function mqLink(cl, sendTopic, me) {
  const h = {}; let last = performance.now(), shut = false, beat, seq = 0, got = 0, ackDue = false, lastOut = 0;
  const live = new Map(), rel = [], early = new Map();
  const flush = () => {
    if (shut) return; const now = performance.now(), u = [...live.values()]; live.clear();
    const r = []; for (const q of rel) if (!q.at || now - q.at > 300) { q.at = now; r.push([q.n, q.m]); if (r.length >= 60) break; }
    if (!u.length && !r.length && !ackDue && now - lastOut < 2000) return;
    ackDue = false; lastOut = now; cl.pub(sendTopic, JSON.stringify({ k: 'b', id: me, a: got, u, r }));
  };
  const L = { mq: true, dbg: () => ({ seq, got, rel: rel.length, early: early.size }), on(k, f) { h[k] = f; },
    send(o) { if (shut) return; if (MQ_LIVE.has(o.t)) live.set(o.t + (o.i ?? ''), o); else rel.push({ n: ++seq, m: o, at: 0 }); },
    close() { if (shut) return; flush(); shut = true; clearInterval(beat); cl.pub(sendTopic, JSON.stringify({ k: 'bye', id: me })); setTimeout(() => cl.close(), 200); },
    got(msg) {
      last = performance.now();
      if (msg.k === 'bye') { if (!shut) { shut = true; clearInterval(beat); h.close && h.close(); } return; }
      if (msg.k !== 'b') return;
      while (rel.length && rel[0].n <= msg.a) rel.shift(); // they have these
      if (msg.r && msg.r.length) { ackDue = true; for (const [n, m] of msg.r) if (n > got) early.set(n, m); while (early.has(got + 1)) { const m = early.get(got + 1); early.delete(++got); if (h.data) h.data(m); } }
      if (msg.u && h.data) for (const m of msg.u) h.data(m);
    },
    lost() { if (!shut) { shut = true; clearInterval(beat); h.close && h.close(); } } };
  // a tab that froze for a while (loading, alt-tab) should not count that time as silence from the partner
  let tick = performance.now();
  beat = setInterval(() => { const now = performance.now(); if (now - tick > 1000) last += now - tick; tick = now; flush(); if (now - last > 12000) L.lost(); }, 66);
  return L;
}
function mqHost() {
  const code = G.duoCode, inbox = MQ_PRE + code + '/h'; net.mq = [];
  for (const url of MQ_BROKERS) {
    let link = null, gid = '';
    const cl = mqClient(url, (topic, msg) => {
      if (topic !== inbox || !msg || net.role !== 'host' || G.duoCode !== code) return;
      if (msg.k === 'knock') {
        if (net.open && link && msg.id === gid) { cl.pub(MQ_PRE + code + '/g/' + msg.id, JSON.stringify({ k: 'welcome', name: myName() })); return; }
        if (net.open) { cl.pub(MQ_PRE + code + '/g/' + msg.id, JSON.stringify({ k: 'full' })); return; }
        gid = msg.id; net.partner = msg.name || ''; link = mqLink(cl, MQ_PRE + code + '/g/' + gid, 'h');
        cl.pub(MQ_PRE + code + '/g/' + gid, JSON.stringify({ k: 'welcome', name: myName() }));
        if (net.conn && net.conn !== link) try { net.conn.close(); } catch { /* gone */ }
        netWire(link, true); return;
      }
      if (link && msg.id === gid) link.got(msg);
    });
    cl.on('up', () => { cl.sub(inbox); net.mqUp = true; duoStatus('Waiting for your partner to join…'); });
    cl.on('down', () => { if (link) link.lost(); });
    net.mq.push(cl);
  }
}
function mqJoin(i = 0) {
  if (net.role !== 'guest' || net.open) return;
  if (i >= MQ_BROKERS.length) { duoStatus('Trying a direct connection…'); duoDial(); return; }
  const code = G.duoCode, me = Math.random().toString(36).slice(2, 10), inbox = MQ_PRE + code + '/g/' + me; let link = null, knock, done = false;
  const next = () => { if (done) return; done = true; clearInterval(knock); clearTimeout(t); if (!link) cl.close(); if (!net.open && net.role === 'guest') mqJoin(i + 1); };
  const cl = mqClient(MQ_BROKERS[i], (topic, msg) => {
    if (topic !== inbox || !msg) return;
    if (msg.k === 'welcome' && !link) { done = true; clearInterval(knock); clearTimeout(t); net.partner = msg.name || ''; link = mqLink(cl, MQ_PRE + code + '/h', me); if (net.open) { link.close(); return; } netWire(link, true); return; }
    if (msg.k === 'full') { done = true; clearInterval(knock); clearTimeout(t); cl.close(); duoStatus('That game already has two players.'); return; }
    if (link) link.got(msg);
  });
  cl.on('up', () => { cl.sub(inbox); const k = () => cl.pub(MQ_PRE + code + '/h', JSON.stringify({ k: 'knock', id: me, name: myName() })); setTimeout(k, 300); knock = setInterval(k, 1000); });
  cl.on('down', () => { if (link) link.lost(); else next(); });
  const t = setTimeout(next, 6000); net.mq = (net.mq || []).concat(cl);
}
// connection check shown on the Duo screen, so you can see what your network lets through
async function duoNetCheck() {
  const el = $('dnet'); if (!el || DUO_TEST) return; const res = {}; const show = () => { el.innerHTML = 'Connection check: ' + Object.entries(res).map(([k, v]) => `<span class="${v === true ? 'ok' : v === false ? 'no' : ''}">${k} ${v === true ? '&#10003;' : v === false ? '&#10007;' : '…'}</span>`).join(' · '); };
  res.Server = null; res.Direct = null; MQ_BROKERS.forEach((u, i) => { res['Relay ' + (i + 1)] = null; }); if (RELAY) res['Own relay'] = null; show();
  SIGGET('ZZZZZ').then(() => { res.Server = true; show(); }, () => { res.Server = false; show(); });
  try { const pc = new RTCPeerConnection(ICE_SRV); pc.createDataChannel('x'); let got = false; pc.onicecandidate = ev => { if (ev.candidate && /srflx|relay/.test(ev.candidate.candidate)) got = true; }; await pc.setLocalDescription(await pc.createOffer()); setTimeout(() => { res.Direct = got; pc.close(); show(); }, 4000); } catch { res.Direct = false; show(); }
  MQ_BROKERS.forEach((u, i) => { const cl = mqClient(u, () => {}); const t = setTimeout(() => { res['Relay ' + (i + 1)] = false; show(); cl.close(); }, 5000); cl.on('up', () => { clearTimeout(t); res['Relay ' + (i + 1)] = true; show(); cl.close(); }); cl.on('down', ok => { if (res['Relay ' + (i + 1)] === null) { clearTimeout(t); res['Relay ' + (i + 1)] = false; show(); } }); });
  if (RELAY) { try { const w = new WebSocket(RELAY + '/?room=ZZZZZ&role=g'); const t = setTimeout(() => { res['Own relay'] = false; show(); w.close(); }, 5000); w.onmessage = () => { clearTimeout(t); res['Own relay'] = true; show(); w.close(); }; w.onerror = () => { clearTimeout(t); res['Own relay'] = false; show(); }; } catch { res['Own relay'] = false; show(); } }
}
function duoHost() {
  netClose(); net.role = 'host'; G.duoCode = newCode();
  duoStatus('Starting…');
  if (DUO_TEST) { netWire(bcConn(G.duoCode, 'h')); duoStatus('Waiting for your partner to join…'); renderDuo(); return; }
  // listen both ways at once: the relay (works on locked-down networks) and a direct WebRTC connection; whichever links first wins
  (async () => {
    for (let i = 0; i < 4; i++) {
      try { await SIGP('host', { code: G.duoCode }); if (!net.relayUp) duoStatus('Waiting for your partner to join…'); renderDuo(); duoListen(); break; }
      catch (err) { if (err.status === 409) { G.duoCode = newCode(); renderDuo(); continue; } if (!RELAY) duoStatus(err.status === 401 ? 'Sign in to play online.' : 'Could not reach the online server. Try again.'); break; }
    }
    hostRelay();
  })();
  mqHost();
  renderDuo();
}
function duoJoin(code) {
  code = String(code || '').trim().toUpperCase(); if (code.length !== 5) { duoStatus('Type the 5-letter code from your partner.'); return; }
  netClose(); net.role = 'guest'; net.tries = 0; G.duoCode = code; duoStatus('Connecting…'); renderDuo();
  if (DUO_TEST) { const c = bcConn(code, 'g'); netWire(c); c.knock(); return; }
  if (RELAY) joinRelay(); else mqJoin();
}
function duoStatus(t) { G.duoStat = t; const el = $('dstat'); if (el) el.textContent = t; }
function renderDuo() {
  const inRoom = !!net.role; $('duoA').style.display = inRoom ? 'none' : ''; $('duoB').style.display = inRoom ? '' : 'none';
  $('dcodeShow').textContent = net.role === 'host' ? G.duoCode : '';
  $('dcodeLab').style.display = net.role === 'host' ? '' : 'none';
  if (net.open && net.partner) duoStatus(net.role === 'host' ? `${net.partner} joined. Press START when you're both ready.` : `Connected to ${net.partner}. Waiting for them to start…`);
  $('dstart').style.display = net.role === 'host' ? '' : 'none'; $('dstart').disabled = !(net.open && net.partner);
}
function duoLost() {
  if (!net.role) return; const was = G.duo && G.mode !== 'menu';
  netClose();
  if (was) { toMenu(); notice('PARTNER LEFT', 'The connection was lost.'); } else { duoStatus('Connection lost.'); renderDuo(); }
}
function duoMsg(m) {
  const D = G.duo;
  switch (m.t) {
    case 'hello': net.partner = String(m.name || 'Partner').slice(0, 16); renderDuo(); break;
    case 'start': duoBegin(); break;
    case 'st': { const now = performance.now() / 1000, dt = now - (remote.rt || 0); if (remote.rt && dt > .02 && dt < 1) { remote.v = remote.v || new THREE.Vector3(); remote.v.set((m.x - remote.tgt.x) / dt, 0, (m.z - remote.tgt.z) / dt); if (remote.v.length() > 30) remote.v.setLength(30); } remote.rt = now; }
      remote.tgt.set(m.x, m.y, m.z); remote.yaw = m.yw; remote.sw = m.sw; remote.hp = m.hp; remote.maxHp = m.mh; remote.down = !!m.dn; break;
    case 'bs': if (D && G.boss && G.boss.puppet && m.i === D.bossI) { const b = G.boss; b.tp.set(m.x, 0, m.z); b.tup = m.up; if (m.hp < b.hp || G.t - (b.lastHit || 0) > .6) b.hp = m.hp; b.maxHp = m.mh; } break;
    case 'ev': if (D && PRIM[m.k]) PRIM[m.k](m.d); break;
    case 'dmg': if (D && G.boss && !G.boss.dead && m.i === D.bossI) damage(G.boss, m.a, { strike: m.s, remote: true }); break;
    case 'gain': if (D) P.meter = Math.min(P.S.maxMeter, P.meter + m.x); break;
    case 'want': if (D) D.guestWant = !!m.w; break;
    case 'hold': if (D) duoSyncHold(m); break;
    case 'orbx': orbs.forEach(o => { if (o.a && o.nid === m.id && !o.friend) o.a = false; }); break;
    case 'bossdead': if (D && G.boss && G.boss.puppet && !G.boss.dead) { const b = G.boss; b.dead = true; bossDeath(b, center(b, new THREE.Vector3())); } break;
    case 'ready': if (D) { D.partnerReady = true; duoTryNext(); } break;
    case 'boss': if (D) { D.ready = false; duoSpawn(m.i); } break;
    case 'pause': pause(true); break;
    case 'resume': resume(true); break;
    case 'end': duoEnd(!!m.win); break;
    default:
  }
}
function duoBegin() {
  if (net.role === 'host') net.send({ t: 'start' });
  audio.init(); audio.startMusic();
  G.duo = { role: net.role, bossI: -1, ready: false, partnerReady: false, guestWant: false, lastWant: false, st: 0, nid: 1, holdSent: null };
  Object.assign(G, { event: false, endless: 0, act: RIFT, room: 0, score: 0, kills: 0, time: 0, taken: {}, list: [], earned: 0, devRun: false, runMaxed: false, speedrun: null, bossReward: false, freePicks: 0, golds: 0, whiteout: 0, duoEnded: false });
  G.diff = 'normal'; G.oneHp = false; style = 0; combo = 0;
  clearWorld(); resetPlayer(); P.down = false; remote.down = false; remote.tgt.set(4, 0, 16); remote.pos.copy(remote.tgt);
  buildArena(RIFT); audio.setKey(RIFT, 0); P.pos.set(-4, 0, 16); duoAvatar(true);
  showOnly(null); $('hud').classList.add('on'); $('pbar').style.display = ''; $('pname').textContent = net.partner || 'PARTNER';
  G.pulses = []; G.pulse = 0; G.mode = 'play'; lock(); roomLabel();
  G.freePicks = 3; G.freeTotal = 3; showUpgrades();
}
function duoReady() {
  const D = G.duo; D.ready = true; showOnly(null); G.mode = 'play'; lock();
  if (!D.partnerReady && D.bossI < DUO_BOSSES.length - 1) hint(`Waiting for ${net.partner || 'your partner'} to pick…`);
  if (D.role === 'guest') net.send({ t: 'ready' }); else duoTryNext();
}
function duoTryNext() {
  const D = G.duo; if (!D || D.role !== 'host' || !D.ready || !D.partnerReady) return;
  D.ready = D.partnerReady = false; const i = D.bossI + 1;
  if (i >= DUO_BOSSES.length) { net.send({ t: 'end', win: true }); duoEnd(true); return; }
  net.send({ t: 'boss', i }); duoSpawn(i);
}
function duoEnd(win) {
  if (!G.duo || G.duoEnded) return; G.duoEnded = true;
  if (net.role === 'host') net.send({ t: 'end', win });
  unlock(); clearWorld(); audio.stopMusic(); $('hud').classList.remove('on'); duoAvatar(false);
  const m = Math.floor(G.time / 60), s2 = String(Math.floor(G.time % 60)).padStart(2, '0');
  const st = `<div><b>${Math.max(0, G.duo.bossI + (win ? 1 : 0))} / ${DUO_BOSSES.length}</b><span>BOSSES BEATEN</span></div><div><b>${m}:${s2}</b><span>TIME</span></div><div><b>${G.bestChain}</b><span>BIGGEST AFTERSHOCK</span></div>`;
  if (win) { G.mode = 'win'; $('wt').textContent = 'RIFT SEALED'; $('wsub').textContent = `You and ${net.partner || 'your partner'} beat every boss.`; $('wstats').innerHTML = st; $('wsr').innerHTML = ''; $('endless').style.display = 'none'; $('again2').textContent = 'BACK TO LOBBY'; showOnly('win'); audio.clear(); audio.chime(); }
  else { G.mode = 'over'; $('ostats').innerHTML = st; $('again').textContent = 'BACK TO LOBBY'; showOnly('over'); }
}
function duoToLobby() { G.duo = null; $('pbar').style.display = 'none'; $('again').textContent = 'TRY AGAIN'; G.mode = 'menu'; buildArena(0); showOnly('duo'); renderDuo(); }
// --- per-frame sync ---
function duoTick(real) {
  const D = G.duo; if (!D || !net.open) return;
  if (remote.mesh) {
    { const age = Math.min(.2, performance.now() / 1000 - (remote.rt || 0)); v1.copy(remote.tgt); if (remote.v) v1.addScaledVector(remote.v, age); if (remote.pos.distanceTo(v1) > 8) remote.pos.copy(v1); else remote.pos.lerp(v1, clamp(real * 14, 0, 1)); } remote.mesh.position.copy(remote.pos); remote.mesh.rotation.y = remote.yaw;
    remote.mesh.rotation.z = lerp(remote.mesh.rotation.z, remote.down ? 1.4 : 0, clamp(real * 6, 0, 1));
    remote.blade.rotation.x = -.4 - remote.sw * 2.2; remote.tag.material.opacity = remote.down ? .5 : 1;
  }
  D.st += real; if (D.st < 1 / 15) return; D.st = 0;
  net.send({ t: 'st', x: +P.pos.x.toFixed(2), y: +P.pos.y.toFixed(2), z: +P.pos.z.toFixed(2), yw: +P.yaw.toFixed(3), sw: +P.swing.toFixed(2), hp: Math.round(P.hp), mh: P.S.maxHp, dn: P.down ? 1 : 0 });
  if (D.role === 'host') {
    const b = G.boss; if (b && !b.dead) net.send({ t: 'bs', i: D.bossI, x: +b.p.x.toFixed(2), z: +b.p.z.toFixed(2), up: +b.up.toFixed(2), hp: Math.round(b.hp), mh: Math.round(b.maxHp) });
    net.send({ t: 'hold', h: holding ? 1 : 0, m: +P.meter.toFixed(1), mx: P.S.maxMeter, u: P.uses, c: +P.qCd.toFixed(2), hu: P.S.holdUses });
    if (G.mode === 'play' && P.down && remote.down) duoEnd(false);
  }
}
// the guest mirrors the host's shared Hold bar
function duoSyncHold(m) {
  P.meter = m.m / (m.mx || 100) * P.S.maxMeter; P.uses = m.u; P.qCd = m.c;
  if (m.h && !holding && !snap && G.mode === 'play' && !P.down) startHold();
  if (!m.h && holding) releaseHold();
}
function duoGuestHold(want) { const D = G.duo; if (want !== D.lastWant) { D.lastWant = want; net.send({ t: 'want', w: want }); } }
// --- partner avatar ---
function duoAvatar(on) {
  if (remote.mesh) { scene.remove(remote.mesh); remote.mesh = null; }
  if (!on) return;
  const g = new THREE.Group(), core = new THREE.MeshBasicMaterial({ color: new THREE.Color(.9, 1.8, 2.4) });
  g.add(mesh(GEO.octa, glassMat, [.42, 1, .42], [0, 1.05, 0]), mesh(GEO.ico, core, [.26, .26, .26], [0, 1.95, 0]), mesh(GEO.octa, core, [.12, .2, .06], [0, 1.25, .36]));
  const arm = new THREE.Group(); arm.position.set(.45, 1.35, 0); const bl = new THREE.Mesh(new THREE.BoxGeometry(.04, 1.2, .04), core); bl.position.y = .6; arm.add(bl); g.add(arm);
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const x = cv.getContext('2d'); x.font = '600 34px "Avenir Next",Inter,Arial'; x.textAlign = 'center'; x.fillStyle = '#bfeaff'; x.fillText((net.partner || 'PARTNER').toUpperCase(), 128, 44);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false })); tag.scale.set(2, .5, 1); tag.position.y = 2.7; g.add(tag);
  remote.mesh = g; remote.blade = arm; remote.tag = tag; scene.add(g);
}
// --- the bosses ---
const DUO_BOSSES = [
  { name: 'ECLIPSE WARDEN', c: 0xff8a3c, orb: 'blade', hp: 20000, r: 3.4, model: 0, moves: ['crescent', 'lockdown', 'corona', 'eclipse', 'chase', 'crescent'] },
  { name: 'THE CONDUCTOR', c: 0xffe27a, orb: 'petal', hp: 25000, r: 3.2, model: 1, moves: ['metronome', 'crescendo', 'chord', 'chase', 'metronome', 'crescent'] },
  { name: 'VOIDMAW', c: 0xff4a8a, orb: 'shard', hp: 30000, r: 3.8, model: 2, moves: ['teeth', 'bite', 'gnash', 'collapse', 'teeth', 'chord'] },
  { name: 'STARFORGE', c: 0xa07aff, orb: 'hail', hp: 33000, r: 3.6, model: 4, moves: ['swords', 'meteor', 'prism', 'anvil', 'well', 'swords', 'meteor'] },
  { name: 'THE LAST LIGHT', c: 0xfff2d0, orb: 'bead', hp: 40000, r: 3.6, model: 3, moves: ['crescent', 'prism', 'supernova', 'swords', 'lockdown', 'meteor', 'bite', 'collapse', 'well', 'chord', 'supernova'] },
];
const DUO_NAMES = { crescent: 'CRESCENT', corona: 'CORONA', lockdown: 'LOCKDOWN', eclipse: 'ECLIPSE', metronome: 'METRONOME', crescendo: 'CRESCENDO', chord: 'CHORD', chase: 'HUNT', teeth: 'TEETH', bite: 'BITE', collapse: 'COLLAPSE', gnash: 'GNASH', supernova: 'SUPERNOVA', swords: 'SWORDFALL', meteor: 'STARFALL', prism: 'PRISM', well: 'GRAVITY WELL', anvil: 'THE ANVIL' };
function duoModel(k, parts, core) {
  const B = parts.body; parts.orbit = new THREE.Group(); parts.spin.add(parts.orbit); parts.rings = [];
  if (k === 0) {
    const ring = mesh(new THREE.TorusGeometry(3, .38, 6, 36), glassMat); B.add(ring, mesh(GEO.ico, core, [1.2, 1.2, 1.2]));
    for (let i = 0; i < 12; i++) { const t = i / 12 * 6.283, m = mesh(GEO.octa, glassMat, [.18, 1, .32], [Math.cos(t) * 4.8, Math.sin(t) * 4.8, 0]); m.rotation.z = t; parts.orbit.add(m); }
  } else if (k === 1) {
    B.add(mesh(GEO.octa, glassMat, [.9, 6, .9]), mesh(GEO.octa, core, [.3, 1.6, .3]));
    for (let i = 0; i < 5; i++) { const t = i / 5 * 6.283; parts.orbit.add(mesh(GEO.box, glassMat, [.3, 2.4, .3], [Math.cos(t) * 3.3, Math.sin(i * 1.3) * .8, Math.sin(t) * 3.3])); }
    const h = mesh(GEO.torus, core, [2.4, 2.4, 2.4], [0, 3.6, 0]); h.rotation.x = Math.PI / 2; B.add(h);
  } else if (k === 2) {
    B.add(mesh(GEO.ico, glassMat, [2.2, 2.2, 2.2]), mesh(GEO.dodeca, core, [1.2, 1.2, 1.2]));
    for (let i = 0; i < 14; i++) { const t = i / 14 * 6.283, m = mesh(GEO.spike, glassMat, [.6, 2, .6], [Math.cos(t) * 4.4, 0, Math.sin(t) * 4.4]); m.quaternion.setFromUnitVectors(UPV, new THREE.Vector3(-Math.cos(t), 0, -Math.sin(t))); parts.orbit.add(m); }
    const r = mesh(GEO.torus, core, [4.6, 4.6, 4.6]); r.rotation.x = Math.PI / 2; parts.spin.add(r); parts.rings.push(r);
  } else if (k === 4) {
    B.add(mesh(GEO.octa, glassMat, [1.7, 2.8, 1.7]), mesh(GEO.ico, core, [1.15, 1.15, 1.15]));
    const crown = mesh(GEO.torus, core, [1.7, 1.7, 1.7], [0, 2.4, 0]); crown.rotation.x = Math.PI / 2; B.add(crown);
    for (let i = 0; i < 8; i++) { const t = i / 8 * 6.283; B.add(mesh(GEO.spike, glassMat, [.32, i % 2 ? 1.2 : 1.9, .32], [Math.cos(t) * 1.9, 2.9 + (i % 2 ? 0 : .3), Math.sin(t) * 1.9])); }
    for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283, s = duoSword(.34, core); s.position.set(Math.cos(t) * 5, -2.2, Math.sin(t) * 5); parts.orbit.add(s); }
    const r = mesh(GEO.torus, core, [3.4, 3.4, 3.4]); r.rotation.x = 1.2; parts.spin.add(r); parts.rings.push(r);
  } else {
    for (const [sx, sy, sz] of [[.8, 4, .8], [4, .8, .8], [.8, .8, 4]]) B.add(mesh(GEO.octa, glassMat, [sx, sy, sz]));
    B.add(mesh(GEO.ico, core, [1.1, 1.1, 1.1]));
    for (let i = 0; i < 2; i++) { const r = mesh(GEO.torus, core, [4 + i * 1.3, 4 + i * 1.3, 4 + i * 1.3]); parts.spin.add(r); parts.rings.push(r); }
  }
}
function duoSpawn(i) {
  const D = DUO_BOSSES[i], guest = G.duo.role === 'guest'; G.duo.bossI = i;
  if (P.down) { P.down = false; P.hp = P.S.maxHp * .5; P.inv = 1.5; banner('BACK ON YOUR FEET', 'REVIVED'); }
  fxC.setHex(D.c).multiplyScalar(1.9); orbC.copy(fxC); orbM.geometry = ORBG[D.orb]; G.orbT = 0;
  const o = new THREE.Group(), core = new THREE.MeshBasicMaterial({ color: fxC.clone() }), parts = { beams: [] };
  parts.spin = new THREE.Group(); parts.spin.position.y = 5.5; o.add(parts.spin); parts.body = new THREE.Group(); parts.spin.add(parts.body);
  duoModel(D.model, parts, core);
  const p = new THREE.Vector3(0, 0, -12); o.position.copy(p); scene.add(o);
  const bodies = [], glassSet = new Set(); o.traverse(m => { if (m.isMesh && m.material === glassMat) { bodies.push(m); glassSet.add(m.uuid); } });
  const e = { duo: D, puppet: guest, bodies, glassSet, type: 'boss', boss: 0, name: D.name, hp: D.hp, maxHp: D.hp, r: D.r, cy: 5.5, speed: 3.4, dmg: 20, score: 8000, p, o, parts, core, coreC: fxC.clone(), spawn: 1.6, st: 'idle', t: 2.2, mi: 0, v: new THREE.Vector3(), yaw: 0, flash: 0, dead: false, stun: 0, kb: new THREE.Vector3(), up: 0, phase: 0, tp: p.clone(), tup: 0 };
  enemies.push(e); G.boss = e; G.bossT0 = G.time; G.bossHit = false;
  $('boss').classList.add('on'); $('bossn').textContent = D.name; fx.ring(p, 1, 22, 1.4, fxC); audio.warn(); audio.setKey(RIFT + i, 1);
  banner(D.name, `BOSS ${i + 1} / ${DUO_BOSSES.length}`); roomLabel();
  if (i === 0) hint('Shared Hold: when either of you holds time, it stops for both of you. The bar belongs to the team.');
}
function duoAnim(e, dt) {
  const p = e.parts; p.orbit.rotation.y += dt * (e.duo.model === 2 ? -.7 : .9); p.rings.forEach((r, i) => { r.rotation.x += dt * (.5 + i * .3); r.rotation.y += dt * (.7 - i * .2); });
  p.body.rotation.y += dt * .6; if (e.duo.model === 0) p.body.rotation.z += dt * .5;
  p.spin.position.y = 5.5 + e.up + Math.sin(e.phase * 1.7) * .4; e.o.position.set(e.p.x, 0, e.p.z);
}
function duoPuppet(e, dt) { e.p.lerp(e.tp, clamp(dt * 8, 0, 1)); e.up = lerp(e.up, e.tup, clamp(dt * 8, 0, 1)); duoAnim(e, dt); }
const duoTargets = () => { const t = []; if (!P.down) t.push(P.pos.clone()); if (net.open && !remote.down) t.push(remote.pos.clone()); return t.length ? t : [P.pos.clone()]; };
function duoAI(e, dt) {
  const hpK = e.hp / e.maxHp; dt *= hpK < .5 ? 1.3 : 1.05; e.t -= dt; duoAnim(e, dt);
  const tg = duoTargets()[0]; e.yaw = Math.atan2(tg.x - e.p.x, tg.z - e.p.z);
  if (e.st === 'idle') {
    steer(e, Math.sin(e.phase * .4) * 10, Math.cos(e.phase * .31) * 10, e.speed, dt); e.p.x += e.v.x * dt; e.p.z += e.v.z * dt;
    if (e.t <= 0) { const m = e.duo.moves[e.mi++ % e.duo.moves.length]; emit('name', DUO_NAMES[m]); e.st = 'busy'; e.t = MOVES[m](e, hpK); }
  } else if (e.t <= 0) { e.st = 'idle'; e.t = hpK < .5 ? .4 : .8; }
}
// --- attack primitives: run here, and on the partner's screen too ---
function emit(k, d) { PRIM[k](d); if (G.duo && G.duo.role === 'host') net.send({ t: 'ev', k, d }); }
const r2 = x => Math.round(x * 100) / 100;
function ob(p, v, dmg, hard = 0) { return [r2(p.x), r2(p.y), r2(p.z), r2(v.x), r2(v.y), r2(v.z), dmg, hard, G.duo ? G.duo.nid++ : 0]; }
const PRIM = {
  name: d => attackName(d),
  orbs: d => { d.forEach(([px, py, pz, vx, vy, vz, dmg, hard, id]) => { const o = orb(v1.set(px, py, pz), v2.set(vx, vy, vz), dmg, !!hard); o.nid = id; o.l = 5; }); audio.orb(); },
  wave: d => shockwave(v1.set(d[0], 0, d[1]), d[2], d[3], d[4], !!d[5]),
  zone: d => duoZone(d),
  beam: d => duoBeams(d),
  well: d => duoWell(d),
};
// --- Duo attack visuals: every zone has a 3D strike (pillars of light, swords, meteors, jaws, spikes, walls, blades) ---
const DZ = {
  spike: new THREE.ConeGeometry(.45, 1, 5).translate(0, .5, 0), pillar: new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, .5, 0),
  tooth: new THREE.ConeGeometry(.55, 2.4, 4).translate(0, 1.2, 0), slab: new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), beam: new THREE.BoxGeometry(1, 1, 1).translate(.5, 0, 0),
  sphere: new THREE.SphereGeometry(1, 24, 16), wall: new THREE.PlaneGeometry(1, 1).rotateY(Math.PI / 2).translate(0, .5, 0),
};
const WHITE2 = new THREE.Color(2.2, 2.2, 2.2);
function duoSword(s, glow) {
  const g = new THREE.Group();
  g.add(mesh(GEO.octa, glassMat, [.55 * s, 5 * s, .16 * s], [0, 5 * s, 0]), mesh(GEO.octa, glow, [.18 * s, 4.4 * s, .2 * s], [0, 5 * s, 0]),
    mesh(GEO.box, glassMat, [2.6 * s, .3 * s, .45 * s], [0, 10 * s, 0]), mesh(GEO.box, glassMat, [.28 * s, 2 * s, .28 * s], [0, 11.2 * s, 0]), mesh(GEO.ico, glow, [.42 * s, .42 * s, .42 * s], [0, 12.4 * s, 0]));
  return g;
}
const IM_M = new THREE.Matrix4(), IM_Q = new THREE.Quaternion(), IM_S = new THREE.Vector3(), IM_P = new THREE.Vector3(), IM_A = new THREE.Vector3(), IM_E = new THREE.Euler();
const DECO = {
  pillar(d, cx, cz, put, gm) {
    const thin = put(new THREE.Mesh(DZ.pillar, gm(0))), beam = put(new THREE.Mesh(DZ.pillar, gm(0))), core = put(new THREE.Mesh(DZ.pillar, gm(0, WHITE2)));
    thin.position.set(cx, 0, cz); thin.scale.set(.1, 45, .1); beam.position.set(cx, 0, cz); core.position.set(cx, 0, cz); beam.visible = core.visible = false;
    return { up(T) {
      if (T < d.t) { thin.material.opacity = .15 + .55 * T / d.t; thin.scale.x = thin.scale.z = .06 + .12 * T / d.t; return; }
      const k = (T - d.t) / .45; thin.visible = false; beam.visible = core.visible = true;
      beam.material.opacity = Math.max(0, .3 * (1 - k)); beam.scale.set(d.r * (1 + k * .5), 45, d.r * (1 + k * .5));
      core.material.opacity = Math.max(0, .55 - k); core.scale.set(d.r * .4 * (1 - k), 45, d.r * .4 * (1 - k));
    }, fire() { const q = v1.set(cx, .4, cz); fx.spark(q, 24, fxC, 15, .14, 8, .7); fx.ring(q, d.r * .4, d.r * 2.2, .5, fxC); } };
  },
  sword(d, cx, cz, put, gm) {
    const s = d.r / 2.6, g = put(duoSword(s, gm(.9))), h0 = 15 + d.r; g.position.set(cx, h0, cz); g.rotation.y = rnd(6.283);
    return { life: 1, up(T, dt) {
      if (T < d.t - .12) { g.position.y = h0 - 4 * T / d.t + Math.sin(T * 7) * .25; g.rotation.y += dt * 2.2; }
      else if (T < d.t) g.position.y = lerp(h0 - 4, -.8 * s, (T - d.t + .12) / .12);
      else { const k = (T - d.t) / 1; g.position.y = -.8 * s - k * 3 * s; g.scale.setScalar(Math.max(.01, 1 - k * k)); }
    }, fire() { const q = v1.set(cx, .5, cz); fx.spark(q, 30, fxC, 16, .13, 10, .6); fx.spark(q, 14, ICE, 10, .1, 14, .5); fx.ring(q, .5, d.r * 2.4, .5, fxC); fx.flash(q, fxC, 40, .2); } };
  },
  meteor(d, cx, cz, put, gm) {
    const s = d.r * .5, g = new THREE.Group(), halo = new THREE.Mesh(DZ.sphere, gm(.14)); halo.scale.setScalar(s * 1.6);
    g.add(mesh(GEO.dodeca, glassMat, [s, s, s]), mesh(GEO.ico, gm(.9), [s * .72, s * .72, s * .72]), halo); put(g); g.visible = false;
    const a = rnd(6.283), from = new THREE.Vector3(cx + Math.cos(a) * 16, 38, cz + Math.sin(a) * 16), to = new THREE.Vector3(cx, s * .3, cz);
    return { life: .5, up(T, dt) {
      if (T >= d.t) { g.visible = false; return; }
      const k = T / d.t; g.visible = k > .2; g.position.lerpVectors(from, to, k * k); g.rotation.x += dt * 4; g.rotation.z += dt * 3; halo.scale.setScalar(s * (1.5 + Math.sin(T * 30) * .15));
      if (g.visible) fx.spark(g.position, 2, fxC, 3, .25, -3, .5);
    }, fire() { const q = v1.set(cx, .6, cz); fx.burst(q, 26, fxC, 15, .4); fx.spark(q, 26, ICE, 18, .13); fx.ring(q, .5, d.r * 2.6, .55, fxC); fx.flash(q, fxC, 60, .25); } };
  },
  jaw(d, cx, cz, put) {
    const n = 14, im = put(new THREE.InstancedMesh(DZ.tooth, glassMat, n)), sc = d.r / 3;
    const set = (rad, rise, tilt) => { for (let i = 0; i < n; i++) { const a = i / n * 6.283; IM_A.set(-Math.sin(a), 0, Math.cos(a)); IM_Q.setFromAxisAngle(IM_A, tilt); IM_P.set(cx + Math.cos(a) * rad, rise - 2.6 * sc, cz + Math.sin(a) * rad); IM_S.setScalar(sc * (i % 2 ? .8 : 1.1)); im.setMatrixAt(i, IM_M.compose(IM_P, IM_Q, IM_S)); } im.instanceMatrix.needsUpdate = true; };
    set(d.r, 0, .4);
    return { life: .6, up(T) {
      if (T < d.t - .1) { const k = Math.min(1, T / (d.t * .6)); set(d.r + Math.sin(T * 40) * .05, 2.6 * sc * k, .35 + .15 * k); }
      else if (T < d.t) { const k = (T - d.t + .1) / .1; set(lerp(d.r, d.r * .2, k), 2.6 * sc, lerp(.5, 1.25, k)); }
      else { const k = (T - d.t) / .6; set(d.r * .2, 2.6 * sc * (1 - k), 1.25); }
    }, fire() { const q = v1.set(cx, 1.2, cz); fx.spark(q, 26, fxC, 12, .13, 10, .5); fx.star(q, 9, fxC, .14); } };
  },
  spikes(d, cx, cz, put, gm) {
    const n = d.s === 'r' ? 90 : 30, im = put(new THREE.InstancedMesh(DZ.spike, glassMat, n)), gl = put(new THREE.InstancedMesh(DZ.spike, gm(.8), n)), pts = [];
    for (let i = 0; i < n; i++) {
      const a = rnd(6.283); let r = d.s === 'r' ? rnd(d.r + .6, Math.min(d.r2, ARENA + 4)) : Math.sqrt(Math.random()) * d.r * .95;
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, rnd(2.2, 5), rnd(.7, 1.5), rnd(-.25, .25), rnd(-.25, .25), rnd(6.283)]);
    }
    const set = k => { pts.forEach(([x, z, h, w, tx, tz, ry], i) => { IM_P.set(x, 0, z); IM_Q.setFromEuler(IM_E.set(tx, ry, tz)); IM_S.set(w, h * k, w); im.setMatrixAt(i, IM_M.compose(IM_P, IM_Q, IM_S)); IM_S.set(w * .45, h * k * 1.08, w * .45); gl.setMatrixAt(i, IM_M.compose(IM_P, IM_Q, IM_S)); }); im.instanceMatrix.needsUpdate = gl.instanceMatrix.needsUpdate = true; };
    set(.02);
    return { life: 1, up(T) {
      if (T < d.t) { set(.03 + .07 * Math.abs(Math.sin(T * 20)) * T / d.t); return; }
      const k = T - d.t; set(k < .08 ? k / .08 : k < .4 ? 1 : Math.max(.01, 1 - (k - .4) / .6));
    }, fire() { for (let i = 0; i < 6; i++) { const p = pts[i * 5 % n]; fx.spark(v1.set(p[0], .5, p[1]), 8, fxC, 10, .12, 12, .5); } } };
  },
  wall(d, cx, cz, put, gm) {
    const L = Math.hypot(d.x2 - cx, d.z2 - cz), ry = -Math.atan2(d.z2 - cz, d.x2 - cx), mk = (c, w) => { const m = put(new THREE.Mesh(DZ.slab, gm(0, c))); m.position.set((cx + d.x2) / 2, 0, (cz + d.z2) / 2); m.rotation.y = ry; m.scale.set(L, .01, w); return m; };
    const a = mk(null, d.w * .9), b = mk(WHITE2, d.w * .2);
    return { life: .55, up(T) {
      if (T < d.t) { b.scale.y = .15 + .25 * T / d.t; b.material.opacity = .25 + .4 * Math.abs(Math.sin(T * 18)); return; }
      const k = (T - d.t) / .55, h = Math.min(1, (T - d.t) / .07) * 6.5; a.scale.y = h; b.scale.y = h * 1.15; a.material.opacity = .22 * (1 - k); b.material.opacity = .15 * (1 - k);
    } };
  },
  blade(d, cx, cz, put, gm) {
    const dx = d.x2 - cx, dz = d.z2 - cz, L = Math.hypot(dx, dz), g = new THREE.Group(); put(g);
    g.add(mesh(GEO.octa, glassMat, [.35, 6, 4.5], [0, 3, 0]), mesh(GEO.octa, gm(.9), [.2, 5, 3.4], [0, 3, 0])); g.rotation.y = -Math.atan2(dz, dx) + Math.PI / 2;
    const trail = put(new THREE.Mesh(DZ.slab, gm(0))); trail.rotation.y = -Math.atan2(dz, dx); trail.scale.set(.01, 5.5, d.w * .7);
    const at = k => { g.position.set(cx + dx * k, 0, cz + dz * k); trail.position.set(cx + dx * k / 2, 0, cz + dz * k / 2); trail.scale.x = Math.max(.01, L * k); };
    g.scale.setScalar(.01); at(.04);
    return { life: .7, up(T) {
      if (T < d.t - .05) { g.scale.setScalar(Math.min(1, T / (d.t * .5))); g.position.y = Math.sin(T * 30) * .08; return; }
      const k = Math.min(1, (T - d.t + .05) / .22); at(.04 + .96 * k); trail.material.opacity = .55 * (1 - Math.max(0, T - d.t - .17) / .5);
      if (k >= 1) g.scale.setScalar(Math.max(.01, 1 - (T - d.t - .17) * 3));
    } };
  },
  string(d, cx, cz, put, gm) {
    const N = 48, pos = new Float32Array(N * 3), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = gm(.8), line = put(new THREE.Line(geo, mat)), w = DECO.wall(d, cx, cz, put, gm);
    return { life: .55, geo, up(T, dt) {
      const amp = T < d.t ? .25 + 1.3 * T / d.t : Math.max(0, 1.5 - (T - d.t) * 5), f = T * 46;
      for (let i = 0; i < N; i++) { const u = i / (N - 1); pos[i * 3] = lerp(cx, d.x2, u); pos[i * 3 + 2] = lerp(cz, d.z2, u); pos[i * 3 + 1] = 1.3 + Math.sin(u * Math.PI * 3) * Math.sin(f + u * 2) * amp * Math.sin(u * Math.PI); }
      geo.attributes.position.needsUpdate = true; w.up(T, dt);
    } };
  },
  pendulum(d, cx, cz, put, gm) {
    const piv = new THREE.Group(); piv.position.set(cx, 0, cz); piv.rotation.y = -d.a; put(piv);
    const hinge = new THREE.Group(); piv.add(hinge); const wm = gm(0), w = new THREE.Mesh(DZ.wall, wm); w.scale.set(1, 46, 90); hinge.add(w);
    const edge = new THREE.Mesh(DZ.slab, gm(0, WHITE2)); edge.scale.set(.3, .3, 90); edge.position.y = 46; hinge.add(edge);
    return { life: .5, up(T) {
      if (T < d.t) { const k = T / d.t; hinge.rotation.z = .5 * (1 - k) * Math.sin(T * 3); wm.opacity = .05 + .12 * k; edge.material.opacity = .3 + .5 * k; edge.position.y = 46 * k; w.scale.y = 46 * k + .01; return; }
      const k = Math.min(1, (T - d.t) / .12); hinge.rotation.z = -Math.PI / 2 * k; w.scale.y = 46; edge.position.y = 46;
      const f = Math.max(0, 1 - (T - d.t) / .5); wm.opacity = .45 * f; edge.material.opacity = f;
    } };
  },
  nova(d, cx, cz, put, gm) {
    const sun = put(new THREE.Mesh(DZ.sphere, gm(0))), heart = put(new THREE.Mesh(DZ.sphere, gm(0, WHITE2))), cols = [];
    sun.position.set(0, 22, 0); heart.position.copy(sun.position);
    d.safe.forEach(([x, z]) => { const c = put(new THREE.Mesh(DZ.pillar, gm(0, ICE))); c.position.set(x, 0, z); c.scale.set(4.5, 40, 4.5); cols.push(c); });
    return { life: .9, up(T) {
      if (T < d.t) { const k = T / d.t; sun.scale.setScalar(1 + 7 * k * k); heart.scale.setScalar(.6 + 4 * k * k); sun.material.opacity = .06 + .08 * k; heart.material.opacity = .3 + .3 * k; cols.forEach(c => { c.material.opacity = .03 + .06 * k + .02 * Math.sin(T * 12); }); return; }
      const k = (T - d.t) / .9; sun.scale.setScalar(8 + 70 * Math.sqrt(k)); sun.material.opacity = .25 * (1 - k) * (1 - k); heart.material.opacity = Math.max(0, 1 - k * 3); cols.forEach(c => { c.material.opacity = .12 * (1 - k); });
    }, fire() { fx.flash(v1.set(0, 10, 0), WHITE2, 160, .4); addTrauma(.5); } };
  },
};
function duoZone(d) {
  const meshes = [], objs = [], trash = [], add = (g, rx = true) => { const mm = new THREE.Mesh(g, flatMat(.12)); if (rx) mm.rotation.x = -Math.PI / 2; mm.position.y = .07; scene.add(mm); meshes.push(mm); return mm; };
  const put = o => { scene.add(o); objs.push(o); return o; }, gm = (op, c) => { const m = flatMat(op); if (c) m.color.copy(c); trash.push(m); return m; };
  const cx = d.x || 0, cz = d.z || 0;
  if (d.s === 'c') { const m2 = add(DISC_G); m2.position.set(cx, .07, cz); m2.scale.setScalar(d.r); const rg = add(RING_G); rg.position.set(cx, .08, cz); rg.scale.setScalar(d.r); }
  else if (d.s === 'l') { const L = Math.hypot(d.x2 - cx, d.z2 - cz), m2 = add(new THREE.PlaneGeometry(1, 1)); m2.position.set((cx + d.x2) / 2, .07, (cz + d.z2) / 2); m2.rotation.z = -Math.atan2(d.z2 - cz, d.x2 - cx); m2.scale.set(L, d.w, 1); }
  else if (d.s === 'r') { const m2 = add(new THREE.RingGeometry(d.r, d.r2, 72)); m2.position.set(cx, .07, cz); }
  else if (d.s === 'h') { const m2 = add(new THREE.PlaneGeometry(90, 45)); const nx = Math.cos(d.a), nz = Math.sin(d.a); m2.position.set(cx + nx * 22.5, .07, cz + nz * 22.5); m2.rotation.z = -d.a; }
  else if (d.s === 'n') { const m2 = add(WATER_G); m2.material.opacity = .08; d.safe.forEach(([x, z]) => { const s = add(RING_G); s.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.8, 2), transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false, fog: false }); s.position.set(x, .09, z); s.scale.setScalar(4.5); }); }
  // a ring that closes in on circle zones shows exactly when they land
  const tring = d.s === 'c' ? add(RING_G) : null; if (tring) tring.position.set(cx, .09, cz);
  const deco = d.f && DECO[d.f] ? DECO[d.f](d, cx, cz, put, gm) : null;
  const inside = (x, z) => {
    if (d.s === 'c') return Math.hypot(x - cx, z - cz) < d.r;
    if (d.s === 'l') { const bx = d.x2 - cx, bz = d.z2 - cz, t = clamp(((x - cx) * bx + (z - cz) * bz) / (bx * bx + bz * bz || 1), 0, 1), dx = x - cx - bx * t, dz = z - cz - bz * t; return dx * dx + dz * dz < (d.w / 2) ** 2; }
    if (d.s === 'r') { const r = Math.hypot(x - cx, z - cz); return r > d.r && r < d.r2; }
    if (d.s === 'h') return (x - cx) * Math.cos(d.a) + (z - cz) * Math.sin(d.a) > 0;
    if (d.s === 'n') return !d.safe.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 4.5);
    return false;
  };
  let T = 0, did = false; const life = Math.max(.45, deco && deco.life || 0);
  hazards.push({
    up(dt) {
      T += dt;
      if (T < d.t) { meshes.forEach((m, i) => { if (!(d.s === 'n' && i > 0)) m.material.opacity = (d.s === 'n' ? .06 : .1) + Math.abs(Math.sin(T * (8 + 10 * T / d.t))) * .16; }); if (tring) { tring.scale.setScalar(d.r * (1 + 1.4 * (1 - T / d.t))); tring.material.opacity = .25 + .5 * T / d.t; } }
      else if (!did) {
        did = true; meshes.forEach(m => { m.material.opacity = .75; }); addTrauma(.25);
        const q = new THREE.Vector3(cx, .4, cz); fx.flash(q, fxC, 60, .25);
        if (!deco) for (let k = 0; k < 6; k++) { const a = rnd(6.283), r = rnd(0, d.r || 8); fx.spark(v1.set(cx + Math.cos(a) * r, .3, cz + Math.sin(a) * r), 6, fxC, 8, .12, 6, .5); }
        if (deco && deco.fire) deco.fire();
        audio.crack();
        if (G.mode === 'play' && !P.down && P.pos.y < 2.4 && inside(P.pos.x, P.pos.z)) hurt(d.dmg, q);
      } else meshes.forEach(m => { m.material.opacity *= Math.exp(-dt * 7); });
      if (deco) deco.up(T, dt);
      return T < d.t + life;
    },
    end() {
      meshes.forEach(m => { scene.remove(m); if (m.geometry !== DISC_G && m.geometry !== RING_G && m.geometry !== WATER_G) m.geometry.dispose(); m.material.dispose(); });
      objs.forEach(o => { scene.remove(o); if (o.isInstancedMesh) o.dispose(); }); trash.forEach(m => m.dispose()); if (deco && deco.geo) deco.geo.dispose();
    },
  });
}
// rotating laser beams fired from a point (boss): each player checks their own hits
function duoBeams(d) {
  const g = new THREE.Group(); g.position.set(d.x, 1.4, d.z); scene.add(g); const trash = [], bs = [];
  for (let i = 0; i < d.n; i++) {
    const r = new THREE.Group(), m1 = flatMat(0), m2 = flatMat(0); m2.color.copy(WHITE2); trash.push(m1, m2);
    const o = new THREE.Mesh(DZ.beam, m1), n = new THREE.Mesh(DZ.beam, m2); o.scale.set(d.len, d.w, d.w); n.scale.set(d.len, d.w * .3, d.w * .3); r.add(o, n); g.add(r); bs.push({ r, o, n, m1, m2 });
  }
  const ang = (i, k) => d.a0 + i / d.n * 6.283 + d.sp * k;
  let T = 0;
  hazards.push({
    up(dt) {
      T += dt; const on = T >= d.t, k = on ? T - d.t : 0, f = on ? Math.min(1, k / .12) * Math.min(1, (d.t + d.dur - T) / .25) : 0;
      bs.forEach((b, i) => {
        b.r.rotation.y = -ang(i, k);
        if (!on) { b.m1.opacity = .06 + .12 * Math.abs(Math.sin(T * 16)); b.o.scale.y = b.o.scale.z = .12; b.m2.opacity = 0; }
        else { const w = d.w * (1 + .15 * Math.sin(T * 60 + i)); b.o.scale.y = b.o.scale.z = w; b.m1.opacity = .55 * f; b.m2.opacity = f; }
        if (on && f > .5 && Math.random() < .5) { const a = ang(i, k), rr = rnd(4, ARENA); fx.spark(v1.set(d.x + Math.cos(a) * rr, .4, d.z + Math.sin(a) * rr), 2, fxC, 6, .12, 10, .35); }
      });
      if (on && f > .5 && G.mode === 'play' && !P.down && P.pos.y < 3) {
        const px = P.pos.x - d.x, pz = P.pos.z - d.z;
        for (let i = 0; i < d.n; i++) { const a = ang(i, k), c = Math.cos(a), s = Math.sin(a), al = px * c + pz * s, pe = Math.abs(-px * s + pz * c); if (al > 0 && al < d.len && pe < d.w / 2 + .45) { hurt(d.dmg, g.position); break; } }
      }
      return T < d.t + d.dur && !!G.boss;
    },
    end() { scene.remove(g); trash.forEach(m => m.dispose()); },
  });
  audio.warn();
}
// gravity well: pulls each player in, the centre burns
function duoWell(d) {
  const g = new THREE.Group(); g.position.set(d.x, .1, d.z); scene.add(g); const trash = [], rings = [];
  for (let i = 0; i < 5; i++) { const m = flatMat(0), r = new THREE.Mesh(RING_G, m); r.rotation.x = -Math.PI / 2; g.add(r); rings.push(r); trash.push(m); }
  const cm = flatMat(0), core = new THREE.Mesh(DZ.sphere, cm), wm = flatMat(0); wm.color.copy(WHITE2); const heart = new THREE.Mesh(DZ.sphere, wm); core.position.y = heart.position.y = 1.4; g.add(core, heart); trash.push(cm, wm);
  let T = 0;
  hazards.push({
    up(dt) {
      T += dt; const f = Math.min(1, T / .4) * Math.min(1, (d.t - T) / .3);
      rings.forEach((r, i) => { const u = 1 - ((T * .7 + i / 5) % 1); r.scale.setScalar(d.r * u + .5); r.material.opacity = f * .35 * (1 - u) ; r.rotation.z += dt * 2; });
      core.scale.setScalar(2.4 + Math.sin(T * 9) * .2); cm.opacity = .35 * f; heart.scale.setScalar(1.1); wm.opacity = .9 * f;
      if (Math.random() < .6 * f) { const a = rnd(6.283), r = rnd(d.r * .6, d.r); fx.streak(v1.set(d.x + Math.cos(a) * r, .6, d.z + Math.sin(a) * r), 1, v2.set(-Math.cos(a), 0, -Math.sin(a)), .05, fxC, 22, .5, .05); }
      if (G.mode === 'play' && !P.down && f > .3) {
        const dx = d.x - P.pos.x, dz = d.z - P.pos.z, ds = Math.hypot(dx, dz);
        if (ds < d.r && ds > .4) { const s = d.str * (.45 + .55 * (1 - ds / d.r)) * dt; P.pos.x += dx / ds * s; P.pos.z += dz / ds * s; }
        if (ds < 2.6 && P.pos.y < 3) hurt(d.dmg, g.position);
      }
      return T < d.t && !!G.boss;
    },
    end() { scene.remove(g); trash.forEach(m => m.dispose()); },
  });
}
const borg = e => new THREE.Vector3(e.p.x, 5.5 + e.up, e.p.z);
const aimAt = (from, t) => new THREE.Vector3(t.x, t.y + 1.2, t.z).sub(from).normalize();
const MOVES = {
  crescent(e) { for (let w = 0; w < 3; w++) later(w * .5, () => { if (e.dead) return; const o = borg(e), L = []; for (const t of duoTargets()) { const b = aimAt(o, t); for (let i = 0; i < 9; i++) L.push(ob(o, b.clone().applyAxisAngle(UPV, (i - 4) * .12 + (w % 2) * .06).multiplyScalar(22), 15, w === 2 ? 1 : 0)); } emit('orbs', L); }); return 1.9; },
  corona(e) { for (let k = 0; k < 3; k++) later(k * .75, () => { if (!e.dead) emit('wave', [r2(e.p.x), r2(e.p.z), 21, ARENA * 1.1, 18, k === 2 ? 1 : 0]); }); return 2.6; },
  lockdown() { for (const t of duoTargets()) { const x = r2(t.x), z = r2(t.z), s = 3, L = 7; [[x - L, z - s, x + L, z - s], [x - L, z + s, x + L, z + s], [x - s, z - L, x - s, z + L], [x + s, z - L, x + s, z + L]].forEach(([a, b, c, dd]) => emit('zone', { s: 'l', x: a, z: b, x2: c, z2: dd, w: 1.7, t: 1.1, dmg: 20, f: 'wall' })); later(.7, () => emit('zone', { s: 'c', x, z, r: 2.4, t: 1, dmg: 22, f: 'pillar' })); } return 2.3; },
  eclipse(e) { emit('zone', { s: 'r', x: r2(e.p.x), z: r2(e.p.z), r: 10, r2: 46, t: 1.8, dmg: 28, f: 'spikes' }); later(2.1, () => { if (e.dead) return; const L = [], n = 22, g = rnd(n); for (let i = 0; i < n; i++) { if (Math.abs(i - g) < 1.6) continue; const a = i / n * 6.283; L.push(ob(v1.set(e.p.x + Math.cos(a) * e.r, 1.4, e.p.z + Math.sin(a) * e.r), v2.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(17), 16, 1)); } emit('orbs', L); }); return 3.3; },
  metronome(e, hpK) { const a0 = rnd(6.283), n = hpK < .5 ? 6 : 5; for (let k = 0; k < n; k++) later(k * .9, () => { if (!e.dead) emit('zone', { s: 'h', x: r2(e.p.x), z: r2(e.p.z), a: r2(a0 + (k % 2) * Math.PI), t: .85, dmg: 20, f: 'pendulum' }); }); return n * .9 + .6; },
  crescendo(e) { let a = rnd(6.283); for (let k = 0; k < 30; k++) later(k * .1, () => { if (e.dead) return; a += .33; const L = []; for (let i = 0; i < 3; i++) { const q = a + i * 2.094; L.push(ob(v1.set(e.p.x, k % 2 ? 1.3 : 2.9, e.p.z), v2.set(Math.cos(q), 0, Math.sin(q)).multiplyScalar(14), 14)); } emit('orbs', L); }); return 3.4; },
  chord(e) { for (const t of duoTargets()) for (let j = -1; j <= 1; j++) later((j + 1) * .25, () => { if (e.dead) return; const a = Math.atan2(t.z - e.p.z, t.x - e.p.x) + j * .35; emit('zone', { s: 'l', x: r2(e.p.x), z: r2(e.p.z), x2: r2(e.p.x + Math.cos(a) * 60), z2: r2(e.p.z + Math.sin(a) * 60), w: 2.2, t: .9, dmg: 22, f: 'string' }); }); return 2.1; },
  chase() { for (let k = 0; k < 4; k++) later(k * .55, () => { for (const t of duoTargets()) emit('zone', { s: 'c', x: r2(t.x), z: r2(t.z), r: 3, t: .7, dmg: 20, f: 'pillar' }); }); return 3; },
  teeth(e) { for (let k = 0; k < 3; k++) later(k * .9, () => { if (e.dead) return; const L = [], n = 24, g = rnd(n); for (const y of [1.3, 3.4]) for (let i = 0; i < n; i++) { if (Math.abs(i - g) < 1.8) continue; const a = i / n * 6.283 + k * .12; L.push(ob(v1.set(e.p.x + Math.cos(a) * e.r, y, e.p.z + Math.sin(a) * e.r), v2.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(16), 16, 1)); } emit('orbs', L); }); return 3; },
  bite() { for (let k = 0; k < 3; k++) later(k * .7, () => { for (const t of duoTargets()) emit('zone', { s: 'c', x: r2(t.x), z: r2(t.z), r: 3.6, t: .6, dmg: 24, f: 'jaw' }); }); return 2.6; },
  collapse() { [16, 11, 7].forEach((r, k) => later(k * 1.2, () => emit('zone', { s: 'r', x: 0, z: 0, r, r2: 46, t: 1.1, dmg: 22, f: 'spikes' }))); later(3.8, () => emit('zone', { s: 'c', x: 0, z: 0, r: 5.5, t: 1, dmg: 30, f: 'pillar' })); return 5.3; },
  gnash(e) { for (let k = 0; k < 2; k++) later(k * 1.1, () => { const a = rnd(3.14); for (const b of [a, a + Math.PI / 2]) emit('zone', { s: 'l', x: r2(Math.cos(b) * -40), z: r2(Math.sin(b) * -40), x2: r2(Math.cos(b) * 40), z2: r2(Math.sin(b) * 40), w: 3, t: .9, dmg: 24, f: 'blade' }); }); later(2.4, () => { if (!e.dead) emit('wave', [r2(e.p.x), r2(e.p.z), 20, ARENA * 1.1, 18, 0]); }); return 3.2; },
  supernova(e) { const safe = [0, 1, 2].map(() => { const a = rnd(6.283), r = rnd(8, 22); return [r2(Math.cos(a) * r), r2(Math.sin(a) * r)]; }); emit('zone', { s: 'n', safe, t: 2.1, dmg: 34, f: 'nova' }); later(2.4, () => { if (!e.dead) emit('wave', [r2(e.p.x), r2(e.p.z), 24, ARENA * 1.1, 20, 1]); }); return 3.9; },
  // STARFORGE
  swords(e, hpK) {
    const n = hpK < .5 ? 5 : 4;
    for (let k = 0; k < n; k++) later(k * .42, () => { if (e.dead) return; for (const t of duoTargets()) emit('zone', { s: 'c', x: r2(t.x), z: r2(t.z), r: 2.6, t: .95, dmg: 20, f: 'sword' }); });
    later(n * .42 + .3, () => { if (e.dead) return; for (const t of duoTargets()) { const a0 = rnd(6.283); for (let i = 0; i < 6; i++) { const a = a0 + i / 6 * 6.283; emit('zone', { s: 'c', x: r2(t.x + Math.cos(a) * 5.2), z: r2(t.z + Math.sin(a) * 5.2), r: 2.1, t: 1.1, dmg: 20, f: 'sword' }); } later(.5, () => emit('zone', { s: 'c', x: r2(t.x), z: r2(t.z), r: 3.2, t: 1.1, dmg: 26, f: 'sword' })); } });
    return n * .42 + 2.4;
  },
  meteor(e, hpK) {
    const n = hpK < .5 ? 16 : 12;
    for (let k = 0; k < n; k++) later(k * .17, () => { if (e.dead) return; const tg = duoTargets(), t = tg[k % tg.length]; let x, z; if (k % 3 === 0) { x = t.x; z = t.z; } else { const a = rnd(6.283), r = Math.sqrt(Math.random()) * 30; x = Math.cos(a) * r; z = Math.sin(a) * r; } emit('zone', { s: 'c', x: r2(x), z: r2(z), r: 3.3, t: 1.25, dmg: 22, f: 'meteor' }); });
    return n * .17 + 1.6;
  },
  prism(e, hpK) {
    const n = hpK < .5 ? 4 : 3, dur = 4.6, sp = (Math.random() < .5 ? -1 : 1) * (hpK < .5 ? .62 : .5);
    emit('beam', { x: r2(e.p.x), z: r2(e.p.z), n, a0: r2(rnd(6.283)), sp, t: 1.1, dur, dmg: 18, len: 48, w: 1.2 });
    for (const w of [2, 3.6]) later(w, () => { if (e.dead) return; const o = borg(e), L = []; for (const t of duoTargets()) { const b = aimAt(o, t); for (let i = 0; i < 5; i++) L.push(ob(o, b.clone().applyAxisAngle(UPV, (i - 2) * .14).multiplyScalar(18), 14, 0)); } emit('orbs', L); });
    return 1.1 + dur + .4;
  },
  well(e) {
    const x = r2(e.p.x), z = r2(e.p.z); emit('well', { x, z, r: 30, str: 5.2, t: 4.2, dmg: 22 });
    let a = rnd(6.283); for (let k = 0; k < 14; k++) later(.5 + k * .24, () => { if (e.dead) return; a += .45; const L = []; for (let i = 0; i < 4; i++) { const q = a + i * 1.571; L.push(ob(v1.set(e.p.x, 1.4, e.p.z), v2.set(Math.cos(q), 0, Math.sin(q)).multiplyScalar(12), 14)); } emit('orbs', L); });
    later(3.6, () => { if (!e.dead) emit('zone', { s: 'c', x, z, r: 7.5, t: .9, dmg: 30, f: 'pillar' }); });
    return 5.2;
  },
  anvil(e) {
    const x = r2(e.p.x), z = r2(e.p.z); emit('zone', { s: 'c', x, z, r: 8, t: 1.4, dmg: 30, f: 'sword' });
    later(1.5, () => { if (!e.dead) emit('wave', [x, z, 22, ARENA * 1.1, 18, 1]); });
    later(1.8, () => emit('zone', { s: 'r', x, z, r: 15, r2: 24, t: .9, dmg: 22, f: 'spikes' }));
    return 3.4;
  },
};

function duoBossDeath(e, c) {
  if (G.duo && G.duo.role === 'host') net.send({ t: 'bossdead', i: G.duo.bossI });
  hideLaser(); resetOrbs(); afterSnap = 2.2; addTrauma(1); G.boss = null; $('boss').classList.remove('on'); audio.shatter(30); audio.setKey(RIFT, 0);
  for (let i = 0; i < 6; i++) setTimeout(() => { const q = c.clone().add(new THREE.Vector3(rnd(-4, 4), rnd(-3, 3), rnd(-4, 4))); fx.airCrack(q, 8, 8, .06, 1.4); fx.burst(q, 40, fxC, 18, .55); fx.spark(q, 50, ICE, 22, .16); fx.flash(q, ICE, 200, .4); }, i * 90);
  orbs.forEach(o => { o.a = false; }); floorShock(e.p, 2.2); crackTarget = 0; crackV = .9; shatterV = 1; rippleT = 0; rippleAmt = .06; invertT = .08;
  fx.star(c, 44, ICE, .5); scene.remove(e.o); e.dead = true;
  if (!P.down) P.hp = Math.min(P.S.maxHp, P.hp + P.S.maxHp * .35);
  const last = G.duo && G.duo.bossI >= DUO_BOSSES.length - 1;
  setTimeout(() => {
    if (!G.duo || G.duoEnded) return;
    if (last) { if (G.duo.role === 'host') { G.duo.ready = G.duo.partnerReady = true; duoTryNext(); } return; }
    G.bossReward = true; G.mode = 'upgrade'; showUpgrades();
  }, 1800);
}
/* =====================================================================================
   FROSTFALL II: THE LONG NIGHT
   15 chapters: Frozen Sea (1-5) -> a hole in the ice -> Ice Caves (6-10) -> an aurora portal -> The Summit (11-15).
   Every move between areas is walked into: no fades to black.
   ===================================================================================== */
const FF2 = MAIN + 6, FF2_CH = 15;
const isFF2 = () => G.event === 2;
const FF2_TYPES = new Set(['hound', 'mimic', 'lantern', 'shiver', 'wraith', 'knight', 'echo']);
const lim = () => G.lim || ARENA;
const LAMPC = new THREE.Color(2.6, 1.9, 1.05), LAMPD = new THREE.Color(.16, .22, .32), STARC = new THREE.Color(2.6, 2.4, 1.9), AURG = new THREE.Color(.6, 2.6, 1.4), AURP = new THREE.Color(1.9, .8, 2.8), GOLDC = new THREE.Color(3, 2.2, .9);
const FF2_TIPS = {
  hound: 'Frost Hounds circle you and lunge one at a time. Dash through the lunge, then cut the one that missed.',
  mimic: 'Some crystals are Mimics. Look for the faint shimmer, and shoot crystals that look wrong.',
  lantern: 'Lantern Wisps light the cave around them. Killing one makes the room darker, so save them for last.',
  shiver: 'Shivers copy your last attack two seconds later. Change it up and their copy is easy to dodge.',
  wraith: 'Snow Wraiths are only swirling snow until they swing. Hit them right after the swing, while they are solid.',
  knight: 'Icebound Knights block everything from the front. Get behind them, or break the shield with an Aftershock (or a lot of hits). Then they get fast.',
};
const FF2_HINT = [
  'The Deep swims under the ice. Watch the cracks: they meet where it will burst up. Hit its head while it is out. When the ice breaks, stay on the floes.',
  'Slash the crystals to light them. When the lights go out, relight them. In the Echo, only the real one makes footsteps. Later, lure it into a lit crystal to stun it.',
  'Move between the star markers. In the Eclipse, stay inside the light. When its hands glow gold, stand in a golden spot or the cold eats your health. Relight all three crystals to break its crown.',
];
const FF2_NAMES = ['The Deep', 'Lightless', 'The Long Night'];
// time limits for the "beat the boss quickly" quests, in seconds from the boss appearing
const FF2_TIME = [70, 130, 120];

/* ---------- maps ---------- */
const ff2 = { lamps: [], walls: [], panels: [], shrines: [], cracks: [], shadows: [], lights: [], ribbons: [], pylons: [], hole: null, portal: null, water: null, floes: [], drop: null, statues: [] };
const darkMat = new THREE.MeshStandardMaterial({ color: 0x05070b, metalness: .9, roughness: .35, flatShading: true, envMapIntensity: .6 });
const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3e4352, metalness: .2, roughness: .75, flatShading: true, envMapIntensity: 1.1 });
const snowMat = new THREE.MeshStandardMaterial({ color: 0xdfe8f4, metalness: 0, roughness: .9, flatShading: true, envMapIntensity: .9 });
KEEP.add(darkMat); KEEP.add(stoneMat); KEEP.add(snowMat);
const addM = (g, m, x, y, z, s) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (s) o.scale.set(...s); arena.add(o); return o; };
const glowDisc = (col, op) => new THREE.MeshBasicMaterial({ color: col.clone(), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
// a soft pool of light: bright in the middle, fading to nothing at the edge
const RADIAL = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; })();
const poolDisc = (col, op) => { const m = glowDisc(col, op); m.map = RADIAL; return m; };
function ff2Layout(k, glow) {
  Object.assign(ff2, { spinners: null, lamps: [], walls: [], panels: [], shrines: [], cracks: [], shadows: [], lights: [], ribbons: [], pylons: [], hole: null, portal: null });
  G.lim = ARENA; ff2.rib = null; ff2.clouds = null;
  ff2World(k);
}
/* ---------- Frostfall II world: real terrain, built around the route ---------- */
// Part II does not use the normal arena at all: no glass floor, no monoliths, no floating shards.
// Each area is a terrain mesh shaped by the route: flat where you can walk, rising (or falling away) everywhere else.
const hash2 = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1); return lerp(lerp(a, b, ux), lerp(c, d, ux), uz); }
const fbm2 = (x, z, o = 4) => { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= .5; } return s; };
// the walkable shape of an area's route: open spaces, corridors, pockets, and the boss circle
function routeCaps(RT) {
  const n = RT.nodes, caps = [{ ax: 0, az: 0, bx: 0, bz: 0, r: ARENA }];
  n.forEach((q, i) => { caps.push({ ax: q[0], az: q[1], bx: q[0], bz: q[1], r: q[2] }); const b = n[i + 1] || [RT.ent[0], RT.ent[1]]; caps.push({ ax: q[0], az: q[1], bx: b[0], bz: b[1], r: FF2_CORR }); });
  RT.pockets.forEach(([ni, ex, ez]) => { caps.push({ ax: n[ni][0], az: n[ni][1], bx: ex, bz: ez, r: FF2_POCK }, { ax: ex, az: ez, bx: ex, bz: ez, r: 3.6 }); });
  return caps;
}
const FF2_CORR = 4.4, FF2_POCK = 3.2;
const sdfCaps = (caps, x, z) => { let m = 1e9; for (const c of caps) { const d = segInfo(x, z, c).d - c.r; if (d < m) m = d; } return m; };
function terrainHeight(k, e, x, z) {
  // e = how far outside the walkable area this point is (negative inside)
  if (e <= 0) return 0;
  const n = fbm2(x * .045, z * .045), n2 = fbm2(x * .13 + 7, z * .13 - 3, 3);
  if (k === 0) { // frozen sea: a low lip of pressure ice, then ridges and great icebergs standing out of the flat sea
    const lip = Math.min(e, 2.5) * 1.3, ridge = smooth01((e - 1.5) / 6) * (2.5 + n2 * 4), berg = Math.max(0, n - .52) * 95 * smooth01((e - 8) / 10);
    return lip + ridge + berg;
  }
  if (k === 1) { // caves: walls that climb straight up into the ceiling
    return Math.min(19, e * 3.4 + e * e * .2) + n2 * 1.5 * Math.min(1, e / 2);
  }
  // summit: the trail runs along a ridge; a lip of rock and snow, then the mountain falls away into the clouds, with far peaks rising out of them
  const lip = Math.min(e, 1.4) * .9 - smooth01((e - 1.6) / 3) * 1.2, drop = -smooth01((e - 3) / 22) * 55 * (.7 + n * .5), far = Math.max(0, n - .5) * 210 * smooth01((e - 45) / 40);
  return lip + drop + far + n2 * 1.2;
}
const smooth01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const PAL = [
  { floor: [0x0c2034, 0x14324c], low: 0x2a5a80, mid: 0x8cc4e6, top: 0xeaf6ff, rock: 0x1a2c3c, rough: .22, metal: .35 },
  { floor: [0x1a3a58, 0x2c5a80], low: 0x14304a, mid: 0x2a5a80, top: 0x6aaad0, rock: 0x08121c, rough: .3, metal: .3 },
  { floor: [0xa4b0c2, 0xc4cede], low: 0x56606e, mid: 0x3a404c, top: 0xf2f6fa, rock: 0x2a2e36, rough: .85, metal: .05 },
];
function ff2World(k) {
  const RT = G.route, caps = routeCaps(RT), P2 = PAL[k];
  const S = 480, SEG = k === 1 ? 150 : 170, EDGE = 1.1, geo = new THREE.PlaneGeometry(S, S, SEG, SEG); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), E = new Float32Array(pos.count), c = new THREE.Color(), c2 = new THREE.Color();
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i), e = sdfCaps(caps, x, z) - EDGE; E[i] = e; pos.setY(i, terrainHeight(k, e, x, z)); }
  geo.computeVertexNormals(); const nrm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i), e = E[i], up = nrm.getY(i);
    if (e <= .3 && k === 0) { // sea ice: dark clear ice with drifts of snow blown across it, thicker toward the banks
      const sn = clamp(smooth01((fbm2(x * .07 + 3, z * .07, 3) - .58) * 5) + smooth01((e + 2) / 2) * .6, 0, 1);
      c.setHex(0x0b2440).lerp(c2.setHex(0x1d4f7a), fbm2(x * .25, z * .25, 3)).lerp(c2.setHex(0xc2d2e4), sn * .9); }
    else if (e <= .3) { c.setHex(P2.floor[0]).lerp(c2.setHex(P2.floor[1]), fbm2(x * .2, z * .2, 3)); }
    else if (k === 2 && y < -2) { c.setHex(P2.rock).lerp(c2.setHex(P2.top), smooth01(up * 1.4 - .4) * (y > -30 ? 1 : .6)); }
    else { const t = clamp(y / (k === 1 ? 18 : 14), 0, 1); c.setHex(P2.low).lerp(c2.setHex(P2.mid), t).lerp(c2.setHex(up > .75 ? P2.top : P2.rock), up > .75 ? smooth01((up - .75) * 4) * .85 : (1 - up) * .7); }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const fgeo = geo.toNonIndexed(); fgeo.computeVertexNormals(); geo.dispose();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: k === 0 ? .3 : P2.rough, metalness: P2.metal, envMapIntensity: k === 1 ? .5 : 1.2 });
  const ground = new THREE.Mesh(fgeo, mat); arena.add(ground);
  G.terrain = (x, z) => terrainHeight(k, sdfCaps(caps, x, z) - EDGE, x, z);
  const inside = (x, z, m = 0) => sdfCaps(caps, x, z) < -m;
  // things to look at, placed on the terrain
  const scatter = (n, test, fn) => { let made = 0; for (let t = 0; t < n * 8 && made < n; t++) { const x = rnd(-S / 2 + 10, S / 2 - 10), z = rnd(-S / 2 + 10, S / 2 - 10), e = sdfCaps(caps, x, z); if (!test(e, x, z)) continue; fn(x, z, e, G.terrain(x, z)); made++; } };
  const inst = (geo2, m, list) => { const im = new THREE.InstancedMesh(geo2, m, list.length); list.forEach((q, i) => { QE.setFromEuler(new THREE.Euler(q.rx || 0, q.ry || 0, q.rz || 0)); MM.compose(v1.set(q.x, q.y, q.z), QE, v2.set(q.sx, q.sy, q.sz)); im.setMatrixAt(i, MM); }); im.frustumCulled = false; arena.add(im); return im; };
  if (k === 0) {
    const bergs = [], shards = [], drifts = [];
    scatter(26, e => e > 14 && e < 120, (x, z, e, h) => bergs.push({ x, z, y: h * .4, sx: rnd(6, 16), sy: rnd(10, 30), sz: rnd(6, 14), ry: rnd(6), rx: rnd(-.2, .2), rz: rnd(-.2, .2) }));
    scatter(90, e => e > 1.2 && e < 10, (x, z, e, h) => shards.push({ x, z, y: h, sx: rnd(.6, 1.6), sy: rnd(1.5, 5), sz: rnd(.6, 1.6), ry: rnd(6), rx: rnd(-.5, .5), rz: rnd(-.5, .5) }));
    scatter(40, e => e < -2 && e > -6, (x, z) => drifts.push({ x, z, y: 0, sx: rnd(1.5, 3), sy: rnd(.2, .45), sz: rnd(1, 2), ry: rnd(6) }));
    inst(new THREE.IcosahedronGeometry(1, 0), iceMat, bergs); inst(new THREE.ConeGeometry(.6, 1, 5), iceMat, shards); inst(new THREE.DodecahedronGeometry(1, 0), snowMat, drifts);
    // little loose crystals along the route that Mimics hide among
    scatter(12, e => e < -2.5, (x, z) => { if (Math.hypot(x, z) < ARENA) return; const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rnd(6); g.add(mimicLook(iceMat)); arena.add(g); });
    // shapes and lights deep under the ice, all along the route
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(DISC_G, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .0, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = .012; m.userData = { a: rnd(6.283), r: rnd(10, 26), sp: rnd(.03, .07) * (i % 2 ? 1 : -1), s: rnd(5, 9) }; m.scale.set(m.userData.s, m.userData.s * .35, 1); arena.add(m); ff2.shadows.push(m); }
    let li = 0; scatter(26, e => e < -1, (x, z) => { const m = new THREE.Mesh(DISC_G, poolDisc(new THREE.Color(.15, .45, 1.1), .0)); m.rotation.x = -Math.PI / 2; m.position.set(x, .016, z); m.userData = { x, z, s: rnd(.15, .6), ph: rnd(6), fixed: true }; m.scale.setScalar(m.userData.s); arena.add(m); ff2.lights.push(m); li++; });
    // cracks that spread every stage (around the arena)
    const cm = new THREE.MeshBasicMaterial({ color: new THREE.Color(.45, .95, 1.8), transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (let j = 0; j < 14; j++) { let x = rnd(-6, 6), z = rnd(-6, 6), a = rnd(6.283); const g = new THREE.Group(); g.visible = false; arena.add(g); ff2.cracks.push(g); for (let i = 0; i < 9; i++) { const L = rnd(1.5, 3.5); a += rnd(-.6, .6); const s = new THREE.Mesh(new THREE.PlaneGeometry(L, rnd(.04, .09)), cm); s.rotation.set(-Math.PI / 2, 0, -a); s.position.set(x + Math.cos(a) * L / 2, .02, z + Math.sin(a) * L / 2); g.add(s); x += Math.cos(a) * L; z += Math.sin(a) * L; if (Math.hypot(x, z) > ARENA - 2) break; } }
    // ice floes to fight around inside the arena, and wrecks frozen into the ridges
    for (let i = 0; i < 4; i++) { const t = i / 4 * 6.283 + .5; crystalAt(Math.cos(t) * 16, Math.sin(t) * 16, rnd(1.2, 1.6), rnd(4, 7)); }
    for (const [t, r, lean] of [[.7, ARENA + 9, .22], [2.9, ARENA + 12, -.3], [4.1, ARENA + 9, .12]]) { const x = Math.cos(t) * r, z = Math.sin(t) * r; if (routeNear(x, z, 6)) continue; wreck(x, G.terrain(x, z) - 1, z, -t, lean); }
  } else if (k === 1) {
    // the cave roof: a second sheet of ice overhead, high in the boss chamber, lower in the tunnels, meeting the walls
    const cg = new THREE.PlaneGeometry(S, S, 120, 120); cg.rotateX(Math.PI / 2); const cp = cg.attributes.position, cc = new Float32Array(cp.count * 3);
    for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), z = cp.getZ(i), e = sdfCaps(caps, x, z), base = Math.hypot(x, z) < ARENA + 4 ? 24 - Math.hypot(x, z) * .2 : 13.5; const y = Math.max(base + fbm2(x * .08, z * .08, 3) * 4 - Math.max(0, e) * .4, G.terrain(x, z) + .2); cp.setY(i, y); c.setHex(0x06101a).lerp(c2.setHex(0x1c4462), fbm2(x * .05, z * .05, 3) * .8); cc[i * 3] = c.r; cc[i * 3 + 1] = c.g; cc[i * 3 + 2] = c.b; }
    cg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); cg.computeVertexNormals();
    arena.add(new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .3, metalness: .3, side: THREE.DoubleSide, envMapIntensity: .4 })));
    G.ceil = (x, z) => { const e = sdfCaps(caps, x, z), base = Math.hypot(x, z) < ARENA + 4 ? 24 - Math.hypot(x, z) * .2 : 13.5; return base + fbm2(x * .08, z * .08, 3) * 4 - Math.max(0, e) * .4; };
    const ics = [], mites = [], gl = [];
    scatter(200, e => e < -.5, (x, z) => { const h = rnd(1, 4.5); ics.push({ x, z, y: G.ceil(x, z) - h / 2, sx: rnd(.4, 1), sy: h, sz: rnd(.4, 1), rx: Math.PI }); });
    scatter(60, e => e > .3 && e < 3, (x, z, e, h) => mites.push({ x, z, y: h, sx: rnd(.5, 1.2), sy: rnd(1.5, 4), sz: rnd(.5, 1.2), ry: rnd(6) }));
    scatter(45, e => e > 1 && e < 5, (x, z, e, h) => gl.push({ x, z, y: h + rnd(.5, 3), sx: rnd(.3, .6), sy: rnd(.8, 1.8), sz: rnd(.3, .6), rx: rnd(-.6, .6), rz: rnd(-.6, .6), ry: rnd(6) }));
    inst(new THREE.ConeGeometry(.5, 1, 5), iceMat, ics); inst(new THREE.ConeGeometry(.5, 1, 5), iceMat, mites);
    inst(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, 1.1, 1.8) }), gl.slice(0, 30)); inst(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, .5, 1.8) }), gl.slice(30));
    // the shaft you fell down, with light coming through it, and a frozen waterfall on the boss chamber wall
    const sx0 = RT.nodes[0][0], sz0 = RT.nodes[0][1];
    addM(new THREE.CylinderGeometry(4.5, 5.5, 40, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a4a68, metalness: .2, roughness: .2, side: THREE.BackSide, emissive: 0x081828, flatShading: true }), sx0, 32, sz0);
    const beam = addM(new THREE.CylinderGeometry(2.5, 5, 14, 20, 1, true), new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vU;varying vec3 vN,vV;void main(){vU=uv;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
      // light falling down the shaft: fades out toward the floor and where you look straight through it, so there is no hard edge when you stand inside
      fragmentShader: 'varying vec2 vU;varying vec3 vN,vV;void main(){float a=.13*smoothstep(.0,.75,vU.y)*pow(1.-abs(dot(normalize(vN),vV)),1.5);gl_FragColor=vec4(vec3(.25,.45,.7)*a,a);}' }), sx0, 7, sz0);
    { const L = new THREE.PointLight(0x8cc8ff, 40, 30, 1.6); L.position.set(sx0, 9, sz0); L.userData.fixed = true; arena.add(L); }
    const fall = addM(new THREE.CylinderGeometry(ARENA + 1.5, ARENA + 1.5, 22, 40, 1, true, -.38, .76), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: beamT },
      vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform float uT;varying vec2 vU;float h(float x){return fract(sin(x*91.7)*43758.5);}void main(){float x=vU.x*60.;float s=h(floor(x));float st=smoothstep(.0,.5,fract(x))*smoothstep(1.,.5,fract(x));float f=.5+.5*sin(vU.y*30.+s*20.-uT*.3);vec3 c=vec3(.25,.55,.85)*(.25+.5*st*f)+vec3(.6,.85,1.)*pow(st,8.)*.6;float a=(.3+.5*st)*smoothstep(0.,.1,vU.y)*smoothstep(1.,.8,vU.y);gl_FragColor=vec4(c*a,a);}',
    }), 0, 11, 0);
    fall.rotation.y = Math.PI; if (routeNear(0, -(ARENA + 1), 3)) fall.rotation.y = 0;
  } else {
    // a sea of cloud far below the ridge, distant peaks, and wind-bent pines on the lower slopes
    const clouds = new THREE.Mesh(new THREE.CircleGeometry(900, 64), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uT: beamT, uS: { value: new THREE.Color(ACTS[FF2 + 2].sun) }, uK: { value: 0 } }, fog: false,
      vertexShader: 'varying vec3 vW;void main(){vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float uT,uK;uniform vec3 uS;varying vec3 vW;${PAT}
       float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n1(p);p*=2.03;a*=.5;}return s;}
       void main(){vec2 p=vW.xz*.012;float n=fb(p+vec2(uT*.008,0.));float n2=fb(p*2.3-vec2(0.,uT*.012));
        vec3 c=mix(vec3(.22,.22,.38),vec3(.78,.76,.92),n*.9+n2*.3)*(1.-uK*.6)+uS*pow(n,3.)*.6*(1.-uK);
        gl_FragColor=vec4(c,.93);}`,
    }));
    clouds.rotation.x = -Math.PI / 2; clouds.position.y = -24; arena.add(clouds); ff2.clouds = clouds;
    const pines = [];
    scatter(120, e => e > 4 && e < 30, (x, z, e, h) => { if (h < -26) return; pines.push({ x, z, h }); });
    const pg = new THREE.ConeGeometry(1, 1, 7), trunk = [], l1 = [], l2 = [], l3 = [];
    pines.forEach(({ x, z, h }) => { const s = rnd(.8, 1.6); trunk.push({ x, z, y: h + 1 * s, sx: .25 * s, sy: 2 * s, sz: .25 * s }); l1.push({ x, z, y: h + 2.6 * s, sx: 1.9 * s, sy: 2.6 * s, sz: 1.9 * s, ry: rnd(6) }); l2.push({ x, z, y: h + 4.2 * s, sx: 1.45 * s, sy: 2.3 * s, sz: 1.45 * s, ry: rnd(6) }); l3.push({ x, z, y: h + 5.6 * s, sx: 1 * s, sy: 2 * s, sz: 1 * s, ry: rnd(6) }); });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x1e3a34, roughness: .9, flatShading: true });
    inst(new THREE.CylinderGeometry(1, 1, 1, 5), stoneMat, trunk); inst(pg, pineMat, l1); inst(pg, snowMat, l2); inst(pg, pineMat, l3);
    const rocks = []; scatter(70, e => e > .8 && e < 4, (x, z, e, h) => rocks.push({ x, z, y: h, sx: rnd(.6, 1.6), sy: rnd(.4, 1.1), sz: rnd(.6, 1.6), rx: rnd(3), ry: rnd(3) }));
    inst(new THREE.DodecahedronGeometry(1, 0), stoneMat, rocks);
    // the broken circle of the summit, its ribbons, and the three crystals the Long Night snuffs out
    const tops = [];
    for (let i = 0; i < 8; i++) {
      const t = i / 8 * 6.283 + .2, r = 29, x = Math.cos(t) * r, z = Math.sin(t) * r; if (routeNear(x, z, 1)) continue; const h = [9, 5, 11, 3.5, 8, 10, 4.5, 7][i];
      const p = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.5, h, 7), stoneMat); p.position.set(x, h / 2, z); p.rotation.y = rnd(6); arena.add(p);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, .4, 7), snowMat); cap.position.set(x, h + .1, z); arena.add(cap);
      pillars.push({ x, z, r: 1.65 }); tops.push(new THREE.Vector3(x, Math.min(h - .4, 6.5), z));
    }
    const rib = new THREE.InstancedMesh(new THREE.PlaneGeometry(.5, .9), new THREE.MeshStandardMaterial({ color: 0xa8d8ff, metalness: .2, roughness: .2, transparent: true, opacity: .75, side: THREE.DoubleSide, emissive: 0x0a2a44 }), tops.length * 9);
    rib.frustumCulled = false; arena.add(rib); ff2.rib = { im: rib, pts: [] };
    for (let i = 0; i < tops.length; i++) { const a = tops[i], b = tops[(i + 1) % tops.length]; if (a.distanceTo(b) > 30) continue; for (let j = 1; j <= 9; j++) { const q = j / 10, p = a.clone().lerp(b, q); p.y -= Math.sin(q * Math.PI) * 1.6; ff2.rib.pts.push({ p, ph: rnd(6) }); } }
    rib.count = ff2.rib.pts.length;
    for (let i = 0; i < 3; i++) {
      const t = i / 3 * 6.283 + Math.PI / 6, x = Math.cos(t) * 15, z = Math.sin(t) * 15, g = new THREE.Group(); g.position.set(x, 0, z); arena.add(g);
      const core = new THREE.MeshBasicMaterial({ color: AURG.clone() });
      const m = new THREE.Mesh(GEO.octa, iceMat); m.scale.set(.9, 3, .9); m.position.y = 3; g.add(m);
      const cm = new THREE.Mesh(GEO.octa, core); cm.scale.set(.35, 1.4, .35); cm.position.y = 3; g.add(cm);
      const ring = new THREE.Mesh(GEO.torus, core); ring.position.y = 3; ring.rotation.x = Math.PI / 2; ring.scale.setScalar(.75); g.add(ring);
      const pool = new THREE.Mesh(DISC_G, poolDisc(AURG.clone().multiplyScalar(.5), .4)); pool.rotation.x = -Math.PI / 2; pool.position.y = .03; pool.scale.setScalar(5); g.add(pool);
      pillars.push({ x, z, r: 1.1 }); ff2.pylons.push({ x, z, g, core, ring, pool, lit: true, r: 1.1 });
    }
  }
}
// a frozen pillar of ice to fight around (no glow strip)
function crystalAt(x, z, r, h) {
  const m = new THREE.Mesh(GEO.hex, iceMat); m.scale.set(r, h, r * .9); m.position.set(x, h / 2, z); m.rotation.y = rnd(6); arena.add(m);
  const top = new THREE.Mesh(GEO.spike, iceMat); top.scale.set(r * 1.6, r * 2, r * 1.6); top.position.set(x, h + r, z); arena.add(top);
  pillars.push({ x, z, r: r + .25 });
}
// ---- Part II set pieces ----
const woodMat = new THREE.MeshStandardMaterial({ color: 0x6a5240, roughness: .8, flatShading: true, emissive: 0x120a04 }); KEEP.add(woodMat);
const frostWood = new THREE.MeshStandardMaterial({ color: 0x6f7f90, roughness: .7, flatShading: true, emissive: 0x0a121c }); KEEP.add(frostWood);
// icicles hanging under an edge: n cones from (x0..x1) at height y, local to group g
const ICI_G = new THREE.ConeGeometry(.5, 1, 5);
function icicles(g, n, x0, x1, y, z, len = 1.2) { const im = new THREE.InstancedMesh(ICI_G, iceMat, n); for (let i = 0; i < n; i++) { const L = len * (.4 + Math.random() * .8); QE.setFromEuler(new THREE.Euler(Math.PI, 0, 0)); MM.compose(v1.set(lerp(x0, x1, (i + Math.random() * .6) / n), y - L / 2, z), QE, v2.set(.18, L, .18)); im.setMatrixAt(i, MM); } g.add(im); }
// a ship frozen into the ice: a real hull shape with ribs showing through a hole, a broken mast, torn sails, icicles
function wreck(x, y, z, ry, lean) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(lean, ry, lean * .5); arena.add(g);
  const hs = new THREE.Shape(); hs.moveTo(-2.4, 2.2); hs.quadraticCurveTo(-2.6, -1.4, 0, -2.2); hs.quadraticCurveTo(2.6, -1.4, 2.4, 2.2); hs.lineTo(2.1, 2.2); hs.quadraticCurveTo(2.2, -1.1, 0, -1.9); hs.quadraticCurveTo(-2.2, -1.1, -2.1, 2.2); hs.lineTo(-2.4, 2.2);
  const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(hs, { depth: 11, bevelEnabled: false, curveSegments: 6 }), woodMat); hull.position.z = -5.5; g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(2.4, 4.5, 8, 1, false, 0, Math.PI), woodMat); bow.rotation.set(Math.PI / 2, 0, Math.PI); bow.position.set(0, .2, -7.7); bow.scale.y = 1; g.add(bow);
  const stern = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.2, .4), woodMat); stern.position.set(0, .7, 5.6); g.add(stern);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, .25, 9), frostWood); deck.position.set(0, 1.6, .3); deck.rotation.z = -.05; g.add(deck);
  const snow = new THREE.Mesh(new THREE.BoxGeometry(4.3, .35, 6), snowMat); snow.position.set(.1, 1.85, -1); g.add(snow);
  for (let i = 0; i < 5; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(2.3, .12, 4, 10, Math.PI), frostWood); r.rotation.z = Math.PI; r.position.set(0, 1.9, -4.5 + i * 2); g.add(r); }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(.2, .28, 11, 6), woodMat); mast.position.set(0, 7, -1); mast.rotation.z = .12; g.add(mast);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(.16, .2, 4, 6), woodMat); top.position.set(1.7, 2.2, 3.5); top.rotation.set(.3, 0, 1.3); g.add(top);
  const yard = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, 6.5, 5), woodMat); yard.rotation.set(0, .2, Math.PI / 2 + .15); yard.position.set(0, 10.4, -1); g.add(yard);
  const sg = new THREE.PlaneGeometry(5.6, 5, 6, 5); { const pa = sg.attributes.position; for (let i = 0; i < pa.count; i++) { const yy = pa.getY(i); pa.setZ(i, Math.sin(pa.getX(i) * .8) * .4 + (yy < -1.5 ? Math.random() * .6 : 0)); if (yy < -2 && Math.random() < .4) pa.setY(i, yy + Math.random() * 1.5); } sg.computeVertexNormals(); }
  const sail = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0xb8c4d0, roughness: .9, side: THREE.DoubleSide, flatShading: true, transparent: true, opacity: .92 })); sail.position.set(0, 7.8, -.7); sail.rotation.y = .2; g.add(sail);
  icicles(g, 9, -2, 2, 1.45, 4.5, 1.3); icicles(g, 6, -2.8, 2.8, 10.3, -1, .9);
  const lamp = new THREE.Mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: LAMPC.clone().multiplyScalar(.8) })); lamp.scale.setScalar(.25); lamp.position.set(0, 3.2, 5.9); g.add(lamp);
  return g;
}

// a cluster of small crystals: the map decoration, and also exactly what a Mimic looks like
function mimicLook(mat, core) {
  const g = new THREE.Group();
  const a = new THREE.Mesh(GEO.octa, mat); a.scale.set(.5, 1.3, .5); a.position.y = 1.1; a.rotation.z = .12; g.add(a);
  const b = new THREE.Mesh(GEO.octa, mat); b.scale.set(.32, .85, .32); b.position.set(.5, .7, .1); b.rotation.z = -.4; g.add(b);
  const c = new THREE.Mesh(GEO.octa, mat); c.scale.set(.28, .7, .28); c.position.set(-.45, .6, -.15); c.rotation.z = .45; g.add(c);
  if (core) { const k = new THREE.Mesh(GEO.octa, core); k.scale.set(.12, .3, .12); k.position.y = 1.1; g.add(k); }
  return g;
}
// crystals to light and hidden chambers go where the path is, once it has been laid out
function caveExtras(W) {
  for (const [r, n, o] of [[13, 3, .3], [25, 4, 1.1]]) for (let i = 0; i < n; i++) { const t = o + i / n * 6.283; lamp(Math.cos(t) * r, Math.sin(t) * r).node = 'c'; }
  W.nodes.forEach((n, i) => { const a = rnd(6.283); const L = lamp(n.x + Math.cos(a) * (n.r - 1.8), n.z + Math.sin(a) * (n.r - 1.8)); L.node = i; });
  W.pockets.forEach((pk, w) => {
    const dx = pk.ex - pk.sx, dz = pk.ez - pk.sz, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, p = new THREE.Vector3(pk.ex + ux * (pk.er - .3), 2.2, pk.ez + uz * (pk.er - .3));
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 4.2, 6, 6), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: beamT, uB: { value: 0 } },
      vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform float uT,uB;varying vec2 vU;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}void main(){vec2 c=vU-.5;float e=smoothstep(.5,.38,max(abs(c.x),abs(c.y)));vec2 g=floor(vU*vec2(9.,12.));float cr=step(.82,h(g))*step(.4,fract(vU.x*9.+h(g.yx)));vec3 col=vec3(.75,.9,1.)*(.35+.25*sin(uT*1.6+vU.y*5.))+vec3(1.)*cr*.35;gl_FragColor=vec4(col*e,(.55+cr*.3)*e);}',
    }));
    pane.position.copy(p); pane.lookAt(pk.sx, 2.2, pk.sz); arena.add(pane);
    const shrine = new THREE.Group(); shrine.position.set(p.x + ux * 2.4, 0, p.z + uz * 2.4); shrine.visible = false; arena.add(shrine);
    shrine.add(mimicLook(iceMat, new THREE.MeshBasicMaterial({ color: LAMPC.clone() })));
    const pool = new THREE.Mesh(DISC_G, poolDisc(LAMPC.clone().multiplyScalar(.35), .5)); pool.rotation.x = -Math.PI / 2; pool.position.y = .03; pool.scale.setScalar(2.4); shrine.add(pool);
    ff2.panels.push({ id: 'c' + w, pocket: pk, p, pane, shrine, broken: false });
  });
}
function drawWall(w) {
  const k = w.melt;
  for (let i = 0; i < w.d.length; i++) { const q = w.d[i]; QE.setFromEuler(new THREE.Euler(q.tilt, q.t, q.tilt * .6)); MM.compose(v1.set(Math.cos(q.t) * w.r, q.h / 2 - k * (q.h + 1) - .3, Math.sin(q.t) * w.r), QE, v2.set(q.s, q.h * (1 - k * .4), q.s * .7)); w.im.setMatrixAt(i, MM); }
  w.im.instanceMatrix.needsUpdate = true; w.im.visible = k < 1;
}
function lamp(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); arena.add(g);
  const core = new THREE.MeshBasicMaterial({ color: LAMPD.clone() });
  for (const [dx, dz, h, s, l] of [[0, 0, 3.2, .55, 0], [.55, .2, 2, .38, -.4], [-.45, -.3, 1.7, .32, .45], [.1, -.55, 1.3, .28, .3]]) {
    const m = new THREE.Mesh(GEO.octa, iceMat); m.scale.set(s, h / 2, s); m.position.set(dx, h / 2, dz); m.rotation.z = l; g.add(m);
    const c = new THREE.Mesh(GEO.octa, core); c.scale.set(s * .35, h * .3, s * .35); c.position.copy(m.position); c.rotation.z = l; g.add(c);
  }
  const pool = new THREE.Mesh(DISC_G, poolDisc(LAMPC.clone().multiplyScalar(.7), 0)); pool.rotation.x = -Math.PI / 2; pool.position.y = .025; pool.scale.setScalar(7); g.add(pool);
  pillars.push({ x, z, r: 1.1 });
  const L = { x, z, g, core, pool, lit: false, k: 0, burn: 0, r: 1.1 }; ff2.lamps.push(L); return L;
}
const lampLive = L => (L.node === 'c' ? !(G.walk && G.walk.open) : L.node === undefined || !G.walk ? true : !!G.walk.nodes[L.node].on && G.walk.open);
function lightLamp(L, by) {
  if (L.lit || !lampLive(L)) return false;
  L.lit = true; L.drain = 0; L.burn = G.boss && G.boss.ev2 === 1 && G.boss.p2 ? 10 : 0; audio.chime(); fx.spark(v1.set(L.x, 2, L.z), 20, LAMPC, 6, .1, -2, .8); fx.ring(v1.set(L.x, .1, L.z), .5, 6, .5, LAMPC);
  if (evOk()) { ev2.lit++; ev2Check(); } return true;
}
// each stage the area changes a little, so you can feel the descent
function ff2Stage() {
  if (!isFF2()) return;
  const k = G.act - FF2, st = Math.min(G.room, 4);
  if (k === 0) { ff2.cracks.forEach((c, i) => { c.visible = i < 2 + st * 3; }); ff2.shadows.forEach(m => { m.material.opacity = .18 + st * .07; }); }
  if (k === 2) {
    const s = st / 4, A = ACTS[FF2 + 2];
    view.skyU.uDir.value.set(.6, lerp(.06, -.06, s), -1).normalize();
    view.skyU.uTop.value.setHex(A.top).lerp(new THREE.Color(0x02020a), s); view.skyU.uMid.value.setHex(A.mid).lerp(new THREE.Color(0x10102a), s * .85);
    view.skyU.uSun.value.setHex(A.sun).multiplyScalar(1 - s * .6);
    if (ff2.clouds) ff2.clouds.material.uniforms.uK.value = s;
  }
}

/* ---------- Part II enemies ---------- */
Object.assign(TYPES, {
  hound: { hp: 52, speed: 9.5, r: .8, cy: 1.05, dmg: 13, score: 160 },
  mimic: { hp: 95, speed: 7, r: 1, cy: 1.1, dmg: 18, score: 220 },
  lantern: { hp: 38, speed: 5.5, r: .75, cy: 2.7, dmg: 0, score: 150 },
  shiver: { hp: 44, speed: 9, r: .6, cy: 1.05, dmg: 12, score: 180 },
  wraith: { hp: 90, speed: 6, r: .9, cy: 1.8, dmg: 19, score: 260 },
  knight: { hp: 200, speed: 3, r: 1.25, cy: 2, dmg: 22, score: 380 },
  echo: { hp: 1, speed: 4.4, r: 1.6, cy: 6, dmg: 14, score: 0 },
});
function buildFF2Enemy(type, core, o, parts) {
  if (type === 'hound') {
    parts.body = new THREE.Group(); o.add(parts.body);
    parts.body.add(mesh(GEO.octa, glassMat, [.55, .5, 1.35], [0, 1.05, 0]), mesh(GEO.octa, glassMat, [.36, .33, .6], [0, 1.25, 1.05]), mesh(GEO.octa, glassMat, [.14, .3, .14], [.18, 1.55, .9]), mesh(GEO.octa, glassMat, [.14, .3, .14], [-.18, 1.55, .9]));
    for (const sd of [-1, 1]) parts.body.add(mesh(GEO.octa, core, [.07, .05, .07], [sd * .16, 1.3, 1.5]));
    for (let i = 0; i < 5; i++) { const m = mesh(GEO.spike, glassMat, [.16, .45 - Math.abs(i - 1.5) * .06, .16], [0, 1.55, .55 - i * .3]); m.rotation.x = -.5; parts.body.add(m); }
    const tail = mesh(GEO.spike, glassMat, [.12, .7, .12], [0, 1.1, -1.35]); tail.rotation.x = -1.9; parts.body.add(tail);
    parts.legs = [[.32, .55], [-.32, .55], [.32, -.55], [-.32, -.55]].map(([x, z]) => { const l = mesh(GEO.octa, glassMat, [.13, .55, .13], [x, .5, z]); parts.body.add(l); return l; });
    parts.line = mesh(GEO.box, new THREE.MeshBasicMaterial({ color: accentHot.clone(), transparent: true, opacity: .5, fog: false }), [.22, .02, 14], [0, .06, 7]); parts.line.visible = false; o.add(parts.line);
  } else if (type === 'mimic') {
    parts.a = new THREE.Group(); parts.b = new THREE.Group(); o.add(parts.a, parts.b);
    const look = mimicLook(iceMat); [...look.children].forEach((m, i) => { m.userData.base = iceMat; (i === 0 ? parts.a : i === 1 ? parts.a : parts.b).add(m); });
    parts.teeth = new THREE.Group(); parts.teeth.position.y = 1; parts.teeth.scale.setScalar(.01); o.add(parts.teeth);
    for (let i = 0; i < 10; i++) { const t = i / 10 * 6.283, m = mesh(GEO.spike, core, [.1, .4, .1], [Math.cos(t) * .45, i % 2 ? .25 : -.25, Math.sin(t) * .45]); m.rotation.x = i % 2 ? Math.PI : 0; parts.teeth.add(m); }
    parts.teeth.add(mesh(GEO.ico, core, [.22, .22, .22]));
  } else if (type === 'lantern') {
    parts.twirl = new THREE.Group(); parts.twirl.position.y = 2.7; o.add(parts.twirl);
    for (let i = 0; i < 5; i++) { const t = i / 5 * 6.283, m = mesh(GEO.box, glassMat, [.06, 1.1, .06], [Math.cos(t) * .42, 0, Math.sin(t) * .42]); parts.twirl.add(m); }
    for (const y of [-.58, .58]) { const r = mesh(GEO.torus, glassMat, [.4, .4, .4], [0, y, 0]); r.rotation.x = Math.PI / 2; parts.twirl.add(r); }
    parts.twirl.add(mesh(GEO.spike, glassMat, [.2, .5, .2], [0, .85, 0]));
    core.color.copy(LAMPC); parts.flame = mesh(GEO.ico, core, [.26, .34, .26]); parts.twirl.add(parts.flame);
    parts.pool = new THREE.Mesh(DISC_G, poolDisc(LAMPC.clone().multiplyScalar(.6), .55)); parts.pool.rotation.x = -Math.PI / 2; parts.pool.position.y = .03; parts.pool.scale.setScalar(5.5); parts.pool.userData.skip = true; o.add(parts.pool);
  } else if (type === 'shiver') {
    parts.body = new THREE.Group(); o.add(parts.body);
    parts.body.add(mesh(GEO.tetra, glassMat, [.42, .52, .42], [0, 1, 0]), mesh(GEO.ico, glassMat, [.26, .26, .26], [0, 1.55, .05]), mesh(GEO.octa, core, [.07, .07, .07], [.09, 1.6, .25]), mesh(GEO.octa, core, [.07, .07, .07], [-.09, 1.6, .25]));
    for (const sd of [-1, 1]) { const e = mesh(GEO.spike, glassMat, [.08, .4, .08], [sd * .17, 1.86, 0]); e.rotation.z = -sd * .5; parts.body.add(e); const a = mesh(GEO.octa, glassMat, [.07, .4, .07], [sd * .42, 1.05, .1]); a.rotation.z = sd * .6; parts.body.add(a); }
  } else if (type === 'wraith') {
    parts.body = new THREE.Group(); o.add(parts.body);
    const robe = mesh(GEO.spike, glassMat, [1.25, 2.9, 1.25], [0, 1.45, 0]); parts.body.add(robe);
    parts.body.add(mesh(GEO.octa, glassMat, [.55, .7, .6], [0, 3.05, .05]), mesh(GEO.octa, core, [.09, .05, .05], [.12, 3.02, .5]), mesh(GEO.octa, core, [.09, .05, .05], [-.12, 3.02, .5]));
    parts.arm = new THREE.Group(); parts.arm.position.set(.7, 2.2, .2); parts.body.add(parts.arm);
    parts.arm.add(mesh(GEO.box, glassMat, [.08, 2.6, .08], [0, .2, 0]));
    const blade = mesh(GEO.octa, core, [.06, .9, .22], [-.55, 1.35, 0]); blade.rotation.z = 1.25; parts.arm.add(blade);
  } else if (type === 'knight') {
    parts.body = new THREE.Group(); o.add(parts.body);
    parts.body.add(mesh(GEO.hex, glassMat, [.95, 1.7, .8], [0, 1.65, 0]), mesh(GEO.octa, glassMat, [.55, .7, .55], [0, 3, 0]), mesh(GEO.box, core, [.5, .05, .1], [0, 3.02, .42]));
    for (const sd of [-1, 1]) { parts.body.add(mesh(GEO.ico, glassMat, [.5, .38, .5], [sd * 1.05, 2.45, 0]), mesh(GEO.box, glassMat, [.32, 1.2, .32], [sd * .45, .55, 0])); const sp = mesh(GEO.spike, glassMat, [.18, .55, .18], [sd * 1.15, 2.85, 0]); sp.rotation.z = -sd * .3; parts.body.add(sp); }
    parts.sword = new THREE.Group(); parts.sword.position.set(-1.1, 1.8, .3); parts.body.add(parts.sword);
    parts.sword.add(mesh(GEO.octa, glassMat, [.08, 1.4, .2], [0, 1.2, 0]), mesh(GEO.box, core, [.4, .05, .1], [0, 0, 0]));
    parts.shield = new THREE.Group(); parts.shield.position.set(.25, 1.75, 1.05); parts.body.add(parts.shield);
    const sh = new THREE.Mesh(GEO.box, iceMat); sh.scale.set(1.9, 3, .22); sh.userData.base = iceMat; parts.shield.add(sh);
    parts.shield.add(mesh(GEO.box, core, [1.95, .06, .26], [0, 1.35, 0]), mesh(GEO.box, core, [1.95, .06, .26], [0, -1.35, 0]), mesh(GEO.octa, core, [.2, .35, .15], [0, .2, .14]));
  } else if (type === 'echo') {
    buildLightless(parts, core, o, true);
  }
}
const lastAtk = { k: 'slash', t: -9 };
// one hound in a pack lunges at a time
function ff2Enemy(e, dt, dist) {
  const tx = P.pos.x - e.p.x, tz = P.pos.z - e.p.z;
  if (e.type === 'hound') {
    const b = e.parts.body; e.legT = (e.legT || 0) + dt * (e.v.length() * 1.6 + 2);
    e.parts.legs.forEach((l, i) => { l.rotation.x = Math.sin(e.legT + (i % 2 ? Math.PI : 0) + (i > 1 ? 1.2 : 0)) * .55; });
    if (e.st === 'move') {
      e.ang = (e.ang ?? Math.atan2(-tz, -tx)) + dt * .9 * (e.dirA || (e.dirA = Math.random() < .5 ? 1 : -1));
      steer(e, P.pos.x + Math.cos(e.ang) * 7.5, P.pos.z + Math.sin(e.ang) * 7.5, e.speed, dt); faceYaw(e, e.p.x + e.v.x, e.p.z + e.v.z, 8, dt); b.position.y = 0;
      if (e.t <= 0 && (G.houndTok || 0) <= 0 && dist < 12) { G.houndTok = 1.3; e.st = 'crouch'; e.t = .6; e.parts.line.visible = true; audio.warn(); }
    } else if (e.st === 'crouch') {
      e.v.multiplyScalar(Math.exp(-dt * 12)); faceYaw(e, P.pos.x, P.pos.z, 12, dt); b.position.y = -.25 * (1 - e.t / .6); e.core.color.lerp(WHITE, 1 - e.t / .6); e.parts.line.material.opacity = .25 + Math.abs(Math.sin(e.t * 30)) * .4;
      if (e.t <= 0) { e.st = 'lunge'; e.t = .42; e.parts.line.visible = false; e.didHit = false; e.v.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(27); audio.dash(); }
    } else if (e.st === 'lunge') {
      b.position.y = Math.sin((1 - e.t / .42) * Math.PI) * .9; if (!e.didHit && dist < 1.9 && P.pos.y < 2.5) { e.didHit = true; hurt(e.dmg * D(), e.p); }
      fx.spark(v1.set(e.p.x, .3, e.p.z), 2, SNOWC, 4, .1, 4, .4); if (e.t <= 0) { e.st = 'rest'; e.t = 1; b.position.y = 0; }
    } else { e.v.multiplyScalar(Math.exp(-dt * 5)); if (e.t <= 0) { e.st = 'move'; e.t = rnd(1.4, 3); } }
  } else if (e.type === 'mimic') {
    const A = e.parts.a, B2 = e.parts.b, T2 = e.parts.teeth;
    if (e.st === 'move') e.st = 'hide';
    if (e.st === 'hide') {
      e.v.set(0, 0, 0); A.rotation.z = lerp(A.rotation.z, 0, clamp(dt * 6, 0, 1)); B2.rotation.z = lerp(B2.rotation.z, 0, clamp(dt * 6, 0, 1)); T2.scale.setScalar(lerp(T2.scale.x, .01, clamp(dt * 8, 0, 1)));
      e.shim = (e.shim || rnd(1, 2)) - dt; if (e.shim <= 0) { e.shim = rnd(1.1, 2.2); fx.spark(v1.set(e.p.x + rnd(-.4, .4), rnd(.8, 1.9), e.p.z + rnd(-.4, .4)), 2, WHITE, .6, .06, 0, .6); }
      if (dist < 5 || e.hp < e.maxHp || G.hunt) { e.st = 'open'; e.t = .42; audio.crack(); }
    } else if (e.st === 'open') {
      const k = 1 - e.t / .42; A.rotation.z = k * .75; B2.rotation.z = -k * .75; T2.scale.setScalar(.01 + k); e.o.position.x += rnd(-.05, .05); faceYaw(e, P.pos.x, P.pos.z, 10, dt);
      if (e.t <= 0) { e.st = 'bite'; e.t = .36; e.didHit = false; e.v.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(22); audio.dash(); }
    } else if (e.st === 'bite') {
      if (!e.didHit && dist < 2.1 && P.pos.y < 2.6) { e.didHit = true; hurt(e.dmg * D(), e.p); }
      if (e.t <= 0) { e.st = 'chase'; e.t = 3.6; e.bt = .8; }
    } else if (e.st === 'chase') {
      steer(e, P.pos.x, P.pos.z, e.speed, dt); faceYaw(e, P.pos.x, P.pos.z, 7, dt); A.rotation.z = .5 + Math.sin(G.t * 9) * .15; B2.rotation.z = -A.rotation.z; e.bt -= dt;
      if (dist < 3 && e.bt <= 0) { e.st = 'open'; e.t = .32; }
      if (e.t <= 0 && !G.hunt) { e.st = 'hide'; e.hp = Math.max(e.hp, 1); e.maxHp2 = e.hp; }
    }
    if (e.st === 'hide' && e.maxHp2 !== undefined) { if (e.hp < e.maxHp2) { e.st = 'open'; e.t = .3; } }
  } else if (e.type === 'lantern') {
    const away = G.hunt ? (dist < 6 ? -1 : dist > 9 ? 1 : 0) : dist < 15 ? -1 : dist > 20 ? 1 : 0, a = e.phase * .5;
    steer(e, e.p.x + tx / (dist || 1) * away * 6 + Math.cos(a) * 4, e.p.z + tz / (dist || 1) * away * 6 + Math.sin(a) * 4, e.speed, dt);
    e.parts.twirl.position.y = 2.7 + Math.sin(e.phase * 2) * .3; e.parts.flame.scale.set(.26, .34 + Math.sin(G.t * 13) * .05, .26); e.parts.pool.material.opacity = .45 + Math.sin(G.t * 7 + e.phase) * .08;
  } else if (e.type === 'shiver') {
    const b = e.parts.body; b.position.y = Math.abs(Math.sin(e.phase * 7)) * .2;
    if (e.st === 'move') {
      e.ang = (e.ang ?? rnd(6.283)) + dt * 1.6; steer(e, P.pos.x + Math.cos(e.ang) * 7, P.pos.z + Math.sin(e.ang) * 7, e.speed, dt); faceYaw(e, P.pos.x, P.pos.z, 9, dt);
      if (e.t <= 0 && dist < 16) { e.st = 'copy'; e.t = .65; e.copy = G.t - lastAtk.t < 6 ? lastAtk.k : 'slash'; audio.warn(); fx.ring(e.p, .3, 2.5, .6, e.copy === 'slash' ? WHITE : CHILLC); }
    } else if (e.st === 'copy') {
      e.v.multiplyScalar(Math.exp(-dt * 10)); faceYaw(e, P.pos.x, P.pos.z, 12, dt); e.core.color.lerp(WHITE, 1 - e.t / .65); b.rotation.z = Math.sin(G.t * 40) * .1;
      if (e.t <= 0) {
        b.rotation.z = 0;
        if (e.copy === 'shot') { center(e, v1); audio.orb(); const base = leadAim(v1, 20, .6); for (let i = -2; i <= 2; i++) { const o = orb(v1, base.clone().applyAxisAngle(UPV, i * .14).multiplyScalar(20), e.dmg); o.chill = true; o.l = 2.5; } e.st = 'rest'; e.t = .8; }
        else { e.st = 'cut'; e.t = .3; e.didHit = false; e.v.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(24); audio.slash(0, false); }
      }
    } else if (e.st === 'cut') {
      if (Math.random() < .6) fx.spark(v1.set(e.p.x, 1, e.p.z), 2, WHITE, 3, .06, 0, .3);
      if (!e.didHit && dist < 2.3 && P.pos.y < 2.4) { e.didHit = true; hurt(e.dmg * D(), e.p); fx.star(v1.set(P.pos.x, 1.4, P.pos.z), 3, WHITE, .1); }
      if (e.t <= 0) { e.st = 'rest'; e.t = .7; }
    } else { e.v.multiplyScalar(Math.exp(-dt * 6)); if (e.t <= 0) { e.st = 'move'; e.t = rnd(1.8, 3); } }
  } else if (e.type === 'wraith') {
    const b = e.parts.body;
    if (Math.random() < dt * (e.ghost ? 40 : 14)) fx.spark(v1.set(e.p.x + rnd(-.9, .9), rnd(.2, 3), e.p.z + rnd(-.9, .9)), 1, SNOWC, 2.5, .13, -.5, .6);
    if (e.st === 'move') { e.st = 'drift'; e.ghost = true; }
    b.visible = !e.ghost || (e.st === 'form' && Math.sin(G.t * 50) > -.4);
    if (e.st === 'drift') {
      const sw = Math.sin(e.phase * 1.3) * 3; steer(e, P.pos.x + Math.cos(e.phase) * sw, P.pos.z + Math.sin(e.phase) * sw, dist > 3 ? e.speed : 0, dt); faceYaw(e, P.pos.x, P.pos.z, 8, dt);
      if (dist < 3.8 && e.t <= 0) { e.st = 'form'; e.t = .7; audio.warn(); fx.ring(e.p, 3, .4, .7, SNOWC); e.parts.arm.rotation.z = 0; }
    } else if (e.st === 'form') {
      e.v.multiplyScalar(Math.exp(-dt * 10)); faceYaw(e, P.pos.x, P.pos.z, 10, dt); e.parts.arm.rotation.x = -(1 - e.t / .7) * 1.6; e.core.color.lerp(WHITE, 1 - e.t / .7);
      if (e.t <= 0) { e.ghost = false; e.st = 'swing'; e.t = .25; e.didHit = false; audio.slash(1, true); }
    } else if (e.st === 'swing') {
      e.parts.arm.rotation.x = lerp(-1.6, 1.2, 1 - e.t / .25);
      if (!e.didHit && dist < 4 && P.pos.y < 3) { const f = (tx * Math.sin(e.yaw) + tz * Math.cos(e.yaw)) / (dist || 1); if (f > .1) { e.didHit = true; hurt(e.dmg * D(), e.p); } }
      if (e.t <= 0) { e.st = 'solid'; e.t = 1.4; }
    } else if (e.st === 'solid') { e.ghost = false; e.v.multiplyScalar(Math.exp(-dt * 6)); e.parts.arm.rotation.x = lerp(e.parts.arm.rotation.x, 0, clamp(dt * 4, 0, 1)); if (e.t <= 0) { e.st = 'drift'; e.ghost = true; e.t = rnd(1, 1.8); fx.spark(v1.set(e.p.x, 1.6, e.p.z), 26, SNOWC, 5, .14, 0, .6); } }
  } else if (e.type === 'knight') {
    const fast = e.shieldOff, sp = fast ? 7.5 : e.speed, tell = fast ? .38 : .75;
    if (e.st === 'move') { steer(e, P.pos.x, P.pos.z, dist < 3 ? 0 : sp, dt); faceYaw(e, P.pos.x, P.pos.z, fast ? 7 : 1.4, dt); if (dist < 4.4 && e.t <= 0) { e.st = 'raise'; e.t = tell; audio.warn(); } }
    else if (e.st === 'raise') { e.v.multiplyScalar(Math.exp(-dt * 10)); faceYaw(e, P.pos.x, P.pos.z, fast ? 6 : 2, dt); e.parts.sword.rotation.x = -(1 - e.t / tell) * 2; e.core.color.lerp(WHITE, 1 - e.t / tell); if (e.t <= 0) { e.st = 'strike'; e.t = .22; e.didHit = false; audio.slash(0, true); } }
    else if (e.st === 'strike') {
      e.parts.sword.rotation.x = lerp(-2, 1, 1 - e.t / .22);
      if (!e.didHit && dist < 4.8 && P.pos.y < 3) { const f = (tx * Math.sin(e.yaw) + tz * Math.cos(e.yaw)) / (dist || 1); if (f > .2) { e.didHit = true; hurt(e.dmg * D(), e.p); } }
      if (e.t <= 0) { e.st = 'rest'; e.t = fast ? .5 : 1.2; }
    } else { e.v.multiplyScalar(Math.exp(-dt * 6)); e.parts.sword.rotation.x = lerp(e.parts.sword.rotation.x, 0, clamp(dt * 5, 0, 1)); if (e.t <= 0) { e.st = 'move'; e.t = fast ? rnd(.2, .6) : rnd(.6, 1.4); } }
  } else if (e.type === 'echo') {
    lightlessPose(e, dt);
    const B = G.boss;
    if (!B || B.dead || !(B.echoT > 0)) { echoPoof(e); return; }
    if (e.st === 'move') { steer(e, P.pos.x, P.pos.z, dist < 6 ? 0 : e.speed, dt); faceYaw(e, P.pos.x, P.pos.z, 4, dt); if (dist < 7 && e.t <= 0) { e.st = 'wind'; e.t = .6; } }
    else if (e.st === 'wind') { e.v.multiplyScalar(Math.exp(-dt * 8)); e.swing = 1 - e.t / .6; if (e.t <= 0) { e.st = 'rest'; e.t = 1.4; e.swing = 0; if (dist < 7.5 && P.pos.y < 3) hurt(e.dmg * D(), e.p); fx.spark(v1.set(e.p.x, 2, e.p.z), 20, CHILLC, 9, .1, 0, .5); } }
    else { e.v.multiplyScalar(Math.exp(-dt * 6)); if (e.t <= 0) { e.st = 'move'; e.t = rnd(.5, 1.2); } }
  }
}
function echoPoof(e) { if (e.dead) return; e.dead = true; scene.remove(e.o); fx.spark(v1.set(e.p.x, 5, e.p.z), 40, CHILLC, 6, .14, 0, .8); fx.ring(e.p, 3, .3, .4, CHILLC); }
// Part II rooms: each area has its own roster, and each area's first chapter is calm
function genFF2Room(c) {
  const k = Math.floor((c - 1) / 5), st = (c - 1) % 5;
  const pool = [['hound', 'mimic', 'hound'], ['mimic', 'lantern', 'shiver', 'wraith'], ['hound', 'wraith', 'knight']][k];
  const open = pool.filter(t => !(t === 'knight' && st < 1) && !(t === 'wraith' && k === 1 && st < 1) && !(t === 'shiver' && st < 1));
  const W = { hound: 1.2, mimic: 1.4, lantern: .9, shiver: 1.1, wraith: 1.7, knight: 2.6 };
  const size = st === 0 ? 5 + k * 1.5 : Math.min(7 + c * .55, 16), n = st === 0 ? 2 : c > 9 ? 4 : 3, out = [];
  for (let p = 0; p < n; p++) {
    const o = {}; let left = size * (.8 + p * .13);
    if (k === 0 && p === 0) o.hound = 3;
    if (k === 1 && p === 0) o.lantern = 1;
    while (left > 0) { const t = open[Math.floor(rnd(open.length))]; o[t] = (o[t] || 0) + (t === 'hound' ? 2 : 1); left -= W[t] * (t === 'hound' ? 2 : 1); }
    if (o.lantern > 2) o.lantern = 2;
    if (o.knight > (p ? 2 : 1)) o.knight = p ? 2 : 1;
    out.push(o);
  }
  return out;
}

/* ---------- Frostbitten Hold: Aftershock kills freeze solid, then burst ---------- */
const statueMat = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, metalness: .3, roughness: .05, transparent: true, opacity: .82, emissive: 0x2a6a9a, flatShading: true, envMapIntensity: 2.4 });
function freezeStatue(e) {
  e.statue = true; e.o.traverse(m => { if (m.isMesh && m.material !== e.core && !m.userData.skip) m.material = statueMat; });
  e.o.scale.setScalar(1.04); const n = ff2.statues.length;
  ff2.statues.push({ e, t: .45 + Math.min(n, 8) * .09 }); G.frozenN = (G.frozenN || 0) + 1; G.frozenShow = 2.2;
  center(e, v1); fx.spark(v1, 16, CHILLC, 4, .1, 0, .7); fx.ring(e.p, 2.5, .4, .35, CHILLC); audio.freeze();
  if (evOk()) { ev2.frozen++; ev2Check(); }
}
function updateStatues(dt) {
  for (let i = ff2.statues.length - 1; i >= 0; i--) {
    const s = ff2.statues[i]; s.t -= dt; const e = s.e;
    if (s.t > 0) { if (Math.random() < .3) fx.spark(center(e, v1), 1, WHITE, 1, .05, 0, .4); continue; }
    ff2.statues.splice(i, 1); scene.remove(e.o);
    const c = center(e, new THREE.Vector3()); audio.crack(); fx.burst(c, 22, CHILLC, 12, .24); fx.spark(c, 26, SNOWC, 10, .1, 6, .8); fx.ring(e.p, .5, 4.5, .35, CHILLC); fx.star(c, 4, ICE, .14); floorShock(e.p, .3);
    const dmg = e.maxHp * .4;
    for (const o of enemies) { if (o.dead || o.spawn > 0 || o === e) continue; if (Math.hypot(o.p.x - e.p.x, o.p.z - e.p.z) < 4 + o.r) damage(o, o.boss !== undefined ? Math.min(dmg, 260) : dmg, { strike: true, thaw: o.boss !== undefined }); }
  }
}
function clearStatues() { ff2.statues.forEach(s => scene.remove(s.e.o)); ff2.statues.length = 0; }

/* ---------- things you can break or light by hitting them ---------- */
// slashes, shots and bolts all check these: cave crystals, thin-ice panels, and the Long Night's crystals
function ff2Hit(origin, dir, range, cone) {
  if (!isFF2()) return;
  const test = (x, y, z, r) => { v3.set(x - origin.x, y - origin.y, z - origin.z); const d = v3.length(); if (d - r > range) return false; if (cone !== undefined) { v3.y = 0; const fl = v3.length(); return fl < r + .5 || v3.normalize().dot(v2.set(dir.x, 0, dir.z).normalize()) > cone; } const t = v3.dot(dir); if (t < 0) return false; return v3.lengthSq() - t * t < r * r; };
  for (const L of ff2.lamps) if (!L.lit && lampLive(L) && test(L.x, 1.5, L.z, 1.6)) lightLamp(L);
  for (const p of ff2.panels) if (!p.broken && p.pocket.on && G.walk && test(p.p.x, p.p.y, p.p.z, 2.2)) breakPanel(p);
  for (const q of ff2.pylons) if (!q.lit && test(q.x, 3, q.z, 1.8)) lightPylon(q);
}
function breakPanel(p) {
  p.broken = true; p.pane.visible = false; p.shrine.visible = true; audio.shatter(8); audio.chime();
  fx.burst(p.p, 30, CHILLC, 10, .22); fx.spark(p.p, 30, SNOWC, 8, .1, 6, .8); fx.flash(p.p, LAMPC, 60, .3);
  banner('HIDDEN CHAMBER', 'A SHRINE BEHIND THE ICE'); earn(10);
  if (evOk()) { ev2.ch[p.id] = 1; ev2Check(); }
}

/* ---------- moving between areas ---------- */
function ff2Exit() {
  // called when the area boss is beaten and the upgrade is picked: the way on opens, and you walk into it
  const k = G.act - FF2; G.mode = 'play'; lock(); G.waitExit = k === 1 ? 'hole' : 'portal'; G.pulses = []; G.pulse = 0;
  if (k === 1) { caveIn(); hint('The ice is giving way. Walk into the hole.'); }
  else { openPortal(); hint('Walk into the aurora.'); }
}
function caveIn() {
  // a spiral of cracks races out from the centre, then the middle falls through
  const cm = new THREE.MeshBasicMaterial({ color: new THREE.Color(.5, 1.1, 2), transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  for (let i = 0; i < 46; i++) { const k = i / 46, a = k * 6.283 * 2.2, r = k * 9; const s = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .08), cm); s.rotation.set(-Math.PI / 2, 0, -(a + 1.3)); s.position.set(Math.cos(a) * r, .025, Math.sin(a) * r); s.visible = false; arena.add(s); later(k * 2, () => { s.visible = true; audio.tick(false); fx.spark(s.position, 2, SNOWC, 3, .08, 4, .5); }); }
  audio.crack(); addTrauma(.3);
  later(2.1, () => {
    const hole = new THREE.Group(); arena.add(hole); ff2.hole = hole;
    const dark = new THREE.Mesh(new THREE.CircleGeometry(4.2, 40), new THREE.MeshBasicMaterial({ color: 0x000206 })); dark.rotation.x = -Math.PI / 2; dark.position.y = .04; hole.add(dark);
    const glow = new THREE.Mesh(new THREE.RingGeometry(3.6, 5.2, 48), glowDisc(new THREE.Color(.4, 1, 1.9), .6)); glow.rotation.x = -Math.PI / 2; glow.position.y = .05; hole.add(glow);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 40, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a5a88, metalness: .2, roughness: .15, side: THREE.BackSide, emissive: 0x0a2a4a, flatShading: true })); shaft.position.y = -20; hole.add(shaft);
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, m = new THREE.Mesh(GEO.spike, iceMat); m.scale.set(.6, rnd(.8, 1.6), .6); m.position.set(Math.cos(a) * 4.6, .2, Math.sin(a) * 4.6); m.rotation.set(Math.sin(a) * .6, 0, -Math.cos(a) * .6); hole.add(m); }
    audio.shatter(16); addTrauma(.7); floorShock(v1.set(0, 0, 0), 2); fx.burst(v1.set(0, .5, 0), 60, CHILLC, 14, .34, UPV); fx.spark(v1, 80, SNOWC, 12, .14, 8, 1.2);
    banner('THE ICE GIVES WAY', 'FROZEN SEA'); G.holeOpen = true;
  });
}
function openPortal() {
  const g = new THREE.Group(), z = -(lim() - 4); g.position.set(0, 3.6, z); arena.add(g); ff2.portal = g; g.scale.setScalar(.01);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3.4, 48), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: beamT },
    vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float uT;varying vec2 vU;void main(){vec2 c=vU-.5;float r=length(c)*2.;float a=atan(c.y,c.x);float s=sin(a*5.+r*9.-uT*3.)*.5+.5;vec3 col=mix(vec3(.2,1.3,.7),vec3(1.1,.45,1.5),s)*(1.2-r)+vec3(1.)*pow(1.-r,6.)*1.5;float al=smoothstep(1.,.85,r);gl_FragColor=vec4(col*al,al);}',
  }));
  g.add(disc);
  for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(3.5 + i * .3, .05, 6, 64), new THREE.MeshBasicMaterial({ color: (i % 2 ? AURP : AURG).clone() })); t.userData.sp = (i % 2 ? -1 : 1) * (.6 + i * .3); g.add(t); }
  audio.chime(); audio.warn(); banner('AN AURORA OPENS', 'ICE CAVES'); G.portalOpen = true;
  // crack the back wall open around it
  fx.burst(v1.set(0, 3, z), 40, CHILLC, 12, .3); audio.shatter(14); addTrauma(.4);
}
function ff2ExitTick(real) {
  if (!G.waitExit || G.mode !== 'play') return;
  if (G.waitExit === 'hole' && G.holeOpen) {
    if (Math.random() < .3) fx.spark(v1.set(rnd(-4, 4), .2, rnd(-4, 4)), 1, CHILLC, 2, .08, -6, .6);
    if (Math.hypot(P.pos.x, P.pos.z) < 3.4 && P.pos.y < 1) startDrop();
  }
  if (G.waitExit === 'portal' && ff2.portal) {
    const g = ff2.portal; g.scale.setScalar(Math.min(1, g.scale.x + real * .8)); g.children.forEach(c => { if (c.userData.sp) c.rotation.z += c.userData.sp * real; }); g.lookAt(P.pos.x, 3.6, P.pos.z);
    for (let i = 0; i < 2; i++) { const a = rnd(6.283), r = rnd(5, 12); fx.jet(v1.set(g.position.x + Math.cos(a) * r, rnd(.5, 7), g.position.z + Math.sin(a) * r), 1, v2.set(-Math.cos(a), 0, -Math.sin(a)), .3, i ? AURG : AURP, r * 1.4, .1, .7, 0, 0); }
    if (Math.hypot(P.pos.x - g.position.x, P.pos.z - g.position.z) < 3.4 && P.pos.y < 6) startPortal();
  }
}
function startDrop() {
  G.waitExit = null; G.holeOpen = false; G.mode = 'trans'; G.fadeTo = 0; clearKeys(); P.vel.set(0, 0, 0);
  ff2.drop = { t: 0, swapped: false, y0: P.pos.y }; audio.icefall(); audio.dash();
  if (evOk() && !ev2.drop) { ev2.drop = true; ev2Check(); }
}
function startPortal() {
  G.waitExit = null; G.portalOpen = false; G.mode = 'trans'; clearKeys(); P.vel.set(0, 0, 0);
  ff2.port = { t: 0, swapped: false }; audio.heat(); audio.chime();
  if (evOk() && !ev2.portal) { ev2.portal = true; ev2Check(); }
}
function ff2TransTick(real) {
  const d = ff2.drop;
  if (d) {
    d.t += real; const T = d.t;
    // you fall through the shaft: snow and shards rush up past you, the sky shrinks to a circle above, then you land in the cave
    if (!d.swapped) { P.pos.y = -T * T * 18; P.pitch = lerp(P.pitch, -.35, clamp(real * 2, 0, 1)); }
    for (let i = 0; i < 6; i++) fx.spark(v1.set(P.pos.x + rnd(-3.5, 3.5), P.pos.y + rnd(-6, 2), P.pos.z + rnd(-3.5, 3.5)), 1, i % 2 ? SNOWC : CHILLC, 0, .1, -60, .5);
    if (Math.random() < .3) fx.burst(v1.set(P.pos.x + rnd(-3, 3), P.pos.y - 4, P.pos.z + rnd(-3, 3)), 1, CHILLC, 2, .12, v2.set(0, 30, 0));
    trauma = Math.max(trauma, .12);
    if (!d.swapped && T > 1.1) {
      d.swapped = true; clearWorld(); buildArena(G.act); audio.setKey(G.act, 0); { const st = G.walk ? G.walk.start : { x: 0, z: 0 }; P.pos.set(st.x, 26, st.z); P.yaw = G.walk ? Math.atan2(-(G.walk.nodes[1].x - st.x), -(G.walk.nodes[1].z - st.z)) : 0; } ff2Stage();
      d.ys = 26; d.t1 = T;
    }
    if (d.swapped) {
      const k = clamp((T - d.t1) / 1.4, 0, 1); P.pos.y = lerp(d.ys, 0, 1 - (1 - k) ** 2); P.pitch = lerp(P.pitch, 0, clamp(real * 3, 0, 1));
      if (k >= 1) {
        ff2.drop = null; P.pos.y = 0; P.vel.set(0, 0, 0); audio.land(); addTrauma(.35); fx.ring(P.pos, .4, 5, .5, CHILLC); fx.spark(v1.set(P.pos.x, .3, P.pos.z), 50, SNOWC, 7, .14, 4, .9); fx.burst(v1, 12, CHILLC, 6, .14, UPV);
        G.mode = 'play'; lock(); startRoom();
      }
    }
    updateCamera(real); return true;
  }
  const p = ff2.port;
  if (p) {
    p.t += real; const T = p.t;
    // step through: a white-out and a roar of wind, then you are standing on the peak
    post.uWhite.value = T < .45 ? T / .45 : p.swapped ? Math.max(0, 1 - (T - p.t1) / 1.3) : 1;
    P.pos.z -= real * 4;
    if (!p.swapped && T > .55) { p.swapped = true; p.t1 = T; clearWorld(); buildArena(G.act); audio.setKey(G.act, 0); { const st = G.walk ? G.walk.start : { x: 0, z: 16 }; P.pos.set(st.x, 0, st.z); P.yaw = G.walk ? Math.atan2(-(G.walk.nodes[1].x - st.x), -(G.walk.nodes[1].z - st.z)) : 0; } P.pitch = .05; ff2Stage(); audio.slam(); }
    if (p.swapped && T - p.t1 > 1.3) { ff2.port = null; post.uWhite.value = 0; G.mode = 'play'; lock(); startRoom(); }
    updateCamera(real); return true;
  }
  return false;
}

/* ---------- ambience and small touches ---------- */
function ff2Ambient(real, dtW) {
  const k = G.act - FF2;
  G.amb = (G.amb || 2) - real;
  if (G.amb <= 0) {
    if (k === 0) { G.amb = rnd(9, 17); audio.groan(); }
    else if (k === 1) { G.amb = rnd(2.5, 6); audio.drip(); }
    else { G.amb = rnd(4, 8); audio.wind(); }
  }
  if (k === 0) {
    ff2.shadows.forEach(m => { const u = m.userData; u.a += u.sp * dtW; m.position.set(Math.cos(u.a) * u.r, .012, Math.sin(u.a) * u.r); m.rotation.z = u.a + 1.57; });
    ff2.lights.forEach(m => { const u = m.userData; if (!u.fixed) { u.a += u.sp * dtW; m.position.set(Math.cos(u.a) * u.r, .016, Math.sin(u.a) * u.r); } m.material.opacity = (.35 + .3 * Math.sin(G.t * 1.3 + u.ph)) * .8; });
  }
  if (k === 1) {
    // light: lit crystals glow and pool warm light; dark caves get darker and frost creeps in at the edges
    let litN = 0;
    for (const L of ff2.lamps) {
      const live = lampLive(L); if (L.lit && L.burn > 0) { L.burn -= real; if (L.burn <= 0) { L.lit = false; fx.spark(v1.set(L.x, 2, L.z), 14, LAMPD, 3, .1, 0, .6); } }
      L.k = lerp(L.k, L.lit ? 1 : 0, clamp(real * 4, 0, 1)); if (L.lit) litN++;
      L.core.color.copy(LAMPD).lerp(LAMPC, L.k * (1 - (L.drain || 0) / 7 * .7)).multiplyScalar(live ? 1 : .4); L.pool.material.opacity = L.k * (.42 + Math.sin(G.t * 3 + L.x) * .05);
      if (!L.lit && live && Math.random() < real * .5) fx.spark(v1.set(L.x + rnd(-.5, .5), rnd(1, 3), L.z + rnd(-.5, .5)), 1, LAMPC, .4, .05, 0, .5);
    }
    G.litN = litN;
    const wisps = enemies.filter(e => e.type === 'lantern' && !e.dead).length;
    const want = clamp(.42 - litN * .07 - wisps * .06 + (G.darkK || 0), .05, .85);
    post.uDark.value = lerp(post.uDark.value, want, clamp(real * 2, 0, 1));
    if (post.uDark.value > .6) post.uFrost.value = Math.max(post.uFrost.value, (post.uDark.value - .6) * .8);
    ff2.walls.forEach(w => { if (w.meltGo && !w.gone) { w.melt = Math.min(1, w.melt + real * .55); drawWall(w); if (Math.random() < real * 30) { const a = rnd(6.283); fx.spark(v1.set(Math.cos(a) * w.r, rnd(0, 4), Math.sin(a) * w.r), 2, CHILLC, 2, .1, 4, .6); } if (w.melt >= 1) w.gone = true; } });
    if (G.limT) G.lim = Math.min(G.limT, lerp(G.lim, G.limT, clamp(real * 1.2, 0, 1)) + real * .5);
  } else post.uDark.value = lerp(post.uDark.value, G.eclipseK || 0, clamp(real * 2, 0, 1));
  if (k === 2) {
    // wind across the peak, and breath fog when you stand still
    if (G.mode === 'play' && !holding) { P.pos.x += real * .9; }
    if (ff2.rib) { const r = ff2.rib; r.pts.forEach((q, i) => { QE.setFromEuler(new THREE.Euler(Math.sin(G.t * 6 + q.ph) * .5, .3, Math.sin(G.t * 9 + q.ph) * .3)); MM.compose(q.p, QE, v2.set(1, 1, 1)); r.im.setMatrixAt(i, MM); }); r.im.instanceMatrix.needsUpdate = true; }
    G.breathT = (G.breathT || 0) - real;
    if (G.breathT <= 0 && G.mode === 'play' && P.vel.lengthSq() < .5) { G.breathT = 2.4; const q = v1.set(0, -.15, -.55).applyQuaternion(camera.quaternion).add(camera.position); fx.jet(q, 6, aimDir(v2), .25, new THREE.Color(.5, .55, .6), .8, .14, 1.1, 5, -.3); }
  }
}

/* ---------- Part II bosses ---------- */
BOSSES[MAIN + 5] = BOSSES[MAIN + 4]; // the Rift slot (Duo uses its own bosses)
BOSSES.push(
  { name: 'THE DEEP', type: 0, ev2: 0, hp: 8600, r: 1.9, moves: ['bite', 'laser', 'dive', 'arc', 'roar', 'bite', 'summon', 'dive', 'laser', 'roar'] },
  { name: 'LIGHTLESS', type: 1, ev2: 1, hp: 15000, r: 2.4, moves: ['swipe', 'blink', 'hands', 'drip', 'swipe', 'devour', 'tide', 'grasp', 'blink', 'echo', 'hands', 'lightsout', 'summon', 'drip', 'tide'] },
  { name: 'THE LONG NIGHT', type: 2, ev2: 2, hp: 19000, r: 5.6, moves: ['starfall', 'constellation', 'aurora', 'eclipse', 'moonfall', 'orbs', 'constellation', 'starfall', 'dawn', 'aurora', 'summon', 'moonfall'] },
);
BOSS_FX[MAIN + 5] = BOSS_FX[MAIN + 4];
BOSS_FX.push({ c: 0x6fd8ff, orb: 'icicle', tg: -5 }, { c: 0xd8e6ff, orb: 'shard', tg: -6 }, { c: 0xffe6a8, orb: 'flake', tg: 0 });
const FF2_SUMMON = [['hound', 'hound', 'mimic'], ['shiver', 'wraith', 'shiver'], ['knight', 'hound', 'hound', 'wraith']];
const SIG2 = { bite: 'JAWS', laser: 'ABYSSAL BEAM', roar: 'ROAR OF THE DEEP', dive: 'DIVE BOMB', arc: 'THE DEEP SURFACES', breach: 'BREACH', undertow: 'UNDERTOW', pressure: 'PRESSURE RING', swipe: '', grasp: 'GRASP', lightsout: 'LIGHTS OUT', echo: 'ECHO', blink: 'SHADOW STEP', hands: 'NIGHT HANDS', devour: 'DEVOUR THE LIGHT', drip: 'INK RAIN', tide: 'THE DARK TIDE — STAND IN THE LIGHT', constellation: 'CONSTELLATION', moonfall: 'MOONFALL', aurora: 'AURORA CURTAIN', starfall: 'STARFALL', eclipse: 'ECLIPSE', dawn: 'DAWN DENIED', orbs: '', summon: '' };
const nightMat = () => new THREE.ShaderMaterial({
  uniforms: { uT: beamT, uF: { value: 0 } },
  vertexShader: 'varying vec3 vP,vN,vV;void main(){vP=position;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
  fragmentShader: `uniform float uT,uF;varying vec3 vP,vN,vV;float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5);}
   void main(){vec3 g=floor(vP*7.+vec3(0.,uT*.12,0.));float s=step(.985,h(g));float tw=.5+.5*sin(uT*3.+h(g+1.)*40.);
    float neb=.5+.5*sin(vP.y*1.3+vP.x*.7+uT*.2);vec3 c=mix(vec3(.01,.012,.04),vec3(.06,.03,.14),neb*.6)+vec3(1.,.95,.85)*s*tw*1.6;
    float f=pow(1.-abs(dot(normalize(vN),vV)),3.);c+=vec3(.15,.2,.45)*f;c=mix(c,vec3(1.1),uF);gl_FragColor=vec4(c,1.);}`,
});
function lightlessPose(e, dt) {
  const p = e.parts, w = e.swing || 0, walk = e.v.length() > .5;
  e.walkT = (e.walkT || 0) + dt * (walk ? 3.2 : .6);
  p.legs.forEach((l, i) => { l.rotation.x = walk ? Math.sin(e.walkT + i * Math.PI) * .35 : 0; });
  p.arms.forEach(a => { a.sh.rotation.x = -w * 2.2 + Math.sin(e.walkT + a.sd) * .08; a.el.rotation.x = -w * .8 - .15; a.sh.rotation.z = a.sd * (.12 + w * .35); });
  if (Math.random() < dt * 8) { const a = p.arms[Math.random() < .5 ? 0 : 1]; a.hand.getWorldPosition(v1); fx.spark(v1, 1, CHILLC, .6, .08, 1.5, .9); }
}
const DEEP_BEAMS = [];
function hideDeep() { if (DEEP_BEAMS.some(b => b.visible)) audio.laser(false); DEEP_BEAMS.forEach(b => { b.visible = false; }); DEEP_BEAMS.length = 0; clearHoles(); }
const deepMat = new THREE.MeshStandardMaterial({ color: 0x2f6890, metalness: .5, roughness: .28, emissive: 0x0c2c46, envMapIntensity: 1.8, flatShading: true });
const deepBelly = new THREE.MeshStandardMaterial({ color: 0x7fa6c2, metalness: .3, roughness: .4, emissive: 0x0c2438, flatShading: true });
const deepPlate = new THREE.MeshStandardMaterial({ color: 0x9fd0ee, metalness: .4, roughness: .12, flatShading: true, emissive: 0x123a58, envMapIntensity: 2.2 });
const deepFin = new THREE.MeshStandardMaterial({ color: 0x3f7aa0, metalness: .3, roughness: .25, emissive: 0x0a2840, side: THREE.DoubleSide, transparent: true, opacity: .88 });
KEEP.add(deepMat); KEEP.add(deepBelly); KEEP.add(deepPlate); KEEP.add(deepFin);
const DEEP_SEG = 14, DEEP_GAP = 1.75, DSPH = new THREE.IcosahedronGeometry(1, 1);
const finGeo = (len, w) => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(len * .4, w * 1.1, len, w * .35); s.lineTo(len * .78, 0); s.lineTo(len, -w * .25); s.quadraticCurveTo(len * .45, -w * .2, 0, 0); return new THREE.ExtrudeGeometry(s, { depth: .04, bevelEnabled: false, curveSegments: 8 }); };
function buildDeep(parts, core, o) {
  // a sea leviathan of dark ice: a smooth armoured body, glowing gill rows, pectoral fins, a fan tail,
  // and a long head with a frill of ice spikes and a jaw that opens wide enough to fire a beam
  parts.segs = []; const gm = new THREE.MeshBasicMaterial({ color: new THREE.Color(.35, 1.4, 2.4) }); parts.gm = gm;
  const add = (g, geo, mat, p, s, r) => { const m = new THREE.Mesh(geo, mat); if (mat === deepMat || mat === deepPlate || mat === deepBelly) m.userData.base = mat; m.position.set(...p); m.scale.set(...s); if (r) m.rotation.set(...r); g.add(m); return m; };
  for (let i = 0; i < DEEP_SEG; i++) {
    const g = new THREE.Group(), k = i / (DEEP_SEG - 1), s = i === 0 ? 1.45 : 1.5 * (1 - k * .72); o.add(g); g.userData.s = s * 1.35; g.scale.setScalar(1.35);
    if (i > 0) {
      add(g, DSPH, deepMat, [0, 0, 0], [1.15 * s, 1 * s, 1.35 * s]);
      add(g, DSPH, deepBelly, [0, -.35 * s, .1], [.95 * s, .7 * s, 1.2 * s]);
      add(g, GEO.spike, deepPlate, [0, .95 * s, -.2 * s], [.35 * s, 1.1 * s, .5 * s], [-.7, 0, 0]);
      for (const sd of [-1, 1]) for (let j = 0; j < 3; j++) { const l = new THREE.Mesh(GEO.octa, gm); l.scale.set(.09, .14, .26); l.position.set(sd * 1.08 * s, (j - 1) * .3 * s, (j - 1) * .45 * s); g.add(l); }
      if (i === 2) for (const sd of [-1, 1]) { const f = new THREE.Mesh(finGeo(2.4, .9), deepFin); f.position.set(sd * 1.2 * s, -.3, 0); f.rotation.set(0, sd > 0 ? -Math.PI / 2 - .3 : Math.PI / 2 + .3, sd * -.5); f.scale.x = 1; g.add(f); (parts.fins || (parts.fins = [])).push({ f, sd }); }
      if (i === DEEP_SEG - 1) { const t = new THREE.Mesh(finGeo(3.2, 1.8), deepFin); t.rotation.set(0, Math.PI / 2, Math.PI / 2); t.position.set(0, 0, -.6); g.add(t); const t2 = t.clone(); t2.rotation.z = -Math.PI / 2; g.add(t2); parts.tail = g; }
    } else {
      // head
      add(g, DSPH, deepMat, [0, .1, .7], [1.25, .9, 2]);
      add(g, GEO.octa, deepPlate, [0, .6, 1.2], [.75, .45, 1.9]);
      add(g, GEO.octa, deepMat, [0, .05, 2.6], [.75, .5, 1.7]);
      for (const sd of [-1, 1]) {
        add(g, GEO.box, deepPlate, [sd * .78, .72, 1.6], [.4, .25, 1.5], [.1, sd * .25, sd * .2]);
        const horn = add(g, new THREE.ConeGeometry(.22, 2.6, 6), deepPlate, [sd * .7, .9, -.3], [1, 1, 1], [-1.9, 0, sd * .5]);
        const ey = new THREE.Mesh(GEO.ico, core); ey.scale.setScalar(.24); ey.position.set(sd * .82, .45, 2.2); g.add(ey);
        const pu = new THREE.Mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: 0x000000 })); pu.scale.set(.06, .17, .06); pu.position.set(sd * .99, .45, 2.3); g.add(pu);
        for (let t = 0; t < 7; t++) { const tt = new THREE.Mesh(GEO.spike, iceMat); tt.scale.set(.09, .32, .09); tt.rotation.x = Math.PI; tt.position.set(sd * (.62 - t * .06), -.25, 1.2 + t * .38); g.add(tt); }
      }
      for (let i2 = 0; i2 < 9; i2++) { const a = -1.3 + i2 / 8 * 2.6, sp = new THREE.Mesh(GEO.spike, iceMat); sp.scale.set(.16, 1.1 + Math.cos(a) * .5, .16); sp.position.set(Math.sin(a) * 1.25, .4 + Math.cos(a) * .9, -.4); sp.rotation.set(-.9, 0, -a * .9); g.add(sp); }
      parts.jaw = new THREE.Group(); parts.jaw.position.set(0, -.3, .2); g.add(parts.jaw);
      add(parts.jaw, GEO.octa, deepMat, [0, -.2, 1.6], [.95, .35, 2.2]); add(parts.jaw, GEO.octa, deepBelly, [0, -.3, 1.5], [.8, .25, 1.9]);
      for (const sd of [-1, 1]) for (let t = 0; t < 7; t++) { const tt = new THREE.Mesh(GEO.spike, iceMat); tt.scale.set(.08, .3, .08); tt.position.set(sd * (.6 - t * .06), .05, .8 + t * .38); parts.jaw.add(tt); }
      parts.mouth = new THREE.Mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: new THREE.Color(.2, .8, 1.4), transparent: true, opacity: .0, blending: THREE.AdditiveBlending, depthWrite: false })); parts.mouth.position.set(0, -.15, 2.4); parts.mouth.scale.set(.5, .3, .9); g.add(parts.mouth);
    }
    parts.segs.push(g);
  }
  // under the ice: its shadow and a wake of gill light show where it swims
  parts.shadow = new THREE.Mesh(DISC_G, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .55, depthWrite: false })); parts.shadow.rotation.x = -Math.PI / 2; parts.shadow.position.y = .02; parts.shadow.userData.skip = true; parts.shadow.scale.set(2.6, 9, 1); o.add(parts.shadow);
  parts.gills = []; for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(DISC_G, poolDisc(new THREE.Color(.3, 1.1, 2), .7)); m.rotation.x = -Math.PI / 2; m.position.y = .025; m.scale.setScalar(.45); m.userData.skip = true; o.add(m); parts.gills.push(m); }
  // the mouth beam
  parts.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(.6, 1.8, 2.8), transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  parts.beam.visible = false; parts.beam.frustumCulled = false; parts.beam.userData.skip = true; arena.add(parts.beam); DEEP_BEAMS.push(parts.beam);
  parts.beamCore = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.8, 3), fog: false })); parts.beamCore.visible = false; parts.beamCore.frustumCulled = false; arena.add(parts.beamCore); DEEP_BEAMS.push(parts.beamCore);
  parts.hist = [];
}

/* --- ice holes: where The Deep breaks through the ice it leaves open water you cannot cross, until it freezes over again --- */
const HOLES = [];
function iceHole(x, z, r = 3.4, life = 14) {
  const d = Math.hypot(x, z); if (d > ARENA - 3) { x *= (ARENA - 3) / d; z *= (ARENA - 3) / d; }
  for (const h of HOLES) if (Math.hypot(h.x - x, h.z - z) < h.r * .7) { h.t = Math.max(h.t, life * .7); return h; } // same spot again: keep it open
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  const water = new THREE.Mesh(new THREE.CircleGeometry(r, 28), new THREE.MeshBasicMaterial({ color: 0x021022 })); water.rotation.x = -Math.PI / 2; water.position.y = .035; g.add(water);
  const glint = new THREE.Mesh(DISC_G, poolDisc(new THREE.Color(.2, .7, 1.4), .5)); glint.rotation.x = -Math.PI / 2; glint.position.y = .04; glint.scale.setScalar(r * .9); g.add(glint);
  const frost = new THREE.Mesh(new THREE.CircleGeometry(r + .1, 28), new THREE.MeshStandardMaterial({ color: 0xcfe6f6, roughness: .25, metalness: .2, transparent: true, opacity: 0, emissive: 0x123048 })); frost.rotation.x = -Math.PI / 2; frost.position.y = .05; g.add(frost);
  const shards = new THREE.InstancedMesh(GEO.spike, iceMat, 16); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283 + rnd(-.15, .15), rr = r + rnd(-.1, .5), h2 = rnd(.4, 1.4); QE.setFromEuler(new THREE.Euler(Math.sin(a) * .7, 0, -Math.cos(a) * .7)); MM.compose(v1.set(Math.cos(a) * rr, h2 * .3, Math.sin(a) * rr), QE, v2.set(rnd(.25, .5), h2, rnd(.25, .5))); shards.setMatrixAt(i, MM); } g.add(shards);
  const h = { x, z, r, t: life, life, g, water, frost, shards };
  HOLES.push(h); fx.burst(v1.set(x, .4, z), 30, CHILLC, 12, .3, UPV); fx.spark(v1, 40, SNOWC, 10, .12, 6, .8); audio.crack();
  return h;
}
function updateHoles(dt) {
  for (let i = HOLES.length - 1; i >= 0; i--) {
    const h = HOLES[i]; h.t -= dt;
    const k = clamp(1 - h.t / 3, 0, 1); // the last 3 s: frost creeps in from the rim and the shards sink
    h.frost.material.opacity = k * .95; h.frost.scale.setScalar(.2 + k * .8); h.shards.position.y = -k * 1.4; h.water.material.color.setRGB(.008 + k * .2, .06 + k * .3, .13 + k * .35);
    if (Math.random() < dt * 4) fx.spark(v1.set(h.x + rnd(-h.r, h.r) * .7, .1, h.z + rnd(-h.r, h.r) * .7), 1, CHILLC, 1, .08, 1, .6);
    if (h.t <= 0) { scene.remove(h.g); h.water.geometry.dispose(); h.frost.geometry.dispose(); h.frost.material.dispose(); h.water.material.dispose(); HOLES.splice(i, 1); audio.freeze(); fx.ring(v1.set(h.x, .1, h.z), h.r, .3, .4, CHILLC); }
  }
}
function clearHoles() { HOLES.forEach(h => scene.remove(h.g)); HOLES.length = 0; }
// open water is a wall: nothing on foot can walk into a hole
function pushHoles(p, pad) { if (p.y > 1.2) return; for (const h of HOLES) { const ax = p.x - h.x, az = p.z - h.z, d = Math.hypot(ax, az), m = h.r * clamp(h.t / 3, .15, 1) + pad; if (d < m) { const n = d > .01 ? 1 / d : 0; p.x = h.x + (n ? ax * n : 1) * m; p.z = h.z + (n ? az * n : 0) * m; } } }

// --- detailed boss models: many parts merged into a few meshes so they stay cheap to draw ---
function merger() {
  const L = [], M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), E4 = new THREE.Euler();
  const norm = g => { let q = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); if (!q.attributes.normal) q.computeVertexNormals(); return q; };
  return {
    add(g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], q) { M4.compose(V3(...p), q || Q4.setFromEuler(E4.set(...r)), V3(...(Array.isArray(s) ? s : [s, s, s]))); L.push(norm(g).applyMatrix4(M4)); return this; },
    build() { const g = mergeGeometries(L); L.forEach(x => x.dispose()); return g; },
  };
}
// a tube that tapers from r0 to r1 along its path
function taperTube(pts, r0, r1, seg = 24, rad = 5) {
  const c = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(c, seg, r0, rad, false), p = g.attributes.position, ctr = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { c.getPointAt(i / seg, ctr); const k = lerp(1, r1 / r0, i / seg); for (let j = 0; j <= rad; j++) { const idx = i * (rad + 1) + j; q.fromBufferAttribute(p, idx).sub(ctr).multiplyScalar(k).add(ctr); p.setXYZ(idx, q.x, q.y, q.z); } }
  g.computeVertexNormals(); return g;
}
const shapeGeo = (pts, depth, bev = 0) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 1, curveSegments: 6 }); g.translate(0, 0, -depth / 2); return g; };
const RIMG = new THREE.MeshBasicMaterial({ color: new THREE.Color(.75, .9, 1.6), fog: false });
// LIGHTLESS: a tall shadow in a tattered cloak, a long skull mask crowned with thin horns, ribs cracked with cold light, and long-fingered hands
function buildLightless(parts, core, o, isEcho) {
  const B = new THREE.Group(); o.add(B); parts.lb = B;
  const dm = darkMat, add = (g, m = dm, base = true) => { const x = new THREE.Mesh(g, m); if (base && m === dm) x.userData.base = dm; B.add(x); return x; };
  // torso, ribs, spine
  const T = merger();
  T.add(new THREE.OctahedronGeometry(1, 0), [0, 6.6, 0], [0, 0, 0], [.85, 2.6, .55]).add(new THREE.OctahedronGeometry(1, 0), [0, 8.4, -.05], [0, 0, 0], [1.25, .9, .6]);
  for (let i = 0; i < 5; i++) { const y = 8.2 - i * .42, w = 1 - i * .12; for (const sd of [-1, 1]) T.add(taperTube([V3(0, y, .45), V3(sd * .55 * w, y + .05, .5), V3(sd * .9 * w, y - .2, .1), V3(sd * .7 * w, y - .45, -.4)], .07, .03, 12, 4)); }
  for (let i = 0; i < 9; i++) T.add(new THREE.ConeGeometry(.12, .7 - i * .03, 4), [0, 9 - i * .55, -.55], [-.9, 0, 0]);
  for (const sd of [-1, 1]) T.add(new THREE.ConeGeometry(.35, 1.6, 5), [sd * 1.15, 8.75, 0], [0, 0, -sd * 1.1]);
  add(flat(T.build()));
  // cold cracks of light through the chest
  const C = merger(); [[[0, 8.6, .52], [.2, 8, .55], [.05, 7.3, .52], [.25, 6.6, .45]], [[-.1, 8.3, .53], [-.35, 7.7, .5], [-.2, 7, .48]], [[.15, 7.6, .54], [.45, 7.3, .45]]].forEach(c => C.add(taperTube(c.map(p => V3(...p)), .03, .012, 10, 3)));
  add(C.build(), RIMG);
  // the cloak: tattered strips hanging from the shoulders
  const R = merger();
  for (let i = 0; i < 16; i++) { const a = Math.PI * .1 + i / 15 * Math.PI * .8 + Math.PI, L = rnd(4.6, 6.4), w = rnd(.22, .34); const pts = [[-w, 0], [w, 0], [w * .8, -L * .45], [w * 1.05, -L * .7], [w * .35, -L], [0, -L * .82], [-w * .5, -L * .95], [-w * .9, -L * .6]];
    R.add(shapeGeo(pts, .04), [Math.sin(a) * 1.05, 8.7, Math.cos(a) * .62], [-.12 + rnd(-.06, .06), a, Math.sin(a) * .06]); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, L = rnd(2.2, 3.2), w = .26; R.add(shapeGeo([[-w, 0], [w, 0], [w * .6, -L * .7], [0, -L], [-w * .7, -L * .75]], .04), [Math.sin(a) * .8, 5.4, Math.cos(a) * .5], [.15, a, 0]); }
  add(flat(R.build()));
  // the mask: a long skull face with hollow eyes and a crown of thin curving horns
  const H = merger();
  H.add(shapeGeo([[-.42, .5], [.42, .5], [.5, .1], [.36, -.5], [.16, -1.1], [0, -1.25], [-.16, -1.1], [-.36, -.5], [-.5, .1]], .3, .05), [0, 10.1, .28]);
  H.add(new THREE.IcosahedronGeometry(.62, 1), [0, 10.3, -.1], [0, 0, 0], [1, 1.15, 1]);
  for (let i = 0; i < 7; i++) { const a = (i - 3) * .32, h = 1.4 + (3 - Math.abs(i - 3)) * .45; H.add(taperTube([V3(Math.sin(a) * .45, 10.7, -.1), V3(Math.sin(a) * .8, 10.7 + h * .5, -.3), V3(Math.sin(a) * 1.05, 10.7 + h, -.75)], .09, .012, 14, 4)); }
  for (const sd of [-1, 1]) H.add(taperTube([V3(sd * .5, 10.4, 0), V3(sd * 1.3, 10.9, -.3), V3(sd * 1.6, 11.7, -.8), V3(sd * 1.4, 12.3, -1.1)], .14, .015, 16, 5));
  add(flat(H.build()));
  const sockets = merger(); for (const sd of [-1, 1]) sockets.add(new THREE.CircleGeometry(.16, 10), [sd * .2, 10.12, .45], [0, 0, sd * .5], [1, .6, 1]); add(sockets.build(), new THREE.MeshBasicMaterial({ color: 0x000000 }), false);
  parts.eyes = []; for (const sd of [-1, 1]) { const e = new THREE.Mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3.2), fog: false })); e.scale.set(.11, .07, .07); e.position.set(sd * .2, 10.12, .5); B.add(e); parts.eyes.push(e); }
  // legs: thin, spurred at the knee
  parts.legs = [-1, 1].map(sd => { const L = merger(); L.add(new THREE.OctahedronGeometry(1, 0), [0, -1.2, 0], [0, 0, 0], [.2, 1.3, .2]).add(new THREE.OctahedronGeometry(1, 0), [0, -3.4, .05], [0, 0, 0], [.14, 1.3, .14]).add(new THREE.ConeGeometry(.1, .7, 4), [0, -2.3, .25], [1.2, 0, 0]).add(new THREE.ConeGeometry(.2, .6, 4), [0, -4.6, .2], [1.4, 0, 0]);
    const m = new THREE.Mesh(flat(L.build()), dm); m.userData.base = dm; m.position.set(sd * .38, 4.7, 0); B.add(m); return m; });
  // arms: long, banded with dark rings, hands of five long curved claws
  parts.arms = [-1, 1].map(sd => {
    const sh = new THREE.Group(); sh.position.set(sd * 1.15, 8.6, 0); B.add(sh);
    const U = merger(); U.add(new THREE.OctahedronGeometry(1, 0), [0, -1.8, 0], [0, 0, 0], [.17, 1.85, .17]); for (let i = 0; i < 3; i++) U.add(new THREE.TorusGeometry(.17, .04, 4, 8), [0, -.9 - i * .8, 0], [Math.PI / 2, 0, 0]);
    const up = new THREE.Mesh(flat(U.build()), dm); up.userData.base = dm; sh.add(up);
    const el = new THREE.Group(); el.position.y = -3.6; sh.add(el);
    const F = merger(); F.add(new THREE.OctahedronGeometry(1, 0), [0, -1.9, 0], [0, 0, 0], [.13, 2, .13]); F.add(new THREE.ConeGeometry(.09, .8, 4), [0, .1, -.2], [-2.4, 0, 0]);
    for (let i = 0; i < 4; i++) F.add(taperTube([V3(.1, -.6 - i * .7, 0), V3(-.12, -.9 - i * .7, .08), V3(.1, -1.2 - i * .7, 0)], .035, .02, 8, 3));
    const fo = new THREE.Mesh(flat(F.build()), dm); fo.userData.base = dm; el.add(fo);
    const hand = new THREE.Group(); hand.position.y = -3.9; el.add(hand);
    const Hm = merger(); Hm.add(new THREE.OctahedronGeometry(1, 0), [0, -.15, 0], [0, 0, 0], [.22, .3, .1]);
    for (let i = 0; i < 5; i++) { const a = (i - 2) * .28; Hm.add(taperTube([V3(Math.sin(a) * .15, -.25, 0), V3(Math.sin(a) * .35, -.9, .15), V3(Math.sin(a) * .4, -1.6, .45), V3(Math.sin(a) * .3, -2, .8)], .05, .008, 14, 4)); }
    const hm = new THREE.Mesh(flat(Hm.build()), dm); hm.userData.base = dm; hand.add(hm);
    sh.rotation.z = sd * .12; return { sh, el, hand, sd };
  });
  if (!isEcho) { parts.halo = new THREE.Mesh(DISC_G, glowDisc(new THREE.Color(.5, .6, .9), .0)); parts.halo.rotation.x = -Math.PI / 2; parts.halo.position.y = .03; parts.halo.scale.setScalar(4); parts.halo.userData.skip = true; o.add(parts.halo); }
}
// THE LONG NIGHT: a colossal robed figure woven from the night sky — folded robe hemmed in silver with a constellation stitched on it,
// crescent pauldrons, flared sleeves, a hood with a void for a face, a sunburst crown of stars and starlit hands
function buildNight(parts, core, o) {
  const B = new THREE.Group(); o.add(B); B.scale.setScalar(1.55); parts.nb = B; const nm = nightMat(); parts.nm = nm;
  const silver = new THREE.MeshStandardMaterial({ color: 0xc8d0ff, metalness: 1, roughness: .18, emissive: 0x1a2050, envMapIntensity: 2 });
  const starM = new THREE.MeshBasicMaterial({ color: STARC.clone().multiplyScalar(.9), fog: false }), lineM = new THREE.MeshBasicMaterial({ color: new THREE.Color(.5, .55, 1.1), fog: false });
  const nmesh = (g, m = nm) => { const x = new THREE.Mesh(g, m); if (m === nm) x.userData.base = nm; B.add(x); return x; };
  // robe: a flared bell with deep folds and a wavy hem
  const robeG = new THREE.CylinderGeometry(1.7, 4.9, 12, 48, 12, true), rp = robeG.attributes.position;
  for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z), t = (6 - y) / 12, fold = 1 + .08 * Math.sin(a * 9) * t + .04 * Math.sin(a * 17 + 1) * t, hem = y < -5.5 ? Math.sin(a * 9) * .35 : 0; rp.setXYZ(i, Math.cos(a) * r * fold, y + hem, Math.sin(a) * r * fold); }
  robeG.computeVertexNormals(); const robe = nmesh(robeG); robe.position.y = 6;
  const hemPts = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * 6.283, r = 4.9 * (1 + .08 * Math.sin(a * 9) + .04 * Math.sin(a * 17 + 1)); hemPts.push(V3(Math.cos(a) * r, .1 + Math.sin(a * 9) * .35, Math.sin(a) * r)); }
  const Tr = merger(); Tr.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hemPts, true), 192, .09, 5, true)); Tr.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hemPts.map(p => V3(p.x * .97, p.y + .45, p.z * .97)), true), 192, .04, 4, true));
  // a sash of silver down the front with filigree, and a belt of crescents
  for (const sd of [-1, 1]) Tr.add(taperTube([V3(sd * .45, 11, 1.75), V3(sd * .9, 7, 3.1), V3(sd * 1.3, 2, 4.4), V3(sd * 1.5, .3, 4.85)], .07, .05, 30, 4));
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; Tr.add(shapeGeo(cresPts(.42, .14, 1.2), .08, .02), [Math.cos(a) * 2.05, 9.2, Math.sin(a) * 2.05], [0, -a + Math.PI / 2, Math.PI / 2]); }
  nmesh(flat(Tr.build()), silver);
  // a constellation stitched across the robe
  const S = merger(), Ln = merger(), CON = [[-1.3, 3.2], [-.5, 4.6], [.6, 4.1], [1.4, 5.6], [.3, 6.8], [-.9, 7.6], [.5, 8.6]];
  const onRobe = ([x, y]) => { const t = (12 - y) / 12, r = 1.7 + (4.9 - 1.7) * t; return V3(x, y, Math.sqrt(Math.max(.1, r * r - x * x)) * 1.03 + .05); };
  CON.forEach((c, i) => S.add(new THREE.OctahedronGeometry(1, 0), onRobe(c).toArray(), [0, 0, 0], i % 2 ? [.1, .16, .1] : [.16, .26, .16]));
  for (let i = 0; i < CON.length - 1; i++) Ln.add(new THREE.TubeGeometry(new THREE.LineCurve3(onRobe(CON[i]), onRobe(CON[i + 1])), 2, .025, 3, false));
  for (let i = 0; i < 40; i++) { const a = rnd(6.283), y = rnd(1, 10), t = (12 - y) / 12, r = (1.7 + 3.2 * t) * 1.02; S.add(new THREE.OctahedronGeometry(1, 0), [Math.cos(a) * r, y, Math.sin(a) * r], [0, 0, 0], .05 + Math.random() * .04); }
  nmesh(S.build(), starM); nmesh(Ln.build(), lineM);
  // chest, pauldrons and flared sleeves
  const Ch = merger(); Ch.add(new THREE.OctahedronGeometry(1, 1), [0, 11, 0], [0, 0, 0], [2.2, 2.6, 1.7]);
  for (const sd of [-1, 1]) { const sl = new THREE.CylinderGeometry(.6, 1.5, 5, 18, 4, true); Ch.add(sl, [sd * 3.4, 9.2, .4], [0, 0, sd * .75]); }
  nmesh(flat(Ch.build()));
  const Pd = merger(); for (const sd of [-1, 1]) { for (let j = 0; j < 3; j++) Pd.add(shapeGeo(cresPts(1.4 - j * .25, .45, 1.2), .25, .05), [sd * (2.1 + j * .2), 12.1 - j * .45, 0], [Math.PI / 2, 0, sd > 0 ? 0 : Math.PI]); Pd.add(new THREE.TorusGeometry(1.5, .07, 5, 24, Math.PI * 1.3), [sd * 3.6, 7.6, .9], [0, 0, sd * .75 + Math.PI * .85]); }
  nmesh(flat(Pd.build()), silver);
  // hood with a void face, a circlet and two star eyes
  const hoodG = new THREE.LatheGeometry([[1.6, 0], [1.9, .2], [2.1, 1.4], [1.8, 2.6], [1.1, 3.4], [.4, 3.9], [0, 4.1]].map(([x, y]) => new THREE.Vector2(x, y)), 18, .7, 6.283 - 1.4); const hood = nmesh(hoodG); hood.position.set(0, 12.4, -.25); hood.scale.set(1, 1, 1.1);
  const face = new THREE.Mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: 0x000000 })); face.scale.set(1.15, 1.45, .7); face.position.set(0, 13.7, 1.15); B.add(face);
  const Ci = merger(); Ci.add(new THREE.TorusGeometry(1.35, .08, 5, 28, Math.PI * 1.25), [0, 13.8, 1.0], [0, 0, -Math.PI * .125]); Ci.add(new THREE.OctahedronGeometry(1, 0), [0, 15.1, 1.55], [0, 0, 0], [.18, .32, .1]); nmesh(Ci.build(), silver);
  for (const sd of [-1, 1]) { const ey = new THREE.Mesh(GEO.octa, core); ey.scale.set(.14, .07, .07); ey.position.set(sd * .4, 13.8, 1.75); B.add(ey); }
  // the crown: a sunburst ring behind the head, its seven stars (they light up), long rays
  parts.crown = new THREE.Group(); parts.crown.position.y = 17; parts.crown.scale.setScalar(1.5); B.add(parts.crown); parts.stars = [];
  const Rc = merger(); Rc.add(new THREE.TorusGeometry(1.6, .06, 5, 40)); Rc.add(new THREE.TorusGeometry(2.1, .035, 4, 48));
  for (let i = 0; i < 21; i++) { const a = i / 21 * 6.283, L = i % 3 ? .9 : 1.7; Rc.add(new THREE.ConeGeometry(.07, L, 4), [Math.cos(a) * (1.6 + L / 2), Math.sin(a) * (1.6 + L / 2), 0], [0, 0, a - Math.PI / 2]); }
  const ringM = new THREE.Mesh(Rc.build(), silver); ringM.rotation.x = Math.PI / 2; parts.crown.add(ringM);
  for (let i = 0; i < 7; i++) { const t = i / 7 * 6.283, m = new THREE.Mesh(SPARKG, new THREE.MeshBasicMaterial({ color: STARC.clone().multiplyScalar(.25) })); m.scale.set(.2, .7, .2); m.position.set(Math.cos(t) * 1.6, .25 + Math.sin(i * 2.1) * .15, Math.sin(t) * 1.6); const m2 = new THREE.Mesh(SPARKG, m.material); m2.scale.set(.5, .2, .2); m.add(m2); m2.scale.set(2.5, .3, 1); parts.crown.add(m); parts.stars.push(m); }
  // hands: slender gauntlets with long fingers, each cradling a star
  parts.hands = [-1, 1].map(sd => { const h = new THREE.Group(); h.position.set(sd * 5.2, 8, 1.4); B.add(h);
    const Hg = merger(); Hg.add(new THREE.OctahedronGeometry(1, 0), [0, .2, 0], [0, 0, 0], [.75, 1, .45]);
    for (let i = 0; i < 4; i++) { const x = (i - 1.5) * .32; Hg.add(taperTube([V3(x, -.5, .1), V3(x * 1.2, -1.3, .5), V3(x * 1.1, -1.8, 1.1)], .12, .04, 10, 4)); }
    Hg.add(taperTube([V3(-sd * .6, -.2, .2), V3(-sd * 1, -.6, .8), V3(-sd * .8, -.8, 1.3)], .13, .05, 10, 4));
    const m = new THREE.Mesh(flat(Hg.build()), nm); m.userData.base = nm; h.add(m);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(.6, .1, 5, 16), silver); cuff.rotation.x = Math.PI / 2; cuff.position.y = 1; h.add(cuff);
    const gl = new THREE.Mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: GOLDC.clone().multiplyScalar(.05) })); gl.scale.setScalar(.32); gl.position.set(0, -1.1, 1.3); h.add(gl); h.userData.gl = gl; return h; });
}
function ff2SpawnBoss(B, e) {
  const k = B.ev2; e.ev2 = k; e.speed = 3.2;
  if (k === 0) { e.under = false; e.cy = 1.2; e.r = 1.9; e.st = 'swim'; e.t = 2.4; e.sw = rnd(6.283); e.head = new THREE.Vector3(0, -1, -12); clearHoles(); }
  if (k === 1) { e.cy = 6.5; e.p.set(0, 0, -14); ff2.lamps.forEach(L => { if (lampLive(L)) L.lit = true; }); }
  if (k === 2) { e.cy = 13; e.r = 5.6; e.p.set(0, 0, -16); e.up = 1.4; }
  G.breachDodge = 0; G.deepWet = false; G.darkFor = 0; G.fullDark = false; G.relightT0 = 0; e.p2 = false;
}
function ff2BossTick(e, dt) {
  const hpK = e.hp / e.maxHp, rate = hpK < .5 ? 1.25 : 1; dt *= rate; e.t -= dt;
  // the frost aura from Part I stays: hugging the boss chills and hurts, even while time is held
  const pd = Math.hypot(P.pos.x - e.p.x, P.pos.z - e.p.z); e.auraT = (e.auraT || 0) - (G.lastReal || 0);
  if (e.ev2 !== 0 && !e.under && pd < e.r + 2.6 && P.pos.y < 7 && e.auraT <= 0 && G.mode === 'play' && !snap) { e.auraT = .85; if (hurt(7 * D(), e.p)) chill(1); }
  if (!e.p2 && hpK < .5) { e.p2 = true; ff2Phase2(e); }
  if (e.ev2 === 0) deepTick(e, dt, hpK); else if (e.ev2 === 1) lightlessTick(e, dt, hpK); else nightTick(e, dt, hpK);
  if (e.st === 'idle' && e.t <= 0) { const m = e.moves[e.i++ % e.moves.length]; ff2Move(e, m, hpK); }
}
function ff2Move(e, m, hpK) {
  if (SIG2[m]) attackName(SIG2[m]);
  const low = hpK < .5;
  if (m === 'summon') { if (aliveCount() < 9) FF2_SUMMON[e.ev2].forEach(t => spawn(t)); e.st = 'idle'; e.t = 2.2; audio.warn(); return; }
  if (e.ev2 === 0) {
    if (m === 'bite') { e.st = 'bite'; e.c = low ? 3 : 2; e.bPh = 0; e.bT = 0; e.bFrom = null; audio.warn(); }
    if (m === 'laser') { e.st = 'laser'; e.lPh = 0; e.lT = 0; e.lFrom = null; audio.laserCharge && audio.laserCharge(); }
    if (m === 'roar') { e.st = 'roar'; e.rT = 0; e.rOn = false; e.rAt = null; }
    if (m === 'dive') { e.st = 'dive'; e.dPh = 0; e.dT = 0; e.c = low ? 2 : 1; e.dHit = false; e.dAt = null; }
    if (m === 'arc') { e.st = 'arc'; e.t = 2.4; e.arcA = Math.atan2(P.pos.z, P.pos.x) + rnd(-1, 1); e.arcFrom = new THREE.Vector3(Math.cos(e.arcA) * 22, 0, Math.sin(e.arcA) * 22); e.arcTo = new THREE.Vector3(-e.arcFrom.x * .6 + P.pos.x * .4, 0, -e.arcFrom.z * .6 + P.pos.z * .4); e.didHit = false; audio.warn(); }
    if (m === 'breach') { e.st = 'breach'; e.c = low ? 3 : 2; e.t = .2; }
    if (m === 'undertow') { e.st = 'undertow'; e.t = 5; undertow(e); }
    if (m === 'pressure') { e.st = 'pressure'; e.t = 3.4; pressureRing(e); audio.warn(); }
  } else if (e.ev2 === 1) {
    if (m === 'swipe') { e.st = 'swipew'; e.t = .65; e.c = low ? 3 : 2; audio.warn(); }
    if (m === 'grasp') { e.st = 'grasp'; e.c = low ? 3 : 2; e.t = .3; }
    if (m === 'lightsout') { e.st = 'lightsout'; e.t = 1.3; e.flick = 0; audio.warn(); }
    if (m === 'echo') { e.st = 'echo'; e.t = 8; startEcho(e); }
    if (m === 'blink') { e.st = 'blink'; e.bPh = 0; e.bT = 0; e.c = low ? 3 : 2; }
    if (m === 'hands') { const n = low ? 4 : 3; for (let i = 0; i < n; i++) nightHands(i * .75); e.st = 'cast'; e.t = n * .75 + .8; }
    if (m === 'devour') { devourLight(e); e.st = 'cast'; e.t = (low ? 2.1 : 1.6) + 1.9; }
    if (m === 'drip') { inkRain(e); e.st = 'cast'; e.t = 2.6; e.swing = .6; }
    if (m === 'tide') { darkTide(e); if (low) darkTide(e, 2.2); e.st = 'cast'; e.t = low ? 6.8 : 4.8; }
  } else {
    if (m === 'starfall') { e.st = 'starfall'; e.c = low ? 4 : 3; e.t = .9; audio.warn(); e.crownT = .9; }
    if (m === 'orbs') { e.st = 'orbs'; e.c = low ? 5 : 3; e.t = .5; }
    if (m === 'eclipse') { e.st = 'eclipse'; e.t = 8.5; eclipse(e); }
    if (m === 'dawn') { e.st = 'dawn'; e.t = 7.5; dawnDenied(e); }
    if (m === 'constellation') { constellation(e); if (low) constellation(e, 1.3); e.st = 'cast'; e.t = low ? 4.2 : 3; e.crownT = 2; e.handT = 2; }
    if (m === 'moonfall') { moonfall(e); e.st = 'cast'; e.t = 4.4; e.handT = 3.4; audio.bell(); }
    if (m === 'aurora') { const n = low ? 4 : 3; for (let i = 0; i < n; i++) auroraCurtain(e, i * 1.5); e.st = 'cast'; e.t = n * 1.5 + 3; }
  }
}
function ff2Phase2(e) {
  if (e.ev2 === 0) { attackName('THE DEEP RAGES'); audio.slam(); addTrauma(.7); e.st = 'roar'; e.rT = 0; e.rOn = false; e.rAt = null; }
  if (e.ev2 === 1) { attackName('THE DARK HUNTS'); ff2.lamps.forEach(L => { L.lit = false; }); audio.slam(); e.st = 'idle'; e.t = 1.5; }
  if (e.ev2 === 2) { attackName('THE CROWN DIMS'); ff2.pylons.forEach(q => darkPylon(q)); e.crownUp = true; audio.bell(); }
}

/* --- The Deep --- */
function deepBody(e, dt) {
  // the head leads; every segment follows the path the head took, with a swimming wave down the body
  const p = e.parts, h = e.head; p.hist.unshift(h.clone()); if (p.hist.length > 140) p.hist.pop();
  e.o.position.set(e.p.x, 0, e.p.z); e.o.rotation.set(0, 0, 0);
  e.swimT = (e.swimT || 0) + dt * 6;
  let want = 0;
  p.segs.forEach((g, i) => {
    if (i) want += Math.max(.75, 1.25 * (g.userData.s + p.segs[i - 1].userData.s) * .5 * (i === 1 ? 1.5 : 1)); let acc = 0, j = 0;
    while (j < p.hist.length - 1 && acc < want) { acc += p.hist[j].distanceTo(p.hist[j + 1]); j++; }
    const q = p.hist[Math.min(j, p.hist.length - 1)], nx = p.hist[Math.max(j - 1, 0)];
    const wv = Math.sin(e.swimT - i * .6) * .25 * Math.min(1, i / 3);
    g.position.set(q.x - e.p.x + wv, q.y, q.z - e.p.z);
    if (i === 0 && e.look) g.lookAt(e.look); else { v1.copy(nx).sub(q); if (v1.lengthSq() > 1e-4) g.lookAt(v2.set(nx.x + wv, nx.y, nx.z).add(v1)); else if (i === 0) g.lookAt(v2.set(q.x + Math.sin(e.yaw || 0), q.y, q.z + Math.cos(e.yaw || 0))); }
    g.userData.w = q;
  });
  if (p.fins) p.fins.forEach(({ f, sd }) => { f.rotation.z = sd * (-.5 + Math.sin(e.swimT * .7) * .35); });
  if (p.tail) p.tail.rotation.z = Math.sin(e.swimT * .9) * .4;
  const under = h.y < -1.5; p.shadow.material.opacity = under ? .45 : .12; p.shadow.position.set(h.x - e.p.x, .02, h.z - e.p.z);
  v1.set(h.x - (p.hist[8] || h).x, 0, h.z - (p.hist[8] || h).z); p.shadow.rotation.z = Math.atan2(v1.x, v1.z);
  p.gills.forEach((m, i) => { const q = p.hist[Math.min(i * 6 + 3, p.hist.length - 1)] || h; m.position.set(q.x - e.p.x, .025, q.z - e.p.z); m.visible = q.y < -.8; m.material.opacity = .35 + Math.sin(G.t * 4 + i) * .2; });
  if (p.jaw) p.jaw.rotation.x = (e.jaw || 0) * .75;
  p.gm.color.setRGB(.35 + (e.glow || 0) * 1.5, 1.4 + (e.glow || 0), 2.4);
}
// the point of the body you can hit: the closest part to you that is above the ice (its back ridge counts while it swims)
function deepTarget(e) {
  let best = null, bd = 1e9;
  for (const g of e.parts.segs) { const q = g.userData.w; if (!q || q.y < -1.3) continue; const d = Math.hypot(q.x - P.pos.x, q.z - P.pos.z) + Math.max(0, q.y - P.pos.y - 3) * .5; if (d < bd) { bd = d; best = q; } }
  if (!best) { e.under = true; return; }
  e.under = false; e.p.set(best.x, 0, best.z); e.cy = Math.max(.7, best.y); e.shallow = best.y < .2;
}
const deepMouth = (e, out) => { const g = e.parts.segs[0]; g.updateMatrixWorld(); return out.set(0, -.15, 2.6).applyMatrix4(g.matrixWorld); };
function deepTick(e, dt, hpK) {
  const h = e.head, low = hpK < .5, pd = Math.hypot(P.pos.x - h.x, P.pos.z - h.z);
  e.look = null; e.jaw = lerp(e.jaw || 0, 0, clamp(dt * 4, 0, 1)); e.glow = Math.max(0, (e.glow || 0) - dt * 2);
  const mouthO = e.parts.mouth.material;
  mouthO.opacity = lerp(mouthO.opacity, 0, clamp(dt * 3, 0, 1));
  if (e.st === 'swim' || e.st === 'idle') {
    // circles the arena just under the ice, its back breaking the surface
    e.sw += dt * .5; const r = 13 + Math.sin(e.sw * 1.3) * 5, tx = Math.cos(e.sw) * r, tz = Math.sin(e.sw * 1.15) * r;
    h.x = lerp(h.x, tx, clamp(dt * 1.6, 0, 1)); h.z = lerp(h.z, tz, clamp(dt * 1.6, 0, 1)); h.y = lerp(h.y, -.75 + Math.sin(e.sw * 3) * .25, clamp(dt * 3, 0, 1));
    if (e.st === 'swim' && e.t <= 0) { e.st = 'idle'; e.t = 0; }
    if (Math.random() < dt * 6) fx.spark(v1.set(h.x, .1, h.z), 2, CHILLC, 2, .1, -2, .6);
  } else if (e.st === 'bite') {
    // rises beside you, rears back with the jaw open, then lunges and snaps
    e.bT = (e.bT || 0) + dt;
    if (e.bPh === 0) { // surface near you
      if (!e.bFrom) { const a = Math.atan2(P.pos.z, P.pos.x) + rnd(-1.2, 1.2), r = Math.max(7, Math.min(pd, 11)); e.bFrom = new THREE.Vector3(P.pos.x + Math.cos(a + Math.PI) * r * .2 + Math.cos(a) * 3, 0, P.pos.z + Math.sin(a) * 3); }
      h.x = lerp(h.x, e.bFrom.x, clamp(dt * 3, 0, 1)); h.z = lerp(h.z, e.bFrom.z, clamp(dt * 3, 0, 1)); h.y = lerp(h.y, 3.2, clamp(dt * 3.5, 0, 1));
      e.look = v3.set(P.pos.x, 1.6, P.pos.z); e.jaw = Math.min(1, e.bT * 1.6);
      if (e.bT > .75) { e.bPh = 1; e.bT = 0; e.bDir = new THREE.Vector3(P.pos.x - h.x, 0, P.pos.z - h.z).normalize(); e.didHit = false; audio.dash(); }
    } else if (e.bPh === 1) { // lunge
      h.addScaledVector(e.bDir, dt * 26); h.y = lerp(h.y, 1.4, clamp(dt * 8, 0, 1)); e.jaw = e.bT < .14 ? 1 : 0; e.look = v3.copy(h).addScaledVector(e.bDir, 4);
      if (!e.didHit && e.bT > .1 && Math.hypot(P.pos.x - h.x, P.pos.z - h.z) < 3.4 && P.pos.y < 3.5) { e.didHit = true; if (hurt(22 * D(), h)) { P.vel.addScaledVector(e.bDir, 12); addTrauma(.4); } }
      if (e.bT > .32) { e.bPh = 2; e.bT = 0; audio.crack(); fx.burst(v1.copy(h).setY(1), 10, CHILLC, 6, .14); }
    } else { h.y = lerp(h.y, -.8, clamp(dt * 2.5, 0, 1)); if (e.bT > .7) { e.c--; e.bFrom = null; e.bPh = 0; e.bT = 0; if (e.c <= 0) { e.st = 'swim'; e.t = 1.1; } } }
  } else if (e.st === 'laser') {
    // swims to the edge, rears up out of the ice, charges in its throat, then sweeps a freezing beam across the ice
    e.lT = (e.lT || 0) + dt; const B = e.parts.beam, C = e.parts.beamCore;
    if (e.lPh === 0) {
      if (!e.lFrom) { const a = Math.atan2(P.pos.z, P.pos.x) + Math.PI + rnd(-.6, .6); e.lFrom = new THREE.Vector3(Math.cos(a) * (ARENA - 7), 0, Math.sin(a) * (ARENA - 7)); }
      h.x = lerp(h.x, e.lFrom.x, clamp(dt * 2.5, 0, 1)); h.z = lerp(h.z, e.lFrom.z, clamp(dt * 2.5, 0, 1)); h.y = lerp(h.y, 6.5, clamp(dt * 2.2, 0, 1));
      e.look = v3.set(P.pos.x, 1, P.pos.z); e.jaw = Math.min(1, e.lT); e.glow = 1; mouthO.opacity = Math.min(1, e.lT * .7); e.parts.mouth.scale.set(.5, .3, .9).multiplyScalar(1 + e.lT * .6);
      if (Math.random() < .6) fx.spark(deepMouth(e, v1), 2, CHILLC, 2.5, .1, -1, .4);
      if (e.lT > 1.6) { e.lPh = 1; e.lT = 0; e.lA = Math.atan2(P.pos.z - h.z, P.pos.x - h.x) - (low ? .9 : .7) * (e.lSide = Math.random() < .5 ? 1 : -1); audio.laser(true); addTrauma(.3); }
    } else if (e.lPh === 1) {
      const span = low ? 1.8 : 1.4, dur = low ? 2.6 : 2.2, a = e.lA + e.lSide * span * Math.min(1, e.lT / dur);
      const o = deepMouth(e, new THREE.Vector3()), to = v2.set(h.x + Math.cos(a) * 60, 0, h.z + Math.sin(a) * 60), dir = v3.copy(to).sub(o).normalize();
      // the beam hits the ice ~1 m high all the way across: jump it, dash through it, or be outside its sweep
      let t = 70; if (dir.y < -.01) t = Math.min(t, (o.y - .9) / -dir.y);
      const end = o.clone().addScaledVector(dir, t), flat = end.clone(); flat.y = .9; const L2 = 70;
      const seg = flat.clone().sub(end); const tail = end.clone().addScaledVector(v2.set(Math.cos(a), 0, Math.sin(a)), L2);
      e.look = end;
      const show = (m, w, A, Bp) => { const d = Bp.distanceTo(A); m.visible = true; m.position.copy(A).lerp(Bp, .5); m.scale.set(w, d, w); m.quaternion.setFromUnitVectors(UPV, v1.copy(Bp).sub(A).normalize()); };
      show(B, .55 + Math.sin(G.t * 40) * .08, o, end); show(C, .18, o, end);
      if (!e.lBeam2) { e.lBeam2 = B.clone(); arena.add(e.lBeam2); e.lCore2 = C.clone(); arena.add(e.lCore2); DEEP_BEAMS.push(e.lBeam2, e.lCore2); }
      show(e.lBeam2, .55, end, tail); show(e.lCore2, .16, end, tail);
      if (Math.random() < .7) { fx.spark(end.clone().setY(.2), 3, CHILLC, 6, .1, 3, .4); }
      // hit test against both parts of the beam
      const pp = v1.set(P.pos.x, P.pos.y + .9, P.pos.z), near = (A, Bp) => { const ab = v2.copy(Bp).sub(A), t2 = clamp(v3.copy(pp).sub(A).dot(ab) / ab.lengthSq(), 0, 1); return A.clone().addScaledVector(ab, t2).distanceTo(pp); };
      if ((near(o, end) < 1.1 || near(end, tail) < 1.1) && (e.lHitT || 0) <= 0) { if (hurt(12 * D(), end)) { chill(1.6); e.lHitT = .45; G.deepWet = true; } }
      e.lHitT = (e.lHitT || 0) - dt;
      e.jaw = 1; e.glow = 1; mouthO.opacity = 1;
      if (e.lT > dur) { e.lPh = 2; e.lT = 0; audio.laser(false); }
    } else {
      B.visible = C.visible = false; if (e.lBeam2) { e.lBeam2.visible = e.lCore2.visible = false; }
      h.y = lerp(h.y, -1, clamp(dt * 2, 0, 1)); if (e.lT > .9) { e.lFrom = null; e.st = 'swim'; e.t = 1; }
    }
  } else if (e.st === 'roar') {
    // rears up near the middle and roars: the cold slows you and the ice shocks in quick pulses. Get far away or get above it.
    e.rT = (e.rT || 0) + dt;
    if (!e.rAt) { const a = rnd(6.283); e.rAt = new THREE.Vector3(Math.cos(a) * 6, 0, Math.sin(a) * 6); }
    h.x = lerp(h.x, e.rAt.x, clamp(dt * 2.5, 0, 1)); h.z = lerp(h.z, e.rAt.z, clamp(dt * 2.5, 0, 1)); h.y = lerp(h.y, e.rT < 1 ? 4.5 + e.rT * 2 : 6.5, clamp(dt * 3, 0, 1));
    e.look = v3.set(P.pos.x, 10, P.pos.z); e.jaw = e.rT > .9 ? 1 : e.rT * .6;
    if (e.rT > .9 && !e.rOn) { e.rOn = true; e.rP = 0; e.rNext = 0; audio.slam(); audio.groan(); addTrauma(.6); fx.ring(v1.set(h.x, .2, h.z), 1, 22, .7, CHILLC); }
    if (e.rOn) {
      const R = 15; e.rNext -= dt;
      if (e.rNext <= 0 && e.rP < (low ? 6 : 4)) { e.rP++; e.rNext = .38; fx.ring(v1.set(h.x, .15, h.z), 1, R, .35, WHITE); fx.ring(v1, .5, R * .7, .3, CHILLC); floorShock(v1, .5); audio.zap();
        if (pd < R && P.pos.y < 2.5 && hurt(5 * D(), h)) { P.inv = .1; } }
      if (pd < R + 3) P.slowMove = Math.max(P.slowMove, .3);
      if (e.rT > .9 + (low ? 2.4 : 1.6)) { e.rOn = false; e.rAt = null; e.rT = 0; e.st = 'swim'; e.t = 1.2; }
    }
  } else if (e.st === 'dive') {
    // dives through the ice (leaving a hole), races under you, bursts up through the ice (another hole),
    // flies high, then dive-bombs down onto where you are standing (and a third hole where it lands)
    e.dT = (e.dT || 0) + dt;
    if (e.dPh === 0) { // dive down where it is
      h.y = lerp(h.y, 2.5, clamp(dt * 4, 0, 1));
      if (e.dT > .45) { iceHole(h.x, h.z, 3); h.y = -6; e.dPh = 1; e.dT = 0; addTrauma(.3); }
    } else if (e.dPh === 1) { // under: cracks race to a point near you
      if (!e.dAt) { e.dAt = new THREE.Vector3(P.pos.x + P.vel.x * .4, 0, P.pos.z + P.vel.z * .4); const q = Math.hypot(e.dAt.x, e.dAt.z); if (q > ARENA - 5) e.dAt.multiplyScalar((ARENA - 5) / q); e.dRing = new THREE.Mesh(RING_G, flatMat(.5)); e.dRing.rotation.x = -Math.PI / 2; e.dRing.position.set(e.dAt.x, .06, e.dAt.z); e.dRing.scale.setScalar(4); scene.add(e.dRing); audio.groan(); }
      h.x = lerp(h.x, e.dAt.x, clamp(dt * 3, 0, 1)); h.z = lerp(h.z, e.dAt.z, clamp(dt * 3, 0, 1)); h.y = -6;
      e.dRing.material.opacity = .25 + Math.abs(Math.sin(e.dT * 14)) * .35; if (Math.random() < .5) fx.spark(v1.set(e.dAt.x + rnd(-2, 2), .1, e.dAt.z + rnd(-2, 2)), 1, CHILLC, 3, .08, 4, .4);
      if (e.dT > (low ? .85 : 1.1)) { scene.remove(e.dRing); e.dRing.material.dispose(); e.dRing = null; e.dPh = 2; e.dT = 0; h.set(e.dAt.x, -1, e.dAt.z); e.parts.hist.length = 0;
        iceHole(e.dAt.x, e.dAt.z, 3.4); audio.slam(); addTrauma(.6); floorShock(e.dAt, 1.2); fx.ring(e.dAt, .5, 6, .4, CHILLC);
        if (Math.hypot(P.pos.x - e.dAt.x, P.pos.z - e.dAt.z) < 4.2 && P.pos.y < 3) { if (hurt(24 * D(), e.dAt)) { chill(1.2); P.vel.y = 12; } } else G.breachDodge++;
        if (G.breachDodge >= 10 && evOk() && !ev2.dodge10) { ev2.dodge10 = true; ev2Check(); }
        e.dUp = new THREE.Vector3(e.dAt.x, 15, e.dAt.z); e.dAt = null; }
    } else if (e.dPh === 2) { // flies up high, turning toward you
      h.lerp(e.dUp, clamp(dt * 3.2, 0, 1)); e.jaw = .6; e.look = v3.set(P.pos.x, 0, P.pos.z);
      if (e.dT > .9) { e.dPh = 3; e.dT = 0; e.dBomb = new THREE.Vector3(P.pos.x, 0, P.pos.z); const q = Math.hypot(e.dBomb.x, e.dBomb.z); if (q > ARENA - 4) e.dBomb.multiplyScalar((ARENA - 4) / q);
        e.dRing = new THREE.Mesh(RING_G, flatMat(.6)); e.dRing.rotation.x = -Math.PI / 2; e.dRing.position.set(e.dBomb.x, .06, e.dBomb.z); e.dRing.scale.setScalar(4.5); scene.add(e.dRing); audio.warn(); }
    } else if (e.dPh === 3) { // hangs for a moment, then slams down
      const k = e.dT / (low ? .55 : .7); e.look = v3.copy(e.dBomb); if (e.dRing) e.dRing.material.opacity = .3 + Math.abs(Math.sin(e.dT * 18)) * .4;
      if (k < 1) { h.y = lerp(h.y, 17, clamp(dt * 2, 0, 1)); }
      else { h.lerp(v1.copy(e.dBomb).setY(-3), clamp(dt * 9, 0, 1));
        if (h.y < .5 && !e.dHit) { e.dHit = true; if (e.dRing) { scene.remove(e.dRing); e.dRing.material.dispose(); e.dRing = null; } iceHole(e.dBomb.x, e.dBomb.z, 3.6); audio.slam(); addTrauma(.8); floorShock(e.dBomb, 1.5); fx.ring(e.dBomb, .5, 8, .45, CHILLC);
          const dd = Math.hypot(P.pos.x - e.dBomb.x, P.pos.z - e.dBomb.z); if (dd < 5 && P.pos.y < 4) { if (hurt(28 * D(), e.dBomb)) { chill(1.4); v1.set(P.pos.x - e.dBomb.x, 0, P.pos.z - e.dBomb.z).normalize(); P.vel.addScaledVector(v1, 14); P.vel.y = 10; } } else G.breachDodge++; } }
      if (e.dHit && e.dT > 1.6) { e.dHit = false; e.c--; if (e.c > 0) { e.dPh = 1; e.dT = 0; } else { e.st = 'swim'; e.t = 1.2; h.y = -2; } }
    }
  } else if (e.st === 'arc') {
    // porpoise: it bursts out of the ice in a long arc and dives back in, leaving a hole at each end
    const k = 1 - e.t / 2.4; h.lerpVectors(e.arcFrom, e.arcTo, k); h.y = Math.sin(k * Math.PI) * 8 - 2;
    if (k > .08 && !e.splash1) { e.splash1 = true; iceHole(h.x, h.z, 2.8, 11); }
    if (!e.didHit && h.y > 0 && Math.hypot(P.pos.x - h.x, P.pos.z - h.z) < 3 && Math.abs(P.pos.y + 1 - h.y) < 3) { e.didHit = true; hurt(18 * D(), h); }
    if (e.t <= 0) { e.splash1 = false; e.st = 'swim'; e.t = 1.4; iceHole(h.x, h.z, 2.8, 11); }
  } else if (e.st === 'under') { h.y = -6; if (e.t <= 0) { e.st = 'swim'; e.t = 1; } }
  deepBody(e, dt);
  deepTarget(e);
}
function undertow(e) {
  // the floor groans and tilts, and you slide toward a hole: jump or dash to stay clear
  const a = rnd(6.283), r = rnd(10, 15); let x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r; const q = Math.hypot(x, z); if (q > 28) { x *= 28 / q; z *= 28 / q; }
  const c = new THREE.Vector3(x, 0, z); G.tow = c; audio.groan();
  const g = new THREE.Group(); g.position.set(x, .04, z); scene.add(g);
  const pit = new THREE.Mesh(new THREE.CircleGeometry(2.5, 32), new THREE.MeshBasicMaterial({ color: 0x000308 })); pit.rotation.x = -Math.PI / 2; g.add(pit);
  const rings = [0, 1, 2].map(i => { const m = new THREE.Mesh(RING_G, flatMat(.4)); m.rotation.x = -Math.PI / 2; m.position.y = .01; g.add(m); return m; });
  let T = 0, cd = 0;
  hazards.push({
    up(dt) {
      T += dt; cd -= dt; const on = T > .9 && T < 4.6;
      rings.forEach((m, i) => { const k = ((T * .6 + i / 3) % 1); m.scale.setScalar(2.5 + (1 - k) * 9); m.material.opacity = on ? k * .45 : .15; });
      g.rotation.y += dt * 2; G.tilt = on ? .045 : 0; G.tiltA = Math.atan2(z - P.pos.z, x - P.pos.x);
      if (on && G.mode === 'play' && P.grounded && P.dashT <= 0) { v1.set(x - P.pos.x, 0, z - P.pos.z); const d = v1.length(); if (d > .1) P.pos.addScaledVector(v1.normalize(), Math.min(d, 6.5 * dt)); if (Math.random() < .3) fx.spark(v1.set(P.pos.x, .1, P.pos.z), 1, SNOWC, 3, .08, 2, .4); }
      if (on && cd <= 0 && Math.hypot(P.pos.x - x, P.pos.z - z) < 2.5 && P.pos.y < 1) { cd = 1; if (hurt(18 * D(), c)) { chill(1.4); P.vel.set(P.pos.x - x, 9, P.pos.z - z).setLength(12); P.vel.y = 9; } }
      return T < 5 && !e.dead;
    },
    end() { G.tilt = 0; scene.remove(g); pit.material.dispose(); rings.forEach(m => m.material.dispose()); },
  });
}
function pressureRing(e) {
  // rings of light spiral out under the ice, then spikes shoot up along the spiral: stand in the gap between its arms
  const c = new THREE.Vector3(e.head.x, 0, e.head.z), N = 120, pts = [];
  for (let arm = 0; arm < 2; arm++) for (let i = 0; i < N / 2; i++) { const th = i * .22, r = 2 + th * 1.9, a = th + arm * Math.PI + e.sw; pts.push({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, t: .7 + th * .1, hit: false }); }
  const live = pts.filter(q => Math.hypot(q.x, q.z) < ARENA - 1);
  const im = new THREE.InstancedMesh(GEO.spike, new THREE.MeshBasicMaterial({ color: new THREE.Color(.7, 1.6, 2.4) }), live.length), warn = new THREE.InstancedMesh(DISC_G, flatMat(.35), live.length);
  im.frustumCulled = warn.frustumCulled = false; scene.add(im, warn); let T = 0;
  hazards.push({
    up(dt) {
      T += dt;
      live.forEach((q, i) => {
        const w = clamp((T - (q.t - .6)) / .6, 0, 1), up = T - q.t;
        QE.setFromAxisAngle(AXE.set(1, 0, 0), -Math.PI / 2); MM.compose(v1.set(q.x, .04, q.z), QE, v2.setScalar(w > 0 && up < 0 ? 1.2 * w : 0.0001)); warn.setMatrixAt(i, MM);
        const hh = up > 0 ? Math.min(up * 10, 1) * Math.max(0, 1 - Math.max(0, up - .8) * 2) * 2.4 : 0;
        QE.identity(); MM.compose(v1.set(q.x, hh * .45, q.z), QE, v2.set(.55, Math.max(hh, .0001), .55)); im.setMatrixAt(i, MM);
        if (up > 0 && up < .15 && !q.hit) { q.hit = true; if (Math.random() < .25) fx.spark(v1.set(q.x, .3, q.z), 3, CHILLC, 5, .08, 6, .4); if (Math.hypot(P.pos.x - q.x, P.pos.z - q.z) < 1.35 && P.pos.y < 1.6) hurt(15 * D(), v1); }
      });
      im.instanceMatrix.needsUpdate = warn.instanceMatrix.needsUpdate = true;
      return T < 3.6 && !e.dead;
    },
    end() { scene.remove(im, warn); im.material.dispose(); warn.material.dispose(); im.dispose(); warn.dispose(); },
  });
}
function breakIce() {
  // phase 2: the sea ice shatters into floes. The open water is freezing: stay on the floes.
  audio.shatter(26); addTrauma(.9); fx.burst(v1.set(0, .5, 0), 80, CHILLC, 18, .34, UPV);
  const floes = [new THREE.Vector3(0, 0, 0)]; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + .4; floes.push(new THREE.Vector3(Math.cos(a) * 16, 0, Math.sin(a) * 16)); }
  for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283 + 1; floes.push(new THREE.Vector3(Math.cos(a) * 28, 0, Math.sin(a) * 28)); }
  const R = floes.map((f, i) => (i === 0 ? 6.5 : i < 7 ? 5.2 : 4.2));
  ff2.floes = floes.map((p, i) => ({ p, r: R[i] }));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: beamT, uF: { value: floes.map((p, i) => new THREE.Vector3(p.x, p.z, R[i])) }, uK: { value: 0 } },
    vertexShader: 'varying vec3 vW;void main(){vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uT,uK;uniform vec3 uF[10];varying vec3 vW;
     void main(){float m=1e3;for(int i=0;i<10;i++){m=min(m,length(vW.xz-uF[i].xy)-uF[i].z);}
      if(m<0.)discard;float w=.5+.5*sin(vW.x*.7+uT*1.4)*sin(vW.z*.6-uT*1.1);vec3 c=mix(vec3(.0,.03,.08),vec3(.05,.2,.35),w*.6);c+=vec3(.6,1.,1.4)*exp(-m*5.)*.8;
      gl_FragColor=vec4(c,uK*.92);}`,
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(ARENA + 1, 80), mat); water.rotation.x = -Math.PI / 2; water.position.y = .03; scene.add(water); ff2.water = water;
  const rims = floes.map((p, i) => { const m = new THREE.Mesh(new THREE.RingGeometry(R[i] - .15, R[i] + .1, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(.8, 1.4, 2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.rotation.x = -Math.PI / 2; m.position.set(p.x, .045, p.z); scene.add(m); return m; });
  let cd = 0;
  hazards.push({
    up(dt) {
      mat.uniforms.uK.value = Math.min(1, mat.uniforms.uK.value + dt * 1.5); rims.forEach(m => { m.material.opacity = mat.uniforms.uK.value * .7; });
      cd -= dt; const onFloe = ff2.floes.some(f => Math.hypot(P.pos.x - f.p.x, P.pos.z - f.p.z) < f.r + .3);
      if (mat.uniforms.uK.value > .6 && !onFloe && P.pos.y < .3 && G.mode === 'play') { G.deepWet = true; P.slowMove = Math.max(P.slowMove, .2); if (cd <= 0) { cd = .55; if (hurt(7 * D())) chill(1.2); fx.spark(v1.set(P.pos.x, .2, P.pos.z), 8, CHILLC, 4, .1, 6, .5); } }
      return !!G.boss && !G.boss.dead;
    },
    end() { scene.remove(water); mat.dispose(); rims.forEach(m => { scene.remove(m); m.material.dispose(); }); ff2.water = null; ff2.floes = []; },
  });
}

/* --- Lightless --- */
function footstep(x, z, loud) {
  // only the real Lightless makes footsteps; they pan left and right so you can hear where it is
  const a = Math.atan2(x - P.pos.x, z - P.pos.z) - P.yaw, d = Math.hypot(x - P.pos.x, z - P.pos.z);
  audio.step(clamp(-Math.sin(a), -1, 1), clamp(1.4 - d / 30, .15, 1) * (loud ? 1.3 : 1));
}
function lightlessTick(e, dt, hpK) {
  lightlessPose(e, dt);
  const p = e.parts, dist = Math.hypot(P.pos.x - e.p.x, P.pos.z - e.p.z);
  p.eyes.forEach(m => m.scale.setScalar(.12 + (e.st === 'swipew' ? .06 : 0)));
  e.stepT = (e.stepT || 0) - dt; if (e.v.length() > .6 && e.stepT <= 0) { e.stepT = .55; footstep(e.p.x, e.p.z, e.echoT > 0); }
  // a lit crystal stuns it when it walks into the light (phase 2)
  lightBurn(e, dt);
  if (e.stun > 0) { e.stun -= dt; e.v.multiplyScalar(.85); e.swing = 0; p.lb.rotation.z = Math.sin(G.t * 30) * .03; e.o.position.set(e.p.x, 0, e.p.z); return; }
  p.lb.rotation.z = 0;
  if (e.echoT > 0) { e.echoT -= dt; if (e.echoT <= 0) enemies.forEach(o => { if (o.type === 'echo') echoPoof(o); }); }
  const hunt = e.p2 && e.st === 'idle';
  if (e.st === 'idle' || e.st === 'echo') { steer(e, P.pos.x, P.pos.z, dist < 6 ? 0 : (hunt ? 5.2 : e.speed), dt); e.p.x += e.v.x * dt; e.p.z += e.v.z * dt; faceYaw(e, P.pos.x, P.pos.z, 4, dt); if (hunt && dist < 7.5 && e.t <= 0) { e.st = 'swipew'; e.t = .55; e.c = 1; audio.warn(); } }
  else if (e.st === 'swipew') {
    e.v.multiplyScalar(.85); faceYaw(e, P.pos.x, P.pos.z, 6, dt); e.swing = 1 - e.t / .6;
    if (e.t <= 0) {
      e.swing = 0; audio.slash(1, true); fx.spark(v1.set(e.p.x, 3, e.p.z), 30, CHILLC, 12, .1, 0, .5);
      const f = ((P.pos.x - e.p.x) * Math.sin(e.yaw) + (P.pos.z - e.p.z) * Math.cos(e.yaw)) / (dist || 1);
      if (dist < 8 && f > -.1 && P.pos.y < 4) { if (hurt(24 * D(), e.p)) chill(.8); }
      e.c--; if (e.c > 0) { e.t = .5; } else { e.st = 'idle'; e.t = e.p2 ? 1.6 : 1.1; }
    }
  } else if (e.st === 'blink') lightlessStep(e, dt);
  else if (e.st === 'cast') { e.v.multiplyScalar(.85); faceYaw(e, P.pos.x, P.pos.z, 2, dt); if (e.t <= 0) { e.st = 'idle'; e.t = e.p2 ? .7 : 1; e.swing = 0; } }
  else if (e.st === 'grasp') round(e, 1.6, 1, () => graspLines(e));
  else if (e.st === 'lightsout') {
    e.v.multiplyScalar(.9); const fl = Math.floor((1.3 - e.t) / .32);
    if (fl !== e.flick) { e.flick = fl; ff2.lamps.forEach(L => { if (L.lit) L.k = fl % 2 ? 1 : .1; }); audio.tick(fl % 2 === 0); }
    if (e.t <= 0) { ff2.lamps.forEach(L => { L.lit = false; }); audio.slam(); addTrauma(.25); e.st = 'idle'; e.t = 1.2; hint('Slash the crystals to bring the light back.'); }
  } else if (e.st === 'echo') { /* handled above */ }
  e.o.position.set(e.p.x, 0, e.p.z); e.o.rotation.y = e.yaw;
  if (e.st === 'echo' && e.t <= 0) { e.st = 'idle'; e.t = 1; }
  // the room can never go permanently dark: if every crystal has been out for a while, one flickers back
  if ((G.litN || 0) === 0) { G.darkFor += G.lastReal || 0; if (G.darkFor > 6) G.fullDark = true; if (G.darkFor > 12) { const L = ff2.lamps.filter(lampLive).sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0]; if (L) { L.lit = true; L.burn = 0; audio.chime(); } G.darkFor = 0; } } else G.darkFor = 0;
}
function startEcho(e) {
  // its eyes split: copies appear, and only the real one makes footsteps
  audio.warn(); e.echoT = 8; fx.spark(v1.set(e.p.x, 9, e.p.z), 40, WHITE, 6, .08, 0, .6);
  const spots = [0, 1, 2].map(i => { const a = Math.atan2(P.pos.z, P.pos.x) + Math.PI + (i - 1) * 1.2, r = Math.min(lim() - 4, 20); return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r); });
  const real = Math.floor(rnd(3)); e.p.copy(spots[real]);
  spots.forEach((s, i) => { if (i === real) return; const c = spawn('echo', s); c.spawn = .4; c.hp = c.maxHp = 1; c.coreC = WHITE.clone(); });
}
function graspLines(e) {
  // frost lines crawl across the floor, then arms burst out of the ice along them
  audio.warn(); const n = 3, R = lim() - 1, base = rnd(6.283);
  for (let i = 0; i < n; i++) {
    const a = base + i / n * 6.283 + rnd(-.3, .3), from = new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R), dir = new THREE.Vector3(P.pos.x - from.x, 0, P.pos.z - from.z).normalize().applyAxisAngle(UPV, rnd(-.12, .12)), L = R * 2;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(1, .5), new THREE.MeshBasicMaterial({ color: new THREE.Color(.5, .9, 1.6), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); line.position.y = .03; scene.add(line);
    const arms = []; for (let j = 0; j < 14; j++) { const m = new THREE.Mesh(GEO.spike, darkMat); m.visible = false; scene.add(m); arms.push(m); }
    let T = 0, hit = false;
    hazards.push({
      up(dt) {
        T += dt; const k = clamp(T / 1, 0, 1), end = v1.copy(from).addScaledVector(dir, L * k);
        line.position.set((from.x + end.x) / 2, .03, (from.z + end.z) / 2); line.scale.x = Math.max(L * k, .01); line.rotation.set(-Math.PI / 2, 0, -Math.atan2(dir.z, dir.x)); line.material.opacity = T < 1.15 ? .35 + Math.abs(Math.sin(T * 12)) * .3 : Math.max(0, .5 - (T - 1.15));
        if (T > 1.15) arms.forEach((m, j) => { const t2 = T - 1.15 - j * .04; if (t2 < 0) return; const q = v2.copy(from).addScaledVector(dir, (j + .5) / 14 * L); if (Math.hypot(q.x, q.z) > lim()) return; m.visible = true; const h = Math.min(t2 * 12, 1) * Math.max(0, 1 - Math.max(0, t2 - .6) * 2.5) * 3.2; m.position.set(q.x, h * .45, q.z); m.scale.set(.35, Math.max(h, .001), .35); m.rotation.z = Math.sin(j * 7) * .3; });
        if (T > 1.2 && T < 1.8 && !hit && P.pos.y < 2.2) { const ax = P.pos.x - from.x, az = P.pos.z - from.z, t = clamp(ax * dir.x + az * dir.z, 0, L), dx = ax - dir.x * t, dz = az - dir.z * t; if (dx * dx + dz * dz < 1.4 && hurt(18 * D(), from)) { hit = true; chill(1); } }
        return T < 2.4 && !e.dead;
      },
      end() { scene.remove(line); line.geometry.dispose(); line.material.dispose(); arms.forEach(m => scene.remove(m)); },
    });
  }
}

/* --- The Long Night --- */
function nightTick(e, dt, hpK) {
  const p = e.parts, dist = Math.hypot(P.pos.x - e.p.x, P.pos.z - e.p.z);
  const vul = e.vulT > 0; if (vul) e.vulT -= dt;
  e.o.position.set(e.p.x, Math.sin(G.t * .7) * .5 + (vul ? -2.5 : 0) * Math.min(1, e.vulT || 0), e.p.z); e.yaw = Math.atan2(P.pos.x - e.p.x, P.pos.z - e.p.z); e.o.rotation.y = e.yaw;
  p.crown.rotation.y += dt * .4; p.crown.visible = !vul;
  const ck = (e.crownT || 0) > 0 ? 1 : 0; if (e.crownT > 0) e.crownT -= dt;
  p.stars.forEach((s, i) => s.material.color.copy(STARC).multiplyScalar(e.crownUp && !vul ? .12 : ck ? 1.2 + Math.sin(G.t * 20 + i) * .3 : .3));
  p.hands.forEach((h, i) => { h.position.y = 8 + Math.sin(G.t * 1.2 + i * 2) * .6; h.userData.gl.material.color.copy(GOLDC).multiplyScalar(e.st === 'dawn' || (e.handT || 0) > 0 ? .9 + Math.sin(G.t * 9) * .2 : .03); });
  if (e.handT > 0) e.handT -= dt;
  p.nm.uniforms.uF.value = Math.max(0, p.nm.uniforms.uF.value - dt * 4);
  if (vul) { if (Math.random() < .4) fx.spark(v1.set(e.p.x + rnd(-3, 3), rnd(4, 12), e.p.z + rnd(-3, 3)), 2, STARC, 3, .1, 4, .8); if (e.vulT <= 0) { e.st = 'idle'; e.t = 1; ff2.pylons.forEach(q => darkPylon(q)); e.crownUp = true; attackName('THE CROWN RETURNS'); } return; }
  // drift, keeping its distance
  if (e.st === 'idle') { const want = dist < 14 ? -1 : dist > 22 ? 1 : 0; steer(e, e.p.x + (P.pos.x - e.p.x) / (dist || 1) * want * 5 + Math.cos(e.phase * .3) * 4, e.p.z + (P.pos.z - e.p.z) / (dist || 1) * want * 5, 3, dt); e.p.x += e.v.x * dt; e.p.z += e.v.z * dt; const r = Math.hypot(e.p.x, e.p.z); if (r > 26) { e.p.x *= 26 / r; e.p.z *= 26 / r; } }
  else if (e.st === 'starfall') round(e, 1.25, 1.1, c => { e.crownT = .5; audio.icefall(); const px = P.pos.x + P.vel.x * .4, pz = P.pos.z + P.vel.z * .4; for (let i = 0; i < 8; i++) { const a = rnd(6.283), r = i === 0 ? 0 : rnd(3, 16); let x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r; const q = Math.hypot(x, z); if (q > ARENA - 2) { x *= (ARENA - 2) / q; z *= (ARENA - 2) / q; } starDrop(x, z, i * .06); } });
  else if (e.st === 'orbs') round(e, .5, 1, c => { const o0 = v1.set(e.p.x, 17, e.p.z).clone(); audio.orb(); const base = leadAim(o0, 21, .5); for (let i = -3; i <= 3; i++) orb(o0, base.clone().applyAxisAngle(UPV, i * .16 + (c % 2) * .08).multiplyScalar(21), 12); });
  else if ((e.st === 'eclipse' || e.st === 'dawn' || e.st === 'cast') && e.t <= 0) { e.st = 'idle'; e.t = 1.1; }
}
function starDrop(x, z, delay) {
  const ring = new THREE.Mesh(RING_G, flatMat(0)), fill = new THREE.Mesh(DISC_G, flatMat(0)), star = starMesh(1.5, STARC), tm = addMat(STARC, 0), trail = new THREE.Mesh(DZ.pillar, tm);
  for (const m of [ring, fill]) { m.rotation.x = -Math.PI / 2; m.position.set(x, .06, z); m.material.color.copy(STARC).multiplyScalar(.6); scene.add(m); } ring.scale.setScalar(2.4); star.visible = trail.visible = false; scene.add(star, trail);
  const ox = rnd(-8, 8), oz = rnd(-8, 8), dir = new THREE.Vector3(-ox, -36, -oz).normalize(); trail.quaternion.setFromUnitVectors(UPV, v1.copy(dir).negate());
  let T = -delay, hit = false;
  hazards.push({
    up(dt) {
      T += dt; if (T < 0) return true;
      ring.material.opacity = T < 1 ? .3 + Math.abs(Math.sin(T * 12)) * .3 : Math.max(0, .5 - (T - 1) * 1.5); fill.scale.setScalar(2.4 * clamp(T, 0, 1)); fill.material.opacity = T < 1 ? .14 : 0;
      if (T > .45 && T < 1) { const f = (T - .45) / .55; star.visible = trail.visible = true; star.position.set(x + ox * (1 - f), lerp(37, 1, f), z + oz * (1 - f)); star.rotation.y += dt * 12; star.rotation.z += dt * 7; trail.position.copy(star.position); trail.scale.set(.35, 14, .35); tm.opacity = .45; if (Math.random() < .8) fx.spark(star.position, 2, STARC, 2, .14, 0, .5); }
      if (T >= 1 && !hit) { hit = true; star.visible = false; v1.set(x, .5, z); audio.hit(.7); fx.burst(v1, 14, STARC, 11, .18, UPV); fx.spark(v1, 26, STARC, 9, .1, 6, .7); fx.ring(v1, .4, 3.6, .35, STARC); fx.flash(v1, STARC, 50, .2); rayBurst(x, z, 4.5, STARC, .45); floorShock(v1, .3); if (Math.hypot(P.pos.x - x, P.pos.z - z) < 2.4 && P.pos.y < 3) hurt(16 * D(), v1); }
      if (hit) { tm.opacity = Math.max(0, .45 - (T - 1) * 2); trail.scale.y = 14 * Math.max(.01, 1 - (T - 1) * 3); trail.position.y = .5; }
      return T < 1.6;
    },
    end() { scene.remove(ring, fill, star, trail); ring.material.dispose(); fill.material.dispose(); star.userData.m.dispose(); tm.dispose(); },
  });
}
function eclipse(e) {
  // the light closes into a circle, and the dark outside it hurts
  audio.warn(); const c = new THREE.Vector3(P.pos.x * .4, 0, P.pos.z * .4);
  const wall = new THREE.Mesh(waveG, waveMat(STARC, 10)), dark = new THREE.Mesh(new THREE.RingGeometry(1, 60, 64, 1), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
  wall.position.set(c.x, .6, c.z); dark.rotation.x = -Math.PI / 2; dark.position.set(c.x, .05, c.z); scene.add(wall, dark);
  let T = 0, cd = 0;
  hazards.push({
    up(dt) {
      T += dt; cd -= dt; const R = T < 1 ? 32 : T < 5 ? lerp(32, 7.5, (T - 1) / 4) : T < 7.2 ? 7.5 : lerp(7.5, 40, (T - 7.2) / 1.2);
      wall.scale.set(R, 1, R); wall.material.uniforms.uA.value = T < 1 ? .3 + Math.abs(Math.sin(T * 10)) * .3 : .9; dark.scale.setScalar(R); dark.material.opacity = T < 1 ? T * .4 : T < 7.2 ? .55 : Math.max(0, .55 - (T - 7.2));
      G.eclipseK = T < 7.2 ? Math.min(.45, T * .2) : Math.max(0, .45 - (T - 7.2) * .5);
      if (T > 1 && T < 7.2 && cd <= 0 && Math.hypot(P.pos.x - c.x, P.pos.z - c.z) > R && G.mode === 'play') { cd = .5; hurt(6 * D(), c); fx.spark(v1.set(P.pos.x, 1, P.pos.z), 6, STARC, 3, .08, 0, .4); }
      return T < 8.4 && !e.dead;
    },
    end() { G.eclipseK = 0; scene.remove(wall, dark); wall.material.dispose(); dark.geometry.dispose(); dark.material.dispose(); },
  });
}
function dawnDenied(e) {
  // its hands glow gold, and your Hold drains unless you stand in a golden spot
  e.handT = .9; audio.bell(); const spots = [];
  for (let i = 0; i < 3; i++) { let x, z, tries = 0; do { const a = rnd(6.283), r = rnd(6, 20); x = Math.cos(a) * r; z = Math.sin(a) * r; tries++; } while (tries < 20 && (pillars.some(q => Math.hypot(q.x - x, q.z - z) < q.r + 3.5) || spots.some(s => Math.hypot(s.x - x, s.z - z) < 8))); spots.push(new THREE.Vector3(x, 0, z)); }
  const ms = spots.map(s => { const g = new THREE.Group(); g.position.copy(s); const d = new THREE.Mesh(DISC_G, poolDisc(GOLDC.clone().multiplyScalar(.4), 0)); d.rotation.x = -Math.PI / 2; d.position.y = .05; d.scale.setScalar(3.2); g.add(d); const b = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.2, 14, 24, 1, true), glowDisc(GOLDC.clone().multiplyScalar(.12), 0)); b.position.y = 7; g.add(b); scene.add(g); return { g, d, b }; });
  let T = 0;
  hazards.push({
    up(dt) {
      T += dt; const on = T > .9 && T < 7.2, k = T < .9 ? T / .9 : T > 7.2 ? Math.max(0, 1 - (T - 7.2) * 3) : 1;
      ms.forEach(m => { m.d.material.opacity = .6 * k; m.b.material.opacity = .22 * k; m.b.rotation.y += dt; });
      const safe = spots.some(s => Math.hypot(P.pos.x - s.x, P.pos.z - s.z) < 3.2);
      if (on && !safe && G.mode === 'play') { P.hp = Math.max(6, P.hp - 5 * dt); if (holding && P.hp <= 10) releaseHold(); if (Math.random() < .3) fx.spark(v1.set(P.pos.x, 1.5, P.pos.z), 1, GOLDC, 2, .08, -2, .4); }
      $('mw').classList.toggle('drain', on && !safe);
      return T < 7.6 && !e.dead;
    },
    end() { $('mw').classList.remove('drain'); ms.forEach(m => { scene.remove(m.g); m.d.material.dispose(); m.b.material.dispose(); m.b.geometry.dispose(); }); },
  });
}
/* --- Lightless (reworked): only the light can hurt it --- */
const LL_R = 7;
const inLight = (x, z, pad = 0) => ff2.lamps.some(L => L.lit && Math.hypot(L.x - x, L.z - z) < LL_R + pad);
const DARKB = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .85, depthWrite: false, side: THREE.DoubleSide }); KEEP.add(DARKB);
const RIMC = new THREE.Color(.9, 1.3, 2.2);
const addMat = (c, op = 0) => new THREE.MeshBasicMaterial({ color: c.clone(), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
function lightBurn(e, dt) {
  // a lit crystal sears it while it stands in the light, and slowly burns out doing it
  let n = 0; const ch = v3.set(e.p.x, 6.5, e.p.z);
  for (const L of ff2.lamps) {
    if (!L.lit || Math.hypot(L.x - e.p.x, L.z - e.p.z) > LL_R + e.r * .5 || e.parts.lb.position.y < -3) continue;
    n++; L.drain = (L.drain || 0) + dt * (e.p2 ? 1.35 : 1);
    if (Math.random() < dt * 18) fx.tracer(v1.set(L.x + rnd(-.3, .3), 2.4, L.z + rnd(-.3, .3)), v2.set(e.p.x + rnd(-.6, .6), rnd(3, 9), e.p.z + rnd(-.6, .6)), false, .06);
    if (L.drain > 7) { L.lit = false; L.drain = 0; L.burn = 0; audio.crack(); fx.spark(v1.set(L.x, 2, L.z), 24, LAMPC, 6, .1, 2, .7); fx.ring(v1.set(L.x, .1, L.z), LL_R, .5, .4, LAMPC); }
  }
  if (!n) { e.searT = 0; return; }
  e.searT = (e.searT || 0) + dt;
  damage0(e, (e.p2 ? 175 : 140) * n * dt, { tick: true, strike: true, ignoreShield: true, ap: 1 });
  if (Math.random() < dt * 30) fx.spark(v1.set(e.p.x + rnd(-1, 1), rnd(2, 10), e.p.z + rnd(-1, 1)), 2, LAMPC, 3, .09, -4, .5);
  if (e.parts.eyes) e.parts.eyes.forEach(m => m.scale.setScalar(.2));
}
function llPool(x, z, r) {
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  const d = new THREE.Mesh(DISC_G, DARKB); d.rotation.x = -Math.PI / 2; d.position.y = .05; d.scale.setScalar(r); g.add(d);
  const rm = addMat(RIMC, .6), ring = new THREE.Mesh(RING_G, rm); ring.rotation.x = -Math.PI / 2; ring.position.y = .06; ring.scale.setScalar(r); g.add(ring);
  g.userData.rm = rm; g.userData.ring = ring; g.userData.d = d; return g;
}
const llPoolOff = g => { scene.remove(g); g.userData.rm.dispose(); };
// SHADOW STEP: melts into the floor, its shadow races to you, and it bursts up under your feet
function lightlessStep(e, dt) {
  e.bT += dt; const B = e.parts.lb;
  if (e.bPh === 0) { B.position.y = -e.bT / .45 * 12; if (!e.pool) e.pool = llPool(e.p.x, e.p.z, 2.6); if (e.bT > .45) { e.bPh = 1; e.bT = 0; audio.wind(); } }
  else if (e.bPh === 1) {
    const dx = P.pos.x - e.p.x, dz = P.pos.z - e.p.z, d = Math.hypot(dx, dz), sp = 20 * dt;
    if (d > .1) { e.p.x += dx / d * Math.min(sp, d); e.p.z += dz / d * Math.min(sp, d); }
    e.pool.position.set(e.p.x, 0, e.p.z); if (Math.random() < .5) fx.spark(v1.set(e.p.x, .2, e.p.z), 2, RIMC, 2, .08, 1, .5);
    if (e.bT > 1.1 || d < .6) { e.bPh = 2; e.bT = 0; audio.warn(); e.pool.userData.d.scale.setScalar(3.6); e.pool.userData.ring.scale.setScalar(3.6); }
  } else if (e.bPh === 2) { const k = e.bT / .6; e.pool.userData.rm.opacity = .4 + Math.abs(Math.sin(e.bT * 30)) * .5; e.pool.userData.ring.scale.setScalar(3.6 * (1.8 - k * .8)); if (e.bT > .6) { e.bPh = 3; e.bT = 0; audio.slam(); addTrauma(.5); fx.burst(v1.set(e.p.x, .5, e.p.z), 30, RIMC, 14, .3, UPV); fx.ring(v1, .5, 6, .4, RIMC); floorShock(v1, .5); if (Math.hypot(P.pos.x - e.p.x, P.pos.z - e.p.z) < 3.6 && P.pos.y < 3) { if (hurt(26 * D(), v1)) { P.vel.y = 11; chill(1); } } spikeBurst(e.p.x, e.p.z, 3.4, 10); } }
  else { B.position.y = Math.min(0, -12 + e.bT / .18 * 12); e.pool.userData.d.material.opacity = .85; if (e.bT > .5) { B.position.y = 0; llPoolOff(e.pool); e.pool = null; e.c--; if (e.c > 0) { e.bPh = 0; e.bT = 0; } else { e.st = 'idle'; e.t = .9; } } }
}
function spikeBurst(x, z, r, n) {
  const im = new THREE.InstancedMesh(GEO.spike, darkMat, n); scene.add(im); const pts = [];
  for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rnd(-.2, .2), rr = rnd(.3, 1) * r; pts.push([x + Math.cos(a) * rr, z + Math.sin(a) * rr, rnd(2, 4.5), new THREE.Euler(Math.sin(a) * .5, 0, -Math.cos(a) * .5)]); }
  let T = 0;
  hazards.push({ up(dt) { T += dt; const k = T < .1 ? T / .1 : Math.max(.01, 1 - (T - .4) / .5); pts.forEach(([px, pz, h, eu], i) => { QE.setFromEuler(eu); MM.compose(v1.set(px, 0, pz), QE, v2.set(.4, h * k, .4)); im.setMatrixAt(i, MM); }); im.instanceMatrix.needsUpdate = true; return T < .9; }, end() { scene.remove(im); im.dispose(); } });
}
// NIGHT HANDS: two giant hands rise out of the ice on either side of you and clap shut
function handMesh() {
  const g = new THREE.Group(), vein = addMat(RIMC, .9);
  const palm = new THREE.Mesh(GEO.box, darkMat); palm.scale.set(2, 2.8, .55); palm.position.y = 1.4; g.add(palm);
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(GEO.spike, darkMat); f.scale.set(.3, 2.2, .3); f.position.set(-.75 + i * .5, 3.8 + (i === 1 || i === 2 ? .2 : 0), 0); f.rotation.z = (i - 1.5) * -.08; g.add(f); const v = new THREE.Mesh(GEO.box, vein); v.scale.set(.06, 1.6, .6); v.position.set(-.75 + i * .5, 2.4, 0); g.add(v); }
  const th = new THREE.Mesh(GEO.spike, darkMat); th.scale.set(.32, 1.6, .32); th.position.set(1.2, 1.8, 0); th.rotation.z = -.9; g.add(th);
  g.userData.vein = vein; return g;
}
function nightHands(delay) {
  const a = rnd(3.14);
  let T = -delay, x = 0, z = 0, ux = Math.cos(a), uz = Math.sin(a), hit = false, H = [], pools = [], line = null;
  const S = 5.5;
  hazards.push({
    up(dt) {
      T += dt; if (T < 0) return true;
      if (!pools.length) {
        x = P.pos.x; z = P.pos.z; const q = Math.hypot(x, z); if (q > lim() - 6) { x *= (lim() - 6) / q; z *= (lim() - 6) / q; }
        for (const sd of [-1, 1]) { pools.push(llPool(x + ux * S * sd, z + uz * S * sd, 1.9)); const h = handMesh(); h.position.set(x + ux * S * sd, -5, z + uz * S * sd); h.rotation.y = -a + (sd > 0 ? Math.PI : 0) + Math.PI / 2; h.scale.setScalar(1.9); scene.add(h); H.push(h); }
        line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), addMat(RIMC, .3)); line.rotation.set(-Math.PI / 2, 0, -a); line.position.set(x, .06, z); line.scale.set(S * 2, 2.6, 1); scene.add(line); audio.warn();
      }
      line.material.opacity = T < .85 ? .1 + Math.abs(Math.sin(T * 14)) * .18 : Math.max(0, .5 - (T - .85) * 2);
      H.forEach((h, i) => { const sd = i ? 1 : -1; let off = S, y = -5;
        if (T < .85) y = -5 + Math.min(1, T / .7) * 2.5; else if (T < 1.05) { y = lerp(-2.5, 0, (T - .85) / .2); } else if (T < 1.2) { y = 0; off = lerp(S, .9, (T - 1.05) / .15); } else { y = -(T - 1.6) * 10 * (T > 1.6 ? 1 : 0); off = .9; }
        h.position.set(x + ux * off * sd, y, z + uz * off * sd); h.userData.vein.opacity = .6 + Math.sin(T * 20) * .3; });
      if (T >= 1.2 && !hit) { hit = true; audio.slam(); addTrauma(.45); fx.burst(v1.set(x, 2.5, z), 26, RIMC, 12, .25); fx.spark(v1, 30, CHILLC, 10, .1, 4, .6); fx.flash(v1, RIMC, 80, .2);
        const px = P.pos.x - x, pz = P.pos.z - z, al = Math.abs(px * ux + pz * uz), pe = Math.abs(-px * uz + pz * ux); if (al < S && pe < 1.8 && P.pos.y < 4.5) { if (hurt(24 * D(), v1)) chill(1.2); } }
      return T < 2.2;
    },
    end() { H.forEach(h => { scene.remove(h); h.userData.vein.dispose(); }); pools.forEach(llPoolOff); if (line) { scene.remove(line); line.geometry.dispose(); line.material.dispose(); } },
  });
}
// DEVOUR THE LIGHT: it drinks the nearest lit crystals, then sweeps a beam of pure dark across the cave
function devourLight(e) {
  const near = ff2.lamps.filter(L => L.lit).sort((a, b) => Math.hypot(a.x - e.p.x, a.z - e.p.z) - Math.hypot(b.x - e.p.x, b.z - e.p.z)).slice(0, e.p2 ? 2 : 1);
  const g = new THREE.Group(); g.position.set(e.p.x, 6, e.p.z); scene.add(g);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, fog: false })), rimM = addMat(RIMC, 0), rim = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1, 16, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5), rimM); rimM.side = THREE.BackSide; rimM.blending = THREE.NormalBlending; rim.renderOrder = -1;
  core.scale.set(1, 1, .01); rim.scale.set(1, 1, .01); g.add(core, rim);
  const tg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(.5, 0, 0), addMat(RIMC, 0)); tg.rotation.x = -Math.PI / 2; tg.position.set(e.p.x, .06, e.p.z); scene.add(tg);
  let T = 0, a0 = Math.atan2(P.pos.x - e.p.x, P.pos.z - e.p.z), sd = Math.random() < .5 ? 1 : -1, cd = 0; const sweep = e.p2 ? 2.1 : 1.6, span = e.p2 ? 2.3 : 1.8, L = 46;
  a0 -= sd * span / 2; e.yaw = a0; e.swing = 1;
  hazards.push({
    up(dt) {
      T += dt; cd -= dt;
      if (T < 1.4) { // drink the light
        near.forEach(Lp => { if (Math.random() < .7) fx.streak(v1.set(Lp.x + rnd(-.4, .4), 2.4, Lp.z + rnd(-.4, .4)), 1, v2.set(e.p.x - Lp.x, 4, e.p.z - Lp.z).normalize(), .05, LAMPC, Math.hypot(e.p.x - Lp.x, e.p.z - Lp.z) * 1.6, .6, .06); Lp.drain = Math.max(Lp.drain || 0, T / 1.4 * 7); });
        tg.rotation.z = -(Math.PI / 2 - a0); tg.scale.set(L, 1.6, 1); tg.material.opacity = .1 + Math.abs(Math.sin(T * 12)) * .15; e.yaw = a0; e.swing = Math.min(1, T);
        if (T + dt >= 1.4) { near.forEach(Lp => { Lp.lit = false; Lp.drain = 0; Lp.burn = 0; fx.spark(v1.set(Lp.x, 2, Lp.z), 20, LAMPD, 4, .1, 0, .5); }); audio.laser(true); addTrauma(.3); }
        return !e.dead;
      }
      tg.material.opacity = 0;
      const k = clamp((T - 1.4) / sweep, 0, 1), a = a0 + sd * span * k, f = Math.min(1, (T - 1.4) / .12) * (T > 1.4 + sweep ? Math.max(0, 1 - (T - 1.4 - sweep) / .3) : 1);
      e.yaw = a; g.rotation.y = a; core.scale.set(f, f, L); rim.scale.set(1 + Math.sin(T * 60) * .08, 1 + Math.sin(T * 60) * .08, L); rimM.opacity = .7 * f; if (Math.random() < .9) { const rr = rnd(2, 40); fx.spark(v1.set(e.p.x + Math.sin(a) * rr, 6 + rnd(-1, 1), e.p.z + Math.cos(a) * rr), 1, RIMC, 1.5, .14, 0, .5); }
      if (Math.random() < .8) { const rr = rnd(3, 30); fx.spark(v1.set(e.p.x + Math.sin(a) * rr, .3, e.p.z + Math.cos(a) * rr), 2, RIMC, 5, .1, 8, .4); }
      if (f > .5 && cd <= 0 && P.pos.y < 8 && G.mode === 'play') { const px = P.pos.x - e.p.x, pz = P.pos.z - e.p.z, al = px * Math.sin(a) + pz * Math.cos(a), pe = Math.abs(px * Math.cos(a) - pz * Math.sin(a)); if (al > 0 && pe < 1.6) { cd = .25; if (hurt(11 * D(), g.position)) chill(.5); } }
      if (T > 1.4 + sweep + .3) { audio.laser(false); return false; }
      return !e.dead;
    },
    end() { audio.laser(false); e.swing = 0; scene.remove(g, tg); core.geometry.dispose(); core.material.dispose(); rim.geometry.dispose(); rimM.dispose(); tg.geometry.dispose(); tg.material.dispose(); },
  });
}
// INK RAIN: drops of dark fall from the cave roof and leave burning puddles — but light boils them away
function inkRain(e) {
  const n = e.p2 ? 30 : 22;
  for (let i = 0; i < n; i++) {
    const d = i * (e.p2 ? .08 : .1); let x, z;
    if (i % 3 === 0) { x = P.pos.x + rnd(-2, 2); z = P.pos.z + rnd(-2, 2); } else { const a = rnd(6.283), r = Math.sqrt(Math.random()) * (lim() - 2); x = Math.cos(a) * r; z = Math.sin(a) * r; }
    inkDrop(x, z, d);
  }
}
const INKG = new THREE.IcosahedronGeometry(1, 1).scale(.45, 1, .45);
function inkDrop(x, z, delay) {
  let T = -delay, hit = false, safe = false; const top = (G.ceil ? G.ceil(x, z) : 18) - .5;
  let ring = null, drop = null, pud = null, rm = null, cd = 0;
  hazards.push({
    up(dt) {
      T += dt; if (T < 0) return true;
      if (!ring) { safe = inLight(x, z, -1); ring = new THREE.Mesh(RING_G, rm = addMat(safe ? LAMPC : RIMC, .4)); ring.rotation.x = -Math.PI / 2; ring.position.set(x, .06, z); ring.scale.setScalar(1.6); scene.add(ring); drop = new THREE.Mesh(INKG, darkMat); drop.position.set(x, top, z); scene.add(drop); }
      if (T < .8) { drop.position.y = lerp(top, .4, (T / .8) ** 2); ring.scale.setScalar(1.6 * (1.5 - T / .8 * .5)); rm.opacity = .2 + T * .4; if (safe && drop.position.y < 5) { drop.scale.setScalar(Math.max(.01, (drop.position.y) / 5)); if (Math.random() < .5) fx.spark(drop.position, 2, LAMPC, 3, .08, -2, .4); } return true; }
      if (!hit) { hit = true; scene.remove(drop); if (safe) { fx.spark(v1.set(x, .4, z), 10, LAMPC, 4, .08, -3, .5); return false; } audio.hit(.4); fx.spark(v1.set(x, .3, z), 16, RIMC, 6, .09, 8, .5); pud = llPool(x, z, 1.8); if (Math.hypot(P.pos.x - x, P.pos.z - z) < 1.8 && P.pos.y < 2.5) { if (hurt(14 * D(), v1)) chill(.5); } }
      cd -= dt; const life = 4;
      if (pud) { const k = T - .8; pud.userData.rm.opacity = .45 * Math.max(0, 1 - k / life); pud.userData.d.scale.setScalar(1.8 * Math.max(.05, 1 - Math.max(0, k - life + .6) / .6));
        if (Math.hypot(P.pos.x - x, P.pos.z - z) < 1.8 && P.pos.y < .6) { P.slowMove = Math.max(P.slowMove, .2); if (cd <= 0) { cd = .5; hurt(5 * D()); } } if (k > life) return false; }
      return true;
    },
    end() { if (ring) { scene.remove(ring); rm.dispose(); } if (drop) scene.remove(drop); if (pud) llPoolOff(pud); },
  });
}
// THE DARK TIDE: a wall of night rolls across the whole cave; only the light keeps you safe
let TIDE_T = null;
function tideTex() {
  if (TIDE_T) return TIDE_T; const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
  for (let i = 0; i < 260; i++) { const px = Math.random() * 512, w = 1 + Math.random() * 4, h = 30 + Math.random() * 98, gr = x.createLinearGradient(0, 128, 0, 128 - h); gr.addColorStop(0, `rgba(255,255,255,${.25 + Math.random() * .5})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(px, 128 - h, w, h); }
  const b = x.createLinearGradient(0, 128, 0, 96); b.addColorStop(0, 'rgba(255,255,255,.9)'); b.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = b; x.fillRect(0, 96, 512, 32);
  TIDE_T = new THREE.CanvasTexture(c); TIDE_T.wrapS = THREE.RepeatWrapping; TIDE_T.repeat.x = 3; return TIDE_T;
}
function darkTide(e, delay = 0) {
  const a = rnd(6.283), dx = Math.cos(a), dz = Math.sin(a), R = lim() + 4, g = new THREE.Group(); scene.add(g); g.visible = false; g.rotation.y = Math.atan2(dx, dz);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(90, 14).translate(0, 7, 0), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .9, depthWrite: false, side: THREE.DoubleSide })); g.add(wall);
  const tail = new THREE.Mesh(new THREE.PlaneGeometry(90, 26).rotateX(-Math.PI / 2).translate(0, .08, -13), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .6, depthWrite: false })); g.add(tail);
  const em = addMat(RIMC, .5), edge = new THREE.Mesh(new THREE.PlaneGeometry(90, 1.2).translate(0, 13.6, .05), em); g.add(edge);
  const wisp = new THREE.MeshBasicMaterial({ map: tideTex(), color: RIMC.clone(), transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), front = new THREE.Mesh(new THREE.PlaneGeometry(90, 14).translate(0, 7, .3), wisp); g.add(front);
  const fm = addMat(RIMC, .25), foot = new THREE.Mesh(new THREE.PlaneGeometry(90, 2).rotateX(-Math.PI / 2).translate(0, .1, .8), fm); g.add(foot);
  let T = -delay, hit = false; const dur = 3.6;
  hazards.push({
    up(dt) {
      T += dt; if (T < 0) return true; g.visible = true;
      const s = T < 1.2 ? -R : lerp(-R, R, (T - 1.2) / dur); g.position.set(dx * s, 0, dz * s); wisp.map.offset.x = T * .05; wisp.opacity = Math.min(1, T) * .9; G.darkK = Math.min(.25, T * .2);
      wall.material.opacity = T < 1.2 ? T / 1.2 * .9 : .9; em.opacity = .35 + Math.sin(T * 9) * .15;
      ff2.lamps.forEach(L => { if (L.lit) L.pool.material.opacity = .65 + Math.sin(T * 8) * .1; });
      if (T > 1.2 && Math.random() < .9) fx.spark(v1.set(dx * s + -dz * rnd(-30, 30), rnd(.5, 13), dz * s + dx * rnd(-30, 30)), 2, RIMC, 2, .1, 0, .6);
      const ps = P.pos.x * dx + P.pos.z * dz;
      if (T > 1.2 && !hit && Math.abs(ps - s) < 1.2 && G.mode === 'play' && P.pos.y < 13) { hit = true; if (!inLight(P.pos.x, P.pos.z)) { if (hurt(28 * D(), v1.set(P.pos.x - dx, 1, P.pos.z - dz))) { chill(1.5); P.vel.addScaledVector(v2.set(dx, 0, dz), 10); } } else { fx.ring(v1.set(P.pos.x, .2, P.pos.z), .5, 3, .4, LAMPC); audio.chime(); } }
      return T < 1.2 + dur && !e.dead;
    },
    end() { G.darkK = 0; scene.remove(g); [wall, tail, edge, foot, front].forEach(m => m.geometry.dispose()); wall.material.dispose(); tail.material.dispose(); em.dispose(); fm.dispose(); wisp.dispose(); },
  });
}

/* --- The Long Night: new attacks --- */
const SPARKG = (() => { const g = new THREE.OctahedronGeometry(1, 0); return g; })();
function starMesh(s, col) { const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: col.clone(), fog: false }); const a = new THREE.Mesh(SPARKG, m); a.scale.set(.22 * s, 1.4 * s, .22 * s); const b = a.clone(); b.rotation.z = Math.PI / 2; const c = a.clone(); c.rotation.x = Math.PI / 2; const h = new THREE.Mesh(GEO.ico, m); h.scale.setScalar(.35 * s); g.add(a, b, c, h); g.userData.m = m; return g; }
function rayBurst(x, z, r, col, life = .55) {
  const n = 10, g = new THREE.Group(); g.position.set(x, .1, z); scene.add(g); const m = addMat(col, .9);
  for (let i = 0; i < n; i++) { const b = new THREE.Mesh(DZ.beam, m); b.rotation.y = i / n * 6.283 + rnd(-.1, .1); b.scale.set(.01, .08, .45); g.add(b); }
  let T = 0;
  hazards.push({ up(dt) { T += dt; const k = T / life; g.children.forEach((b, i) => { b.scale.x = r * Math.min(1, k * 3) * (.7 + (i % 3) * .15); }); m.opacity = .9 * (1 - k); return T < life; }, end() { scene.remove(g); m.dispose(); } });
}
// CONSTELLATION: stars appear around the summit, link up one by one, and the lines ignite
function constellation(e, delay = 0) {
  const n = e.p2 ? 7 : 6, pts = []; let tries = 0;
  while (pts.length < n && tries++ < 200) { const a = rnd(6.283), r = rnd(4, lim() - 3), x = Math.cos(a) * r, z = Math.sin(a) * r; if (pts.every(p => Math.hypot(p.x - x, p.z - z) > 8)) pts.push(new THREE.Vector3(x, 1.4, z)); }
  pts.sort((p, q) => Math.atan2(p.z, p.x) - Math.atan2(q.z, q.x));
  // order so lines cross the player's side of the arena
  const segs = pts.map((p, i) => [p, pts[(i + 2) % pts.length]]);
  const stars = [], lines = [], slab = [];
  let T = -delay, fired = false;
  hazards.push({
    up(dt) {
      T += dt; if (T < 0) return true;
      if (!stars.length) { audio.bell(); pts.forEach(p => { const s = starMesh(.9, STARC); s.position.copy(p); s.scale.setScalar(.01); scene.add(s); stars.push(s); });
        segs.forEach(([a, b]) => { const L = a.distanceTo(b), m = addMat(STARC, .7), l = new THREE.Mesh(DZ.beam, m); l.position.copy(a); l.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); l.scale.set(.01, .05, .05); scene.add(l); lines.push({ l, m, L });
          const sm = addMat(STARC, 0), sl = new THREE.Mesh(DZ.slab, sm); sl.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2); sl.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); sl.scale.set(L, .01, 1.3); scene.add(sl); slab.push({ sl, sm }); }); }
      stars.forEach((s, i) => { s.scale.setScalar(Math.min(1, Math.max(0, T - i * .12) * 3)); s.rotation.y += dt * 3; s.position.y = 1.4 + Math.sin(T * 3 + i) * .2; });
      lines.forEach((o, i) => { const k = clamp((T - .5 - i * .2) / .35, 0, 1); o.l.scale.x = Math.max(.01, o.L * k); o.m.opacity = T < 2.1 ? .25 + Math.abs(Math.sin(T * 10 + i)) * .3 : 0; });
      if (T >= 2.1 && !fired) { fired = true; audio.zap(); addTrauma(.35); slab.forEach(o => fx.spark(o.sl.position, 10, STARC, 8, .1, 4, .5));
        if (G.mode === 'play' && P.pos.y < 3.5) for (const [a, b] of segs) { const bx = b.x - a.x, bz = b.z - a.z, t = clamp(((P.pos.x - a.x) * bx + (P.pos.z - a.z) * bz) / (bx * bx + bz * bz), 0, 1), qx = P.pos.x - a.x - bx * t, qz = P.pos.z - a.z - bz * t; if (qx * qx + qz * qz < 1.1) { hurt(24 * D(), a); break; } } }
      if (T >= 2.1) { const k = (T - 2.1) / .5; slab.forEach(o => { o.sl.scale.y = Math.min(1, k * 6) * 3.5; o.sm.opacity = .6 * Math.max(0, 1 - k); }); stars.forEach(s => s.scale.setScalar(Math.max(.01, 1 - k))); }
      return T < 2.6 && !e.dead;
    },
    end() { stars.forEach(s => { scene.remove(s); s.userData.m.dispose(); }); lines.forEach(o => { scene.remove(o.l); o.m.dispose(); }); slab.forEach(o => { scene.remove(o.sl); o.sm.dispose(); }); },
  });
}
// MOONFALL: it pulls the moon down out of the sky onto you
const MOONG = (() => { const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { v1.fromBufferAttribute(p, i); const n = 1 - .06 * Math.max(0, Math.sin(v1.x * 7) * Math.sin(v1.y * 6) * Math.sin(v1.z * 8)) - .04 * Math.random(); p.setXYZ(i, v1.x * n, v1.y * n, v1.z * n); } g.computeVertexNormals(); return g; })();
const moonMat = new THREE.MeshStandardMaterial({ color: 0xc9d2e2, roughness: .95, metalness: 0, flatShading: true, emissive: 0x30384a }); KEEP.add(moonMat);
function moonfall(e) {
  const m = new THREE.Mesh(MOONG, moonMat), R = 7.5, gl = new THREE.Mesh(DZ.sphere, addMat(STARC.clone().multiplyScalar(.35), .1)); m.scale.setScalar(R); gl.scale.setScalar(R * 1.18); m.add(gl); gl.scale.setScalar(1.18); scene.add(m);
  const sh = new THREE.Mesh(DISC_G, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false })), rm = addMat(STARC, .5), ring = new THREE.Mesh(RING_G, rm);
  for (const q of [sh, ring]) { q.rotation.x = -Math.PI / 2; q.position.y = .06; scene.add(q); }
  const tgt = new THREE.Vector3(P.pos.x, 0, P.pos.z); let T = 0, hit = false; const fall = 3.4, AOE = 10;
  hazards.push({
    up(dt) {
      T += dt;
      if (T < 1.4) { tgt.x = lerp(tgt.x, P.pos.x, clamp(dt * 2, 0, 1)); tgt.z = lerp(tgt.z, P.pos.z, clamp(dt * 2, 0, 1)); const q = Math.hypot(tgt.x, tgt.z); if (q > lim() - 4) { tgt.x *= (lim() - 4) / q; tgt.z *= (lim() - 4) / q; } }
      const k = clamp(T / fall, 0, 1);
      if (T < fall) { m.position.set(tgt.x + (1 - k) * 18, lerp(90, R * .6, k * k), tgt.z - (1 - k) * 10); m.rotation.y += dt * .5; m.rotation.x += dt * .3; sh.position.set(tgt.x, .06, tgt.z); ring.position.set(tgt.x, .07, tgt.z); sh.scale.setScalar(AOE * (.3 + .7 * k)); sh.material.opacity = .25 + .45 * k; ring.scale.setScalar(AOE); rm.opacity = .25 + Math.abs(Math.sin(T * (6 + 14 * k))) * .5; if (Math.random() < .5) fx.spark(v1.copy(m.position).add(v2.set(rnd(-R, R), rnd(-R, R), rnd(-R, R)).multiplyScalar(.9)), 1, STARC, 2, .2, 0, .6); return !e.dead; }
      if (!hit) { hit = true; v1.set(tgt.x, .5, tgt.z); audio.slam(); audio.shatter(20); addTrauma(1); fx.flash(v1, STARC, 300, .4); fx.burst(v1, 60, STARC, 22, .5, UPV); fx.spark(v1, 60, SNOWC, 20, .14, 6, 1); fx.ring(v1, 1, AOE * 1.8, .6, STARC); floorShock(v1, 1); rayBurst(tgt.x, tgt.z, AOE * 1.6, STARC, .7);
        if (Math.hypot(P.pos.x - tgt.x, P.pos.z - tgt.z) < AOE && P.pos.y < 6) hurt(34 * D(), v1);
        // the moon breaks: shards roll outward
        for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; moonShard(tgt.x + Math.cos(a) * 3, tgt.z + Math.sin(a) * 3, Math.cos(a), Math.sin(a)); } }
      m.scale.setScalar(R * Math.max(.01, 1 - (T - fall) * 4)); sh.material.opacity = Math.max(0, .7 - (T - fall) * 2); rm.opacity = sh.material.opacity;
      return T < fall + .4;
    },
    end() { scene.remove(m, sh, ring); gl.material.dispose(); sh.material.dispose(); rm.dispose(); },
  });
}
function moonShard(x, z, dx, dz) {
  const m = new THREE.Mesh(GEO.dodeca, moonMat); m.scale.setScalar(rnd(.9, 1.4)); m.position.set(x, 1, z); scene.add(m); let T = 0, hit = false; const sp = rnd(13, 17);
  hazards.push({ up(dt) { T += dt; m.position.x += dx * sp * dt; m.position.z += dz * sp * dt; m.rotation.x += dt * 8; m.rotation.z += dt * 6; if (Math.random() < .5) fx.spark(m.position, 1, STARC, 1, .12, 0, .4);
    if (!hit && Math.hypot(P.pos.x - m.position.x, P.pos.z - m.position.z) < 1.6 && P.pos.y < 2.5) { hit = true; hurt(14 * D(), m.position); }
    return T < 2.2 && Math.hypot(m.position.x, m.position.z) < lim() + 2; }, end() { scene.remove(m); } });
}
// AURORA CURTAIN: walls of aurora sweep across the summit; slip through the gap in each one
const auroraMat = gap => new THREE.ShaderMaterial({
  uniforms: { uT: beamT, uG: { value: gap }, uA: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: 'uniform float uT;varying vec2 vU;void main(){vU=uv;vec3 p=position;p.z+=sin(p.x*.18+uT*2.)*1.2+sin(p.x*.07-uT*1.3)*1.6;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
  fragmentShader: `uniform float uT,uG,uA;varying vec2 vU;void main(){float x=vU.x*90.-45.;float g=smoothstep(2.6,3.6,abs(x-uG));
    float band=.55+.45*sin(x*.9+uT*3.)*sin(x*.31-uT*1.7);float v=pow(1.-vU.y,.6)*smoothstep(0.,.08,vU.y);
    vec3 c=mix(vec3(.3,2.4,1.2),vec3(1.7,.6,2.2),vU.y*.9+.1*sin(x*.2+uT));float a=clamp(v*(.35+band*.65)*g*uA,0.,.92);gl_FragColor=vec4(c,a);}`,
});
function auroraCurtain(e, delay) {
  const a = rnd(6.283), dx = Math.cos(a), dz = Math.sin(a), R = lim() + 3;
  const px = -dz, pz = dx; // along the curtain
  const gap = clamp(P.pos.x * px + P.pos.z * pz + rnd(-12, 12), -lim() + 5, lim() - 5);
  const mat = auroraMat(gap), c = new THREE.Mesh(new THREE.PlaneGeometry(90, 16, 90, 1).translate(0, 8, 0), mat); c.rotation.y = Math.atan2(dx, dz); c.visible = false; scene.add(c);
  const gm = addMat(AURG, 0), gp = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 16, 20, 1, true).translate(0, 8, 0), gm); gp.visible = false; scene.add(gp);
  let T = -delay, hit = false; const dur = 3.4;
  hazards.push({
    up(dt) {
      T += dt; if (T < 0) return true; c.visible = gp.visible = true;
      const s = T < 1 ? -R : lerp(-R, R, (T - 1) / dur); c.position.set(dx * s, 0, dz * s); gp.position.set(dx * s + px * gap, 0, dz * s + pz * gap);
      mat.uniforms.uA.value = Math.min(1, T) * (T > 1 + dur - .3 ? Math.max(0, (1 + dur - T) / .3) : 1); gm.opacity = .035 * mat.uniforms.uA.value;
      if (Math.random() < .6) fx.spark(v1.set(dx * s + px * rnd(-30, 30), rnd(1, 14), dz * s + pz * rnd(-30, 30)), 1, Math.random() < .5 ? AURG : AURP, 2, .1, 0, .7);
      const ps = P.pos.x * dx + P.pos.z * dz, pa = P.pos.x * px + P.pos.z * pz;
      if (T > 1 && !hit && Math.abs(ps - s) < 1.4 && Math.abs(pa - gap) > 3 && G.mode === 'play' && P.pos.y < 15) { hit = true; if (hurt(22 * D(), v1.set(P.pos.x - dx, 1, P.pos.z - dz))) { fx.spark(v1, 20, AURG, 6, .1, 0, .6); } }
      return T < 1 + dur && !e.dead;
    },
    end() { scene.remove(c, gp); c.geometry.dispose(); mat.dispose(); gp.geometry.dispose(); gm.dispose(); },
  });
}

function darkPylon(q) { q.lit = false; q.core.color.copy(AURG).multiplyScalar(.08); q.ring.visible = false; q.pool.material.opacity = 0; fx.spark(v1.set(q.x, 3, q.z), 20, AURG, 3, .1, 0, .6); }
function lightPylon(q) {
  const B = G.boss; if (q.lit || !B || B.ev2 !== 2 || !B.crownUp) return;
  q.lit = true; q.core.color.copy(AURG); q.ring.visible = true; q.pool.material.opacity = .4; audio.chime(); fx.spark(v1.set(q.x, 3, q.z), 30, AURG, 7, .1, -2, .8); fx.ring(v1.set(q.x, .1, q.z), .5, 6, .5, AURG);
  const n = ff2.pylons.filter(x => x.lit).length; if (n === 1) G.relightT0 = G.time;
  attackName(`CRYSTAL ${n} / 3`);
  if (n === 3) {
    if (evOk() && G.time - G.relightT0 <= 20 && !ev2.relight) { ev2.relight = true; ev2Check(); }
    B.crownUp = false; B.vulT = 6; B.st = 'idle'; clearSig(); attackName('THE CROWN BREAKS'); audio.shatter(24); addTrauma(.8); crackV = .6; shatterV = .5;
    B.parts.nm.uniforms.uF.value = 1; fx.burst(v1.set(B.p.x, 16, B.p.z), 40, STARC, 14, .3); fx.star(v1, 20, STARC, .4);
  }
}

/* ---------- Part II quests and rewards ---------- */
const ev2 = Object.assign({ reach: 0, won: false, drop: false, portal: false, frozen: 0, dodge10: false, dry: false, lit: 0, ch: {}, bright: false, warmRooms: 0, relight: false, night: false, bossT: [0, 0, 0], done: {}, fresh: [] }, store.get('ev2', {}));
const EV2_DEF = {
  thinice: { name: 'THIN ICE', area: 'FROZEN SEA', rew: [25, 40, 60, 90], items: ['midnight'], goals: [
    ['Clear the Frozen Sea, chapters 1 to 4', () => ev2.reach >= 5],
    ['Freeze 20 enemies with Frostbitten Hold', () => ev2.frozen >= 20, () => `${Math.min(ev2.frozen, 20)} / 20`],
    ['Dodge 10 of The Deep\'s breaches and dive bombs in one fight', () => ev2.dodge10],
    ['Beat The Deep without getting hit by its Abyssal Beam', () => ev2.dry],
    [`Beat The Deep in under ${FF2_TIME[0]} seconds`, () => !!ev2.bossT[0] && ev2.bossT[0] <= FF2_TIME[0], () => (ev2.bossT[0] ? `Best: ${Math.ceil(ev2.bossT[0])}s` : '')]] },
  lightbringer: { name: 'LIGHTBRINGER', area: 'ICE CAVES', rew: [25, 40, 60, 90], items: ['lantern', 'lanternc'], goals: [
    ['Drop through the hole into the caves', () => ev2.drop],
    ['Light 25 cave crystals', () => ev2.lit >= 25, () => `${Math.min(ev2.lit, 25)} / 25`],
    ['Find all 3 hidden chambers', () => Object.keys(ev2.ch).length >= 3, () => `${Object.keys(ev2.ch).length} / 3`],
    ['Beat Lightless without the cave going fully dark', () => ev2.bright],
    [`Beat Lightless in under ${FF2_TIME[1]} seconds`, () => !!ev2.bossT[1] && ev2.bossT[1] <= FF2_TIME[1], () => (ev2.bossT[1] ? `Best: ${Math.ceil(ev2.bossT[1])}s` : '')]] },
  longnight: { name: 'THE LONG NIGHT', area: 'THE SUMMIT', rew: [25, 40, 60, 90], items: ['nightfall', 'aurora'], goals: [
    ['Step through the aurora', () => ev2.portal],
    ['Clear 3 Summit chapters without getting chilled', () => ev2.warmRooms >= 3, () => `${Math.min(ev2.warmRooms, 3)} / 3`],
    ['Relight all 3 crystals within 20 seconds', () => ev2.relight],
    ['Beat The Long Night', () => ev2.night],
    [`Beat The Long Night in under ${FF2_TIME[2]} seconds`, () => !!ev2.bossT[2] && ev2.bossT[2] <= FF2_TIME[2], () => (ev2.bossT[2] ? `Best: ${Math.ceil(ev2.bossT[2])}s` : '')]] },
};
Object.assign(EV_ITEM, {
  midnight: { name: 'Midnight', kind: 'COLOUR', q: 'thinice', p2: true }, lanternc: { name: 'Lantern', kind: 'COLOUR', q: 'lightbringer', p2: true },
  lantern: { name: 'Lantern', kind: 'GUN SKIN', q: 'lightbringer', p2: true }, nightfall: { name: 'Nightfall', kind: 'BLADE SKIN', q: 'longnight', p2: true },
  aurora: { name: 'Aurora', kind: 'COLOUR', q: 'longnight', p2: true }, aurorab: { name: 'Aurora Break', kind: 'SHATTER EFFECT', q: 'all', p2: true },
});
const ev2Count = () => Object.keys(EV2_DEF).reduce((n, k) => n + EV2_DEF[k].goals.filter((g, i) => ev2.done[k + '-' + i]).length, 0);
const ff2Open = () => OWNER || ev.won;
function ev2Check() {
  for (const key in EV2_DEF) {
    const d = EV2_DEF[key];
    d.goals.forEach(([txt, met], i) => {
      const id = key + '-' + i; if (ev2.done[id] || !met()) return;
      ev2.done[id] = Date.now();
      if (i < 4) { inv.shards += d.rew[i]; G.earned = (G.earned || 0) + d.rew[i]; store.set('shards', inv.shards); evPop('QUEST COMPLETE', txt, `${octa('#fff')}+${d.rew[i]}`); }
      else { ev.fresh.push(...d.items); store.set('ev', ev); evPop('REWARD UNLOCKED', d.items.map(x => EV_ITEM[x].name).join(' + '), `${ICON.flake}${d.items.map(x => EV_ITEM[x].kind).join(' + ')}`, true); }
    });
  }
  if (ev2Count() >= 15 && !ev2.done.all) { ev2.done.all = Date.now(); ev.fresh.push('aurorab'); store.set('ev', ev); evPop('ALL 15 QUESTS', 'Aurora Break', `${ICON.flake}SHATTER EFFECT`, true); }
  store.set('ev2', ev2); if (typeof renderEvBtn === 'function') renderEvBtn();
}
function ev2BossDone(k) {
  if (!evOk()) return;
  const t = G.time - (G.bossT0 || 0);
  if (!ev2.bossT[k] || t < ev2.bossT[k]) ev2.bossT[k] = Math.round(t * 10) / 10;
  if (k === 0 && !G.deepWet) ev2.dry = true;
  if (k === 1 && !G.fullDark) ev2.bright = true;
  if (k === 2) ev2.night = true;
  ev2Check();
}
function playEvent2() {
  newGame(2); if (!G.runMaxed) { G.freePicks = 3; G.freeTotal = 3; showUpgrades(); }
}
function ev2Win() {
  clearRun();
  if (evOk()) { ev2.won = true; ev2Check(); }
  store.set('lifekills', lifeKills); post.uDark.value = 0;
  G.mode = 'win'; unlock(); clearWorld(); $('wstats').innerHTML = endStats();
  $('wt').textContent = 'THE NIGHT BREAKS'; $('wsub').textContent = 'You beat The Long Night and finished Frostfall II.'; $('endless').style.display = 'none'; $('again2').textContent = 'PLAY PART II AGAIN';
  showOnly('win'); $('hud').classList.remove('on'); audio.clear(); audio.chime();
}

/* ---------- Part II skins ---------- */
const nightG = new THREE.Group(), lanternG = new THREE.Group(), lanternCore = new THREE.Group();
bladeRoot.add(nightG); gunRoot.add(lanternG);
// night sky material: black ice with drifting nebula and stars that twinkle inside it
const nightSkinMat = (sc = 1) => new THREE.ShaderMaterial({
  uniforms: { uT: vmT, uC: iceGlow, uS: { value: sc } },
  vertexShader: 'varying vec3 vP,vN,vV;void main(){vP=position;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
  fragmentShader: `uniform float uT,uS;uniform vec3 uC;varying vec3 vP,vN,vV;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
   void main(){vec2 q=(vP.xy+vP.zx*.7)*vec2(70.,40.)*uS+vec2(0.,uT*.6);vec2 g=floor(q);float s=step(.93,h(g));vec2 f=fract(q)-.5;float st=s*smoothstep(.22,.0,length(f))*(.6+.4*sin(uT*4.+h(g+3.)*30.));
    float neb=.5+.5*sin(vP.y*7.-uT*.8+vP.x*30.);vec3 c=mix(vec3(.004,.006,.02),vec3(.06,.035,.16),neb*.75)+vec3(1.,.96,.88)*st*1.5;
    float fr=pow(1.-abs(dot(normalize(vN),vV)),3.);c+=vec3(.22,.28,.62)*fr*.7+uC*.02;gl_FragColor=vec4(c,1.);}`,
});
const nightOrbit = new THREE.Group();
{ // NIGHTFALL: a curved black-ice blade full of stars, a crescent-moon guard, and a slow ring of stars circling the blade
  const sh = new THREE.Shape(); sh.moveTo(-.03, 0); sh.lineTo(.03, 0); sh.quadraticCurveTo(.045, .72, -.05, 1.52); sh.lineTo(-.064, 1.36); sh.quadraticCurveTo(-.032, .72, -.03, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: .004, bevelEnabled: true, bevelThickness: .005, bevelSize: .007, bevelSegments: 2 }); g.translate(0, 0, -.002);
  const blade = new THREE.Mesh(g, nightSkinMat());
  // the cutting edge: a thin line of starlight that brightens toward the point
  const ep = []; for (let i = 0; i <= 24; i++) { const t = i / 24, y = t * 1.5, x = .03 + (.045 - .03) * 2 * t * (1 - t) * 1.6 - t * t * .078; ep.push(new THREE.Vector3(x + .006, y, 0)); }
  const edge = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ep), 40, .0028, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(.75, .82, 1.6) }));
  const fuller = new THREE.Mesh(new THREE.BoxGeometry(.003, 1.05, .012), new THREE.MeshBasicMaterial({ color: new THREE.Color(.35, .45, 1.4) })); fuller.position.set(-.004, .56, 0); fuller.rotation.z = .04;
  const dark = new THREE.MeshStandardMaterial({ color: 0x141828, metalness: 1, roughness: .18, envMapIntensity: 1.6 });
  // crescent moon guard, horns curling up toward the blade
  const moon = new THREE.Shape(); moon.absarc(0, 0, .085, Math.PI * 1.08, Math.PI * 1.92, false); moon.absarc(0, .03, .07, Math.PI * 1.9, Math.PI * 1.1, true);
  const moonG = new THREE.ExtrudeGeometry(moon, { depth: .018, bevelEnabled: true, bevelThickness: .004, bevelSize: .004, bevelSegments: 1, curveSegments: 16 }); moonG.translate(0, .05, -.009);
  const guard = new THREE.Mesh(moonG, new THREE.MeshStandardMaterial({ color: 0xc8d0ff, metalness: 1, roughness: .15, emissive: 0x1a2050, envMapIntensity: 2 }));
  const gem = new THREE.Mesh(GEO.octa, new THREE.MeshBasicMaterial({ color: STARC.clone() })); gem.scale.set(.016, .026, .01); gem.position.y = .012;
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(.02, .023, .3, 8), dark); hilt.position.y = -.15;
  const wrap = []; for (let i = 0; i < 6; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(.023, .0035, 4, 12), new THREE.MeshStandardMaterial({ color: 0x5a64a8, metalness: .8, roughness: .3 })); r.rotation.x = Math.PI / 2; r.position.y = -.04 - i * .045; wrap.push(r); }
  const pom = new THREE.Mesh(GEO.octa, new THREE.MeshBasicMaterial({ color: STARC.clone().multiplyScalar(.75) })); pom.scale.set(.026, .045, .026); pom.position.y = -.33;
  for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(GEO.octa, new THREE.MeshBasicMaterial({ color: i % 2 ? STARC.clone() : new THREE.Color(.8, .9, 2.4) })); s.scale.setScalar(i % 2 ? .007 : .005); s.userData.a = i / 6 * 6.283; s.userData.y = .25 + i * .2; nightOrbit.add(s); }
  nightG.add(blade, edge, fuller, guard, gem, hilt, ...wrap, pom, nightOrbit); nightG.userData.tip = [-.056, 1.48];
}
// a caged lantern with a living flame, used on the Lantern gun and every gun with the Lantern skin
function makeLantern(core, sc = 1) {
  const brass = new THREE.MeshStandardMaterial({ color: 0x8a6430, metalness: 1, roughness: .28, flatShading: true, emissive: 0x1a0c00 });
  const flame = new THREE.Mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: LAMPC.clone() })); flame.scale.set(.028, .04, .028); core.add(flame); core.userData.f = flame;
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(.038, .038, .085, 6, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(.9, .55, .18), transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); core.add(glass);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, b = new THREE.Mesh(new THREE.BoxGeometry(.005, .095, .005), brass); b.position.set(Math.cos(a) * .041, 0, Math.sin(a) * .041); core.add(b); }
  for (const y of [-.05, .05]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .012, 6), brass); r.position.y = y; core.add(r); }
  const cap = new THREE.Mesh(new THREE.ConeGeometry(.045, .04, 6), brass); cap.position.y = .076; core.add(cap);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(.016, .004, 5, 10, Math.PI), brass); hook.position.y = .1; core.add(hook);
  core.scale.setScalar(sc); return brass;
}
{ // LANTERN: a blackened iron lantern-cannon: hex barrel with brass bands, a flared bell mouth that glows, and a caged flame riding on top
  const iron = new THREE.MeshStandardMaterial({ color: 0x1c1e24, metalness: 1, roughness: .32, flatShading: true });
  lanternCore.position.set(0, .125, .03); const brass = makeLantern(lanternCore);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.05, .058, .3, 6), iron); body.rotation.x = Math.PI / 2; body.rotation.y = Math.PI / 6; body.position.z = .02;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(.03, .04, .2, 6), iron); bar.rotation.x = Math.PI / 2; bar.position.z = -.22;
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(.06, .032, .07, 12, 1, true), brass); bell.rotation.x = Math.PI / 2; bell.position.z = -.345;
  const mouthGlow = new THREE.Mesh(new THREE.CircleGeometry(.05, 12), new THREE.MeshBasicMaterial({ color: LAMPC.clone().multiplyScalar(.8), side: THREE.DoubleSide })); mouthGlow.position.z = -.33; lanternCore.userData.mouth = mouthGlow;
  const bands = [-.13, -.06, .1].map(z => { const r = new THREE.Mesh(new THREE.TorusGeometry(z < 0 ? .042 : .059, .007, 5, 6), brass); r.position.z = z; r.rotation.z = Math.PI / 6; return r; });
  const rails = [-1, 1].map(sd => { const m = new THREE.Mesh(new THREE.BoxGeometry(.006, .006, .26), new THREE.MeshBasicMaterial({ color: LAMPC.clone().multiplyScalar(.55) })); m.position.set(sd * .045, .028, .02); return m; });
  const mount = new THREE.Mesh(new THREE.BoxGeometry(.03, .04, .05), brass); mount.position.set(0, .06, .03);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.05, .16, .07), iron); grip.position.set(0, -.11, .13); grip.rotation.x = -.3;
  const gcap = new THREE.Mesh(new THREE.BoxGeometry(.054, .02, .074), brass); gcap.position.set(0, -.19, .155); gcap.rotation.x = -.3;
  const chain = []; for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.TorusGeometry(.009, .0025, 4, 8), brass); l.position.set(.05, -.02 - i * .016, .09 - i * .004); l.rotation.y = i % 2 ? Math.PI / 2 : 0; chain.push(l); }
  lanternG.add(body, bar, bell, mouthGlow, ...bands, ...rails, mount, grip, gcap, ...chain, lanternCore);
}
nightG.traverse(o => o.layers.set(1)); lanternG.traverse(o => o.layers.set(1)); nightG.visible = false; lanternG.visible = false;

/* ---------- custom event skins for every weapon ----------
   Each weapon has its own hand-built Frostbite / Nightfall (melee) or Glacier / Lantern (gun) model, built in the skin's style:
   Frostbite = veined ice blades, frosted silver, blue wrapped grips, ice crystals. Nightfall = black star-filled metal, crescent moons, starlight edges.
   Glacier = dark steel under ice shrouds, spinning frost coils, ice prongs. Lantern = blackened iron, brass bands, bell mouths, caged flames.
   A skin model sits in the same place as the weapon it replaces and carries the same animated parts (drum, coils, limbs, fans, pilot). */
const SKV = {}, SKIN_ORB = [], SKIN_SPIN = [], SKIN_LANS = [];
// frosted ice with white veins (the Frostbite blade material)
const frostVein = (alpha = .88) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: vmT, uC: iceGlow, uA: { value: alpha } },
  vertexShader: 'varying vec3 vN,vV,vP;void main(){vP=position;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
  fragmentShader: `uniform float uT,uA;uniform vec3 uC;varying vec3 vN,vV,vP;
   float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
   float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p*=2.1;a*=.5;}return s;}
   void main(){vec3 nn=normalize(vN);float f=pow(1.-abs(dot(nn,vV)),2.);vec2 q=(vP.xy+vP.zy)*vec2(24.,8.);
    float fr=fb(q);float vein=smoothstep(.56,.74,fb(q*1.6+3.1));
    vec3 c=mix(vec3(.01,.24,.6),vec3(.2,.66,1.),clamp(fr*.6+f*.5,0.,1.));
    c=mix(c,vec3(.84,.95,1.),vein*.45);c+=vec3(.7,.88,1.)*f*.35;
    c+=step(.994,h(floor(vP.xy*170.)+floor(uT*4.)))*.7;c+=uC*.035;
    gl_FragColor=vec4(c,clamp(uA+f*.12,0.,1.));}`,
});
const SK = {
  fIce: frostVein(.88), fHead: frostVein(.96), fCry: iceShader(.85),
  fSil: new THREE.MeshStandardMaterial({ color: 0xe4ecf4, metalness: .85, roughness: .22, envMapIntensity: 2, emissive: 0x1c2630 }),
  fGrip: new THREE.MeshStandardMaterial({ color: 0x5aa8dc, metalness: .25, roughness: .3, emissive: 0x0b2c48, flatShading: true }),
  fWrap: new THREE.MeshStandardMaterial({ color: 0xe8f4ff, metalness: .1, roughness: .5 }),
  nSky: nightSkinMat(), nSky2: nightSkinMat(1.7),
  nMoon: new THREE.MeshStandardMaterial({ color: 0xc8d0ff, metalness: 1, roughness: .15, emissive: 0x1a2050, envMapIntensity: 2 }),
  nDark: new THREE.MeshStandardMaterial({ color: 0x141828, metalness: 1, roughness: .18, envMapIntensity: 1.6 }),
  nVio: new THREE.MeshStandardMaterial({ color: 0x5a64a8, metalness: .8, roughness: .3, emissive: 0x0c0e24 }),
  nEdge: new THREE.MeshBasicMaterial({ color: new THREE.Color(.75, .82, 1.6) }), nStar: new THREE.MeshBasicMaterial({ color: STARC.clone() }),
  gGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(.42, .82, 1) }),
  gSteel: vSteel, gPale: new THREE.MeshStandardMaterial({ color: 0x9fbcd2, metalness: .8, roughness: .18, flatShading: true, emissive: 0x0a2034 }), gIce: new THREE.MeshStandardMaterial({ color: 0x5aa6d8, metalness: .3, roughness: .06, flatShading: true, emissive: 0x0a2c48, transparent: true, opacity: .82, envMapIntensity: 2.2 }),
  gCry: new THREE.MeshStandardMaterial({ color: 0x9fd6f6, metalness: .2, roughness: .05, flatShading: true, emissive: 0x12405e, transparent: true, opacity: .9, envMapIntensity: 2.4 }),
  lIron: new THREE.MeshStandardMaterial({ color: 0x1c1e24, metalness: 1, roughness: .32, flatShading: true }),
  lBrass: new THREE.MeshStandardMaterial({ color: 0x8a6430, metalness: 1, roughness: .28, flatShading: true, emissive: 0x1a0c00 }),
  lGlow: new THREE.MeshBasicMaterial({ color: LAMPC.clone().multiplyScalar(.6) }), lHot: new THREE.MeshBasicMaterial({ color: LAMPC.clone() }),
};
const UPY = new THREE.Vector3(0, 1, 0);
function skinKit(g) {
  const k = { g,
    m(geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) { const o = new THREE.Mesh(geo, mat); o.position.set(...p); o.rotation.set(...r); o.scale.set(...s); g.add(o); return o; },
    box(w, h, d, mat, p, r) { return k.m(new THREE.BoxGeometry(w, h, d), mat, p, r); },
    cyl(r1, r2, h, mat, p, seg = 10, r = [0, 0, 0]) { return k.m(new THREE.CylinderGeometry(r1, r2, h, seg), mat, p, r); },
    zcyl(r1, r2, h, mat, p, seg = 10) { return k.m(new THREE.CylinderGeometry(r1, r2, h, seg), mat, p, [Math.PI / 2, 0, 0]); }, // along the barrel
    ring(r, t, mat, p, rot = [Math.PI / 2, 0, 0], seg = 14, arc = Math.PI * 2) { return k.m(new THREE.TorusGeometry(r, t, 5, seg, arc), mat, p, rot); },
    // an ice crystal (or any octahedron spike) pointing along dir
    cry(mat, p, dir, len, w, d = w) { const o = new THREE.Mesh(flat(new THREE.OctahedronGeometry(1)), mat); o.position.set(...p); o.scale.set(w, len, d); o.quaternion.setFromUnitVectors(UPY, new THREE.Vector3(...dir).normalize()); g.add(o); return o; },
    // flat blade outline, extruded and bevelled
    plate(pts, mat, depth = .004, bev = .006, p = [0, 0, 0], r = [0, 0, 0]) { const sh = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y))); const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bev * .8, bevelSize: bev, bevelSegments: 1, curveSegments: 14 }); geo.translate(0, 0, -depth / 2); return k.m(mat === SK.fIce || mat === SK.fHead ? flat(geo) : geo, mat, p, r); },
    tube(pts, rad, mat, z = 0, closed = false) { const v = pts.map(([x, y, zz]) => new THREE.Vector3(x, y, zz ?? z)); return k.m(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v, closed), pts.length * 8, rad, 4, closed), mat); },
    wrap(r, y0, y1, turns, mat, t = .0055) { const pts = []; for (let i = 0; i <= 60; i++) { const q = i / 60, a = q * 6.283 * turns; pts.push(new THREE.Vector3(Math.cos(a) * r, y0 + (y1 - y0) * q, Math.sin(a) * r)); } return k.m(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, t, 4), mat); },
    star(p, s = .008, mat = SK.nStar) { return k.m(GEO.octa, mat, p, [0, 0, 0], [s, s * 1.4, s]); },
    // stars that circle a point while the weapon is out
    orbit(n, c, r, y0, dy, sp = .9) { for (let i = 0; i < n; i++) { const s = k.star([0, 0, 0], i % 2 ? .007 : .005, i % 2 ? SK.nStar : SK.nEdge); SKIN_ORB.push({ m: s, g, c: new THREE.Vector3(...c), r, y: y0 + (i - (n - 1) / 2) * dy, a: i / n * 6.283, sp }); } },
    spin(o, sp) { SKIN_SPIN.push({ m: o, g, sp }); return o; },
    lantern(p, sc) { const core = new THREE.Group(); core.position.set(...p); makeLantern(core, sc); g.add(core); SKIN_LANS.push({ core, g }); return core; },
  };
  return k;
}
function skinModel(w, skin, base, root, build) {
  const g = new THREE.Group(); g.position.copy(base.position); g.rotation.copy(base.rotation); g.scale.copy(base.scale);
  if (base.userData.tip) g.userData.tip = base.userData.tip.slice();
  build(skinKit(g), g); g.traverse(o => o.layers.set(1)); g.visible = false; root.add(g);
  (SKV[w] || (SKV[w] = {}))[skin] = g; return g;
}
// frosted silver claw (for guards)
const clawShape = (len, curl, wide) => { const o = [], inn = []; for (let i = 0; i <= 10; i++) { const t = i / 10, x = len * t, y = -curl * len * t * t, dy = -2 * curl * len * t, l = Math.hypot(len, dy), nx = -dy / l, ny = len / l, w = wide * (1 - t) ** .9; o.push([x + nx * w, y + ny * w]); inn.push([x - nx * w, y - ny * w]); } return [...o, ...inn.reverse()]; };

/* ===== ornate kit: every event skin is built from these (traced edges, ridges, engraving, filigree, claws, wrapped grips) ===== */
Object.assign(SK, {
  fEdge: new THREE.MeshBasicMaterial({ color: new THREE.Color(.82, .92, 1) }), fEtch: new THREE.MeshBasicMaterial({ color: new THREE.Color(.7, .86, 1.05) }),
  fRidge: new THREE.MeshStandardMaterial({ color: 0x23527e, metalness: .6, roughness: .3, flatShading: true, emissive: 0x06182c }),
  nEngr: new THREE.MeshBasicMaterial({ color: new THREE.Color(.55, .6, 1.3) }), nHamon: new THREE.MeshBasicMaterial({ color: new THREE.Color(.85, .9, 1.7) }),
  nRidge: new THREE.MeshStandardMaterial({ color: 0x2a2c58, metalness: .9, roughness: .2, emissive: 0x08081c }),
});
const V3 = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const tubeOf = (pts, rad, seg = 3, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), Math.max(8, pts.length * 6), rad, seg, closed);
function polyPath(out) { const p = new THREE.CurvePath(); out.forEach((a, i) => { const b = out[(i + 1) % out.length]; p.add(new THREE.LineCurve3(V3(a[0], a[1]), V3(b[0], b[1]))); }); return p; }
const halfW = (R, y) => { for (let i = 0; i < R.length - 1; i++) { const a = R[i], b = R[i + 1]; if (y >= a[1] && y <= b[1]) return a[0] + (b[0] - a[0]) * (y - a[1]) / ((b[1] - a[1]) || 1); } return 0; };
// a child group with its own transform, so a whole detailed part can be placed and turned at once
function subKit(k, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) { const c = new THREE.Group(); c.position.set(...p); c.rotation.set(...r); c.scale.set(...(Array.isArray(s) ? s : [s, s, s])); k.g.add(c); return skinKit(c); }
// any flat outline: the plate, edges traced on both faces
function ornShape(k, out, mat, o = {}) {
  const d = o.d ?? .003, bev = o.bev ?? .008, ez = d / 2 + bev * .8 + .0004;
  k.plate(out, mat, d, bev);
  const path = polyPath(out);
  for (const z of [-ez, ez]) { const m = k.m(new THREE.TubeGeometry(path, out.length * 5, o.er ?? .0018, 4, false), o.edge || SK.fEdge); m.position.z = z; }
  return ez;
}
// a blade: right profile R (base → tip); left side mirrored unless given. Ridge with a glowing core line, engraved scrollwork
function ornBlade(k, R, Lft, mat, o = {}) {
  const out = [...R, ...(Lft || R.slice(0, -1).reverse().map(([x, y]) => [-x, y]))], ez = ornShape(k, out, mat, o);
  const tipY = R[R.length - 1][1], y0 = o.y0 ?? .03, y1 = o.y1 ?? tipY * .84, cx = o.cx || (() => 0);
  if (o.ridge !== false) {
    const w = o.rw ?? .006, N = 8, rs = [], ls = [];
    for (let i = 0; i <= N; i++) { const y = y0 + (y1 - y0) * i / N; rs.push([cx(y) + w * (1 - .3 * i / N), y]); ls.push([cx(y) - w * (1 - .3 * i / N), y]); }
    const rp = [...rs, [cx(y1 + (tipY - y1) * .6), y1 + (tipY - y1) * .6], ...ls.reverse()];
    for (const sd of [-1, 1]) { const m = k.plate(rp, o.ridgeMat || SK.fRidge, .0012, .001); m.position.z = sd * (ez + .0004); if (o.core !== false) { const pts = []; for (let i = 0; i <= 12; i++) { const y = y0 + (y1 - y0) * i / 12; pts.push(V3(cx(y), y, sd * (ez + .0018))); } k.m(tubeOf(pts, .0011, 3), o.coreMat || bladeGlow); } }
  }
  if (o.etch) for (let i = 0; i < o.etch; i++) {
    const y = y0 + .03 + i * (y1 - y0 - .06) / o.etch, hw = halfW(R, y) - Math.abs(cx(y)); if (hw < .02) continue;
    for (const sd of [-1, 1]) for (const z of [-ez - .0003, ez + .0003]) k.m(tubeOf([[.3, 0], [.6, .4], [.46, .75], [.78, 1.1]].map(([a, b]) => V3(cx(y) + sd * hw * a, y + b * hw * .55, z)), .0011), o.etchMat || SK.fEtch);
  }
  return { out, ez };
}
// a curved blade's profile: length, half width, curve (sideways at the tip), spine ratio, barbs [[t, size]]
function curveProf(len, w, curve, spine = .8, barbs = [], tip = .06) {
  const c = t => -curve * t * t, R = [], L = [], N = 16;
  for (let i = 0; i <= N; i++) { const t = i / N, ww = w * (1 - Math.pow(t, 3) * .6) * (t > 1 - tip ? (1 - t) / tip : 1); R.push([c(t) + ww, len * t]); L.push([c(t) - ww * spine, len * t]); for (const [bt, bs] of barbs) if (Math.abs(t - bt) < .5 / N) R.push([c(t) + ww + bs, len * t - bs * .8], [c(t) + ww * .9, len * t + .01]); }
  R[R.length - 1] = [c(1), len]; L.pop(); return { R, L: L.reverse(), cx: y => c(y / len) };
}
function scroll(k, p, s, mat, rot = 0, flip = 1, turns = 1.3, rad = .0016) {
  const pts = []; for (let i = 0; i <= 26; i++) { const t = i / 26, a = t * turns * 6.283, r = s * (1 - t * .82); pts.push(V3(flip * Math.cos(a) * r, Math.sin(a) * r, 0)); }
  return k.m(tubeOf(pts, rad), mat, p, [0, 0, rot]);
}
const cresPts = (R, W, A = 1.3, n = 22) => { const o = [], i2 = []; for (let j = 0; j <= n; j++) { const t = j / n, a = -A + 2 * A * t, w = W * Math.pow(Math.sin(Math.PI * t), .8) + .002; o.push([Math.cos(a) * R, Math.sin(a) * R]); i2.push([Math.cos(a) * (R - w), Math.sin(a) * (R - w)]); } return [...o, ...i2.reverse()]; };
function grip(k, y0, y1, r, gm, wm, cm, turns = 6) {
  k.cyl(r, r * 1.08, y1 - y0, gm, [0, (y0 + y1) / 2, 0], 10); k.wrap(r * 1.06, y0 + .012, y1 - .012, turns, wm, r * .22);
  subKit(k, [0, 0, 0], [0, 0, 0], [-1, 1, 1]).wrap(r * 1.06, y0 + .012, y1 - .012, turns, wm, r * .16);
  for (const [y, s] of [[y0, 1], [y1, -1]]) { k.cyl(r * 1.32, r * 1.22, .018, cm, [0, y, 0], 12); k.ring(r * 1.34, .0022, cm, [0, y - s * .011, 0], [Math.PI / 2, 0, 0], 18); }
}
function icePommel(k, y, s = 1) {
  const p = subKit(k, [0, y, 0]); p.m(flat(new THREE.IcosahedronGeometry(.05 * s, 1)), SK.fHead);
  for (let i = 0; i < 7; i++) { const d = V3(Math.cos(i * 2.4) * .8, Math.sin(i * 1.7) * .7 - .3, Math.sin(i * 2.4) * .8).normalize(); p.m(flat(new THREE.IcosahedronGeometry(.02 * s, 0)), SK.fHead, [d.x * .048 * s, d.y * .048 * s, d.z * .048 * s]); }
  p.cry(SK.fCry, [0, -.05 * s, 0], [0, -1, 0], .05 * s, .016 * s);
}
function moonPommel(k, y, s = 1) {
  const p = subKit(k, [0, y, 0]); p.m(new THREE.IcosahedronGeometry(.032 * s, 3), SK.nSky);
  const c = subKit(p, [0, 0, 0], [0, 0, Math.PI * .5], s); ornShape(c, cresPts(.05, .018, 1.35), SK.nMoon, { d: .008, bev: .003, edge: SK.nEdge, er: .0012 });
  p.star([0, -.06 * s, 0], .014 * s);
}
function clawGuard(k, y, mat, spec, z = 0) {
  for (const sd of [-1, 1]) for (const [x0, y0, len, curl, wide, rot] of spec) { const c = subKit(k, [sd * x0, y + y0, z], [0, 0, rot * sd], [sd, 1, 1]); c.plate(clawShape(len, curl, wide), mat, .014, .004); }
}

/* ===== melee ===== */
// KATANA (Nightfall): TSUKIYOMI — a curved tachi of night sky, a silver hamon, a fuller of stars, a twin-crescent tsuba
skinModel('katana', 'nightfall', frostG, bladeRoot, (k, g) => {
  const P = curveProf(1.6, .046, .07, .85, [], .07);
  const { ez } = ornBlade(k, P.R, P.L, SK.nSky, { edge: SK.nEdge, ridgeMat: SK.nRidge, coreMat: SK.nEngr, rw: .004, cx: y => P.cx(y) - .012, y0: .05, y1: 1.4, d: .004, bev: .007 });
  for (const z of [-ez - .0006, ez + .0006]) { const pts = []; for (let i = 0; i <= 40; i++) { const y = .06 + i * .034; pts.push(V3(P.cx(y) + .022 + Math.sin(y * 46) * .006, y, z)); } k.m(tubeOf(pts, .0014), SK.nHamon); }
  for (let i = 0; i < 9; i++) { const y = .14 + i * .14; for (const z of [-ez - .0012, ez + .0012]) k.star([P.cx(y) - .016, y, z], i % 3 ? .005 : .008); }
  k.box(.05, .05, .02, SK.nMoon, [0, .02, 0]);
  for (const r of [0, Math.PI]) { const c = subKit(k, [0, 0, 0], [Math.PI / 2, 0, r]); ornShape(c, cresPts(.082, .03, 1.25), SK.nMoon, { d: .012, bev: .003, edge: SK.nEdge, er: .0012 }); }
  k.ring(.05, .004, SK.nVio, [0, 0, 0], [Math.PI / 2, 0, 0], 24); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; k.star([Math.cos(a) * .066, 0, Math.sin(a) * .066], .006); }
  grip(k, -.38, -.02, .021, SK.nDark, SK.nVio, SK.nMoon, 7); k.star([.024, -.2, 0], .01); k.star([-.024, -.2, 0], .01);
  moonPommel(k, -.42); k.orbit(5, [0, .8, 0], .12, .8, .2, .7);
  g.userData.tip = [P.cx(1.6), 1.6];
});
// MACE
skinModel('mace', 'frostbite', maceG, bladeRoot, k => { // GLACIAL MORNINGSTAR: a faceted ice head caged in silver filigree, crowned with crystals, crystal spikes in every direction
  grip(k, -.3, .02, .021, SK.fGrip, SK.fWrap, SK.fSil, 5); k.cyl(.019, .022, .45, SK.fGrip, [0, .26, 0], 8); icePommel(k, -.35, .8);
  k.wrap(.021, .1, .46, 3, SK.fSil, .003);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, f = subKit(k, [Math.cos(a) * .03, .5, Math.sin(a) * .03], [0, -a, 0]); f.plate([[0, 0], [.035, .02], [.03, .07], [0, .1]], SK.fSil, .006, .002); }
  const H = .66; k.m(flat(new THREE.IcosahedronGeometry(.11, 1)), SK.fHead, [0, H, 0]); k.m(GEO.octa, bladeGlow, [0, H, 0], [0, 0, 0], [.04, .06, .04]);
  for (const [rx, rz] of [[Math.PI / 2, 0], [Math.PI / 2, Math.PI / 3], [Math.PI / 2, -Math.PI / 3], [0, 0]]) k.ring(.118, .0045, SK.fSil, [0, H, 0], [rx, 0, rz], 28);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, c = subKit(k, [Math.cos(a) * .12, H, Math.sin(a) * .12], [0, -a + Math.PI / 2, 0]); scroll(c, [0, .02, 0], .018, SK.fSil, 0, 1); scroll(c, [0, -.02, 0], .018, SK.fSil, Math.PI, -1); }
  const dirs = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [.7, .7, 0], [-.7, .7, 0], [0, .7, .7], [0, .7, -.7], [.7, -.55, .7], [-.7, -.55, -.7], [.7, -.55, -.7], [-.7, -.55, .7]];
  dirs.forEach(([x, y, z], i) => { const d = V3(x, y, z).normalize(), L = i < 4 ? .09 : .065; k.cry(SK.fCry, [d.x * (.11 + L * .65), H + d.y * (.11 + L * .65), d.z * (.11 + L * .65)], [x, y, z], L, .02); k.cry(SK.fCry, [d.x * .12 + d.z * .02, H + d.y * .12 + .02, d.z * .12 - d.x * .02], [x + .4, y + .4, z], L * .45, .01); });
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; k.cry(SK.fCry, [Math.cos(a) * .03, H + .14, Math.sin(a) * .03], [Math.cos(a) * .4, 1, Math.sin(a) * .4], i % 2 ? .06 : .09, .014); }
  k.cry(SK.fCry, [0, H + .17, 0], [0, 1, 0], .11, .02);
});
skinModel('mace', 'nightfall', maceG, bladeRoot, k => { // BLACK SUN: a star-filled orb in a corona of silver crescent flames, an armillary of star rings
  grip(k, -.3, .02, .021, SK.nDark, SK.nVio, SK.nMoon, 6); k.cyl(.019, .022, .45, SK.nDark, [0, .26, 0], 8); moonPommel(k, -.36, .9);
  [.12, .22, .32, .42].forEach(y => { k.ring(.024, .004, SK.nMoon, [0, y, 0], [Math.PI / 2, 0, 0], 14); k.star([.026, y, 0], .005); k.star([-.026, y, 0], .005); });
  for (let i = 0; i < 4; i++) { const f = subKit(k, [0, .5, 0], [0, i * Math.PI / 4, 0]); ornShape(f, [[-.05, 0], [.05, 0], [.03, .05], [0, .09], [-.03, .05]], SK.nMoon, { d: .004, bev: .002, edge: SK.nEdge, er: .001 }); }
  const H = .66; k.m(new THREE.IcosahedronGeometry(.095, 3), SK.nSky, [0, H, 0]);
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, c = subKit(k, [0, H, 0], [0, 0, a]); const f = subKit(c, [.1, 0, 0], [0, 0, -.35]); ornShape(f, [[0, -.025], [.05, -.012], [.085, .02], [.05, .006], [.06, .03], [.02, .02], [0, .025]], SK.nMoon, { d: .006, bev: .003, edge: SK.nEdge, er: .0012 }); }
  for (const [rx, ry] of [[1.1, 0], [1.1, Math.PI / 2]]) { const r = k.ring(.16, .004, SK.nMoon, [0, H, 0], [rx, ry, 0], 36); k.spin(r, ry ? -.6 : .6); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; k.star([Math.cos(a) * .16, H + Math.sin(a) * .16 * .45, Math.sin(a) * .16 * .9], i % 2 ? .007 : .011); }
  k.star([0, H + .2, 0], .02); k.orbit(5, [0, H, 0], .2, H, .03, 1.2);
});
// DAGGER
skinModel('dagger', 'frostbite', daggerG, bladeRoot, (k, g) => { // ICICLE FANG: a barbed ice blade, traced in frosted silver, a claw guard and a crystal pommel
  ornBlade(k, [[.03, 0], [.034, .08], [.06, .07], [.038, .16], [.04, .27], [.064, .25], [.04, .36], [.034, .46], [.02, .56], [0, .66]], null, SK.fIce, { etch: 5, rw: .005, bev: .007 });
  k.plate([[-.06, -.016], [.06, -.016], [.075, .006], [.03, .018], [0, .03], [-.03, .018], [-.075, .006]], SK.fSil, .02, .004);
  clawGuard(k, 0, SK.fSil, [[.045, 0, .1, .55, .016, .15], [.035, -.01, .07, 1, .012, -.25]]);
  k.m(new THREE.OctahedronGeometry(.014), bladeGlow, [0, .006, .016], [0, 0, 0], [1, 1.4, .5]); k.m(new THREE.OctahedronGeometry(.014), bladeGlow, [0, .006, -.016], [0, 0, 0], [1, 1.4, .5]);
  grip(k, -.17, -.02, .017, SK.fGrip, SK.fWrap, SK.fSil, 3); icePommel(k, -.21, .7);
  g.userData.tip = [0, .66];
});
skinModel('dagger', 'nightfall', daggerG, bladeRoot, (k, g) => { // NEW MOON: a wavy kris of night sky edged in silver, a crescent ganja guard, a moon pommel
  const R = [], L = [], N = 22; for (let i = 0; i <= N; i++) { const t = i / N, w = .04 * (1 - Math.pow(t, 1.6)) + .004, s = Math.sin(t * Math.PI * 7) * .011 * (1 - t); R.push([w + s, .64 * t]); L.push([-w + s, .64 * t]); } R[N] = [0, .64]; L.pop();
  ornBlade(k, R, L.reverse(), SK.nSky, { edge: SK.nEdge, ridgeMat: SK.nRidge, coreMat: SK.nEngr, cx: y => Math.sin(y / .64 * Math.PI * 7) * .011 * (1 - y / .64), rw: .004, d: .004, bev: .006 });
  for (let i = 0; i < 5; i++) for (const z of [-.009, .009]) k.star([0, .08 + i * .1, z], i % 2 ? .005 : .007);
  const c = subKit(k, [-.01, .01, 0], [0, 0, Math.PI * .5 + .25]); ornShape(c, cresPts(.07, .026, 1.2), SK.nMoon, { d: .012, bev: .003, edge: SK.nEdge, er: .0012 });
  scroll(k, [.045, .015, .01], .014, SK.nEngr, 0, 1); scroll(k, [.045, .015, -.01], .014, SK.nEngr, 0, 1);
  grip(k, -.17, -.02, .017, SK.nDark, SK.nVio, SK.nMoon, 3); moonPommel(k, -.21, .75);
  g.userData.tip = [0, .64];
});
// SPEAR
skinModel('spear', 'frostbite', spearG, bladeRoot, (k, g) => { // FROSTLANCE: a long barbed leaf of ice with crystal wings, a filigree socket and a crystal butt spike
  k.cyl(.016, .018, 1.95, SK.fGrip, [0, .52, 0], 8);
  for (const [a, b] of [[-.42, -.16], [.35, .5], [1.12, 1.42]]) grip(k, a, b, .018, SK.fGrip, SK.fWrap, SK.fSil, 3);
  const s = subKit(k, [0, 1.5, 0]);
  s.m(new THREE.LatheGeometry([[0, -.06], [.024, -.06], [.03, -.03], [.022, 0], [.03, .02], [.018, .05], [0, .06]].map(([x, y]) => new THREE.Vector2(x, y)), 12), SK.fSil);
  for (let i = 0; i < 4; i++) { const c = subKit(s, [0, -.02, 0], [0, i * Math.PI / 2, 0]); scroll(c, [.032, 0, 0], .02, SK.fSil, 0, 1); }
  const h = subKit(k, [0, 1.55, 0]);
  ornBlade(h, [[.02, 0], [.05, .06], [.072, .16], [.05, .19], [.066, .26], [.05, .36], [.03, .46], [0, .58]], null, SK.fIce, { etch: 4, rw: .005 });
  for (const sd of [-1, 1]) { const w = subKit(h, [sd * .03, .02, 0], [0, 0, sd * -.9], [sd, 1, 1]); ornBlade(w, [[.012, 0], [.022, .05], [.012, .12], [0, .17]], null, SK.fIce, { ridge: false, bev: .005 }); }
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; k.cry(SK.fCry, [Math.cos(a) * .02, 1.42, Math.sin(a) * .02], [Math.cos(a) * .3, -1, Math.sin(a) * .3], .06 + (i % 2) * .03, .01); }
  const b = subKit(k, [0, -.48, 0]); b.cry(SK.fCry, [0, -.04, 0], [0, -1, 0], .1, .022); for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283; b.cry(SK.fCry, [Math.cos(a) * .015, 0, Math.sin(a) * .015], [Math.cos(a), -1.4, Math.sin(a)], .05, .01); }
  g.userData.tip = [0, 2.13];
});
skinModel('spear', 'nightfall', spearG, bladeRoot, (k, g) => { // MOONGLAIVE: a curved glaive of night sky framed by a crescent moon, hanging star charms on silver chains
  k.cyl(.016, .018, 1.95, SK.nDark, [0, .52, 0], 8);
  for (const [a, b] of [[-.42, -.16], [.35, .5], [1.15, 1.42]]) grip(k, a, b, .018, SK.nDark, SK.nVio, SK.nMoon, 3);
  for (let i = 0; i < 7; i++) k.star([.02, -.1 + i * .2, 0], .005);
  k.m(new THREE.LatheGeometry([[0, -.07], [.022, -.07], [.03, -.04], [.02, 0], [.028, .03], [0, .05]].map(([x, y]) => new THREE.Vector2(x, y)), 12), SK.nMoon, [0, 1.48, 0]);
  const h = subKit(k, [0, 1.52, 0]); const P = curveProf(.56, .055, .1, .7, [[.3, .02]], .1);
  ornBlade(h, P.R, P.L, SK.nSky, { edge: SK.nEdge, ridgeMat: SK.nRidge, coreMat: SK.nEngr, cx: P.cx, rw: .004, d: .004, bev: .007 });
  for (let i = 0; i < 4; i++) for (const z of [-.009, .009]) h.star([P.cx(.1 + i * .1) + .005, .1 + i * .1, z], .006);
  const c = subKit(k, [0, 1.6, 0], [0, 0, Math.PI * .5]); ornShape(c, cresPts(.13, .03, 1.15), SK.nMoon, { d: .01, bev: .003, edge: SK.nEdge, er: .0013 });
  for (let i = 0; i < 3; i++) { const x = (i - 1) * .028, pts = []; for (let j = 0; j <= 8; j++) pts.push(V3(x * (j / 8), 1.45 - j * (.02 + i * .004), .02 + Math.sin(j) * .003)); k.m(tubeOf(pts, .0016), SK.nMoon); k.star([x, 1.45 - 8 * (.02 + i * .004) - .01, .02], .01); }
  g.userData.tip = [P.cx(.56), 2.08];
});
// GREATSWORD (Nightfall): STARFALL — a broad blade of night sky with a constellation on it, a full-moon guard between crescent wings
skinModel('greatsword', 'nightfall', gswordG, bladeRoot, (k, g) => {
  const R = [[.09, 0], [.095, .3], [.1, .9], [.106, 1.22], [.064, 1.33], [.088, 1.43], [.05, 1.6], [0, 1.74]];
  const { ez } = ornBlade(k, R, null, SK.nSky, { edge: SK.nEdge, ridgeMat: SK.nRidge, coreMat: SK.nEngr, rw: .009, d: .006, bev: .01, er: .0024 });
  const C = [[-.04, .25], [.045, .42], [-.02, .6], [.05, .82], [0, 1.0], [-.05, 1.15], [.03, 1.3]];
  for (const z of [-ez - .001, ez + .001]) { C.forEach(([x, y], i) => k.star([x, y, z], i % 2 ? .008 : .012)); for (let i = 0; i < C.length - 1; i++) k.m(tubeOf([V3(C[i][0], C[i][1], z), V3(C[i + 1][0], C[i + 1][1], z)], .0012), SK.nEngr); }
  for (const sd of [-1, 1]) { const w = subKit(k, [sd * .05, .02, 0], [0, 0, sd > 0 ? -.2 : Math.PI + .2]); ornShape(w, cresPts(.14, .045, .9).map(([x, y]) => [x - .05, y]), SK.nMoon, { d: .016, bev: .004, edge: SK.nEdge, er: .0014 }); }
  for (const z of [-.02, .02]) { k.m(new THREE.CircleGeometry(.055, 28), SK.nSky, [0, .01, z], [0, z < 0 ? Math.PI : 0, 0]); k.ring(.056, .005, SK.nMoon, [0, .01, z], [0, 0, 0], 28); k.ring(.04, .0018, SK.nEngr, [0, .01, z * 1.05], [0, 0, 0], 28); k.star([0, .01, z * 1.2], .014); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; for (const z of [-.022, .022]) k.star([Math.cos(a) * .046, .01 + Math.sin(a) * .046, z], .004); }
  grip(k, -.44, -.04, .024, SK.nDark, SK.nVio, SK.nMoon, 8); moonPommel(k, -.49, 1.1); k.orbit(6, [0, .9, 0], .17, .9, .22, .6);
  g.userData.tip = [0, 1.74];
});
// CLAWS
function gauntlet(k, back, trim, gem) {
  const sh = [[-.06, -.15], [.06, -.15], [.068, -.02], [.06, .04], [-.06, .04], [-.068, -.02]];
  k.plate(sh, back, .07, .008);
  for (const z of [-.043, .043]) k.m(new THREE.TubeGeometry(polyPath(sh), 40, .0025, 4), trim, [0, 0, z]);
  for (let i = 0; i < 3; i++) { const x = (i - 1) * .042; k.plate([[-.019, 0], [.019, 0], [.016, .03], [0, .042], [-.016, .03]], trim, .05, .004, [x, .035, 0]); }
  k.cyl(.07, .075, .04, trim, [0, -.16, 0], 14); k.ring(.074, .002, gem, [0, -.145, 0], [Math.PI / 2, 0, 0], 20);
}
skinModel('claws', 'frostbite', clawG, bladeRoot, k => { // RIME TALONS: a silver-trimmed ice gauntlet with filigree, crystal knuckles and three barbed ice talons
  gauntlet(k, SK.fGrip, SK.fSil, SK.fEdge);
  for (const z of [-.046, .046]) { const f = subKit(k, [0, -.06, z]); scroll(f, [-.025, 0, 0], .022, SK.fSil, 0, -1); scroll(f, [.025, 0, 0], .022, SK.fSil, 0, 1); f.cry(SK.fCry, [0, -.02, .005 * Math.sign(z)], [0, 1, 0], .05, .015, .008); }
  for (let i = 0; i < 3; i++) { const x = (i - 1) * .042; k.cry(SK.fCry, [x, .06, .03], [0, .5, 1], .028, .01); const t = subKit(k, [x, .07, 0], [0, Math.PI / 2, 0]); const P = curveProf(.55, .02, .06, .6, [[.45, .012], [.7, .01]], .12); ornBlade(t, P.R, P.L, SK.fIce, { cx: P.cx, rw: .003, bev: .005, er: .0014 }); }
  for (const sd of [-1, 1]) k.cry(SK.fCry, [sd * .07, -.02, 0], [sd, .6, 0], .05, .014);
});
skinModel('claws', 'nightfall', clawG, bladeRoot, k => { // ECLIPSE TALONS: a dark gauntlet with a full moon set in its back, star knuckles, three talons of night sky
  gauntlet(k, SK.nDark, SK.nMoon, SK.nEngr);
  for (const z of [-.046, .046]) { k.m(new THREE.CircleGeometry(.03, 24), SK.nSky, [0, -.06, z], [0, z < 0 ? Math.PI : 0, 0]); k.ring(.031, .004, SK.nMoon, [0, -.06, z], [0, 0, 0], 24); k.star([0, -.06, z * 1.12], .01); const f = subKit(k, [0, -.06, z]); scroll(f, [-.045, -.04, 0], .015, SK.nEngr, 0, -1); scroll(f, [.045, -.04, 0], .015, SK.nEngr, 0, 1); }
  for (let i = 0; i < 3; i++) { const x = (i - 1) * .042; k.star([x, .07, .03], .008); const t = subKit(k, [x, .07, 0], [0, Math.PI / 2, 0]); const P = curveProf(.58, .021, .08, .55, [], .1); ornBlade(t, P.R, P.L, SK.nSky, { cx: P.cx, rw: .003, bev: .005, er: .0014, edge: SK.nEdge, ridgeMat: SK.nRidge, coreMat: SK.nEngr }); }
  k.orbit(3, [0, -.02, 0], .1, -.02, .03, 1.2);
});
// WINDBURST
skinModel('windburst', 'frostbite', windG, bladeRoot, (k, g) => { // BLIZZARD MACE: a crystal core in a silver filigree cage, four barbed ice fins, ribbons of snow wind spiralling round it
  grip(k, -.3, .02, .021, SK.fGrip, SK.fWrap, SK.fSil, 5); k.cyl(.019, .022, .45, SK.fGrip, [0, .26, 0], 8); icePommel(k, -.35, .8); k.wrap(.021, .1, .46, 3, SK.fSil, .003);
  const H = .66; k.m(flat(new THREE.OctahedronGeometry(.1, 1)), SK.fHead, [0, H, 0], [0, 0, 0], [1, 1.25, 1]); k.m(new THREE.IcosahedronGeometry(1, 0), bladeGlow, [0, H, 0], [0, 0, 0], [.045, .045, .045]);
  for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283, f = subKit(k, [Math.cos(a) * .06, H - .1, Math.sin(a) * .06], [0, -a, 0]); ornBlade(f, [[.03, 0], [.07, .06], [.05, .1], [.09, .16], [.04, .2], [0, .26]], [[0, .26], [-.005, .13], [0, 0]], SK.fIce, { ridge: false, bev: .005, er: .0015 }); }
  for (let i = 0; i < 3; i++) { const pts = []; for (let j = 0; j <= 40; j++) { const t = j / 40, a = t * 6.283 * 1.4 + i * 2.09; pts.push(V3(Math.cos(a) * (.13 + t * .05), H - .14 + t * .3, Math.sin(a) * (.13 + t * .05))); } k.m(tubeOf(pts, .0035 * (1 + i * .2)), SK.fWrap); }
  for (const [rx, rz] of [[Math.PI / 2, .4], [Math.PI / 2, -.4]]) k.ring(.11, .004, SK.fSil, [0, H, 0], [rx, 0, rz], 28);
  g.userData.fans = [0, 1].map(i => k.ring(.21 + i * .05, .006, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 2.3, 2.8), transparent: true, opacity: .6 }), [0, H, 0], [Math.PI / 2 + i * .5, 0, 0], 32));
});
skinModel('windburst', 'nightfall', windG, bladeRoot, (k, g) => { // NIGHTWIND: a star orb held between two silver crescents, trails of starlight wind and an armillary ring
  grip(k, -.3, .02, .021, SK.nDark, SK.nVio, SK.nMoon, 6); k.cyl(.019, .022, .45, SK.nDark, [0, .26, 0], 8); moonPommel(k, -.36, .9);
  const H = .66; k.m(new THREE.IcosahedronGeometry(.09, 3), SK.nSky, [0, H, 0]);
  for (const r of [0, Math.PI]) { const c = subKit(k, [0, H, 0], [0, r, r ? -.2 : .2]); ornShape(c, cresPts(.15, .045, 1.25), SK.nMoon, { d: .014, bev: .004, edge: SK.nEdge, er: .0014 }); }
  for (let i = 0; i < 3; i++) { const pts = []; for (let j = 0; j <= 40; j++) { const t = j / 40, a = t * 6.283 * 1.3 + i * 2.09; pts.push(V3(Math.cos(a) * (.12 + t * .06), H - .15 + t * .32, Math.sin(a) * (.12 + t * .06))); } k.m(tubeOf(pts, .003), SK.nEngr); k.star([pts[40].x, pts[40].y, pts[40].z], .009); }
  k.spin(k.ring(.19, .0035, SK.nMoon, [0, H, 0], [1.2, 0, 0], 36), .7); k.star([0, H + .19, 0], .018);
  g.userData.fans = [0, 1].map(i => k.ring(.21 + i * .05, .005, new THREE.MeshBasicMaterial({ color: i ? STARC.clone().multiplyScalar(.8) : new THREE.Color(.8, .9, 2.4), transparent: true, opacity: .6 }), [0, H, 0], [Math.PI / 2 + i * .5, 0, 0], 32));
  k.orbit(4, [0, H, 0], .16, H, .03, 1.4);
});
// SCYTHE
skinModel('scythe', 'frostbite', scytheG, bladeRoot, (k, g) => { // FROSTREAPER: a long barbed ice crescent traced in silver, clawed collar, wrapped blue snath, crystal butt
  k.cyl(.017, .02, 1.65, SK.fGrip, [0, .42, 0], 8); for (const [a, b] of [[-.4, -.1], [.4, .55], [.95, 1.12]]) grip(k, a, b, .019, SK.fGrip, SK.fWrap, SK.fSil, 3);
  k.m(new THREE.LatheGeometry([[0, -.05], [.024, -.05], [.03, -.02], [.022, .01], [.03, .04], [0, .06]].map(([x, y]) => new THREE.Vector2(x, y)), 12), SK.fSil, [0, 1.18, 0]);
  const out = [[.03, 1.23], [-.1, 1.36], [-.3, 1.43], [-.52, 1.43], [-.72, 1.33], [-.95, 1.02], [-.78, 1.16], [-.7, 1.12], [-.6, 1.22], [-.5, 1.17], [-.4, 1.25], [-.3, 1.2], [-.18, 1.25], [-.1, 1.16], [0, 1.12]];
  const ez = ornShape(k, out, SK.fIce, { bev: .009 });
  for (const z of [-ez - .0004, ez + .0004]) { k.m(tubeOf([[.0, 1.17], [-.2, 1.31], [-.5, 1.35], [-.75, 1.24], [-.93, 1.04]].map(([x, y]) => V3(x, y, z)), .0024), bladeGlow); for (let i = 0; i < 5; i++) { const x = -.12 - i * .15; k.m(tubeOf([[x, 1.3], [x - .03, 1.34], [x - .015, 1.37], [x - .05, 1.39]].map(([a, b]) => V3(a, b, z)), .0012), SK.fEtch); } }
  clawGuard(k, 1.2, SK.fSil, [[.03, 0, .1, .7, .016, .4]]);
  k.cry(SK.fCry, [.05, 1.26, 0], [1, .7, 0], .08, .018); k.cry(SK.fCry, [.02, 1.3, 0], [.3, 1, 0], .06, .013);
  const b = subKit(k, [0, -.42, 0]); b.cry(SK.fCry, [0, -.05, 0], [0, -1, 0], .1, .022); for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283; b.cry(SK.fCry, [Math.cos(a) * .015, 0, Math.sin(a) * .015], [Math.cos(a), -1.4, Math.sin(a)], .05, .01); }
  g.userData.tip = [-.95, 1.02];
});
skinModel('scythe', 'nightfall', scytheG, bladeRoot, (k, g) => { // MOONREAPER: a great crescent moon of night sky, silver edge and engraving, a star fuller, and a falling-star charm
  k.cyl(.017, .02, 1.65, SK.nDark, [0, .42, 0], 8); for (const [a, b] of [[-.4, -.1], [.4, .55], [.95, 1.12]]) grip(k, a, b, .019, SK.nDark, SK.nVio, SK.nMoon, 3);
  for (let i = 0; i < 6; i++) k.star([.02, -.05 + i * .17, 0], .005);
  k.m(new THREE.LatheGeometry([[0, -.05], [.024, -.05], [.03, -.02], [.022, .01], [.03, .04], [0, .06]].map(([x, y]) => new THREE.Vector2(x, y)), 12), SK.nMoon, [0, 1.18, 0]);
  const c = subKit(k, [-.45, 1.06, 0], [0, 0, Math.PI * .5 + .05]); const ez = ornShape(c, cresPts(.5, .13, 1.45, 30), SK.nSky, { d: .005, bev: .009, edge: SK.nEdge, er: .0022 });
  for (const z of [-ez - .0006, ez + .0006]) { const pts = []; for (let i = 0; i <= 30; i++) { const a = -1.3 + 2.6 * i / 30, r = .5 - .13 * Math.pow(Math.sin(Math.PI * i / 30), .8) * .5; pts.push(V3(Math.cos(a) * r, Math.sin(a) * r, z)); } c.m(tubeOf(pts, .0013), SK.nEngr); for (let i = 1; i < 8; i++) { const a = -1.2 + 2.4 * i / 8, r = .5 - .13 * Math.pow(Math.sin(Math.PI * (a + 1.45) / 2.9), .8) * .5; c.star([Math.cos(a) * r, Math.sin(a) * r, z * 1.15], i % 2 ? .006 : .009); } }
  for (let i = 0; i < 3; i++) scroll(k, [.03 - i * .02, 1.24 + i * .02, .012], .016, SK.nEngr, i, 1);
  const pts = []; for (let j = 0; j <= 8; j++) pts.push(V3(-.01 * j, 1.15 - j * .022, .02)); k.m(tubeOf(pts, .0016), SK.nMoon); k.star([-.08, .96, .02], .014);
  moonPommel(k, -.46, 1); k.orbit(4, [-.45, 1.25, 0], .14, 1.25, .03, .8);
  g.userData.tip = [-.95, 1.06];
});
// GREATSWORD (Frostbite)
skinModel('greatsword', 'frostbite', gswordG, bladeRoot, k => { // FROSTBITE COLOSSUS: a huge barbed ice blade, frosted silver edges, a wide claw guard
  const R = [[.08, 0], [.085, .2], [.13, .17], [.09, .32], [.095, .55], [.14, .5], [.1, .66], [.1, .9], [.135, .86], [.095, 1.02], [.088, 1.25], [.07, 1.45], [.035, 1.6], [0, 1.72]];
  const L = R.slice(0, -1).reverse().map(([x, y], i) => [-x * (i % 3 === 1 ? .9 : 1), y + (i % 3 === 1 ? .04 : 0)]), out = [...R, ...L];
  k.plate(out, SK.fIce, .004, .011); for (const z of [-.011, .011]) k.tube(out.map(([x, y]) => [x * 1.02, y, z]), .0024, SK.fSil, z, true);
  k.plate([[.01, .04], [.008, 1.5], [0, 1.64], [-.008, 1.5], [-.01, .04]], SK.fSil, .003, .002, [0, 0, .012]); k.box(.003, 1.45, .002, bladeGlow, [0, .78, .017]); k.box(.003, 1.45, .002, bladeGlow, [0, .78, -.017]);
  k.plate([[-.15, -.03], [.15, -.03], [.2, .02], [.08, .04], [0, .08], [-.08, .04], [-.2, .02]], SK.fSil, .035, .006);
  for (const sd of [-1, 1]) { k.cry(SK.fCry, [sd * .2, .05, 0], [sd * .45, 1, 0], .07, .02, .014); k.cry(SK.fCry, [sd * .13, .06, 0], [sd * .15, 1, 0], .05, .013, .01); }
  k.m(new THREE.OctahedronGeometry(.025), bladeGlow, [0, .02, .03], [0, 0, 0], [1, 1.4, .5]); k.m(new THREE.OctahedronGeometry(.025), bladeGlow, [0, .02, -.03], [0, 0, 0], [1, 1.4, .5]);
  k.cyl(.023, .025, .42, SK.fGrip, [0, -.22, 0], 10); k.wrap(.026, -.42, -.02, 7, SK.fWrap);
  k.cyl(.03, .026, .03, SK.fSil, [0, -.44, 0], 10); k.m(flat(new THREE.IcosahedronGeometry(.045, 1)), SK.fHead, [0, -.49, 0]);
  for (let i = 0; i < 5; i++) { const a = i * 1.26; k.cry(SK.fCry, [Math.cos(a) * .04, -.5, Math.sin(a) * .04], [Math.cos(a), -.3, Math.sin(a)], .03, .012); }
});

/* ===== guns ===== (they point down -z, grip under the middle) — ornate: shaped receivers with engraved panels, filigree vines, lathe-turned barrels */
SK.lBody = new THREE.MeshStandardMaterial({ color: 0x3a3029, metalness: .85, roughness: .32, flatShading: true, emissive: 0x0c0806 });
const GLT = { body: SK.gSteel, panel: SK.fIce, trim: SK.fSil, glow: SK.gGlow, cry: SK.fCry, edge: SK.fEdge, deco: SK.fSil, frost: true };
const LAT = { body: SK.lBody, panel: SK.lBrass, trim: SK.lBrass, glow: SK.lGlow, cry: SK.lHot, edge: SK.lIron, deco: SK.lIron, frost: false };
function lz(k, prof, mat, p = [0, 0, 0], seg = 14) { const g = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, -z)), seg).rotateX(-Math.PI / 2); return k.m(g, mat, p); }
// a flat part in the side (z,y) plane, extruded across x; holes are pierced through it
function sidePlate(k, pts, mat, x = 0, depth = .04, bev = .004, holes = []) {
  const sh = new THREE.Shape(); pts.forEach(([z, y], i) => (i ? sh.lineTo(-z, y) : sh.moveTo(-z, y)));
  holes.forEach(h => { const p = new THREE.Path(); h.forEach(([z, y], i) => (i ? p.lineTo(-z, y) : p.moveTo(-z, y))); sh.holes.push(p); });
  const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bev > 0, bevelThickness: bev * .8, bevelSize: bev, bevelSegments: 1, curveSegments: 10 }); geo.translate(0, 0, -depth / 2);
  return k.m(geo, mat, [x, 0, 0], [0, Math.PI / 2, 0]);
}
function sideTrace(k, pts, mat, x, rad = .0018) { return k.m(new THREE.TubeGeometry(polyPath(pts.map(([z, y]) => [-z, y])), pts.length * 6, rad, 4, false), mat, [x, 0, 0], [0, Math.PI / 2, 0]); }
function sideScroll(k, x, z, y, s, mat, flip = 1, rot = 0) { const c = subKit(k, [x, y, z], [0, Math.PI / 2, 0]); scroll(c, [0, 0, 0], s, mat, rot, flip); }
// an engraved vine: a wave along the panel with a curl at every crest
function vine(k, x, z0, z1, y, amp, mat, n = 4) {
  const pts = []; for (let i = 0; i <= n * 10; i++) { const t = i / (n * 10); pts.push(V3(x, y + Math.sin(t * n * Math.PI) * amp, z0 + (z1 - z0) * t)); } k.m(tubeOf(pts, .0015), mat);
  for (let i = 0; i < n; i++) { const t = (i + .5) / n, z = z0 + (z1 - z0) * t, sg = i % 2 ? -1 : 1, c = subKit(k, [x, y + sg * amp * 1.05, z], [0, Math.PI / 2, 0]); scroll(c, [0, 0, 0], amp * .9, mat, sg > 0 ? 0 : Math.PI, 1, 1.2, .0014); }
}
// the shared ornate frame: shaped receiver, engraved side panels with vent slots, filigree vines, a notched top rail, checkered grip, skeleton stock
function gFrame(k, T, o = {}) {
  const w = o.w ?? .06, z0 = o.z0 ?? -.2, z1 = o.z1 ?? .2, top = o.top ?? .045, bot = o.bot ?? -.045, my = (top + bot) / 2;
  sidePlate(k, [[z1, bot], [z0 + .02, bot], [z0, bot + .02], [z0, top - .01], [z0 + .03, top], [z1 - .05, top], [z1, top - .02]], T.body, 0, w, .006);
  const pan = [[z1 - .04, bot + .01], [z0 + .045, bot + .01], [z0 + .025, my], [z0 + .045, top - .01], [z1 - .06, top - .01], [z1 - .03, my]];
  const slots = [0, 1, 2, 3].map(i => { const zc = z0 + .07 + i * .028; return [[zc - .008, bot + .016], [zc + .008, bot + .016], [zc + .008, bot + .022], [zc - .008, bot + .022]]; });
  for (const sx of [-1, 1]) {
    const xo = sx * (w / 2 + .004), xt = sx * (w / 2 + .0085);
    sidePlate(k, pan, T.panel, xo, .006, .002, slots); sideTrace(k, pan, T.edge, xt); slots.forEach(h => sideTrace(k, h, T.edge, xt, .0009));
    vine(k, xt, z0 + .05, z1 - .07, my + .004, .011, T.deco, 4);
    sideScroll(k, xt, z1 - .055, my + .004, .012, T.deco, 1); sideScroll(k, xt, z1 - .055, my - .008, .012, T.deco, -1, Math.PI);
    for (const [z, y] of [[z0 + .02, top - .012], [z0 + .02, bot + .012], [z1 - .02, top - .016], [z1 - .02, bot + .012]]) k.m(new THREE.IcosahedronGeometry(.0042, 0), T.trim, [sx * (w / 2 + .006), y, z]);
  }
  for (let z = z0 + .04; z < z1 - .06; z += .018) k.box(w * .55, .006, .009, T.trim, [0, top + .004, z]);
  k.box(w * .35, .003, z1 - z0 - .1, T.glow, [0, top + .002, (z0 + z1) / 2 - .01]);
  const gz = o.gz ?? .12, gp = [[gz + .03, bot + .005], [gz - .03, bot + .005], [gz - .005, bot - .13], [gz + .015, bot - .15], [gz + .055, bot - .14], [gz + .04, bot - .02]];
  sidePlate(k, gp, T.body, 0, w * .8, .007);
  for (const sx of [-1, 1]) { const xg = sx * (w * .4 + .007), gpi = [[gz + .02, bot - .02], [gz - .015, bot - .02], [gz + .005, bot - .125], [gz + .04, bot - .12]]; sidePlate(k, gpi, T.panel, sx * (w * .4 + .003), .004, .002); sideTrace(k, gpi, T.edge, xg, .0013);
    for (let i = 0; i < 6; i++) for (const d of [-1, 1]) { const y = bot - .03 - i * .015; k.box(.0015, .0018, .036, T.edge, [xg, y, gz + .012 + i * .004], [d * .6, 0, 0]); } }
  k.ring(.03, .004, T.trim, [0, bot - .03, gz - .06], [0, Math.PI / 2, 0], 14, Math.PI * 1.1);
  k.box(.006, .03, .008, T.glow, [0, bot - .02, gz - .045], [.4, 0, 0]);
  if (o.stock !== false) { const s0 = z1 - .01, sp = [[s0, top - .01], [s0, bot], [s0 + .13, bot - .04], [s0 + .19, bot - .05], [s0 + .19, top + .005], [s0 + .1, top]], hole = [[s0 + .04, top - .022], [s0 + .04, bot + .005], [s0 + .14, bot - .025], [s0 + .14, top - .008]];
    sidePlate(k, sp, T.body, 0, w * .85, .006, [hole]);
    for (const sx of [-1, 1]) { const xs = sx * (w * .43 + .006); sideTrace(k, sp, T.edge, xs); sideTrace(k, hole, T.edge, xs, .0012); sideScroll(k, xs, s0 + .165, my - .005, .016, T.deco, sx); sideScroll(k, xs, s0 + .165, my - .03, .011, T.deco, -sx, Math.PI); }
    sidePlate(k, [[s0 + .19, top + .01], [s0 + .19, bot - .055], [s0 + .205, bot - .05], [s0 + .205, top + .005]], T.trim, 0, w * .95, .003); }
}
const bands = (k, zs, r, T, y = 0) => zs.forEach(z => { lz(k, [[r, z - .008], [r * 1.12, z - .005], [r * 1.12, z + .005], [r, z + .008]], T.trim, [0, y, 0], 12); k.ring(r * 1.13, .0018, T.edge, [0, y, z], [0, 0, 0], 16); });
function frostCrown(k, z, y, r, n = 6, len = .05) { for (let i = 0; i < n; i++) { const a = i / n * 6.283 + .3; k.cry(SK.fCry, [Math.cos(a) * r, y + Math.sin(a) * r, z], [Math.cos(a) * .45, Math.sin(a) * .45, -1], len * (i % 2 ? .7 : 1), .01); } }
function frostRidge(k, z0, z1, y, n = 5) { for (let i = 0; i < n; i++) { const z = z0 + (z1 - z0) * i / (n - 1); k.cry(SK.fCry, [0, y, z], [0, 1, .5], .03 + (i % 2) * .02, .009, .016); k.cry(SK.fCry, [.008, y - .004, z + .012], [.6, 1, .5], .018, .006); } }
function brassScope(k, z, y, len, lit = SK.lHot) { lz(k, [[0, z - len / 2 - .006], [.018, z - len / 2 - .006], [.02, z - len / 2 + .01], [.013, z - len / 2 + .03], [.013, z + len / 2 - .03], [.017, z + len / 2 - .01], [.016, z + len / 2], [0, z + len / 2]], SK.lBrass, [0, y, 0], 12); k.m(new THREE.CircleGeometry(.014, 12), lit, [0, y, z - len / 2 - .0065], [0, Math.PI, 0]); bands(k, [z - .02, z + .02], .014, LAT, y); for (const zz of [z - .03, z + .03]) k.box(.008, y - .045, .012, SK.lBrass, [0, (y + .045) / 2, zz]); }
function iceScope(k, z, y, len) { lz(k, [[0, z - len / 2], [.017, z - len / 2], [.019, z - len / 2 + .015], [.012, z - len / 2 + .03], [.012, z + len / 2 - .02], [.016, z + len / 2], [0, z + len / 2]], SK.gIce, [0, y, 0], 6); k.m(new THREE.CircleGeometry(.013, 6), SK.gGlow, [0, y, z - len / 2 - .001], [0, Math.PI, 0]); bands(k, [z - .025, z + .025], .013, GLT, y); for (const zz of [z - .03, z + .03]) k.box(.008, y - .045, .012, SK.fSil, [0, (y + .045) / 2, zz]); k.cry(SK.fCry, [0, y + .014, z], [0, 1, 0], .025, .008); }

// SCATTERGUN
skinModel('scatter', 'glacier', glacierG, gunRoot, k => { // GLACIER: twin frosted barrels in a silver cradle, a fan of ice prongs at the mouths, a frozen ridge of crystals on top
  gFrame(k, GLT, { z0: -.17, z1: .18 });
  for (const sx of [-1, 1]) { lz(k, [[0, -.17], [.024, -.17], [.026, -.25], [.022, -.4], [.026, -.47], [.032, -.5], [.02, -.5], [0, -.49]], SK.gIce, [sx * .025, .02, 0], 6); k.zcyl(.006, .006, .3, SK.gGlow, [sx * .025, .02, -.34], 6); frostCrown(k, -.5, .02, .03, 4, .045); }
  lz(k, [[.05, -.2], [.055, -.22], [.055, -.3], [.05, -.32]], SK.fSil, [0, .02, 0], 6); bands(k, [-.38, -.46], .052, GLT, .02);
  for (let i = 0; i < 6; i++) { const z = -.22 - i * .035; for (const sx of [-1, 1]) k.box(.004, .02, .008, SK.fSil, [sx * .056, -.012, z]); }
  frostRidge(k, -.4, -.06, .06, 6);
});
skinModel('scatter', 'lantern', lanternG, gunRoot, k => { // LANTERN: a brass-banded iron blunderbuss with a flared bell mouth that glows, a lantern riding on top on a filigree mount
  gFrame(k, LAT, { z0: -.17, z1: .18 });
  lz(k, [[0, -.17], [.034, -.17], [.036, -.2], [.03, -.3], [.032, -.38], [.044, -.44], [.068, -.5], [.072, -.51], [.06, -.51], [0, -.49]], SK.lIron, [0, .02, 0], 16);
  k.m(new THREE.CircleGeometry(.056, 16), SK.lHot, [0, .02, -.495], [0, Math.PI, 0]); k.ring(.07, .004, SK.lBrass, [0, .02, -.51], [0, 0, 0], 20);
  bands(k, [-.2, -.29, -.37], .033, LAT, .02);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; k.box(.003, .003, .05, SK.lBrass, [Math.cos(a) * .052, .02 + Math.sin(a) * .052, -.465], [Math.sin(a) * .5, -Math.cos(a) * .5, 0]); }
  for (const sx of [-1, 1]) { const c = subKit(k, [sx * .03, .06, -.12], [0, Math.PI / 2, 0]); scroll(c, [0, 0, 0], .02, SK.lBrass, 0, 1); scroll(c, [.04, 0, 0], .02, SK.lBrass, 0, -1); }
  k.box(.02, .03, .05, SK.lBrass, [0, .055, -.12]); k.lantern([0, .11, -.12], .8);
});
// RIFLE
skinModel('rifle', 'glacier', rifleG, gunRoot, k => { // HOARFROST CARBINE: a long fluted barrel under a hex ice shroud, spinning frost rings, a crystal-lens scope, ice prongs at the brake
  gFrame(k, GLT, { z0: -.18, z1: .2 });
  lz(k, [[.038, -.18], [.042, -.2], [.042, -.36], [.036, -.38]], SK.gIce, [0, .005, 0], 6); k.zcyl(.008, .008, .2, SK.gGlow, [0, .005, -.28], 6);
  lz(k, [[0, -.38], [.013, -.38], [.013, -.56], [.02, -.57], [.02, -.62], [.016, -.63], [0, -.63]], SK.gSteel, [0, .005, 0], 10);
  for (let i = 0; i < 3; i++) k.spin(k.ring(.047, .0045, SK.gGlow, [0, .005, -.22 - i * .06], [0, 0, 0], 6), i % 2 ? -2 : 2);
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) k.box(.004, .006, .012, SK.gGlow, [sx * .021, .005, -.585 - i * .012]);
  frostCrown(k, -.62, .005, .02, 4, .05); iceScope(k, -.02, .09, .17);
  for (let i = 0; i < 3; i++) k.cry(SK.fCry, [0, -.06, -.12 + i * .04], [0, -1, .3], .03, .009);
});
skinModel('rifle', 'lantern', rifleG, gunRoot, k => { // LAMPLIGHTER: an engraved iron barrel with brass bands and a glowing bell mouth, a brass scope with a burning lens, a lantern hanging below
  gFrame(k, LAT, { z0: -.18, z1: .2 });
  lz(k, [[.03, -.18], [.034, -.2], [.024, -.24], [.022, -.5], [.03, -.55], [.044, -.6], [.034, -.6], [0, -.59]], SK.lIron, [0, .005, 0], 14);
  k.m(new THREE.CircleGeometry(.033, 14), SK.lHot, [0, .005, -.596], [0, Math.PI, 0]); bands(k, [-.25, -.35, -.45, -.53], .024, LAT, .005);
  for (const sx of [-1, 1]) { const pts = []; for (let i = 0; i <= 30; i++) pts.push(V3(sx * .0235, .005 + Math.sin(i * .9) * .008, -.26 - i * .009)); k.m(tubeOf(pts, .0013), SK.lBrass); }
  brassScope(k, -.02, .09, .18); const ch = []; for (let j = 0; j <= 6; j++) ch.push(V3(0, -.05 - j * .008, -.1 - Math.sin(j / 6 * Math.PI) * .02)); k.m(tubeOf(ch, .0015), SK.lBrass); k.lantern([0, -.115, -.1], .45);
});
// FLAMETHROWER
skinModel('flame', 'glacier', flameG, gunRoot, (k, g) => { // CRYOBURNER: a frosted nozzle bell with ice prongs, two glowing cryo tanks in silver cradles, coiled feed lines, a blue pilot flame
  gFrame(k, GLT, { z0: -.16, z1: .18, stock: false });
  lz(k, [[.04, -.16], [.046, -.2], [.03, -.26], [.03, -.33], [.042, -.38], [.05, -.41], [.04, -.41], [0, -.4]], SK.gIce, [0, 0, 0], 8); k.m(new THREE.CircleGeometry(.038, 8), SK.gGlow, [0, 0, -.405], [0, Math.PI, 0]);
  frostCrown(k, -.41, 0, .045, 6, .05); bands(k, [-.2, -.3], .032, GLT);
  for (const sx of [-1, 1]) { lz(k, [[0, -.12], [.022, -.12], [.03, -.1], [.03, .12], [.022, .14], [0, .14]], SK.gIce, [sx * .055, -.07, 0], 6); k.zcyl(.012, .012, .24, SK.gGlow, [sx * .055, -.07, .01], 6); bands(k, [-.08, .02, .1], .03, GLT, -.07); }
  for (const sx of [-1, 1]) { const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(V3(sx * (.03 + .02 * Math.sin(t * 9)), -.04 + .03 * t, -.12 - t * .12)); } k.m(tubeOf(pts, .004), SK.fSil); }
  const pilot = new THREE.Group(); pilot.position.set(0, -.035, -.42); g.add(pilot); const pf = new THREE.Mesh(new THREE.OctahedronGeometry(.016), new THREE.MeshBasicMaterial({ color: new THREE.Color(.9, 2, 3) })); pf.scale.set(1, 1.8, 1); pilot.add(pf); g.userData.pilot = pilot;
});
skinModel('flame', 'lantern', flameG, gunRoot, (k, g) => { // HEARTHFIRE: a great caged lantern for a fuel tank, a brass-finned iron barrel, a coiled copper feed and a dragon-bell nozzle
  gFrame(k, LAT, { z0: -.16, z1: .18, stock: false });
  lz(k, [[.036, -.16], [.04, -.18], [.03, -.22], [.03, -.34], [.04, -.37], [.06, -.42], [.066, -.44], [.05, -.44], [0, -.42]], SK.lIron, [0, 0, 0], 16); k.m(new THREE.CircleGeometry(.05, 16), SK.lHot, [0, 0, -.435], [0, Math.PI, 0]);
  for (let i = 0; i < 6; i++) lz(k, [[.03, -.22 - i * .02], [.048, -.225 - i * .02], [.048, -.229 - i * .02], [.03, -.234 - i * .02]], SK.lBrass, [0, 0, 0], 14);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; k.box(.004, .004, .04, SK.lBrass, [Math.cos(a) * .058, Math.sin(a) * .058, -.42]); }
  const coil = []; for (let i = 0; i <= 60; i++) { const a = i * .45; coil.push(V3(Math.cos(a) * .016, -.06 + Math.sin(a) * .016, -.08 - i * .0025)); } k.m(tubeOf(coil, .0035), SK.lBrass);
  k.lantern([0, -.12, .02], 1.25); bands(k, [-.04], .03, LAT, -.05);
  const pilot = new THREE.Group(); pilot.position.set(0, -.035, -.45); g.add(pilot); const pf = new THREE.Mesh(new THREE.OctahedronGeometry(.016), SK.lHot); pf.scale.set(1, 1.8, 1); pilot.add(pf); g.userData.pilot = pilot;
});
// GRENADE LAUNCHER
skinModel('grenade', 'glacier', nadeG, gunRoot, (k, g) => { // AVALANCHE: a wide frosted barrel with a crystal crown, a turning ice drum of glowing chambers inside a silver cage
  gFrame(k, GLT, { z0: -.12, z1: .2, gz: .15 });
  lz(k, [[.04, -.12], [.048, -.14], [.044, -.2], [.044, -.34], [.054, -.37], [.06, -.4], [.046, -.4], [0, -.39]], SK.gIce, [0, .03, 0], 6); k.m(new THREE.CircleGeometry(.044, 6), SK.gGlow, [0, .03, -.395], [0, Math.PI, 0]);
  frostCrown(k, -.4, .03, .05, 6, .05); bands(k, [-.18, -.27], .047, GLT, .03);
  for (let i = 0; i < 2; i++) k.spin(k.ring(.056, .004, SK.gGlow, [0, .03, -.22 - i * .09], [0, 0, 0], 6), i ? -1.5 : 1.5);
  const drum = k.zcyl(.066, .066, .11, SK.gIce, [0, -.06, .03], 6); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, h = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, .115, 6), SK.gGlow); h.position.set(Math.cos(a) * .044, 0, Math.sin(a) * .044); drum.add(h); } g.userData.drum = drum;
  for (const zz of [-.03, .09]) k.ring(.072, .004, SK.fSil, [0, -.06, zz], [0, 0, 0], 18); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; k.box(.003, .003, .12, SK.fSil, [Math.cos(a) * .072, -.06 + Math.sin(a) * .072, .03]); }
  frostRidge(k, -.3, -.12, .08, 4);
});
skinModel('grenade', 'lantern', nadeG, gunRoot, (k, g) => { // FIREWORKS: an iron mortar with a flared brass bell, a brass drum of glowing charges in an engraved cage, a lantern sight
  gFrame(k, LAT, { z0: -.12, z1: .2, gz: .15 });
  lz(k, [[.04, -.12], [.046, -.14], [.042, -.18], [.042, -.32], [.05, -.36], [.07, -.41], [.074, -.42], [.06, -.42], [0, -.4]], SK.lIron, [0, .03, 0], 16); k.m(new THREE.CircleGeometry(.06, 16), SK.lGlow, [0, .03, -.415], [0, Math.PI, 0]);
  bands(k, [-.16, -.24, -.31], .043, LAT, .03); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; k.m(new THREE.IcosahedronGeometry(.006, 0), SK.lBrass, [Math.cos(a) * .05, .03 + Math.sin(a) * .05, -.36]); }
  const drum = k.zcyl(.066, .066, .11, SK.lBrass, [0, -.06, .03], 12); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, h = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, .115, 8), SK.lHot); h.position.set(Math.cos(a) * .044, 0, Math.sin(a) * .044); drum.add(h); } g.userData.drum = drum;
  for (const zz of [-.03, .09]) k.ring(.072, .005, SK.lIron, [0, -.06, zz], [0, 0, 0], 18); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + .5; const c = subKit(k, [Math.cos(a) * .072, -.06 + Math.sin(a) * .072, .03], [0, Math.PI / 2, 0]); scroll(c, [0, 0, 0], .012, SK.lBrass, a, 1); }
  k.lantern([0, .12, -.22], .6); k.box(.016, .03, .03, SK.lBrass, [0, .085, -.22]);
});
// ARC CASTER
skinModel('arc', 'glacier', arcG, gunRoot, (k, g) => { // FROSTSPARK: crystal coils turning round a glowing ice rod, a silver cage, two great ice prongs at the front
  gFrame(k, GLT, { z0: -.15, z1: .16 });
  k.zcyl(.013, .013, .4, SK.gIce, [0, .07, -.14], 6); k.zcyl(.006, .006, .4, SK.gGlow, [0, .07, -.14], 6);
  g.userData.coils = [0, 1, 2].map(i => { const c = k.ring(.036, .008, SK.gCry, [0, .07, -.04 - i * .08], [0, 0, 0], 6); k.ring(.03, .003, SK.gGlow, [0, .07, -.04 - i * .08], [0, 0, 0], 12); return c; });
  for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + .78; k.box(.003, .003, .3, SK.fSil, [Math.cos(a) * .046, .07 + Math.sin(a) * .046, -.13]); }
  for (const zz of [.02, -.29]) k.ring(.048, .005, SK.fSil, [0, .07, zz], [0, 0, 0], 16);
  for (const sx of [-1, 1]) { const p = subKit(k, [sx * .03, .07, -.33], [0, sx * .25, 0]); p.cry(SK.fCry, [0, 0, -.05], [0, 0, -1], .1, .013); p.cry(SK.fCry, [sx * .01, .01, -.02], [sx, .5, -1], .04, .008); }
  k.box(.03, .03, .03, SK.fSil, [0, .045, .04]);
});
skinModel('arc', 'lantern', arcG, gunRoot, (k, g) => { // EMBERCOIL: brass coils glowing round an amber rod, a cage of brass rails, forked brass prongs and a lantern on the back
  gFrame(k, LAT, { z0: -.15, z1: .16 });
  k.zcyl(.013, .013, .4, SK.lHot, [0, .07, -.14], 8);
  g.userData.coils = [0, 1, 2].map(i => k.ring(.034, .009, SK.lBrass, [0, .07, -.04 - i * .08], [0, 0, 0], 12));
  for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + .78; k.box(.004, .004, .3, SK.lIron, [Math.cos(a) * .046, .07 + Math.sin(a) * .046, -.13]); }
  for (const zz of [.02, -.29]) k.ring(.048, .006, SK.lBrass, [0, .07, zz], [0, 0, 0], 16);
  for (const sx of [-1, 1]) { const pts = [V3(sx * .02, .07, -.3), V3(sx * .035, .08, -.34), V3(sx * .03, .085, -.38), V3(sx * .015, .075, -.41)]; k.m(tubeOf(pts, .005), SK.lBrass); k.m(GEO.octa, SK.lHot, [sx * .015, .075, -.415], [0, 0, 0], [.006, .01, .006]); }
  k.lantern([0, .1, .07], .55);
});
// ICE THROWER
skinModel('ice', 'glacier', iceG, gunRoot, k => { // PERMAFROST: a living frost core in a silver-caged crystal tank, a snowflake nozzle of ice
  gFrame(k, GLT, { z0: -.15, z1: .17, stock: false });
  lz(k, [[.034, -.15], [.04, -.18], [.026, -.24], [.026, -.32], [.034, -.35], [0, -.35]], SK.gIce, [0, 0, 0], 6);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; k.cry(SK.fCry, [Math.cos(a) * .03, Math.sin(a) * .03, -.36], [Math.cos(a), Math.sin(a), -.3], .05, .009); k.cry(SK.fCry, [Math.cos(a + .26) * .055, Math.sin(a + .26) * .055, -.36], [Math.cos(a), Math.sin(a), 0], .02, .005); }
  const t = subKit(k, [0, -.09, .02]); t.m(flat(new THREE.IcosahedronGeometry(.055, 1)), SK.fHead); t.m(GEO.octa, SK.gGlow, [0, 0, 0], [0, 0, 0], [.025, .035, .025]);
  for (const [rx, rz] of [[0, 0], [Math.PI / 2, 0], [Math.PI / 2, Math.PI / 2]]) t.ring(.06, .003, SK.fSil, [0, 0, 0], [rx, 0, rz], 24);
  bands(k, [-.2, -.29], .028, GLT);
});
skinModel('ice', 'lantern', iceG, gunRoot, k => { // COLDFIRE: an engraved iron sprayer, twin blue-flame lanterns for tanks, a brass bell nozzle ringed with vents
  gFrame(k, LAT, { z0: -.15, z1: .17, stock: false });
  lz(k, [[.032, -.15], [.036, -.17], [.026, -.22], [.026, -.3], [.036, -.33], [.05, -.37], [.04, -.37], [0, -.36]], SK.lIron, [0, 0, 0], 16); k.m(new THREE.CircleGeometry(.04, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(.9, 1.8, 2.8) }), [0, 0, -.365], [0, Math.PI, 0]);
  bands(k, [-.2, -.27], .027, LAT);
  for (const sx of [-1, 1]) { const c = k.lantern([sx * .055, -.09, .03], .7); c.userData.f.material.color.setRGB(.9, 1.8, 2.8); c.userData.cold = true; }
});
// CHAKRAM
const ringOut = (R, r, n) => { const o = [], i2 = []; for (let i = 0; i <= n; i++) { const a = i / n * 6.283; o.push([Math.cos(a) * R, Math.sin(a) * R]); i2.push([Math.cos(a) * r, Math.sin(a) * r]); } return [...o, ...i2.reverse()]; };
skinModel('chakram', 'glacier', chakG, gunRoot, k => { // SNOWFLAKE: a silver-traced ring of ice, six barbed crystal blades and a filigree snowflake heart
  ornShape(k, ringOut(.11, .085, 36), SK.fIce, { d: .008, bev: .004, er: .0013 });
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, b = subKit(k, [Math.cos(a) * .1, Math.sin(a) * .1, 0], [0, 0, a - Math.PI / 2 - .35]); ornBlade(b, [[.022, 0], [.03, .03], [.04, .025], [.026, .06], [.012, .09], [0, .11]], [[0, .11], [-.012, .05], [-.016, 0]], SK.fIce, { ridge: false, bev: .004, er: .0012 }); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, c = subKit(k, [0, 0, 0], [0, 0, a]); c.box(.07, .004, .006, SK.fSil, [.04, 0, 0]); for (const sd of [-1, 1]) c.box(.02, .003, .005, SK.fSil, [.05, sd * .007, 0], [0, 0, sd * .7]); }
  k.m(flat(new THREE.IcosahedronGeometry(.018, 0)), SK.fHead); k.m(GEO.octa, SK.gGlow, [0, 0, 0], [0, 0, 0], [.01, .014, .01]);
});
skinModel('chakram', 'lantern', chakG, gunRoot, k => { // SUNWHEEL: an engraved brass ring with eight flame-tongue blades, filigree spokes and an ember heart
  ornShape(k, ringOut(.11, .088, 40), SK.lBrass, { d: .01, bev: .003, er: .0012, edge: SK.lIron });
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, b = subKit(k, [Math.cos(a) * .105, Math.sin(a) * .105, 0], [0, 0, a - Math.PI / 2 - .4]); ornShape(b, [[.016, 0], [.03, .03], [.015, .045], [.025, .07], [0, .1], [-.008, .05], [-.016, 0]], SK.lIron, { d: .004, bev: .003, er: .0012, edge: SK.lBrass }); b.m(GEO.octa, SK.lHot, [.006, .06, 0], [0, 0, 0], [.006, .02, .006]); }
  for (let i = 0; i < 4; i++) { const c = subKit(k, [0, 0, 0], [0, 0, i / 4 * Math.PI]); c.box(.17, .005, .005, SK.lIron); scroll(c, [.04, .006, 0], .012, SK.lBrass, 0, 1); scroll(c, [-.04, -.006, 0], .012, SK.lBrass, Math.PI, 1); }
  k.m(new THREE.IcosahedronGeometry(.02, 1), SK.lHot); k.ring(.026, .004, SK.lBrass, [0, 0, 0], [0, 0, 0], 16);
});
// RAILBOW
function skinBow(k, g, body, limbM, glowM, tipM, boltM) {
  const lim = [];
  for (const sx of [-1, 1]) { const piv = new THREE.Group(); piv.position.set(sx * .03, .01, -.3); piv.userData.sx = sx; g.add(piv); lim.push(piv); body(piv, sx); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3).setUsage(THREE.DynamicDrawUsage));
  const str = new THREE.Line(sg, new THREE.LineBasicMaterial({ color: glowM.color.clone() })); str.frustumCulled = false; g.add(str);
  const bolt = new THREE.Group(); bolt.position.set(0, .035, -.12); g.add(bolt); boltM(bolt);
  g.userData.limbs = lim; g.userData.string = str; g.userData.bolt = bolt;
}
// a recurve limb: a flat ornate plate lying in the bow's plane
function bowLimb(piv, sx, mat, edge, tipFn) {
  const kk = skinKit(piv), c = subKit(kk, [0, 0, 0], [Math.PI / 2, 0, 0], [sx, 1, 1]);
  ornShape(c, [[0, -.016], [.08, -.014], [.17, -.004], [.23, .012], [.25, .03], [.235, .022], [.17, .01], [.08, .006], [0, .012]], mat, { d: .012, bev: .003, er: .0012, edge }); tipFn(c);
}
skinModel('railbow', 'glacier', railG, gunRoot, (k, g) => { // ICICLE BOW: recurved limbs of frosted ice with crystal tips, a silver-traced stock, a crystal bolt with frost light down the rail
  gFrame(k, GLT, { z0: -.33, z1: .2, top: .035, bot: -.04 });
  k.box(.003, .003, .45, SK.gGlow, [.014, .042, -.08]); k.box(.003, .003, .45, SK.gGlow, [-.014, .042, -.08]);
  k.m(flat(new THREE.IcosahedronGeometry(.03, 1)), SK.fHead, [0, .005, -.3]); frostCrown(k, -.34, .005, .02, 4, .04);
  skinBow(k, g, (piv, sx) => bowLimb(piv, sx, SK.fIce, SK.fEdge, c => { c.cry(SK.fCry, [.25, .03, 0], [1, .6, 0], .04, .01); c.cry(SK.fCry, [.18, .0, 0], [.3, -1, 0], .025, .007); }),
    SK.gCry, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.6, 3) }), null, b => { const s = new THREE.Mesh(new THREE.OctahedronGeometry(1), SK.gGlow); s.scale.set(.008, .2, .008); s.rotation.x = Math.PI / 2; s.position.z = -.05; b.add(s); const h = new THREE.Mesh(flat(new THREE.OctahedronGeometry(1)), SK.fCry); h.scale.set(.014, .04, .014); h.rotation.x = -Math.PI / 2; h.position.z = -.24; b.add(h); });
});
skinModel('railbow', 'lantern', railG, gunRoot, (k, g) => { // FIREFLY BOW: engraved brass recurve limbs tipped with flames, an iron stock with brass filigree and a lantern, a burning bolt
  gFrame(k, LAT, { z0: -.33, z1: .2, top: .035, bot: -.04 });
  k.box(.004, .004, .45, SK.lGlow, [.016, .042, -.08]); k.box(.004, .004, .45, SK.lGlow, [-.016, .042, -.08]); k.lantern([0, .08, .1], .5);
  lz(k, [[0, -.36], [.02, -.36], [.03, -.33], [.03, -.27], [.02, -.25], [0, -.25]], SK.lBrass, [0, .005, 0], 12);
  skinBow(k, g, (piv, sx) => bowLimb(piv, sx, SK.lBrass, SK.lIron, c => { c.m(GEO.octa, SK.lHot, [.25, .035, 0], [0, 0, 0], [.01, .022, .01]); scroll(c, [.12, .002, .008], .012, SK.lIron, 0, 1); }),
    SK.lBrass, new THREE.MeshBasicMaterial({ color: LAMPC.clone() }), null, b => { const s = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, .36, 6), SK.lBrass); s.rotation.x = Math.PI / 2; b.add(s); const h = new THREE.Mesh(GEO.ico, SK.lHot); h.scale.setScalar(.016); h.position.z = -.2; b.add(h); });
});
// hooks for the plain weapons, so the animation code can treat skins and plain weapons the same
flameG.userData.pilot = flamePilot; arcG.userData.coils = arcCoils; windG.userData.fans = windFans;
railG.userData.limbs = railLimbs; railG.userData.string = railString; railG.userData.bolt = railBolt;
function tickSkins(real) {
  for (const o of SKIN_ORB) { if (!o.g.visible) continue; o.a += real * o.sp; o.m.position.set(o.c.x + Math.cos(o.a) * o.r, o.y + Math.sin(o.a * 1.7) * .025, o.c.z + Math.sin(o.a) * o.r * .6); o.m.rotation.y += real * 3; }
  for (const o of SKIN_SPIN) if (o.g.visible) o.m.rotation.z += real * (o.sp + P.recoil * 18 * Math.sign(o.sp));
  for (const L of SKIN_LANS) if (L.g.visible) { const f = L.core.userData.f, h = G.lanHeat || 0; f.scale.set(.028, .04, .028).multiplyScalar(1 + h * .6 + Math.sin(G.t * 13 + L.core.id) * .06); if (!L.core.userData.cold) f.material.color.copy(LAMPC).multiplyScalar(.7 + h * .9); }
  if (nightG.visible) nightOrbit.children.forEach(s2 => { const u = s2.userData; u.a += real * .7; s2.position.set(Math.cos(u.a) * .07 - .01, u.y + Math.sin(u.a * 2) * .02, Math.sin(u.a) * .07); s2.rotation.y += real * 2; });
}

/* ---------- event screen: Part I and Part II ---------- */
G.evPart = 1;
function renderEvent2() {
  ev.seen = true; store.set('ev', ev); renderEvBtn();
  const open = ff2Open();
  document.querySelectorAll('[data-evp]').forEach(b => b.classList.toggle('sel', +b.dataset.evp === G.evPart));
  $('evhead1').style.display = G.evPart === 1 ? '' : 'none'; $('evhead2').style.display = G.evPart === 2 ? '' : 'none';
  $('evp2lock').style.display = 'none';
  $('evplay').textContent = G.evPart === 2 ? 'PLAY PART II' : 'PLAY EVENT';
  if (G.evPart === 1) { renderEvent(); $('evplay').disabled = false; return; }
  $('evplay').disabled = !open; $('evplay').classList.toggle('poor', !open);
  if (!open) { $('evq').innerHTML = ''; $('evp2lock').style.display = ''; $('evnote').textContent = ''; return; }
  const finals = { thinice: [['Midnight', 'COLOUR', midOct]], lightbringer: [['Lantern', 'GUN SKIN', ICON.lantern], ['Lantern', 'COLOUR', lanOct]], longnight: [['Nightfall', 'BLADE SKIN', ICON.nightfall], ['Aurora', 'COLOUR', aurOct]] };
  $('evq').innerHTML = Object.entries(EV2_DEF).map(([key, d]) => {
    const n = d.goals.filter((g, i) => ev2.done[key + '-' + i]).length;
    const rows = d.goals.map(([txt, , pr], i) => { const done = !!ev2.done[key + '-' + i], cur = !done && d.goals.slice(0, i).every((x, j) => ev2.done[key + '-' + j]); const p = !done && pr ? pr() : ''; return `<div class="eqr${done ? ' done' : ''}${cur ? ' cur' : ''}${i === 4 ? ' fin' : ''}"><i>${done ? '&#10003;' : i + 1}</i><span>${txt}${p ? ` <em class="eqpr">${p}</em>` : ''}</span><em>${i < 4 ? octa(done ? '#9fdcff' : '#fff') + d.rew[i] : ICON.flake}</em></div>`; }).join('');
    const fin = finals[key].map(([nm, kind, ic]) => `<div class="eqf${n === 5 ? ' got' : ''}">${ic}<div><b>${nm}</b><small>${kind}</small></div></div>`).join('');
    return `<div class="eql p2"><div class="eqh"><b>${d.name}</b><span>${n} / 5</span></div><div class="eqbar"><i style="transform:scaleX(${n / 5})"></i></div><p class="eqp">${d.area}</p>${rows}<div class="eqfin"><small>FINAL REWARD</small>${fin}</div></div>`;
  }).join('');
  $('evnote').innerHTML = `${ev2.won ? 'Part II beaten. ' : ''}Finish all 15 Part II quests for the <b>Aurora Break</b> shatter effect. Head start: 3 free upgrades.`;
}
const midOct = `<svg class="oct" viewBox="0 0 24 34"><path d="M12 1 23 17 12 33 1 17ZM1 17H23M12 1V33" fill="none" stroke="#5a7cff" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="12" r=".8" fill="#fff"/><circle cx="15" cy="21" r=".7" fill="#fff"/></svg>`;
const lanOct = `<svg class="oct" viewBox="0 0 24 34"><path d="M12 1 23 17 12 33 1 17ZM1 17H23M12 1V33" fill="none" stroke="#ffc46a" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
const aurOct = `<svg class="oct" viewBox="0 0 24 34"><defs><linearGradient id="ag2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4dffa8"/><stop offset="1" stop-color="#c77dff"/></linearGradient></defs><path d="M12 1 23 17 12 33 1 17ZM1 17H23M12 1V33" fill="none" stroke="url(#ag2)" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
Object.assign(ICON, {
  nightfall: '<svg class="ic" viewBox="0 0 24 48"><path d="M11 34c.5-10 1-19 3-29-2.5 9-4 19-4.6 29Z" fill="#0a0c1c" stroke="#8a9cff" stroke-width="1"/><circle cx="11.6" cy="24" r=".6" fill="#fff"/><circle cx="12.3" cy="15" r=".5" fill="#fff"/><circle cx="11.2" cy="30" r=".4" fill="#fff"/><path d="M7 34.5h10M12 35v9" stroke="currentColor" stroke-width="1.6"/></svg>',
  lantern: '<svg class="ic" viewBox="0 0 48 24"><path d="M4 8h22v6H11l-2 7H5l1.6-7H4Z" fill="rgba(255,255,255,.1)" stroke="currentColor" stroke-width="1.2"/><path d="M26 10h12" stroke="currentColor" stroke-width="2.4"/><path d="M12 2h6v6h-6Z" fill="none" stroke="#ffc46a" stroke-width="1"/><circle cx="15" cy="5" r="1.6" fill="#ffc46a"/></svg>',
  aurorab: '<svg class="ic" viewBox="0 0 24 24"><path d="M12 12 4 5m8 7 9-4m-9 4-1 10m1-10 7 7m-7-7-8 4" fill="none" stroke="#4dffa8" stroke-width="1.4" stroke-linecap="round"/><path d="M7.5 8.2 5 9.5m12-3.6 1 2.2m-7.6 9.3-2.4 1.4" stroke="#c77dff" stroke-width="1.3" stroke-linecap="round"/></svg>',
});

/* ---------- Frostfall paths: winding routes to explore, then a round arena for the boss ---------- */
// The walkable area is a chain of open spaces (nodes) joined by corridors, plus little side pockets.
// Each cleared stage melts an ice gate and opens the next stretch. The boss room opens the whole circle.
// Frostfall II areas are full maps: a long route of open spaces leading to the round boss arena in the middle
const FF2_ROUTES = [
  { nodes: [[0, 150, 9], [-20, 130, 8], [-26, 104, 9], [-6, 88, 8], [18, 72, 9], [8, 52, 8.5]], pockets: [[1, -38, 142], [3, -26, 78], [4, 36, 86]], ent: [0, 33] },
  { nodes: [[150, 0, 8], [128, -16, 8], [106, -4, 9], [90, 18, 8], [68, 10, 9], [50, -4, 8.5]], pockets: [[1, 136, -36], [3, 100, 38], [4, 80, -14]], ent: [33, 0] },
  { nodes: [[0, -150, 9], [22, -132, 8], [26, -108, 9], [6, -92, 8], [-18, -76, 9], [-8, -54, 8.5]], pockets: [[1, 40, -148], [3, 22, -78], [4, -38, -90]], ent: [0, -33] },
];
function routeNear(x, z, d) {
  const R2 = G.route; if (!R2) return false; const n = R2.nodes;
  for (let i = 0; i < n.length; i++) { if (Math.hypot(x - n[i][0], z - n[i][1]) < n[i][2] + d) return true; const b = n[i + 1] || [R2.ent[0], R2.ent[1]]; if (segInfo(x, z, { ax: n[i][0], az: n[i][1], bx: b[0], bz: b[1] }).d < 3.3 + d) return true; }
  return R2.pockets.some(([ni, ex, ez]) => segInfo(x, z, { ax: n[ni][0], az: n[ni][1], bx: ex, bz: ez }).d < 3.4 + d);
}
// only Part II has walled routes; Part I is played in the open circle (no ice walls)
const isWalkArena = a => a >= MAIN + 6 && a < MAIN + 9;
const segInfo = (x, z, c) => { const dx = c.bx - c.ax, dz = c.bz - c.az, L2 = dx * dx + dz * dz; const t = L2 ? clamp(((x - c.ax) * dx + (z - c.az) * dz) / L2, 0, 1) : 0; const qx = c.ax + dx * t, qz = c.az + dz * t; return { d: Math.hypot(x - qx, z - qz), qx, qz, t }; };
function clampWalk(p, m) {
  const W = G.walk; if (!W) return false; let best = null, bp = 1e9;
  for (const c of W.caps) { if (!c.on) continue; const s2 = segInfo(p.x, p.z, c); if (s2.d <= c.r - m) return false; const pen = s2.d - (c.r - m); if (pen < bp) { bp = pen; best = [c, s2]; } }
  if (!best) return false; const [c, s2] = best, k = Math.max(c.r - m, .1) / (s2.d || 1);
  p.x = s2.qx + (p.x - s2.qx) * k; p.z = s2.qz + (p.z - s2.qz) * k; return true;
}
const inWalk = (x, z, m = 0, all = false) => G.walk && G.walk.caps.some(c => (all || c.on) && segInfo(x, z, c).d < c.r - m);
function genWalk(start, need = 0) {
  const near = (ax, az, bx, bz, r) => pillars.some(q => { const s2 = segInfo(q.x, q.z, { ax, az, bx, bz }); return s2.d < q.r + r; });
  for (let attempt = 0; attempt < 400; attempt++) {
    const nodes = [{ x: start.x, z: start.z, r: 7.5 }]; let ang = Math.atan2(-start.z, -start.x) + rnd(-.7, .7), ok = true;
    for (let i = 1; i < 6 && ok; i++) {
      const prev = nodes[i - 1]; let placed = false;
      for (let t = 0; t < 40; t++) {
        const a = ang + rnd(-1.2, 1.2), L = rnd(11, 15), x = prev.x + Math.cos(a) * L, z = prev.z + Math.sin(a) * L, r = i === 5 ? 8 : rnd(5.5, 7.5);
        if (Math.hypot(x, z) > 30 - r * .4) continue;
        if (nodes.slice(0, -1).some(n => Math.hypot(n.x - x, n.z - z) < n.r + r + 5)) continue;
        if (nodes.slice(0, -1).some((n, j) => j < nodes.length - 1 && segInfo(x, z, { ax: n.x, az: n.z, bx: nodes[j + 1] ? nodes[j + 1].x : n.x, bz: nodes[j + 1] ? nodes[j + 1].z : n.z }).d < r + 5)) continue;
        if (near(prev.x, prev.z, x, z, 3.4)) continue;
        if (pillars.some(q => Math.hypot(q.x - x, q.z - z) < q.r + 2.5)) continue;
        nodes.push({ x, z, r }); ang = a; placed = true; break;
      }
      if (!placed) ok = false;
    }
    if (!ok) continue;
    // side pockets off the path, each with something to find at the end
    const pockets = [];
    for (const ni of [1, 3, 4, 2, 5]) {
      if (pockets.length >= 3) break;
      const n = nodes[ni];
      for (let t = 0; t < 40; t++) {
        const a = rnd(6.283), L = n.r + rnd(6, 8.5), ex = n.x + Math.cos(a) * L, ez = n.z + Math.sin(a) * L, er = 3.4;
        if (Math.hypot(ex, ez) > 31) continue;
        if (nodes.some((m2, j) => j !== ni && Math.hypot(m2.x - ex, m2.z - ez) < m2.r + er + 3)) continue;
        if (nodes.some((m2, j) => j < 5 && segInfo(ex, ez, { ax: m2.x, az: m2.z, bx: nodes[j + 1].x, bz: nodes[j + 1].z }).d < er + 4)) continue;
        if (pockets.some(pk => Math.hypot(pk.ex - ex, pk.ez - ez) < 10)) continue;
        if (near(n.x, n.z, ex, ez, 2.6) || pillars.some(q => Math.hypot(q.x - ex, q.z - ez) < q.r + er)) continue;
        pockets.push({ node: ni, sx: n.x, sz: n.z, ex, ez, er }); break;
      }
    }
    if (pockets.length < need && attempt < 390) continue;
    return { nodes, pockets };
  }
  return null;
}
function buildWalk(a) {
  G.walk = null; if (!isWalkArena(a)) return;
  const f2 = a >= MAIN + 6, k = a - (f2 ? MAIN + 6 : MAIN), RT = f2 ? FF2_ROUTES[k] : null;
  const start = RT ? { x: RT.nodes[0][0], z: RT.nodes[0][1] } : { x: 0, z: 24 };
  const W0 = RT ? { nodes: RT.nodes.map(([x, z, r]) => ({ x, z, r })), pockets: RT.pockets.map(([node, ex, ez]) => ({ node, sx: RT.nodes[node][0], sz: RT.nodes[node][1], ex, ez, er: 3.4 })) } : genWalk(start, 0); if (!W0) return;
  const W = { nodes: W0.nodes, pockets: W0.pockets, caps: [], gates: [], caches: [], sink: 0, open: true, start, big: !!RT };
  W.nodes.forEach((n, i) => { const c = { ax: n.x, az: n.z, bx: n.x, bz: n.z, r: n.r, node: i }; n.cap = c; W.caps.push(c); if (i) { const p2 = W.nodes[i - 1]; const cc = { ax: p2.x, az: p2.z, bx: n.x, bz: n.z, r: RT ? FF2_CORR : 3.3, link: i }; n.link = cc; W.caps.push(cc); } });
  W.pockets.forEach(pk => { if (RT) pk.er = 3.6; pk.cap = { ax: pk.sx, az: pk.sz, bx: pk.ex, bz: pk.ez, r: RT ? FF2_POCK : 2.6 }; pk.end = { ax: pk.ex, az: pk.ez, bx: pk.ex, bz: pk.ez, r: pk.er }; W.caps.push(pk.cap, pk.end); });
  if (RT) { const l = W.nodes[W.nodes.length - 1]; W.entCap = { ax: l.x, az: l.z, bx: RT.ent[0], bz: RT.ent[1], r: FF2_CORR }; W.ring = { ax: 0, az: 0, bx: 0, bz: 0, r: ARENA - .3 }; W.caps.push(W.entCap, W.ring); W.ent = RT.ent; }
  // walls: slabs along every edge, leaving openings wherever two spaces meet
  const cave = f2 && k === 1, summit = f2 && k === 2, mat = summit ? stoneMat : iceMat, pts = [];
  const add = (x, z, ang, src) => { if (!RT && Math.hypot(x, z) > ARENA - .5) return; if (W.caps.some(c => c !== src && segInfo(x, z, c).d < c.r + 1.2)) return; pts.push({ x, z, ang, h: rnd(3.6, 6.5), s: rnd(1.25, 1.45), tilt: rnd(-.08, .08) }); };
  for (const c of RT ? [] : W.caps) {
    if (c === W.ring) { const n = Math.ceil(6.283 * c.r / 2.1); for (let i = 0; i < n; i++) { const t = i / n * 6.283; add(Math.cos(t) * (c.r + 1.2), Math.sin(t) * (c.r + 1.2), t, c); } continue; }
    const off = c.r + 1.55;
    if (c.ax === c.bx && c.az === c.bz) { const n = Math.ceil(6.283 * off / 1.9); for (let i = 0; i < n; i++) { const t = i / n * 6.283; add(c.ax + Math.cos(t) * off, c.az + Math.sin(t) * off, t, c); } }
    else { const dx = c.bx - c.ax, dz = c.bz - c.az, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L, n = Math.ceil(L / 1.9); for (let i = 0; i <= n; i++) { const t = i / n; for (const sd of [-1, 1]) add(c.ax + dx * t + nx * sd * off, c.az + dz * t + nz * sd * off, Math.atan2(nz * sd, nx * sd), c); } }
  }
  const im = new THREE.InstancedMesh(GEO.hex, RT ? mat : wallIce, pts.length); im.frustumCulled = false; arena.add(im); W.wall = { im, pts };
  if (summit) { const cap = new THREE.InstancedMesh(GEO.hex, snowMat, pts.length); cap.frustumCulled = false; arena.add(cap); W.wall.cap = cap; }
  drawWalkWall(W);
  // gates: a wall of ice across each corridor ahead, melted one per cleared stage
  for (let i = 3; i < W.nodes.length; i++) {
    const n = W.nodes[i], p2 = W.nodes[i - 1], dx = n.x - p2.x, dz = n.z - p2.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, cw = RT ? FF2_CORR : 3.3, gx = p2.x + ux * (p2.r + .2), gz = p2.z + uz * (p2.r + .2);
    const NG = Math.ceil(cw * 2 / 1.05) + 1, g = new THREE.InstancedMesh(GATE_G, gateMat, NG); g.frustumCulled = false; arena.add(g);
    const d = Array.from({ length: NG }, (_, j) => { const o = -cw - .4 + j * (cw * 2 + .8) / (NG - 1); return { x: gx - uz * o, z: gz + ux * o, h: (j % 2 ? rnd(3.6, 5) : rnd(5.5, 7.8)), s: rnd(1.05, 1.3), tx: rnd(-.14, .14), tz: rnd(-.14, .14) }; });
    W.gates.push({ g, d, melt: 0, go: false, ang: Math.atan2(ux, uz), node: i }); drawGate(W.gates[W.gates.length - 1]);
  }
  if (RT) {
    // the way into the boss arena is sealed by ice until the boss
    const e = W.ent, l = W.nodes[W.nodes.length - 1], dx = e[0] - l.x, dz = e[1] - l.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, gx = e[0] + ux * 3.5, gz = e[1] + uz * 3.5;
    const NG = 11, g = new THREE.InstancedMesh(GATE_G, gateMat, NG); g.frustumCulled = false; arena.add(g);
    W.lock = { g, d: Array.from({ length: NG }, (_, j) => { const o = -FF2_CORR - .6 + j * (FF2_CORR * 2 + 1.2) / (NG - 1); return { x: gx - uz * o, z: gz + ux * o, h: (j % 2 ? rnd(4.5, 6) : rnd(6.5, 9)), s: rnd(1.1, 1.35), tx: rnd(-.12, .12), tz: rnd(-.12, .12) }; }), melt: 0, go: false, ang: Math.atan2(ux, uz) }; drawGate(W.lock);
    landmarks(k, W, cave);
  }
  // a shard cache at the end of each pocket that is not a hidden chamber
  if (!cave) W.pockets.forEach(pk => { const gr = new THREE.Group(); gr.position.set(pk.ex, 0, pk.ez); gr.add(mimicLook(iceMat, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.4, 1.2) }))); const pl = new THREE.Mesh(DISC_G, poolDisc(new THREE.Color(1.3, 1.2, .6), .5)); pl.rotation.x = -Math.PI / 2; pl.position.y = .03; pl.scale.setScalar(2.2); gr.add(pl); arena.add(gr); W.caches.push({ pk, gr, got: false }); });
  if (cave) caveExtras(W);
  G.walk = W; walkStage(0);
}
// set pieces along each Part II route, so every stretch has something to look at
const wallIce = new THREE.MeshStandardMaterial({ color: 0x9cc8e6, metalness: .25, roughness: .12, flatShading: true, emissive: 0x0e2a40, envMapIntensity: 1.8 }); KEEP.add(wallIce);
const gateMat = new THREE.MeshStandardMaterial({ color: 0xb4defa, metalness: .15, roughness: .05, flatShading: true, emissive: 0x16466c, envMapIntensity: 2.2 }); KEEP.add(gateMat);
// a gate is a row of leaning ice spikes, thick at the base (so there are no gaps to slip through) and sharp at the top
const GATE_G = (() => { const g = new THREE.CylinderGeometry(.12, .66, 1, 6, 3); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > -.49 && y < .49) { const k = 1 + Math.sin(i * 12.9898) * .12; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } } g.computeVertexNormals(); return g; })();
const boneMat = new THREE.MeshStandardMaterial({ color: 0xd8dccf, metalness: .1, roughness: .6, flatShading: true, emissive: 0x101418 }); KEEP.add(boneMat);
function landmarks(k, W, cave) {
  const N = W.nodes, mid = (i, j, t = .5) => ({ x: lerp(N[i].x, N[j].x, t), z: lerp(N[i].z, N[j].z, t) }), dirOf = (i, j) => Math.atan2(N[j].x - N[i].x, N[j].z - N[i].z);
  if (k === 0) {
    // a frozen lighthouse behind the shore where you start, its lamp still turning
    const lx = N[0].x + 17, lz = N[0].z + 15, g = new THREE.Group(); g.position.set(lx, (G.terrain ? G.terrain(lx, lz) : 0) - .5, lz); arena.add(g);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, 24, 10), stoneMat); tower.position.y = 12; g.add(tower);
    for (let i = 0; i < 3; i++) { const band = new THREE.Mesh(new THREE.CylinderGeometry(2.7 - i * .3, 2.8 - i * .3, .8, 10), snowMat); band.position.y = 5 + i * 7; g.add(band); }
    const room = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 3, 10, 1, true), iceMat); room.position.y = 25.5; g.add(room);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.9, 2.6, 10), stoneMat); roof.position.y = 28.3; g.add(roof);
    const lampM = new THREE.Mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.6, 3) })); lampM.scale.setScalar(.9); lampM.position.y = 25.5; g.add(lampM);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(5, 60, 16, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(.35, .45, .6), transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    beam.geometry.translate(0, -30, 0); beam.rotation.z = Math.PI / 2 - .08; const piv = new THREE.Group(); piv.position.y = 25.5; piv.add(beam); g.add(piv); piv.userData.spinY = .5; ff2.spinners = [piv];
    // an abandoned camp where you start: a torn tent, a sled, crates, a dead fire, and lantern posts lighting the way out
    const n0 = N[0], d0 = dirOf(0, 1), side = (r, off) => ({ x: n0.x + Math.sin(d0) * off + Math.cos(d0) * r, z: n0.z + Math.cos(d0) * off - Math.sin(d0) * r });
    const canvas = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: .9, flatShading: true, side: THREE.DoubleSide }), wood = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: .85, flatShading: true });
    { const p = side(5.5, -2), t = new THREE.Group(); t.position.set(p.x, 0, p.z); t.rotation.y = d0 + .6; arena.add(t);
      const tent = new THREE.Mesh(new THREE.ConeGeometry(2.3, 2.6, 4, 1, true), canvas); tent.position.y = 1.3; tent.rotation.y = Math.PI / 4; t.add(tent);
      const snowCap = new THREE.Mesh(new THREE.ConeGeometry(1.3, .9, 4), snowMat); snowCap.position.y = 2.25; snowCap.rotation.y = Math.PI / 4; t.add(snowCap);
      for (const sx of [-1, 1]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 3, 5), wood); pole.position.set(sx * .3, 1.4, 1.2); pole.rotation.z = sx * .15; t.add(pole); } }
    { const p = side(-5.5, 1), sl = new THREE.Group(); sl.position.set(p.x, 0, p.z); sl.rotation.set(0, d0 - .4, .12); arena.add(sl);
      for (const sx of [-1, 1]) { const run = new THREE.Mesh(new THREE.BoxGeometry(.08, .08, 2.6), wood); run.position.set(sx * .45, .06, 0); sl.add(run); const tip = new THREE.Mesh(new THREE.TorusGeometry(.25, .04, 4, 8, Math.PI), wood); tip.position.set(sx * .45, .3, -1.3); tip.rotation.y = Math.PI / 2; sl.add(tip); }
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.05, .1, 2.2), wood); bed.position.y = .32; sl.add(bed);
      const load = new THREE.Mesh(new THREE.BoxGeometry(.8, .5, 1.2), canvas); load.position.y = .62; sl.add(load); const lsn = new THREE.Mesh(new THREE.BoxGeometry(.85, .12, 1.25), snowMat); lsn.position.y = .92; sl.add(lsn); }
    for (const [r, off, s, ry] of [[4.2, 4.5, .7, .3], [5, 5.4, .5, 1.1], [4.4, 5.6, .45, .2]]) { const p = side(r, off), cr = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), wood); cr.position.set(p.x, s / 2, p.z); cr.rotation.y = ry; arena.add(cr); const cs = new THREE.Mesh(new THREE.BoxGeometry(s * 1.02, .08, s * 1.02), snowMat); cs.position.set(p.x, s + .04, p.z); cs.rotation.y = ry; arena.add(cs); }
    { const p = side(.5, -3.5); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, st2 = new THREE.Mesh(GEO.ico, stoneMat); st2.scale.set(.28, .18, .28); st2.position.set(p.x + Math.cos(a) * .7, .08, p.z + Math.sin(a) * .7); arena.add(st2); }
      for (let i = 0; i < 3; i++) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 1, 5), wood); lg.rotation.set(Math.PI / 2, i * 1.05, 0); lg.position.set(p.x, .12, p.z); arena.add(lg); }
      const ember = new THREE.Mesh(DISC_G, poolDisc(new THREE.Color(1.4, .5, .15), .5)); ember.rotation.x = -Math.PI / 2; ember.position.set(p.x, .03, p.z); ember.scale.setScalar(1.3); arena.add(ember); }
    // lantern posts along both sides of the first two stretches, warm light against the blue
    // (all posts are instanced: one draw call per part, however many posts there are)
    const posts = [];
    for (const [i, j] of [[0, 1], [1, 2]]) { const a2 = N[i], b2 = N[j], L2 = Math.hypot(b2.x - a2.x, b2.z - a2.z), ux = (b2.x - a2.x) / L2, uz = (b2.z - a2.z) / L2; for (let t2 = a2.r + 1; t2 < L2 - b2.r; t2 += 7) for (const sd of [-1, 1]) posts.push({ x: a2.x + ux * t2 - uz * sd * (FF2_CORR - .5), z: a2.z + uz * t2 + ux * sd * (FF2_CORR - .5), a: Math.atan2(-ux * sd, -uz * sd) + rnd(-.4, .4) }); }
    const lampGlow = new THREE.MeshBasicMaterial({ color: LAMPC.clone() });
    const parts2 = [[new THREE.CylinderGeometry(.07, .09, 2.6, 6), wood, [0, 1.3, 0], [1, 1, 1]], [new THREE.BoxGeometry(.6, .06, .06), wood, [.25, 2.5, 0], [1, 1, 1]], [new THREE.CylinderGeometry(.2, .2, .36, 6, 1, true), new THREE.MeshStandardMaterial({ color: 0x23262e, metalness: .8, roughness: .4, flatShading: true, side: THREE.DoubleSide }), [.5, 2.15, 0], [1, 1, 1]], [new THREE.ConeGeometry(.24, .18, 6), new THREE.MeshStandardMaterial({ color: 0x8a6430, metalness: 1, roughness: .3, flatShading: true }), [.5, 2.42, 0], [1, 1, 1]], [GEO.ico, lampGlow, [.5, 2.15, 0], [.13, .17, .13]], [DISC_G, poolDisc(new THREE.Color(1.3, .85, .4), .55), [.5, .025, 0], [2.6, 2.6, 2.6], true]];
    for (const [geo, mat, off, sc, flatDisc] of parts2) { const im = new THREE.InstancedMesh(geo, mat, posts.length); posts.forEach((q, n) => { const ca = Math.cos(q.a), sa = Math.sin(q.a); QE.setFromEuler(new THREE.Euler(flatDisc ? -Math.PI / 2 : 0, q.a, 0, 'YXZ')); MM.compose(v1.set(q.x + off[0] * ca + off[2] * sa, off[1], q.z - off[0] * sa + off[2] * ca), QE, v2.set(...sc)); im.setMatrixAt(n, MM); }); im.frustumCulled = false; arena.add(im); }
    // the skeleton of a sea serpent frozen into the ice: its spine breaks the surface in great arches over the path,
    // ribs hang from each arch, and its long skull lies at the end with its jaws open, ice growing over the bones
    { const a = N[2], b = N[3], ang = dirOf(2, 3), L = Math.hypot(b.x - a.x, b.z - a.z), sk = new THREE.Group(); sk.position.set(a.x, 0, a.z); sk.rotation.y = ang; arena.add(sk);
      const len = L + 10, spineY = t => Math.sin(t * Math.PI * 2.5) * 7.5 - 1.2, spineX = t => Math.sin(t * Math.PI * 1.3) * 2.2;
      const VB = [], SP = [], IC = [], RG = [];
      for (let i = 0; i <= 46; i++) { const t = i / 46, z = -5 + t * len, y = spineY(t), x = spineX(t); if (y < 1) continue; const sc = 1 - t * .45;
        VB.push([x, y, z, .9 * sc, .75 * sc, .55, Math.cos(t * Math.PI * 2.5) * .9, 0]); SP.push([x, y + .9 * sc, z, .22 * sc / .5, 1.4 * sc, .22 * sc / .5, -.5, 0]);
        if (i % 2 === 0 && y > 3) { const R = Math.min(2.4 * sc, y * .55); for (const sd of [-1, 1]) { const rib = new THREE.Mesh(new THREE.TorusGeometry(R, .13 * sc, 4, 10, Math.PI * .62), boneMat); rib.position.set(x, y - R, z); rib.rotation.z = sd > 0 ? -Math.PI * .12 : Math.PI * .5; sk.add(rib); } }
        if (i % 5 === 2) IC.push([x + rnd(-.6, .6), y + .9, z, .5, 1.3, .5, rnd(-.4, .4), rnd(-.4, .4)]);
        if (y > 1 && y < 1.9) RG.push([x, .04, z]); }
      const instL = (geo, mat, L) => { const im = new THREE.InstancedMesh(geo, mat, L.length); L.forEach((q, n) => { QE.setFromEuler(new THREE.Euler(q[6], 0, q[7])); MM.compose(v1.set(q[0], q[1], q[2]), QE, v2.set(q[3], q[4], q[5])); im.setMatrixAt(n, MM); }); sk.add(im); };
      instL(GEO.box, boneMat, VB); instL(new THREE.ConeGeometry(.5, 1, 4), boneMat, SP); instL(GEO.octa, iceMat, IC);
      for (const q of RG) { const ring = new THREE.Mesh(new THREE.RingGeometry(.6, 1.6, 12), snowMat); ring.rotation.x = -Math.PI / 2; ring.position.set(q[0], .04, q[2]); sk.add(ring); }
      // the skull: long and low, brow ridges, an open jaw lined with teeth, empty eyes with a faint light
      const sx = 5.5, sz = len - 3, hd = new THREE.Group(); hd.position.set(sx, .3, sz); hd.rotation.set(-.12, -.6, .1); sk.add(hd);
      const cran = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2, 5, 4, 1), boneMat); cran.rotation.set(Math.PI / 2, Math.PI / 4, 0); cran.scale.set(1.3, 1, .7); cran.position.set(0, 1.2, 0); hd.add(cran);
      const snout = new THREE.Mesh(new THREE.CylinderGeometry(.45, 1.2, 4.2, 4, 1), boneMat); snout.rotation.set(Math.PI / 2, Math.PI / 4, 0); snout.scale.set(1.2, 1, .6); snout.position.set(0, 1.05, 4.4); hd.add(snout);
      const jaw = new THREE.Group(); jaw.position.set(0, .45, 1.2); jaw.rotation.x = .45; hd.add(jaw);
      for (const sd of [-1, 1]) { const j2 = new THREE.Mesh(GEO.box, boneMat); j2.scale.set(.45, .5, 7.5); j2.position.set(sd * 1.1, 0, 3.2); j2.rotation.y = -sd * .12; jaw.add(j2);
        for (let t = 0; t < 7; t++) { const up = new THREE.Mesh(new THREE.ConeGeometry(.15, .8 - t * .06, 4), boneMat); up.position.set(sd * (1.05 - t * .07), .55, .8 + t * .9); jaw.add(up); const dn = new THREE.Mesh(new THREE.ConeGeometry(.14, .7 - t * .05, 4), boneMat); dn.rotation.x = Math.PI; dn.position.set(sd * (.95 - t * .1), .5, 2.4 + t * .62); hd.add(dn); }
        const brow = new THREE.Mesh(GEO.box, boneMat); brow.scale.set(1, .45, 1.9); brow.position.set(sd * 1.05, 2.1, 1.3); brow.rotation.set(.2, sd * .25, 0); hd.add(brow);
        const eye = new THREE.Mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: new THREE.Color(.25, .7, 1.4) })); eye.scale.setScalar(.28); eye.position.set(sd * 1.05, 1.65, 1.6); hd.add(eye);
        for (let h = 0; h < 2; h++) { const horn = new THREE.Mesh(new THREE.ConeGeometry(.3, 3 - h, 5), boneMat); horn.position.set(sd * (.8 + h * .4), 2.6, -1.4 - h * .8); horn.rotation.set(-1.1, 0, -sd * .35); hd.add(horn); } }
      const frost = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), snowMat); frost.scale.set(2.6, .5, 2.2); frost.position.set(sx - .4, .15, sz + .5); sk.add(frost);
      pillars.push({ x: a.x + Math.sin(ang) * sz + Math.cos(ang) * sx, z: a.z + Math.cos(ang) * sz - Math.sin(ang) * sx, r: 2.6 }); }
    // another ship, half swallowed by the ice beside the path
    { const wx = N[4].x + 18, wz = N[4].z + 6; wreck(wx, (G.terrain ? G.terrain(wx, wz) : 0) - 1.4, wz, .8, .22); }
  } else if (k === 1) {
    // a frozen underground lake in the third space
    const lake = new THREE.Mesh(new THREE.CircleGeometry(N[2].r - 1.2, 40), new THREE.MeshStandardMaterial({ color: 0x0a2a48, metalness: .9, roughness: .04, emissive: 0x041828, envMapIntensity: 2.5 })); lake.rotation.x = -Math.PI / 2; lake.position.set(N[2].x, .03, N[2].z); arena.add(lake);
    const rim = new THREE.Mesh(new THREE.RingGeometry(N[2].r - 1.3, N[2].r - 1, 48), poolDisc(new THREE.Color(.3, .8, 1.4), .6)); rim.rotation.x = -Math.PI / 2; rim.position.set(N[2].x, .04, N[2].z); arena.add(rim);
    // two giant hooded statues carved into the ice, watching the last stretch
    const n4 = N[4], ang = dirOf(4, 5);
    for (const sd of [-1, 1]) {
      const sx = n4.x + Math.cos(ang) * sd * (n4.r - 1.8), sz = n4.z - Math.sin(ang) * sd * (n4.r - 1.8);
      const g = new THREE.Group(); g.position.set(sx, 0, sz); g.rotation.y = ang + Math.PI / 2 * sd + Math.PI; arena.add(g); pillars.push({ x: sx, z: sz, r: 2.4 });
      // a robed knight of ice: layered robe, broad shoulders, a hood with a glowing face, both hands resting on a great sword
      const robe = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.7, 8, 8), iceMat); robe.position.y = 4; g.add(robe);
      const hem = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.95, .6, 8), iceMat); hem.position.y = .3; g.add(hem);
      const cape = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.9, 7.4, 8, 1, true, Math.PI * .6, Math.PI * .8), iceMat); cape.position.set(0, 4.6, -.2); g.add(cape);
      const chest = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.3, 2.4, 8), iceMat); chest.position.y = 9; g.add(chest);
      for (const s2 of [-1, 1]) { const pad = new THREE.Mesh(new THREE.SphereGeometry(.9, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), iceMat); pad.position.set(s2 * 1.55, 9.8, 0); pad.scale.set(1.1, .8, 1.2); g.add(pad);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(.42, .5, 3.4, 6), iceMat); arm.position.set(s2 * 1.05, 8.1, 1.05); arm.rotation.set(-.75, 0, s2 * .35); g.add(arm); }
      const hood = new THREE.Mesh(new THREE.ConeGeometry(1.25, 2.9, 8, 1, true), iceMat); hood.position.y = 11.5; g.add(hood);
      const face = new THREE.Mesh(new THREE.CircleGeometry(.62, 10), new THREE.MeshBasicMaterial({ color: 0x02060c })); face.position.set(0, 11, .78); face.rotation.x = -.2; g.add(face);
      for (const s2 of [-1, 1]) { const eye = new THREE.Mesh(GEO.octa, new THREE.MeshBasicMaterial({ color: LAMPC.clone().multiplyScalar(.8) })); eye.scale.set(.12, .07, .05); eye.position.set(s2 * .22, 11.05, .82); g.add(eye); }
      const blade = new THREE.Mesh(new THREE.BoxGeometry(.55, 8.2, .16), iceMat); blade.position.set(0, 4.3, 2.3); g.add(blade);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(.39, .8, 4), iceMat); tip.rotation.set(Math.PI, Math.PI / 4, 0); tip.scale.z = .3; tip.position.set(0, -.1, 2.3); g.add(tip);
      const cross = new THREE.Mesh(new THREE.BoxGeometry(2.4, .3, .35), stoneMat); cross.position.set(0, 8.5, 2.3); g.add(cross);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, 1, 6), stoneMat); grip.position.set(0, 9.1, 2.3); g.add(grip);
      const gem = new THREE.Mesh(GEO.octa, new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, .9, 1.6) })); gem.scale.set(.25, .35, .2); gem.position.set(0, 9.75, 2.3); g.add(gem);
      icicles(g, 7, -2.4, 2.4, 9.3, 1.3, 1);
    }
  } else {
    // a ruined gate of stone over the path
    const a = mid(2, 3), ang = dirOf(2, 3), g = new THREE.Group(); g.position.set(a.x, 0, a.z); g.rotation.y = ang; arena.add(g);
    for (const sd of [-1, 1]) { pillars.push({ x: a.x + Math.cos(ang) * sd * 4.6, z: a.z - Math.sin(ang) * sd * 4.6, r: 1.2 }); const p = new THREE.Mesh(new THREE.BoxGeometry(1.8, 11, 1.8), stoneMat); p.position.set(sd * 4.6, 5.5, 0); g.add(p); const c = new THREE.Mesh(new THREE.BoxGeometry(2, .5, 2), snowMat); c.position.set(sd * 4.6, 11.2, 0); g.add(c); }
    const lin = new THREE.Mesh(new THREE.BoxGeometry(12, 1.6, 2.2), stoneMat); lin.position.y = 11.8; lin.rotation.z = .04; g.add(lin);
    const sn = new THREE.Mesh(new THREE.BoxGeometry(12.2, .4, 2.4), snowMat); sn.position.y = 12.8; g.add(sn);
    const rune = new THREE.Mesh(GEO.octa, new THREE.MeshBasicMaterial({ color: AURG.clone() })); rune.scale.set(.5, .8, .1); rune.position.set(0, 11.8, 1.15); g.add(rune);
    // ice ribbons strung across the corridors
    const rib = []; for (let i = 1; i < N.length; i++) { const m = mid(i - 1, i, .5), an = dirOf(i - 1, i), nx = Math.cos(an), nz = -Math.sin(an); for (let j = 0; j < 7; j++) { const t = (j - 3) / 3; rib.push({ p: new THREE.Vector3(m.x + nx * t * 3.5, 6.5 - (1 - t * t) * 1.2, m.z + nz * t * 3.5), ph: rnd(6) }); } }
    if (ff2.rib) { const old = ff2.rib, all = [...old.pts, ...rib], im = new THREE.InstancedMesh(old.im.geometry, old.im.material, all.length); im.frustumCulled = false; arena.remove(old.im); arena.add(im); ff2.rib = { im, pts: all }; }
    // the head of a fallen giant statue, half sunk in the snow: a carved face with a crown of spikes, a crack across it
    { const hx = N[4].x - 17, hz = N[4].z - 6, hd = new THREE.Group(); hd.position.set(hx, (G.terrain ? G.terrain(hx, hz) : 0) + 1.2, hz); hd.rotation.set(.35, .9, -.55); arena.add(hd);
      const skull = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, 6.5, 8), stoneMat); hd.add(skull);
      const crownTop = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.15, .7, 8), stoneMat); crownTop.position.y = 2.6; hd.add(crownTop);
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, sp = new THREE.Mesh(new THREE.ConeGeometry(.55, i % 2 ? 1.8 : 2.8, 4), stoneMat); sp.position.set(Math.cos(a) * 2.9, 3.6 + (i % 2 ? -.4 : 0), Math.sin(a) * 2.9); hd.add(sp); }
      const brow = new THREE.Mesh(new THREE.BoxGeometry(5.4, .8, 1.2), stoneMat); brow.position.set(0, 1.1, 3); hd.add(brow);
      for (const sd of [-1, 1]) { const sock = new THREE.Mesh(new THREE.BoxGeometry(1.3, .8, .6), new THREE.MeshStandardMaterial({ color: 0x101420, roughness: 1 })); sock.position.set(sd * 1.3, .2, 3.05); hd.add(sock);
        const glow = new THREE.Mesh(GEO.octa, new THREE.MeshBasicMaterial({ color: AURG.clone().multiplyScalar(.5) })); glow.scale.set(.3, .2, .1); glow.position.set(sd * 1.3, .2, 3.4); hd.add(glow); }
      const nose = new THREE.Mesh(new THREE.ConeGeometry(.8, 2.4, 4), stoneMat); nose.position.set(0, -.6, 3.3); nose.rotation.x = .25; nose.scale.z = .7; hd.add(nose);
      const lips = new THREE.Mesh(new THREE.BoxGeometry(2.4, .4, .6), stoneMat); lips.position.set(0, -2.1, 3); hd.add(lips);
      const beard = new THREE.Mesh(new THREE.ConeGeometry(2.3, 3.4, 6), stoneMat); beard.position.set(0, -3.9, 2); beard.rotation.x = Math.PI + .3; hd.add(beard);
      const crack = new THREE.Mesh(new THREE.BoxGeometry(.12, 6.6, .2), new THREE.MeshBasicMaterial({ color: AURG.clone().multiplyScalar(.4) })); crack.position.set(.6, 0, 3.45); crack.rotation.z = .35; hd.add(crack);
      const drift = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), snowMat); drift.scale.set(4.5, 1.5, 4); drift.position.set(hx, hd.position.y - 1.6, hz); arena.add(drift);
      for (let i = 0; i < 3; i++) { const sn = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), snowMat); sn.scale.set(1.6, .5, 1.3); sn.position.set(rnd(-1.5, 1.5), 3, rnd(-1.5, 1.5)); hd.add(sn); } }
  }
}
function drawWalkWall(W) {
  const k0 = W.sink, k = k0 * k0 * (3 - 2 * k0), w = W.wall; if (!w || !w.pts.length) return;
  w.pts.forEach((q, i) => { QE.setFromEuler(new THREE.Euler(q.tilt, q.ang, q.tilt * .6)); MM.compose(v1.set(q.x, q.h / 2 - k * (q.h + 1.5) - .2, q.z), QE, v2.set(q.s, q.h, q.s * .8)); w.im.setMatrixAt(i, MM); if (w.cap) { MM.compose(v1.set(q.x, q.h - k * (q.h + 1.5) - .1, q.z), QE, v2.set(q.s * 1.05, .3, q.s * .85)); w.cap.setMatrixAt(i, MM); } });
  w.im.instanceMatrix.needsUpdate = true; w.im.visible = k < 1; if (w.cap) { w.cap.instanceMatrix.needsUpdate = true; w.cap.visible = k < 1; }
}
const GE = new THREE.Euler();
function drawGate(g) {
  // the gate sinks slowly and evenly into the ground, each slab a little behind the one before
  g.d.forEach((q, i) => { const k = clamp(g.melt * 1.25 - (i % 3) * .1, 0, 1), e = k * k * (3 - 2 * k); QE.setFromEuler(GE.set(q.tx || 0, g.ang + (i % 2 ? .3 : -.2), q.tz || 0)); MM.compose(v1.set(q.x, q.h / 2 - e * (q.h + .4) - .05 + (k > 0 && k < 1 ? Math.sin(G.t * 60 + i) * .03 : 0), q.z), QE, v2.set(q.s, q.h, q.s * .75)); g.g.setMatrixAt(i, MM); });
  g.g.instanceMatrix.needsUpdate = true; g.g.visible = g.melt < 1;
}
// stage s opens the first s + 3 spaces (and their pockets); the boss room opens the whole circle
function walkStage(s) {
  const W = G.walk; if (!W) return;
  if (s >= 4 && W.big) {
    // the boss: you are sealed inside the round arena
    W.open = false; W.nodes.forEach(nd => { nd.on = false; }); if (Math.hypot(P.pos.x, P.pos.z) > ARENA - 2) { P.pos.set(W.ent[0] * .85, P.pos.y, W.ent[1] * .85); P.yaw = Math.atan2(W.ent[0], W.ent[1]); P.vel.set(0, 0, 0); invertT = .12; } return;
  }
  if (s >= 4) { W.open = false; W.sinkGo = true; W.gates.forEach(g => { g.go = true; }); return; }
  const n = Math.min(s + 3, W.nodes.length);
  W.nodes.forEach((nd, i) => { const on = i < n; nd.on = on; nd.cap.on = on; if (nd.link) nd.link.on = on; });
  W.pockets.forEach(pk => { const on = W.nodes[pk.node].on; pk.on = on; pk.cap.on = on; pk.end.on = on; });
  W.gates.forEach(g => { if (g.node < n && !g.go) g.go = true; });
}
function walkTick(real) {
  const W = G.walk; if (!W) return;
  if (arena.userData.bound) arena.userData.bound.forEach(m => { m.visible = !(W.big && W.open); });
  if (ff2.spinners) ff2.spinners.forEach(g => { g.rotation.y += real * g.userData.spinY; });
  W.gates.forEach(g => { if (g.go && g.melt < 1) { if (!g.melt) { audio.groan(); audio.crack(); } g.melt = Math.min(1, g.melt + real * .3); drawGate(g); const q = g.d[Math.floor(rnd(g.d.length))]; if (Math.random() < real * 40) fx.spark(v1.set(q.x + rnd(-.6, .6), .2, q.z + rnd(-.6, .6)), 3, SNOWC, 2.5, .14, 3, .9); addTrauma(.02); } });
  if (W.sinkGo && W.sink < 1) { if (!W.sink) audio.groan(); W.sink = Math.min(1, W.sink + real * .3); drawWalkWall(W); addTrauma(.015); if (Math.random() < real * 20) { const q = W.wall.pts[Math.floor(rnd(W.wall.pts.length))]; fx.spark(v1.set(q.x, .5, q.z), 3, CHILLC, 3, .1, 4, .6); } if (W.sink >= 1) G.walk = null; }
  if (G.mode === 'play') for (const c of W.caches) if (!c.got && c.pk.on && Math.hypot(P.pos.x - c.pk.ex, P.pos.z - c.pk.ez) < 2.4) {
    c.got = true; c.gr.visible = false; audio.chime(); fx.spark(v1.set(c.pk.ex, 1.2, c.pk.ez), 30, new THREE.Color(2.6, 2.4, 1.2), 7, .1, -2, .8); fx.ring(v1, .4, 4, .4, WHITE); earn(6); banner('SHARD CACHE', 'OFF THE PATH');
  }
}
// simple path-finding: if a wall is in the way, head for the next open space toward the target
function nodeOf(x, z) {
  const W = G.walk; let bi = 0, bd = 1e9;
  W.nodes.forEach((n, i) => { if (!n.on) return; const d = Math.hypot(n.x - x, n.z - z) - n.r; if (d < bd) { bd = d; bi = i; } });
  for (const pk of W.pockets) if (pk.on && Math.hypot(x - pk.sx, z - pk.sz) > W.nodes[pk.node].r - .5 && (segInfo(x, z, pk.cap).d < pk.cap.r + .5 || Math.hypot(pk.ex - x, pk.ez - z) < pk.er + .5)) return { i: pk.node, pk };
  return { i: bi };
}
function clearLine(ax, az, bx, bz) { for (let k = 1; k < 8; k++) { const t = k / 8; if (!inWalk(ax + (bx - ax) * t, az + (bz - az) * t, .4)) return false; } return true; }
function navPoint(ax, az, bx, bz) {
  const W = G.walk; if (!W || !W.open || clearLine(ax, az, bx, bz)) return null;
  const a = nodeOf(ax, az), b = nodeOf(bx, bz), n = W.nodes;
  if (a.pk && !(b.pk === a.pk)) return { x: a.pk.sx, z: a.pk.sz };
  if (a.i === b.i) return b.pk ? { x: b.pk.ex, z: b.pk.ez } : { x: n[a.i].x, z: n[a.i].z };
  const nx = a.i + Math.sign(b.i - a.i), here = n[a.i];
  // first get to the middle of this space if the doorway is not in sight, then go through to the next one
  return clearLine(ax, az, n[nx].x, n[nx].z) ? { x: n[nx].x, z: n[nx].z } : { x: here.x, z: here.z };
}
function walkSpot() {
  const W = G.walk, caps = W.caps.filter(c => c.on && c.node !== undefined);
  for (let i = 0; i < 40; i++) {
    const ahead = Math.random() < .65, pool = ahead ? caps.slice(-2) : caps, c = pool[Math.floor(rnd(pool.length))], a = rnd(6.283), r = Math.sqrt(rnd(1)) * (c.r - 1.5), x = c.ax + Math.cos(a) * r, z = c.az + Math.sin(a) * r;
    if (Math.hypot(x - P.pos.x, z - P.pos.z) < 9) continue;
    if (pillars.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 1.6)) continue;
    return new THREE.Vector3(x, 0, z);
  }
  const c = caps[caps.length - 1]; return new THREE.Vector3(c.ax, 0, c.az);
}

/* ---------- menus ---------- */
function playSub() { const s = $('psub'); if (s) s.textContent = `${G.oneHp ? '1 HP' : 'Standard'} · ${DIFF[G.diff].label[0] + DIFF[G.diff].label.slice(1).toLowerCase()}`; }
function setDiff(d) { G.diff = d; store.set('diff', d); playSub(); document.querySelectorAll('[data-d]').forEach(b => b.classList.toggle('sel', b.dataset.d === d)); }
document.querySelectorAll('[data-d]').forEach(b => { b.onclick = () => { audio.init(); audio.ui(); setDiff(b.dataset.d); }; });
setDiff(store.get('diff', 'normal'));
function setMode(one) { G.oneHp = one; store.set('onehp', one); playSub(); document.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('sel', (b.dataset.m === 'one') === one)); menuBest(); }
document.querySelectorAll('[data-m]').forEach(b => { b.onclick = () => { audio.init(); audio.ui(); setMode(b.dataset.m === 'one'); }; });
setMode(!!store.get('onehp', false));
G.maxed = OWNER && store.get('maxed', true);
if (PL) {
  $('who').textContent = `${PL.name}${OWNER ? ' · OWNER' : ''}`;
  let lastPing = G.time, ver = document.querySelector('meta[name="as-ver"]').content;
  const ping = async () => {
    if (document.hidden) return;
    const playing = ['play', 'clear', 'upgrade', 'pause', 'trans'].includes(G.mode), dt = Math.max(0, G.time - lastPing); lastPing = G.time;
    const q = playing && !G.devRun && !G.runMaxed && !G.event && !G.duo ? `&ch=${G.endless ? 50 : chapter()}&score=${G.score}&dt=${Math.round(dt)}` : `&dt=${playing ? Math.round(dt) : 0}`;
    try {
      const j = await (await fetch('/api/me?ping=1' + q, { cache: 'no-store' })).json();
      if (j.kicked || (j.in === false && !j.banned)) { location.reload(); return; }
      handleAnns(j);
      if (j.ver && j.ver !== ver && !G.verWarned) { G.verWarned = true; notice('UPDATE AVAILABLE', 'A new version is out. Refresh the page when you get a chance.'); }
    } catch { /* offline is fine */ }
  };
  ping(); setInterval(ping, 45000);
  // announcements and updates are checked more often than the stats ping
  const poll = async () => { if (document.hidden) return; try { handleAnns(await (await fetch('/api/me', { cache: 'no-store' })).json()); } catch { /* offline is fine */ } };
  setInterval(poll, 10000); document.addEventListener('visibilitychange', poll);
}
$('logout').onclick = () => { location.href = '/api/logout'; };
if (!PL) $('logout').style.display = 'none';
if (OWNER) {
  G.fps = store.get('fps', false);
  $('devb').style.display = ''; $('pdev').style.display = '';
  const openDev = () => { renderDev(); showOnly('dev'); };
  $('devb').onclick = openDev; $('pdev').onclick = openDev;
  $('devback').onclick = () => showOnly(G.mode === 'pause' ? 'pause' : 'menu');
  $('dgo').onclick = () => jumpTo(+$('dch').value);
  $('dego').onclick = () => jumpTo(+$('dch').value, true);
  $('devreset').onclick = () => { for (const k of Object.keys(ev)) delete ev[k]; Object.assign(ev, { reach: 0, won: false, boss: [0, 0, 0, 0, 0], bossT: [0, 0, 0, 0, 0], stack: 0, done: {}, seen: false, fresh: [] }); store.set('ev', ev); audio.ui(); renderDev(); $('dgot').textContent = 'Event quests reset.'; };
  $('dch').onkeydown = e => { if (e.key === 'Enter') jumpTo(+$('dch').value); };
  $('dgod').onclick = () => { G.god = !G.god; audio.ui(); renderDev(); };
  $('dfps').onclick = () => { G.fps = !G.fps; store.set('fps', G.fps); audio.ui(); renderDev(); };
  const UPL = [...UPGRADES, ...FILLER];
  $('dup').innerHTML = UPL.map((u, i) => `<option value="${i}">${u.boss ? '★ BOSS · ' : ''}${u.tag} · ${u.name}</option>`).join('');
  $('dtype').innerHTML = Object.keys(TYPES).map(t => `<option>${t}</option>`).join('');
  document.querySelectorAll('[data-sp]').forEach(b => { b.onclick = () => { G.speed = +b.dataset.sp; audio.ui(); renderDev(); }; });
  $('dreset').onclick = () => {
    P.S = BASE(); if (G.oneHp) P.S.maxHp = 1; G.taken = {}; G.list = []; G.devRun = true;
    P.hp = Math.min(P.hp, P.S.maxHp); P.ammo = Math.min(P.ammo, P.S.ammo); P.reload = 0; P.dashN = Math.min(P.dashN, P.S.dashes); P.meter = Math.min(P.meter, P.S.maxMeter);
    audio.ui(); $('dgot').textContent = 'All upgrades removed.';
  };
  $('dgive').onclick = () => { const u = UPL[+$('dup').value]; u.f(P.S, P); G.taken[u.id] = (G.taken[u.id] || 0) + 1; G.list.push(u.id); if (u.id === 'dash2') P.dashN++; G.devRun = true; audio.pick(); $('dgot').textContent = `Gave ${u.name}.`; };
  $('dspawn').onclick = () => {
    const t = $('dtype').value, n = clamp(+$('dn').value || 1, 1, 20); G.devRun = true;
    const fwd = v1.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
    for (let i = 0; i < n; i++) { const p = new THREE.Vector3(P.pos.x + fwd.x * 9 + rnd(-4, 4), 0, P.pos.z + fwd.z * 9 + rnd(-4, 4)); const r = Math.hypot(p.x, p.z); if (r > ARENA - 2) p.multiplyScalar((ARENA - 2) / r); spawn(t, p); }
    resume();
  };
  $('dfire').onclick = () => { G.pendingMove = $('dmove').value; resume(); };
  $('dclear').onclick = () => { G.devRun = true; enemies.forEach(e => { if (!e.dead && e.boss === undefined) { e.hp = 0; kill(e); } }); if (G.boss && !G.boss.dead) { G.boss.spawn = 0; damage(G.boss, G.boss.hp + 1, { strike: true }); } G.pulse = G.pulses.length; resume(); };
}
if (OWNER) {
  const b = $('omax'); b.style.display = ''; const show = () => { b.textContent = `MAXED STATS: ${G.maxed ? 'ON' : 'OFF'}`; b.classList.toggle('sel', G.maxed); };
  show(); b.onclick = () => { G.maxed = !G.maxed; store.set('maxed', G.maxed); audio.init(); audio.ui(); show(); };
}
$('play').onclick = () => { G.lastSR = null; newGame(false); };
const again = () => (G.duoEnded && net.open ? duoToLobby() : G.lastSR ? startSpeedrun(G.lastSR) : isFF2() ? playEvent2() : G.event ? playEvent() : newGame()); $('again').onclick = again; $('again2').onclick = again;
$('srb').onclick = openSR;
$('duob').onclick = () => { audio.init(); audio.ui(); showOnly('duo'); renderDuo(); duoStatus(G.duoStat || ''); duoNetCheck(); };
$('dhost').onclick = () => { audio.ui(); duoHost(); }; $('djoin').onclick = () => { audio.ui(); duoJoin($('dcode').value); };
$('dcode').onkeydown = ev => { ev.stopPropagation(); if (ev.key === 'Enter') duoJoin($('dcode').value); };
$('dstart').onclick = () => { if (net.open && net.role === 'host') duoBegin(); };
$('dleave').onclick = () => { netClose(); duoStatus(''); renderDuo(); }; $('dback').onclick = () => { netClose(); showOnly('menu'); }; $('srback').onclick = () => { audio.ui(); showOnly('menu'); }; $('srplay').onclick = () => startSpeedrun(srCat);
document.querySelectorAll('[data-src]').forEach(b => { b.onclick = () => { audio.ui(); srCat = b.dataset.src; renderSR(); }; });
$('evb').onclick = openEvent; $('evplay').onclick = () => { G.lastSR = null; if (G.evPart === 2) { if (ff2Open()) playEvent2(); else audio.empty(); } else playEvent(); };
document.querySelectorAll('[data-evp]').forEach(b => { b.onclick = () => { audio.ui(); G.evPart = +b.dataset.evp; renderEvent2(); menuArena(G.evPart === 2 ? MAIN + 6 + Math.floor(G.t / 20) % 3 : MAIN); }; }); $('evback').onclick = () => { audio.ui(); showOnly('menu'); menuArena(0); };
$('evarm').onclick = () => { G.shopFrom = 'evs'; showOnly('shop'); shopTab('ev'); };
document.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { audio.ui(); shopTab(b.dataset.tab); }; });
$('howb').onclick = () => showOnly('how'); $('hback').onclick = () => showOnly('menu');
$('resume').onclick = resume; $('quit').onclick = toMenu; $('omenu').onclick = toMenu; $('wmenu').onclick = toMenu;
$('endless').onclick = () => { G.endless = 1; G.act = 0; G.event = false; $('hud').classList.add('on'); showOnly(null); audio.startMusic(); G.mode = 'play'; lock(); clearWorld(); buildArena(0); P.pos.set(0, 0, 18); startRoom(); };
$('achb').onclick = () => showOnly('achs'); $('achback').onclick = () => showOnly('menu');
$('shopb').onclick = () => { G.shopFrom = 'menu'; showOnly('shop'); shopTab(G.shopTab || 'std'); }; $('shopback').onclick = () => { if (G.shopFrom === 'evs') { renderEvent(); showOnly('evs'); } else showOnly('menu'); };
$('keysb').onclick = () => { renderBinds(); showOnly('keys'); }; $('setb').onclick = () => { renderBinds(); showOnly('keys'); };
$('keysback').onclick = () => { G.rebind = null; showOnly(G.mode === 'pause' ? 'pause' : 'menu'); };
$('keysreset').onclick = () => { const d = JSON.parse(JSON.stringify(DEFAULT_BINDS)); for (const n in d) binds[n] = d[n]; store.set('binds', binds); G.rebind = null; renderBinds(); };
const mus = $('mus'); mus.value = store.get('mus', .6); audio.setMusic(+mus.value);
mus.oninput = () => { audio.setMusic(+mus.value); store.set('mus', +mus.value); };
const sens = $('sens'), vol = $('vol'); sens.value = G.sens; vol.value = store.get('vol', .8); audio.setVolume(+vol.value);
sens.oninput = () => { G.sens = +sens.value; store.set('sens', G.sens); };
vol.oninput = () => { audio.setVolume(+vol.value); store.set('vol', +vol.value); };

buildArena(0); menuBest(); renderBinds(); applyColours(); applySkins(); showOnly('menu');
$('rsgo').onclick = resumeRun; $('rsno').onclick = () => { clearRun(); $('resumebox').classList.remove('on'); }; if (!TEST) showResume();
if (WEB_OK) { const wb = $('webset'); wb.style.display = ''; wb.textContent = `WEBSLINGER · ${WEB ? 'ON' : 'OFF'}`; wb.classList.toggle('sel', WEB); wb.onclick = () => { audio.ui(); store.set('webOn', !WEB); location.reload(); }; }
if (WEB) { $('webl').style.display = ''; $('webl').textContent = `${keyName(binds.swing[0] || '')} SWING · ${keyName(binds.web[0] || '')} WEB`; }
requestAnimationFrame(frame);

// Used by the automated play-through
if (TEST) window.__AS = { net, remote, saveRun, savedRun, resumeRun, showResume, THREE, renderer, scene, camera, post, render() { composer.render(.016); return $('c').toDataURL('image/jpeg', .9); }, api: { UPGRADES, skinShow, jumpTo, heavyLanding, achieve, ACH, attackName, lowerQ: () => view.lowerQuality(), shockwave, slamFx, earn, buy, chapter, laserHit, startMove, orbs, orb, HARD, nova, fx, crescents, spawn, addTrauma, buildArena, advance, spawnBoss, roomClear, damage, hurt, ev, evCheck, renderEvent, openEvent, shopTab, applySkins, inv, frostG, jumpTo2: c => jumpTo(c, true), jumpTo3: c => jumpTo(c, 2), playEvent, net, remote, duoHost, duoJoin, duoBegin, DUO_BOSSES, MOVES, duoSpawn, get duo() { return G.duo; }, startSpeedrun, openSR, navPoint, ff2Move, lightPylon, caveIn, openPortal, playEvent2, ev2, ff2, get FF2() { return FF2; }, ev2Check, renderEvent2, openCase, renderShop, MELEE, RANGED, CASES, curM, curR, magOf, burning }, G, P, enemies, get strikes() { return strikes; }, get snap() { return snap; }, get holding() { return holding; }, step, keys, setMouse(l, r) { keys.Mouse0 = l; keys.Mouse2 = r; }, pick, newGame };
