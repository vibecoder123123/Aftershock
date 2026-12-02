// All sound is synthesised, so the game needs no audio files.
let mv = .6, ctx, master, sfx, music, lp, noiseBuf, rev, started = false, timer, step = 0, nextT = 0, vol = 0.8;
const KEYS = [
  { root: 220, pad: [0, 7, 12, 16], bell: [0, 2, 4, 7, 9, 12, 14, 16] },
  { root: 196, pad: [0, 3, 7, 14], bell: [0, 3, 5, 7, 10, 12, 15, 17] },
  { root: 246.94, pad: [0, 5, 7, 16], bell: [0, 2, 5, 7, 9, 12, 14, 19] },
];
let key = 0, intensity = 0, hum = null;

export const audio = {
  init() {
    if (ctx) { ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    master = ctx.createGain(); master.gain.value = vol;
    master.connect(comp); comp.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.connect(master);
    // a soft room so every sound rings out a little
    const irn = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, irn, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < irn; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / irn) ** 3.2; }
    rev = ctx.createConvolver(); rev.buffer = ir; const wet = ctx.createGain(); wet.gain.value = .3; rev.connect(wet); wet.connect(master); sfx.connect(rev);
    lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 9000;
    music = ctx.createGain(); music.gain.value = mv;
    music.connect(lp); lp.connect(master); lp.connect(rev);
    const n = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  },
  startMusic() {
    if (!ctx || started) return;
    started = true; nextT = ctx.currentTime + .1;
    timer = setInterval(sched, 30);
  },
  stopMusic() { started = false; clearInterval(timer); },
  setVolume(v) { vol = v; if (master) master.gain.value = v; },
  setKey(k, i) { key = k % KEYS.length; intensity = i; },
  hold(on) {
    if (!ctx) return;
    const t = ctx.currentTime;
    lp.frequency.cancelScheduledValues(t);
    lp.frequency.setTargetAtTime(on ? 420 : 9000, t, on ? .05 : .2);
    music.gain.setTargetAtTime(on ? mv * .75 : mv, t, .08);
    if (on) { sweep(700, 70, .4, .22, 'sawtooth'); noise(.4, 2400, 300, .16); }
  },
  mute(on) { if (ctx) music.gain.setTargetAtTime(on ? 0 : mv, ctx.currentTime, .02); },
  setMusic(v) { mv = v; if (music) music.gain.setTargetAtTime(v, ctx.currentTime, .05); },
  slash(i, big) {
    whoosh(big ? .3 : .2, 1900 + (i % 2) * 400, 520, big ? .34 : .24);
    tone(4600 + (i % 2) * 500, big ? .16 : .1, .022, 'sine');
    if (big) { sweep(190, 58, .28, .3, 'sine'); tone(2350, .34, .035, 'sine', .03); }
  },
  cut() { sweep(170, 62, .13, .42, 'sine'); noise(.1, 6200, 2200, .13); tone(2637, .28, .05, 'sine'); tone(3951, .2, .035, 'sine', .012); },
  shot() {
    sweep(155, 40, .24, .95, 'sine'); sweep(320, 90, .07, .22, 'triangle');
    noise(.16, 2300, 170, .42); noise(.025, 7000, 3000, .22);
    tone(1046, .34, .03, 'sine', .02); tone(1568, .24, .02, 'sine', .02);
  },
  groan() { sweep(70, 38, 2.2, .5, 'sine'); sweep(110, 55, 1.6, .18, 'triangle'); noise(1.4, 300, 90, .2); },
  drip() { const f = 1800 + Math.random() * 1400; tone(f, .18, .06, 'sine'); tone(f * .98, .25, .025, 'sine', .22); tone(f * .97, .3, .012, 'sine', .5); },
  wind() { noise(2.6, 500 + Math.random() * 300, 1400, .09, 'bandpass'); noise(2, 1800, 700, .05, 'bandpass'); },
  step(pan, v) {
    if (!ctx) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(42, t + .18); env(g, t, .5 * v, .2); o.connect(g);
    if (p) { p.pan.value = pan; g.connect(p); p.connect(sfx); } else g.connect(sfx); o.start(t); o.stop(t + .22); noise(.08, 900, 200, .12 * v);
  },
  web() { whoosh(.22, 5200, 1800, .26); tone(2400, .06, .05, 'triangle'); },
  webShot() { whoosh(.16, 6000, 2500, .22); sweep(1800, 900, .08, .06, 'triangle'); },
  webHit() { noise(.12, 3000, 800, .2, 'bandpass'); sweep(600, 200, .12, .15, 'sine'); },
  nade() { sweep(220, 70, .18, .5, 'sine'); noise(.12, 1800, 300, .25); tone(140, .1, .2, 'triangle'); },
  zap() { sweep(3200, 500, .14, .14, 'sawtooth'); noise(.1, 9000, 3000, .16, 'highpass'); tone(1760 + Math.random() * 400, .08, .05, 'square'); },
  frost() { noise(.13, 5200 + Math.random() * 1500, 1800, .1, 'bandpass'); noise(.1, 9000, 4000, .05, 'highpass'); },
  windburst(k) { sweep(120, 40, .5, .9, 'sine'); noise(.6, 600, 3200, .5, 'bandpass'); whoosh(.7, 400, 4000, .5); tone(880 + k * 60, .5, .06, 'triangle', .05); },
  rifle() { sweep(420, 90, .07, .4, 'triangle'); noise(.07, 5200, 600, .32); noise(.02, 9000, 4000, .12); tone(1760, .08, .02, 'sine'); },
  flame() { noise(.14, 1400 + Math.random() * 500, 380, .16, 'bandpass'); noise(.12, 380, 120, .14); },
  heat() { noise(.6, 6000, 1200, .22, 'highpass'); sweep(500, 120, .5, .12, 'sawtooth'); },
  railCharge() { sweep(180, 1400, .85, .1, 'sawtooth'); tone(2200, .9, .02, 'sine', .1); },
  railFull() { tone(2637, .18, .08, 'triangle'); tone(3951, .25, .06, 'sine', .04); },
  rail(k) { sweep(2400, 160, .35, .32 + k * .3, 'sawtooth'); noise(.3, 9000, 900, .3 + k * .2); sweep(110, 35, .5, .5 * k + .2, 'sine'); tone(3520, .4, .05 * k, 'sine'); },
  mace(big) { sweep(140, 45, big ? .45 : .22, big ? 1 : .6, 'sine'); noise(big ? .4 : .18, 1600, 140, big ? .6 : .32); tone(392, .3, .05, 'triangle'); },
  reap() { whoosh(.5, 900, 3200, .32); tone(1318, .4, .04, 'sine', .1); },
  hit(p = 1) { sweep(300 * p, 130 * p, .08, .17, 'triangle'); noise(.05, 3000, 1200, .08); },
  block() { tone(1900, .12, .13, 'square'); tone(2600, .1, .09, 'triangle'); },
  deflect() { tone(2093, .3, .2, 'sine'); tone(3136, .22, .12, 'sine'); },
  strike(i) { const p = Math.min(1 + i * .055, 3.2); tone(520 * p, .1, .18, 'triangle'); noise(.06, 6000, 2400, .18); sweep(180 * p, 70, .08, .3, 'sine'); },
  crack() { noise(.3, 9000, 2400, .5); sweep(4000, 200, .14, .1, 'sawtooth'); },
  shatter(n) {
    sweep(120, 22, 1.1, 1.3, 'sine'); sweep(70, 28, 1.3, .9, 'triangle');
    noise(.9, 7800, 200, .85);
    for (let i = 0; i < 14 + Math.min(n, 18); i++) { const d = Math.random() * .55; tone(1600 + Math.random() * 5400, .16 + Math.random() * .5, .05, 'sine', d); }
  },
  kill() { noise(.25, 7600, 1500, .32); for (let i = 0; i < 5; i++) tone(1900 + Math.random() * 3800, .2, .06, 'sine', Math.random() * .1); },
  dash() { noise(.2, 800, 3600, .24, 'bandpass'); },
  jump() { sweep(190, 340, .1, .09, 'sine'); },
  land() { sweep(120, 50, .1, .2, 'sine'); },
  hurt() {
    sweep(240, 88, .4, .34, 'sine'); noise(.28, 620, 130, .2);
    tone(329.63, .8, .07, 'sine', .02); tone(493.88, .65, .05, 'sine', .05);
    if (ctx) { const t = ctx.currentTime; lp.frequency.cancelScheduledValues(t); lp.frequency.setValueAtTime(380, t); lp.frequency.setTargetAtTime(9000, t + .25, .35); }
  },
  empty() { tone(330, .04, .08, 'square'); },
  reload() { tone(620, .04, .1, 'square'); tone(930, .05, .1, 'square', .08); },
  orb() { sweep(620, 300, .13, .07, 'sine'); },
  warn() { tone(174, .35, .22, 'sawtooth'); tone(185, .35, .22, 'sawtooth'); },
  slam() { sweep(90, 26, .7, 1, 'sine'); noise(.55, 1700, 110, .7); },
  ready() { tone(740, .1, .15, 'triangle'); tone(1110, .2, .13, 'triangle', .07); },
  jam() { sweep(900, 90, .34, .32, 'square'); noise(.3, 2600, 300, .3); },
  laserCharge() { sweep(120, 1500, 1.2, .2, 'sawtooth'); },
  laser(on) {
    if (!ctx) return;
    if (on && !hum) { const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 72; o2.type = 'square'; o2.frequency.value = 145; f.type = 'lowpass'; f.frequency.value = 950; g.gain.value = .0001; g.gain.setTargetAtTime(.24, ctx.currentTime, .03); o.connect(f); o2.connect(f); f.connect(g); g.connect(sfx); o.start(); o2.start(); hum = { o, o2, g }; }
    if (!on && hum) { const h = hum; hum = null; h.g.gain.setTargetAtTime(.0001, ctx.currentTime, .04); h.o.stop(ctx.currentTime + .3); h.o2.stop(ctx.currentTime + .3); }
  },
  bell() { [196, 392, 587, 932].forEach((f, i) => tone(f, 2 - i * .3, .17 - i * .03, 'sine')); },
  ui() { tone(880, .06, .12, 'triangle'); },
  chime() { [2637, 3136, 3951, 4699, 5274, 6272].forEach((f, i) => tone(f * (1 + Math.random() * .006), 1.1 - i * .12, .045, 'sine', i * .05)); noise(.5, 9000, 4000, .1, 'highpass'); },
  freeze() { sweep(2600, 700, .3, .1, 'triangle'); noise(.35, 8000, 2500, .14, 'highpass'); tone(3520, .4, .04, 'sine', .05); },
  tick(hi) { tone(hi ? 1568 : 1046, .12, .12, 'triangle'); tone(hi ? 3136 : 2093, .08, .05, 'sine'); },
  frostSlash() { tone(2800 + Math.random() * 900, .2, .03, 'sine'); tone(4699, .14, .018, 'sine', .03); noise(.12, 9000, 5000, .05, 'highpass'); },
  icefall() { sweep(1800, 300, .25, .08, 'sine'); },
  pick() { tone(660, .1, .16, 'triangle'); tone(990, .16, .16, 'triangle', .08); tone(1320, .24, .14, 'triangle', .16); },
  clear() { [0, 7, 12, 19].forEach((s, i) => tone(220 * 2 ** (s / 12), .7, .13, 'triangle', i * .08)); },
};

function env(g, t, a, dur) { g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(.0004, t + dur); }
function tone(f, dur, a, type = 'sine', delay = 0) {
  if (!ctx) return; const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = f; env(g, t, a, dur);
  o.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur + .02);
}
function sweep(f0, f1, dur, a, type = 'sine') {
  if (!ctx) return; const t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, a, dur); o.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur + .02);
}
function whoosh(dur, f0, f1, a) {
  if (!ctx) return; const t = ctx.currentTime;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.Q.value = 1.1;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(.0004, t); g.gain.exponentialRampToValueAtTime(a, t + dur * .26); g.gain.exponentialRampToValueAtTime(.0004, t + dur);
  s.connect(f); f.connect(g); g.connect(sfx); s.start(t, Math.random() * 1.5); s.stop(t + dur + .02);
}
function noise(dur, f0, f1, a, type = 'lowpass') {
  if (!ctx) return; const t = ctx.currentTime;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = type === 'bandpass' ? 1.3 : .7;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, a, dur); s.connect(f); f.connect(g); g.connect(sfx);
  s.start(t, Math.random() * 1.5); s.stop(t + dur + .02);
}
// Calm ambient music: slow pads with the odd soft bell, no drums.
function pad(f, t, dur, a) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f; o2.detune.value = 5;
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(a, t + dur * .4); g.gain.linearRampToValueAtTime(.0001, t + dur);
  o.connect(g); o2.connect(g); g.connect(music); o.start(t); o2.start(t); o.stop(t + dur + .05); o2.stop(t + dur + .05);
}
function bell(f, t, a) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(a, t + .03); g.gain.exponentialRampToValueAtTime(.0004, t + 2.6);
  o.connect(g); g.connect(music); o.start(t); o.stop(t + 2.7);
}
let nextBell = 0, chord = 0;
function sched() {
  if (!ctx || !started) return;
  const k = KEYS[key], shift = [0, -2, 3, -4][chord % 4];
  if (nextT < ctx.currentTime + .2) {
    k.pad.forEach((n, i) => pad(k.root * .5 * 2 ** ((n + shift) / 12), nextT + i * .25, 10, .1 - i * .012));
    chord++; nextT += 8; nextBell = Math.max(nextBell, ctx.currentTime);
  }
  if (nextBell < ctx.currentTime + .2) {
    const n = k.bell[Math.floor(Math.random() * k.bell.length)];
    bell(k.root * 2 * 2 ** ((n + shift) / 12), nextBell, .04);
    nextBell += (intensity ? 1.1 : 1.8) + Math.random() * 2.4;
  }
}
