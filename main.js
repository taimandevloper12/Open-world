(async () => {
const $ = s => document.querySelector(s), CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/', Q = new URLSearchParams(location.search);
const ico = window.XIcon || (n => n || ''), escH = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));   // ikonlar: icons.js
const MOB = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || matchMedia('(pointer:coarse)').matches;
let THREE, GLTFLoader, SU = null;
try { const [T, G] = await Promise.all([import(CDN+'+esm'), import(CDN+'examples/jsm/loaders/GLTFLoader.js/+esm')]); THREE = T; GLTFLoader = G.GLTFLoader; }
catch (e) { $('#lt').textContent = 'three.js yuklanmadi (internet?): '+e.message; return; }
THREE.Cache.enabled = true;   // bir xil fayl ikki marta yuklanmaydi
let DRACO = null, MESHOPT = null;
/* siqilgan GLB (Draco / Meshopt) — dekoder bo'lmasa ular umuman ochilmaydi, shuning uchun parallel yuklanadi */
await Promise.all([
  import(CDN+'examples/jsm/utils/SkeletonUtils.js/+esm').then(m => { SU = m; }).catch(e => console.warn('SkeletonUtils yuklanmadi — botlar o\'chiq', e)),
  import(CDN+'examples/jsm/loaders/DRACOLoader.js/+esm').then(m => { DRACO = new m.DRACOLoader().setDecoderPath(CDN+'examples/jsm/libs/draco/gltf/'); }).catch(e => console.warn('DRACOLoader yuklanmadi', e)),
  import(CDN+'examples/jsm/libs/meshopt_decoder.module.js/+esm').then(m => { MESHOPT = m.MeshoptDecoder; }).catch(e => console.warn('Meshopt yuklanmadi', e))
]);
if (!window.XonaWorlds) { $('#lt').textContent = 'worlds.js topilmadi'; return; }
if (!window.XonaClimb || !window.XonaRig || !window.XonaUI) { $('#lt').textContent = 'climb.js / rig.js / ui.js topilmadi (index.html da ulang)'; return; }
const { Mover } = XonaClimb;

const R = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: Q.get('aa') ? Q.get('aa') !== '0' : !(MOB && (devicePixelRatio || 1) >= 2), powerPreference: 'high-performance', stencil: false });   // ?aa=0 — antialias o'chiq (juda zaif telefon uchun)
const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, .2, 380);
const WLD = XonaWorlds.create({ THREE, GLTFLoader, scene: S, renderer: R, camera: cam, sf: Q.get('sf') || 'car_driving_simulator_sf_-_san_francisco.glb' });

/* ---- sifat: HD saqlanadi. Sifat zinapoyasi (lvl 0 = eng yaxshi):
   1) avval ko'rinish masofasi qisqaradi (kamera ko'rmagan/uzoq narsa chizilmaydi — aniqlik o'zgarmaydi);
   2) hali ham sekin va muammo GPU da bo'lsa — render aniqligi tushadi, lekin HD pol (balandligi 720 piksel) dan pastga hech qachon emas;
   3) eng oxirida ko'rinish masofasi yana qisqaradi.
   Yaxshilansa teskari tartibda tiklanadi. Tiklangach darrov yana sekinlashsa, o'sha pog'ona 90 s ga bloklanadi (tebranmasin).
   ?pr=1.5 — maksimal piksel nisbati; piksel soni PX_BUDGET dan oshmaydi (4K / katta planshetda ortiqcha yuk bo'lmasin) ---- */
const ADAPT = Q.get('adapt') === '1', VIEW_FIXED = +Q.get('view') || .7;   // sukut bo'yicha sifat QAT'IY (L0): pog'onalar o'chiq. ?adapt=1 — avtomatik pog'onalar, ?view=1 — chizish radiusi koeffitsienti (1 = 300 m)
/* ---- uchburchak byudjeti: GPU yukini bevosita cheklaydi. ?tri=150000 — qat'iy chegara; sukutda FPS ga qarab o'zi moslanadi ---- */
const TRI_OFF = Q.get('tri') === '0', TRI_FIX = TRI_OFF || +Q.get('tri') > 0, TRI_BASE = TRI_OFF ? 0 : TRI_FIX ? +Q.get('tri') : (MOB ? 170e3 : 600e3);   // ?tri=0 — byudjet o'chiq (taqqoslash uchun)
let triB = TRI_BASE, triGood = 0, triHold = 0; WLD.setTriBudget(triB);
function triGov(f, t) {
  if (TRI_FIX || document.hidden || csOpen || $('#ld').style.display !== 'none' || t < Math.max(govHold, triHold)) { triGood = 0; return; }
  if (f < 40) { triGood = 0; triB = Math.max(45e3, triB * .82); triHold = t + 700; WLD.setTriBudget(triB); }     // sekin — byudjet kamayadi
  else if (f > 55) { if (++triGood >= 8 && triB < TRI_BASE * 2.2) { triGood = 0; triB = Math.min(TRI_BASE * 2.2, triB * 1.07); triHold = t + 700; WLD.setTriBudget(triB); } }   // ~4 s barqaror yaxshi — sekin oshadi
  else triGood = 0;
}
const QPR = +Q.get('pr') || 2, VIEW_MAX = 1.15, VIEW_MIN = .45, HD_H = 720, PX_BUDGET = MOB ? 2.0e6 : 4.5e6;
let viewK = VIEW_MAX, curPR = 0, lvl = 0, steps = [], vLow = 0, vHigh = 0, govHold = 0, qRef = 60, cpuMs = 0, cpuN = 0, lastUp = { t: -1e9, l: 0 }; const banned = {};
try { if (ADAPT) lvl = Math.max(0, Math.min(7, parseInt(localStorage.getItem('sf_lvl'), 10) || 0)); else localStorage.removeItem('sf_lvl'); } catch (e) {}   // oxirgi barqaror pog'ona: keyingi safar qotishsiz boshlanadi
const sameStep = (a, b) => a.v === b.v && Math.abs(a.p - b.p) < .01;
function buildSteps() {
  const dpr = devicePixelRatio || 1, W = Math.max(1, innerWidth), H = Math.max(1, innerHeight);
  const pMax = Math.max(.5, Math.min(dpr, QPR, Math.sqrt(PX_BUDGET / (W * H)))), pMin = Math.min(pMax, Math.max(.5, HD_H / H)), pMid = (pMax + pMin) / 2;
  if (!ADAPT) { steps = [{ v: VIEW_FIXED, p: pMax }]; return; }
  steps = [{ v: VIEW_MAX, p: pMax }, { v: 1, p: pMax }, { v: .85, p: pMax }, { v: .7, p: pMax }, { v: .7, p: pMid }, { v: .7, p: pMin }, { v: .55, p: pMin }, { v: VIEW_MIN, p: pMin }];
}
function applyLvl(force) {
  const s = steps[Math.min(lvl, steps.length - 1)]; viewK = s.v;
  if (force || Math.abs(s.p - curPR) > .01) { curPR = s.p; R.setPixelRatio(curPR); R.setSize(innerWidth, innerHeight, false); }
  cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); WLD.setView(viewK);
}
const saveLvl = () => { try { localStorage.setItem('sf_lvl', String(lvl)); } catch (e) {} };
function fit() { buildSteps(); applyLvl(true); }
addEventListener('resize', fit); fit();

/* ---- yuklash ---- */
const mkLoader = () => { const l = new GLTFLoader(); if (DRACO) l.setDRACOLoader(DRACO); if (MESHOPT) l.setMeshoptDecoder(MESHOPT); return l; };
const load = (u, onP) => new Promise((ok, no) => mkLoader().load(u, ok, onP, no));
/* Personajlar: faqat shu 2 ta fayl (Taiman, Alia). Animatsiyalar shu fayllarning ichidan olinadi. */
const CHAR_DEFS = [
  { id: 'taiman', name: 'Taiman', icon: 'user', url: 'Taiman.glb' },
  { id: 'girl2', name: 'Alia', icon: 'user-round', url: 'girl2.glb' }
];
const ST = {}; CHAR_DEFS.forEach(d => { ST[d.id] = { p: 0, mb: 0, s: 'load', msg: '' }; });
const mbs = b => (b / 1048576).toFixed(1) + ' MB', is404 = s => /404|not found/i.test(s);
const ltEl = $('#lt'); ltEl.style.whiteSpace = 'pre-line'; ltEl.style.textAlign = 'center'; ltEl.style.lineHeight = '1.5';
const prog = setInterval(() => {
  const s = WLD.st('sf'), L = ['Yuklanmoqda…', 'Shahar ' + Math.round((s ? s.prog : 0) * 100) + '%'];
  CHAR_DEFS.forEach(d => { const t = ST[d.id]; L.push(d.name + '  ' + (t.s === 'ok' ? ico('check', 'ok') : t.s === 'err' ? ico('x', 'bad') : t.p > 0 ? Math.round(t.p * 100) + '%' : mbs(t.mb))); });
  ltEl.innerHTML = L.join('\n');
}, 200);
/* Fayl nomi katta/kichik harfga qaramaydi (Taiman.glb / taiman.glb). Tarmoq xatosida 1 marta qayta uriniladi. */
const nameVariants = u => [...new Set([u, u.toLowerCase(), u[0].toUpperCase() + u.slice(1).toLowerCase()])];
async function loadChar(d) {
  const t = ST[d.id]; let err = '';
  for (const u of nameVariants(d.url)) for (let k = 0; k < 2; k++) {
    try { const g = await load(u, e => { t.mb = e.loaded; t.p = e.total ? e.loaded / e.total : 0; }); t.s = 'ok'; return g; }
    catch (e) { const s = String(e && (e.message || e.type) || e); if (!err || !is404(s)) err = s; if (is404(s)) break; }
  }
  t.s = 'err'; t.msg = err; return null;
}
const GLT = {}, SRC = {}; let carGl = null;
try { await Promise.all([...CHAR_DEFS.map(async d => { const g = await loadChar(d); if (g) { GLT[d.id] = g; SRC[d.id] = g.scene; } }), load(Q.get('car') || 'mashina.glb').catch(() => null).then(c => { carGl = c; }), WLD.load('sf')]); }
catch (e) { clearInterval(prog); ltEl.textContent = 'Yuklanmadi: '+(e && e.message || e); return; }
clearInterval(prog);
THREE.Cache.clear(); THREE.Cache.enabled = false;   // hamma fayl yuklandi: GLB larning xom nusxalari xotirada qolmasin (telefonda yuzlab MB tejaydi)
const CHARS = CHAR_DEFS.filter(d => SRC[d.id]);
const failInfo = CHAR_DEFS.filter(d => !SRC[d.id]).map(d => d.url + ' — ' + (ST[d.id].msg || 'xato'));
if (!CHARS.length) {
  ltEl.textContent = 'Personaj fayllari yuklanmadi:\n' + failInfo.join('\n') + (location.protocol === 'file:' ? "\n\nSahifa fayl sifatida (file://) ochilgan. start.bat / start.sh ni ishga tushirib, http://localhost:8000 orqali oching." : "\n\nFayllar index.html bilan bir papkada ekanini tekshiring.");
  const b = $('#go'); b.textContent = 'QAYTA URINISH'; b.hidden = false; b.onclick = () => location.reload(); return;
}
let loadWarn = failInfo.length ? '\n' + ico('warning', 'bad') + ' yuklanmadi: ' + failInfo.map(escH).join('; ') : '';

/* ---- umumiy yordamchilar ---- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerpA = (a, b, k) => { const d = ((b-a+Math.PI) % (Math.PI*2) + Math.PI*2) % (Math.PI*2) - Math.PI; return a+d*k; };
const lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
let TEXCAP = MOB ? 1024 : 2048; const TEXCAP0 = TEXCAP;   // personaj/mashina teksturalari shu kenglikdan oshmaydi (tezroq yuklanadi, xotira kam)
const shrink = t => { const im = t && t.image; if (!im || !im.width || im.width <= TEXCAP) return; const s = TEXCAP/im.width, c = document.createElement('canvas'); c.width = TEXCAP; c.height = Math.max(1, Math.round(im.height*s)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); t.image = c; t.needsUpdate = true; };
const toLambert = o => { if (!o.isMesh) return; o.frustumCulled = false; const f = t => { shrink(t.map); return new THREE.MeshLambertMaterial({ color: t.color, map: t.map, transparent: t.transparent, opacity: t.opacity, alphaTest: t.alphaTest, side: t.side }); }; o.material = Array.isArray(o.material) ? o.material.map(f) : f(o.material); };
let T = 0; const timers = [];
const later = (s, f) => timers.push({ t: T + s, f });
const runLater = () => { for (let i = timers.length - 1; i >= 0; i--) if (T >= timers[i].t) { const f = timers[i].f; timers.splice(i, 1); try { f(); } catch (e) { console.error(e); } } };
function mk(parent, geo, mat, x, y, z) { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); parent.add(o); return o; }

/* ---- qahramon ---- */
const hero = new THREE.Group(); S.add(hero);

/* Animatsiyalar: ildiz siljishi (X/Z) olib tashlanadi, lekin Hips BALANDLIGI (cho'kkalash, o'tirish, yotish) saqlanadi */
const clips = {};
let ANIM_ID = '';
CHARS.forEach(d => (GLT[d.id].animations || []).forEach(c => {
  if (clips[c.name]) return; if (!ANIM_ID) ANIM_ID = d.id;
  c.tracks = c.tracks.filter(t => !/\.position$/.test(t.name) || t.name === 'Hips.position');
  const h = c.tracks.find(t => t.name === 'Hips.position'); if (h) { const v = h.values; for (let i = 0; i < v.length; i += 3) { v[i] = v[0]; v[i+2] = v[2]; } }
  clips[c.name] = c;
}));
if (!ANIM_ID) { $('#lt').textContent = 'Animatsiyalar topilmadi: ' + CHARS.map(d => d.url).join(', ') + ' ichida animatsiyalar bo\'lishi kerak'; return; }
const ADV_HIPS = .9417;   // tirmashish (climb.js) jadvali mo'ljallangan tos balandligi — personaj masshtabi shunga nisbatan hisoblanadi
const has = n => !!clips[n];
const MORPH_USED = Object.values(clips).some(c => c.tracks.some(t => /morphTargetInfluences/.test(t.name)));   // hech bir klip yuz shakllarini ishlatmasa — morph ma'lumotlari GPU ga behuda yuk
const pick = (...ns) => ns.find(has) || Object.keys(clips)[0];
const LOCO = { idle: pick('Idle'), walk: pick('Walk', 'Idle'), run: pick('Run', 'Walk'), air: pick('Jump (in air)', 'Fall', 'Idle') };

function makeAnim(root, cl) {
  cl = cl || clips; const mix = new THREE.AnimationMixer(root), acts = {}; let cur = null, name = '';
  const get = n => acts[n] || (acts[n] = mix.clipAction(cl[n]));
  return {
    mix, name: () => name, phase: () => (cur && cur.getClip().duration) ? (cur.time / cur.getClip().duration) % 1 : 0,
    play(n, o = {}) {
      if (!cl[n]) return; const a = get(n); if (a === cur && o.keep) return;
      const fade = o.fade === undefined ? .2 : o.fade, once = o.loop === false;
      a.reset(); if (o.start) a.time = o.start; a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = once; a.timeScale = o.speed || 1; a.enabled = true;
      if (cur && cur !== a) { a.fadeIn(fade).play(); cur.fadeOut(fade); } else a.play();
      cur = a; name = n;
    },
    update: dt => mix.update(dt)
  };
}
let anim = null, rig = null, props = {};
/* Yurish / yugurish animatsiya tezligi (1 = klip asl tezligi). Yugurish tezroq qadam tashlaydi. */
const ANIM_SPEED = { walk: 1.05, run: 1.35 };
const locoSpeed = n => n === LOCO.run ? ANIM_SPEED.run : n === LOCO.walk ? ANIM_SPEED.walk : 1;
const loco = n => { if (anim.name() !== n) anim.play(n, { fade: .2, speed: locoSpeed(n) }); };

/* ---- qadam ovozi (steps.mp3: 9 ta qisqa qadam zarbasi, har biri .26 s) ---- */
const FOOT = { vol: { walk: .5, run: .85 }, rate: { walk: 1, run: 1.2 }, offset: 0, N: 9, SLOT: .26, ctx: null, buf: null, gain: null, lastK: -1, lastS: -1, lastName: '' };
/* ---- zarba ovozi (punch_hits.mp3: 3 ta zarba, har biri .65 s; zarba cho'qqisi slotning .15 s ida) ---- */
const PUNCH = { N: 3, SLOT: .65, LEAD: .15, buf: null };
function punchPlay(i, vol = 1, rate = 1) {
  if (!PUNCH.buf || !FOOT.ctx || FOOT.ctx.state !== 'running') return;
  const src = FOOT.ctx.createBufferSource(), g = FOOT.ctx.createGain();
  src.buffer = PUNCH.buf; src.playbackRate.value = rate * (.97 + Math.random() * .06); g.gain.value = vol;
  src.connect(g); g.connect(FOOT.gain); src.start(0, i * PUNCH.SLOT, PUNCH.SLOT);
}
/* ---- ayol bot ovozi: "Hozir boraman!" (hozir_boraman.mp3) ---- */
const VOICE = { buf: {}, last: {}, free: 0 };
const heroDef = () => ({ gender: curChar === 'girl' || curChar === 'girl2' ? 'f' : 'm' });   // qiz personajlar — ayol ovozi
/* kind: 'go' (Hozir boraman), 'hi' (Salom men keldim), 'call' (Yonimga kel — qahramon). Ovozlar navbat bilan chalinadi, ustma-ust tushmaydi */
function voicePlay(def, kind = 'go', vol = 1) {
  const k = kind + (def && def.gender === 'f' ? '_f' : '_m'), buf = VOICE.buf[k];
  if (!buf || !FOOT.ctx || FOOT.ctx.state !== 'running' || T - (VOICE.last[kind] || -9) < 1) return; VOICE.last[kind] = T;
  const c = FOOT.ctx, at = Math.max(c.currentTime, VOICE.free); VOICE.free = at + buf.duration + .15;
  const src = c.createBufferSource(), g = c.createGain(); src.buffer = buf; g.gain.value = vol; src.connect(g); g.connect(FOOT.gain); src.start(at);
  return buf.duration;
}
function footInit() {
  if (FOOT.ctx) { if (FOOT.ctx.state === 'suspended') FOOT.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  FOOT.ctx = new AC(); FOOT.gain = FOOT.ctx.createGain(); FOOT.gain.connect(FOOT.ctx.destination);
  fetch('punch_hits.mp3').then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => FOOT.ctx.decodeAudioData(b, ok, no))).then(buf => { PUNCH.buf = buf; }).catch(e => console.warn('punch_hits.mp3 yuklanmadi', e));
  [['go_f', 'hozir_boraman_ayol.mp3'], ['go_m', 'hozir_boraman_erkak.mp3'], ['hi_f', 'Salom_men_keldim_ayol.mp3'], ['hi_m', 'Salom_men_keldim_erkak.mp3'], ['call_f', 'yonimga_kel_ayol.mp3'], ['call_m', 'yonimga_kel_erkak.mp3']].forEach(([k, u]) => fetch(u).then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => FOOT.ctx.decodeAudioData(b, ok, no))).then(buf => { VOICE.buf[k] = buf; }).catch(e => console.warn(u + ' yuklanmadi', e)));
  fetch('steps.mp3').then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => FOOT.ctx.decodeAudioData(b, ok, no))).then(buf => { FOOT.buf = buf; }).catch(e => console.warn('steps.mp3 yuklanmadi', e));
}
['pointerdown', 'touchstart', 'keydown'].forEach(ev => addEventListener(ev, footInit, { passive: true }));
function footPlay(run) {
  if (!FOOT.buf || !FOOT.ctx || FOOT.ctx.state !== 'running') return;
  let i; do { i = Math.floor(Math.random() * FOOT.N); } while (i === FOOT.lastS && FOOT.N > 1); FOOT.lastS = i;
  const src = FOOT.ctx.createBufferSource(), g = FOOT.ctx.createGain(), k = run ? 'run' : 'walk';
  src.buffer = FOOT.buf; src.playbackRate.value = FOOT.rate[k] * (.94 + Math.random() * .12);
  g.gain.value = FOOT.vol[k] * (.85 + Math.random() * .3); src.connect(g); g.connect(FOOT.gain);
  src.start(0, i * FOOT.SLOT, FOOT.SLOT);
}
/* =====================================================================
   MASHINA OVOZI (WebAudio, fayl kerak emas): 4 silindrli dvigatel — aylanish (RPM) tezlik va gazga bog'liq,
   5 pog'onali uzatma (almashganda gaz uziladi), starter, salt ishlash tebranishi, rev-limiter,
   shamol/yo'l shovqini, shina chiyillashi, to'qnashuv va eshik ovozi.
   ===================================================================== */
const carSnd = (() => {
  const GV = [0, 7.5, 12.5, 18, 25, 34], IDLE = 850, REDLINE = 6400, WRPM = 6200, L = 2.7;   // GV[g] = shu pog'onada 6200 aylanishdagi tezlik (m/s)
  let N = null, nbuf = null, wave = null, rpm = 0, gear = 1, cut = 0, startT = 0, stopT = 0, lastHit = -9, clk = 0;
  const ctx = () => (FOOT.ctx && FOOT.ctx.state === 'running' && FOOT.gain) ? FOOT.ctx : null;
  const sp = (p, v, c, k) => p.setTargetAtTime(v, c.currentTime, k || .05);
  function noiseBuf(c) { if (nbuf) return nbuf; const n = c.sampleRate * 2; nbuf = c.createBuffer(1, n, c.sampleRate); const d = nbuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return nbuf; }
  function engineWave(c) {
    if (wave) return wave; const re = new Float32Array(48), im = new Float32Array(48);
    for (let k = 1; k < 48; k++) im[k] = (1 / Math.pow(k, .82)) * (1 + 1.3 * Math.exp(-((k - 4) * (k - 4)) / 9)) * (k % 2 ? 1 : 1.18);   // juft garmonikalar kuchliroq — dvigatel \"tembri\"
    return (wave = c.createPeriodicWave(re, im));
  }
  function build(c) {
    const out = c.createGain(); out.gain.value = 0; out.connect(FOOT.gain);
    const o1 = c.createOscillator(), o2 = c.createOscillator(), o3 = c.createOscillator(), lfo = c.createOscillator();
    o1.setPeriodicWave(engineWave(c)); o2.setPeriodicWave(engineWave(c)); o3.type = 'sawtooth'; lfo.frequency.value = 6.3;
    const g1 = c.createGain(), g2 = c.createGain(), g3 = c.createGain(), lg = c.createGain(), mix = c.createGain(), bp3 = c.createBiquadFilter();
    g1.gain.value = .55; g2.gain.value = .4; g3.gain.value = 0; lg.gain.value = 0; bp3.type = 'bandpass'; bp3.frequency.value = 900; bp3.Q.value = 1.4;
    lfo.connect(lg); lg.connect(o1.detune); lg.connect(o2.detune);
    o1.connect(g1); g1.connect(mix); o2.connect(g2); g2.connect(mix); o3.connect(bp3); bp3.connect(g3); g3.connect(mix);
    const ws = c.createWaveShaper(), cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) cv[i] = Math.tanh((i / 512 - 1) * 2.2) / Math.tanh(2.2); ws.curve = cv; ws.oversample = '2x';
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .9; lp.frequency.value = 600;
    const eng = c.createGain(); eng.gain.value = 0; mix.connect(ws); ws.connect(lp); lp.connect(eng); eng.connect(out);
    const nz = (type, f, q) => { const s = c.createBufferSource(); s.buffer = noiseBuf(c); s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(out); s.start(0, Math.random() * 1.5); return { s, fl, g }; };
    const ink = nz('bandpass', 700, .7), wind = nz('lowpass', 500, .5), skid = nz('bandpass', 1700, 5);
    o1.start(); o2.start(); o3.start(); lfo.start(); sp(out.gain, 1, c, .08);
    N = { c, out, o1, o2, o3, lfo, g3, lg, lp, eng, bp3, ink, wind, skid, fade: false };
    rpm = 0; gear = 1; cut = 0; startT = .7; stopT = 0;
  }
  function teardown() {
    if (!N) return; const n = N; N = null;
    try { n.o1.stop(); n.o2.stop(); n.o3.stop(); n.lfo.stop(); n.ink.s.stop(); n.wind.s.stop(); n.skid.s.stop(); } catch (e) {}
    setTimeout(() => { try { n.out.disconnect(); } catch (e) {} }, 100);
  }
  function burst(c, f, vol, dec, type) {   // qisqa shovqin zarbasi (to'qnashuv / eshik)
    const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = noiseBuf(c); fl.type = type || 'lowpass'; fl.frequency.value = f;
    g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + dec); s.connect(fl); fl.connect(g); g.connect(FOOT.gain); s.start(0, Math.random() * 1.5, dec + .05);
  }
  return {
    door() { const c = ctx(); if (!c) return; burst(c, 700, .32, .16); setTimeout(() => { const c2 = ctx(); if (c2) burst(c2, 2400, .12, .05, 'bandpass'); }, 90); },
    hit(speed) {
      const c = ctx(); if (!c || c.currentTime - lastHit < .25) return; lastHit = c.currentTime; const k = Math.min(1, speed / 14);
      burst(c, 220, .35 + .55 * k, .35); burst(c, 1800, .12 + .25 * k, .09, 'bandpass');
    },
    update(dt, on, thr, v, steer) {
      const c = ctx(); if (on && !N && c) build(c); if (!N) return;
      if (!on && !N.fade) { N.fade = true; stopT = .6; sp(N.eng.gain, 0, N.c, .12); sp(N.ink.g.gain, 0, N.c, .1); sp(N.wind.g.gain, 0, N.c, .15); sp(N.skid.g.gain, 0, N.c, .05); sp(N.g3.gain, 0, N.c, .05); }
      const n = N, av = Math.abs(v), rev = v < -.5;
      if (n.fade) { stopT -= dt; rpm = Math.max(0, rpm - dt * 2600); n.o1.frequency.value = n.o2.frequency.value = Math.max(8, rpm / 30); if (stopT <= 0) teardown(); return; }
      /* uzatma */
      if (av < 1) gear = 1;
      const gv = rev ? GV[1] * .9 : GV[gear], wheel = av / gv * WRPM;
      if (!rev && cut <= 0) {
        if (wheel > 5600 && gear < 5) { gear++; cut = .22; } else if (wheel < 2200 && gear > 1) { gear--; cut = .16; }
      }
      cut = Math.max(0, cut - dt); clk += dt;
      let tgt;
      if (startT > 0) { startT -= dt; tgt = 240; if (startT <= 0) rpm = 1350; }                       // starter, keyin salt ishlashga o'tadi
      else if (av < 2.2 && thr > .05) tgt = Math.max(IDLE + 4300 * thr, wheel);                        // joyida gaz berish (debriyaj sirpanadi)
      else tgt = Math.max(IDLE, wheel);
      if (thr > .05 && wheel > 800) tgt += 250 * thr;
      if (tgt > REDLINE) tgt = REDLINE - (((clk * 14) | 0) & 1 ? 450 : 0);                              // rev-limiter
      rpm += (tgt - rpm) * Math.min(1, dt * (tgt > rpm ? (thr > .05 ? 7 : 4) : 5));
      const rn = clamp((rpm - 700) / 5700, 0, 1), f = Math.max(7, rpm / 60 * 2), c2 = n.c, st = startT > 0;
      n.o1.frequency.setTargetAtTime(f, c2.currentTime, .025); n.o2.frequency.setTargetAtTime(f * 1.004, c2.currentTime, .025); n.o3.frequency.setTargetAtTime(st ? 110 : f * 2, c2.currentTime, .025);
      sp(n.lg.gain, 14 * (1 - rn) * (1 - Math.min(1, thr > 0 ? thr * 2 : 0)), c2, .1);                 // salt ishlash \"lope\" (notekis tebranish)
      sp(n.lp.frequency, 450 + rpm * .78 + Math.max(0, thr) * 900, c2, .05);
      let vol = (.15 + .3 * rn + .2 * Math.max(0, thr) * (.4 + rn)) * (cut > 0 ? .3 : 1);
      if (st) vol = .35 * (.55 + .45 * Math.sign(Math.sin(clk * 56)));                                  // starter \"chug-chug\"
      sp(n.eng.gain, vol, c2, .03);
      sp(n.g3.gain, st ? .22 : .1 * Math.max(0, thr) * (.3 + rn), c2, .06);
      sp(n.ink.g.gain, .02 + .1 * Math.max(0, thr) * rn + .03 * rn, c2, .08); sp(n.ink.fl.frequency, 500 + rpm * .35, c2, .1);
      sp(n.wind.g.gain, .24 * Math.pow(av / 27, 1.6) + .02 * (av > 1 ? 1 : 0), c2, .1); sp(n.wind.fl.frequency, 350 + av * 45, c2, .1);
      const lat = av * av * Math.abs(Math.tan(steer)) / L, slip = Math.max(clamp((lat - 7) / 10, 0, 1), (thr < -.5 && v > 8) ? clamp((v - 8) / 15, 0, 1) * .7 : 0);
      sp(n.skid.g.gain, slip * .17, c2, .06); sp(n.skid.fl.frequency, 1500 + av * 18 + Math.random() * 120, c2, .05);
    }
  };
})();

/* Har bir oyoq yerga tegishida (klip fazasining har yarmida) bitta qadam chaladi */
function footTick() {
  const n = anim.name(), run = n === LOCO.run, walk = n === LOCO.walk;
  if (n !== FOOT.lastName) { FOOT.lastName = n; FOOT.lastK = -1; }
  if (!(run || walk) || act || carOn || sit || mv.climbing || !mv.grounded || mv.speed < .4) { FOOT.lastK = -1; return; }
  const k = Math.floor(((anim.phase() + 1 - FOOT.offset) % 1) * 2);
  if (FOOT.lastK !== -1 && k !== FOOT.lastK) footPlay(run);
  FOOT.lastK = k;
}

/* ---- rekvizitlar: telefon (chap qo'lda), qilich, to'pponcha (WeaponR) ---- */
/* ---- SPORT JIHOZLARI (gantel, shtanga, girya): animatsiyada qo'l suyaklariga qarab har kadr joylanadi ---- */
function makeGymProps(rig, scene) {
  const P = {}, B = rig.bones; if (!B.LeftHand || !B.RightHand || !B.LeftForeArm || !B.RightForeArm) return P;
  const X = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1);
  const chrome = lam(0xdfe4e9), iron = lam(0x22262c), red = lam(0xb3262b), bellM = lam(0x2b3037);
  const cyl = (g, rt, rb, h, seg, mat, x) => { const geo = new THREE.CylinderGeometry(rt, rb, h, seg); geo.rotateZ(Math.PI / 2); return mk(g, geo, mat, x, 0, 0); };   // o'qi X bo'ylab
  const lg = new THREE.Vector3(), rg = new THREE.Vector3(), ld = new THREE.Vector3(), rd = new THREE.Vector3(), lat = new THREE.Vector3(), tp = new THREE.Vector3(), dd = new THREE.Vector3();
  const bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), inv = new THREE.Matrix4();
  const grip = (h, f, g, d) => { g.setFromMatrixPosition(h.matrixWorld); d.setFromMatrixPosition(f.matrixWorld); d.subVectors(g, d); if (d.lengthSq() < 1e-8) d.set(0, -1, 0); d.normalize(); g.addScaledVector(d, .05); };
  const info = () => {
    hero.updateMatrixWorld(true); inv.copy(scene.matrixWorld).invert();
    grip(B.LeftHand, B.LeftForeArm, lg, ld); grip(B.RightHand, B.RightForeArm, rg, rd);
    lat.subVectors(rg, lg); if (lat.lengthSq() < .0025) lat.set(1, 0, 0).transformDirection(scene.matrixWorld); lat.normalize();
  };
  const place = (o, pos, quat) => { m4.compose(pos, quat, ONE); o.matrix.multiplyMatrices(inv, m4); o.matrixAutoUpdate = false; o.matrixWorldNeedsUpdate = true; };
  const done = (g, k, upd) => { g.visible = false; g.userData.upd = upd; scene.add(g); P[k] = g; };
  /* gantel: har qo'lda bittadan */
  const dumb = () => { const g = new THREE.Group(); cyl(g, .016, .016, .16, 10, chrome, 0); for (const s of [-1, 1]) { cyl(g, .06, .06, .055, 6, iron, s * .1); cyl(g, .028, .028, .03, 10, chrome, s * .065); } return g; };
  const dg = new THREE.Group(), dl = dumb(), dr = dumb(); dg.add(dl, dr);
  done(dg, 'dumbbell', () => { info(); q.setFromUnitVectors(X, lat); place(dl, lg, q); place(dr, rg, q); });
  /* shtanga: ikki qo'l o'rtasida, o'qi qo'llarni tutashtiruvchi chiziq bo'ylab */
  const bar = new THREE.Group(); cyl(bar, .014, .014, 2.2, 10, chrome, 0);
  for (const s of [-1, 1]) { cyl(bar, .024, .024, .45, 10, chrome, s * .88); cyl(bar, .225, .225, .04, 22, iron, s * .72); cyl(bar, .17, .17, .032, 22, red, s * .765); cyl(bar, .032, .032, .035, 10, chrome, s * .81); }
  done(bar, 'barbell', () => { info(); tp.addVectors(lg, rg).multiplyScalar(.5); q.setFromUnitVectors(X, lat); place(bar, tp, q); });
  /* girya: dastasi qo'llarda, tanasi qo'l yo'nalishi bo'ylab osilib turadi */
  const kb = new THREE.Group(), body = mk(kb, new THREE.SphereGeometry(.105, 18, 14), bellM, 0, 0, 0); body.scale.y = .95;
  mk(kb, new THREE.TorusGeometry(.065, .014, 8, 20), bellM, 0, .165, 0);
  done(kb, 'kettle', () => {
    info(); tp.addVectors(lg, rg).multiplyScalar(.5); dd.addVectors(ld, rd).normalize(); by.copy(dd).negate();
    bx.copy(lat).addScaledVector(by, -lat.dot(by)); if (bx.lengthSq() < 1e-6) bx.set(1, 0, 0); bx.normalize(); bz.crossVectors(bx, by);
    q.setFromRotationMatrix(m4.makeBasis(bx, by, bz)); tp.addScaledVector(dd, .165); place(kb, tp, q);
  });
  return P;
}
function makeProps(rig, scene) {
const props = {};
if (rig.bones.LeftHand) {
  const g = new THREE.Group(), body = lam(0x15181d), scr = new THREE.MeshBasicMaterial({ color: 0x66b8ff });
  mk(g, new THREE.BoxGeometry(.014, .15, .075), body, 0, 0, 0);
  for (const sx of [-1, 1]) { const s = mk(g, new THREE.PlaneGeometry(.066, .136), scr, sx * .0075, 0, 0); s.rotation.y = sx * Math.PI / 2; }
  g.position.set(.03, .065, .005); g.visible = false; rig.bones.LeftHand.add(g); props.phone = g;
}
if (rig.bones.WeaponR) {
  const sw = new THREE.Group(), steel = lam(0xcfd6dd), dark = lam(0x4a3426);
  mk(sw, new THREE.BoxGeometry(.045, .95, .012), steel, 0, .52, 0); mk(sw, new THREE.BoxGeometry(.2, .03, .05), dark, 0, .06, 0); mk(sw, new THREE.CylinderGeometry(.018, .018, .16, 8), dark, 0, -.03, 0);
  sw.visible = false; rig.bones.WeaponR.add(sw); props.sword = sw;
  const pg = new THREE.Group(), pw = new THREE.Group(), metal = lam(0x2a2e33);
  mk(pw, new THREE.BoxGeometry(.035, .045, .22), metal, 0, 0, .12); mk(pw, new THREE.BoxGeometry(.032, .11, .045), metal, 0, -.065, .03);
  pw.rotation.x = -Math.PI / 4; pg.add(pw); pg.visible = false; rig.bones.WeaponR.add(pg); props.pistol = pg;
}
if (scene) Object.assign(props, makeGymProps(rig, scene));
return props;
}
const showProp = n => { const k = /dumbbell/i.test(n) ? 'dumbbell' : /kettlebell/i.test(n) ? 'kettle' : /barbell|deadlift/i.test(n) ? 'barbell' : /sword/i.test(n) ? 'sword' : /pistol/i.test(n) ? 'pistol' : /^(Texting|Phone call)/.test(n) ? 'phone' : ''; for (const p in props) props[p].visible = (p === k); };

/* =====================================================================
   PERSONAJLAR: Taiman.glb, girl2.glb (Alia) — har biri alohida fayl.
   Animatsiyalar shu fayllarning ichidan olinadi (suyak nomlari bir xil bo'lishi kerak: Hips, Spine, LeftArm ...).
   Fayli yo'q personaj karuselda ko'rinmaydi.
   ===================================================================== */
const ents = {}, pickers = [];
let curChar = '', selBusy = false, ent = null, baseHipsY = 0;
{ const ah = SRC[ANIM_ID].getObjectByName('Hips'); if (ah) baseHipsY = ah.position.y; }   // klip birligi — animatsiya olingan fayl suyagi bo'yicha
const saveChar = id => { try { localStorage.setItem('sf_char', id); } catch (e) {} };
const savedChar = () => { try { return localStorage.getItem('sf_char') || ''; } catch (e) { return ''; } };
function hipsScaleClips(k) {      // suyak o'lchami boshqa bo'lsa, Hips balandligi shunga moslanadi
  if (!k || Math.abs(k - 1) < .03) return clips;
  const o = {}; for (const n in clips) { const c = clips[n].clone(), t = c.tracks.find(t => t.name === 'Hips.position'); if (t) for (let i = 0; i < t.values.length; i++) t.values[i] *= k; o[n] = c; }
  return o;
}
function entStats(scene) {      // model og'irligini o'lchaydi (uchburchak, tekstura, suyak, morph)
  let tris = 0, verts = 0, meshes = 0, bones = 0, morph = 0, texMax = 0; const seen = new Set();
  scene.traverse(o => {
    if (o.isBone) bones++; if (!o.isMesh || !o.geometry) return; meshes++; const g = o.geometry, pc = g.attributes.position ? g.attributes.position.count : 0;
    verts += pc; tris += (g.index ? g.index.count : pc) / 3; if (g.morphAttributes && g.morphAttributes.position) morph += g.morphAttributes.position.length * pc;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(mt => { const t = mt && mt.map; if (t && !seen.has(t)) { seen.add(t); texMax = Math.max(texMax, t.image && t.image.width || 0); } });
  });
  return { tris: Math.round(tris), verts, meshes, bones, morph, tex: seen.size, texMax };
}
/* Modelning HAQIQIY (suyaklar bilan) o'lchami. Box3.setFromObject() skinli mesh uchun faqat geometriya qutisini oladi — armatura masshtabi (masalan 0.01) yoki
   boshqa birlikda eksport qilingan modelda (Alia) quti noto'g'ri chiqib, model ~0.0001 m bo'lib qolardi (ko'rinmas). Bu yerda uchlar suyak transformi bilan sanaladi. */
const _bv = new THREE.Vector3();
function bodyBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverseVisible(o => {   // yashirin jihozlar (qilich, shtanga) o'lchamga kirmasin
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const pa = o.geometry.attributes.position, n = pa.count, st = Math.max(1, Math.floor(n / 6000)), sk = o.isSkinnedMesh && o.skeleton && o.geometry.attributes.skinIndex && o.applyBoneTransform;
    if (sk) o.skeleton.bones.forEach(b => b.updateMatrixWorld(true));
    for (let i = 0; i < n; i += st) {
      _bv.fromBufferAttribute(pa, i);
      if (sk) o.applyBoneTransform(i, _bv);
      _bv.applyMatrix4(o.matrixWorld); if (isFinite(_bv.x + _bv.y + _bv.z)) box.expandByPoint(_bv);
    }
  });
  const h = box.max.y - box.min.y;
  if (box.isEmpty() || !isFinite(h) || h < 1e-5) return new THREE.Box3().setFromObject(root);   // zaxira: eski usul
  return box;
}
function buildEnt(scene) {
  const hips = scene.getObjectByName('Hips'); let k = 1;
  if (hips && baseHipsY > 1e-4) k = hips.position.y / baseHipsY;
  scene.updateMatrixWorld(true); const bb = bodyBox(scene), sc = 1.75 / Math.max(.1, bb.max.y - bb.min.y);
  const st = entStats(scene); scene.scale.setScalar(sc); scene.position.y = -bb.min.y * sc;
  /* og'ir model (katta tekstura / ko'p uchburchak): tekstura 1024 gacha kichraytiriladi, og'ir morph (yuz shakllari) o'chiriladi */
  const heavy = st.texMax > 2048 || st.tris > 200000; TEXCAP = heavy ? Math.min(TEXCAP0, 1024) : TEXCAP0;
  scene.traverse(o => { if (o.isMesh && o.geometry && o.geometry.morphAttributes && o.geometry.morphAttributes.position && (!MORPH_USED || o.geometry.morphAttributes.position.length * o.geometry.attributes.position.count > 1.5e6)) { o.geometry.morphAttributes = {}; o.morphTargetInfluences = undefined; o.morphTargetDictionary = undefined; } });
  scene.traverse(toLambert); TEXCAP = TEXCAP0;
  scene.updateMatrixWorld(true); const cs = hips ? Math.max(.5, Math.min(1.6, new THREE.Vector3().setFromMatrixPosition(hips.matrixWorld).y / ADV_HIPS)) : 1;   // tirmashish masshtabi: personaj o'lchami / ADV_HIPS
  const cl = hipsScaleClips(k), a = makeAnim(scene, cl), r = XonaRig.createRig(THREE, scene), p = makeProps(r, scene); a.play(LOCO.idle);
  console.log('[ent]', st); return { m: scene, anim: a, rig: r, props: p, cs, cl, st };
}
async function getEnt(id) {
  if (ents[id]) return ents[id];
  if (!SRC[id]) return null;
  return (ents[id] = buildEnt(SRC[id]));
}
function setPickMsg(t) { if (t && /topilmadi|almashtirib/.test(t)) ui.toast(t); }
function refreshPickers() {}
async function selectChar(id) {
  if (selBusy || id === curChar) return;
  if (sit || carOn || mv.climbing) { setPickMsg('Hozir personajni almashtirib bo\'lmaydi'); return; }
  selBusy = true; setPickMsg('Yuklanmoqda…');
  let e = null; try { e = await getEnt(id); } catch (x) { console.error(x); }
  selBusy = false;
  if (!e) { setPickMsg((CHARS.find(c => c.id === id) || {}).url + ' topilmadi'); return; }
  if (ent) hero.remove(ent.m);
  ent = e; anim = e.anim; rig = e.rig; props = e.props; CFG.S = e.cs; hero.add(e.m); clearAct(); showProp(''); anim.play(LOCO.idle, { fade: 0 });
  curChar = id; saveChar(id); refreshPickers(); setPickMsg('');
  const dupe = botOf(id); if (dupe) { disposeBot(dupe); bots.splice(bots.indexOf(dupe), 1); }   // yangi qahramonning nusxasi bot bo'lib qolmasin
  if (gameOn) populateBots();
}
{ const sv = savedChar(), id = CHARS.some(c => c.id === sv) ? sv : CHARS[0].id; ents[id] = buildEnt(SRC[id]); ent = ents[id]; anim = ent.anim; rig = ent.rig; props = ent.props; hero.add(ent.m); curChar = id; }

/* ---- dunyoga kirish ---- */
const w = WLD.enter('sf'), at = w.at || w.arrive, _W = XonaWorlds._t;
const Wd = { floor: (x, z, y) => WLD.floor(x, z, y), ground: (x, z) => WLD.ground(x, z), obst: (x, z, o) => WLD.obstAt(x, z, o), solid: (x, z, r, y) => WLD.solidAt(x, z, r, y), collide: (p, r, y) => WLD.collide(p, r, y) };
/* Tirmashish animatsiyalari: klip bor bo'lsa haqiqiy animatsiya, yo'q bo'lsa IK (climb.js) */
const CFG = { clips: { vault: has('Vault over obstacle'), ledge: has('Climb up ledge') }, S: ent.cs, air: LOCO.air }, BOTCFG = { clips: CFG.clips, S: ent.cs, air: LOCO.air };
function climbAnim(m, a) {
  const c = m.pose.clip;
  if (!c) { if (a.name() !== LOCO.air) a.play(LOCO.air, { fade: .15 }); return; }
  if (m._ci !== c.i) { m._ci = c.i; a.play(c.name, { loop: c.loop, fade: c.fade === undefined ? .12 : c.fade, start: c.t }); }
}
const mv = new Mover(Wd, { r: .35, cfg: CFG }); mv.place(at.x, 0, at.z);
const g0 = WLD.ground(at.x, at.z); if (g0 === g0) mv.y = g0;
let yaw = at.face || 0, pit = .35, face = yaw; WLD.warm();
hero.position.set(mv.x, mv.y, mv.z);
ltEl.textContent = 'Personajlar tayyorlanmoqda…'; const go = $('#go');
go.onclick = () => { $('#ld').style.display = 'none'; const e = document.documentElement; try { (e.requestFullscreen || e.webkitRequestFullscreen).call(e); screen.orientation.lock('landscape').catch(() => {}); } catch (x) {} openCarousel(true); };

/* =====================================================================
   HARAKATLAR (act): zarba, imo-ishora, raqs, telefon ...
   ===================================================================== */
const STRIKES = [
  { clip: 'Punch', icon: 'fist', label: 'Mushtlash' }, { clip: 'Punch combo (jab, cross, hook)', icon: 'burst', label: 'Kombo' },
  { clip: 'Low punch', icon: 'chevrons-down', label: 'Past zarba' }, { clip: 'Front kick', icon: 'footprints', label: 'Tepish' }, { clip: 'Roundhouse kick', icon: 'rotate-cw', label: 'Aylanma tepish' }
].filter(s => has(s.clip));
const ONESHOT = /punch|kick|hit|shot|death|get up|stand up|sit down|lie down|pick up|put down|open door|use \/|push|handshake|bow|point|block|slash|combo|thrust|fire|roll|slide|jump|knockdown|dodge|stumble|turn|fall|thumbs|clap|cheer|wave|climb out|vault|dive|throw|reload|take cover/i;
const HOLD = /death|knockdown|lie down|^fall/i;
const CHAIN = { 'Sit down (chair)': 'Sit idle (chair)', 'Lie down': 'Sleep' };
const STANDUP = { 'Sit idle (chair)': 'Stand up (chair)', 'Sleep': 'Stand up (chair)' };
const GETUP = n => /forward/i.test(n) ? 'Get up (from front)' : 'Get up (from back)';
let act = null, si = 0, phoneMode = false, callSeq = 0, carOn = false, carBtnState = '', sit = null, sitDy = 0, sitBtn = '', sitChk = 0, sitNear = false;
function playAct(name, o = {}) {
  const c = clips[name]; if (!c) return false;
  const once = o.loop === undefined ? ONESHOT.test(name) : !o.loop;
  act = { name, t0: T, dur: c.duration, loop: !once, slow: !!o.slow, lock: !!o.lock, strike: !!o.strike, hold: HOLD.test(name) || !!CHAIN[name] };
  anim.play(name, { loop: !once, fade: o.fade === undefined ? .15 : o.fade, speed: o.speed || 1 }); showProp(name); return true;
}
function clearAct() { act = null; showProp(''); }
function actTick() {
  if (!act || act.loop || act.holding) return;
  if (T - act.t0 >= act.dur - .04) {
    const ch = CHAIN[act.name];
    if (ch) playAct(ch, { loop: true });
    else if (act.hold) act.holding = true;
    else clearAct();
  }
}
function strike() {
  if (carOn || phoneMode || sit || mv.climbing || !STRIKES.length) return;
  if (act && act.strike && T - act.t0 < .2) return;
  const s = STRIKES[si]; si = (si + 1) % STRIKES.length;
  playAct(s.clip, { loop: false, slow: true, strike: true, fade: .08 });
  const dur = clips[s.clip].duration, heavy = /kick|combo/i.test(s.clip);
  /* zarba ovozi: [animatsiya ulushi, ovoz raqami, balandlik, tezlik] — zarba cho'qqisi shu paytga to'g'ri keladi */
  const sfx = /combo/i.test(s.clip) ? [[.2, 0, .85, 1.05], [.38, 1, .9, 1], [.6, 2, 1, .95]] : /kick/i.test(s.clip) ? [[.38, 2, 1, .8]] : /low/i.test(s.clip) ? [[.38, 1, .8, 1.1]] : [[.38, 0, .9, 1]];
  sfx.forEach(([f, i, v, r]) => later(Math.max(0, dur * f - PUNCH.LEAD), () => punchPlay(i, v, r)));
  later(dur * .38, () => hitCheck(heavy)); if (/combo/i.test(s.clip)) later(dur * .6, () => hitCheck(false));
  const n = STRIKES[si]; ui.setStrike(n.icon, n.label);
}
function hitCheck(heavy) {
  const fx = Math.sin(face), fz = Math.cos(face);
  for (const b of bots) { const dx = b.mv.x - mv.x, dz = b.mv.z - mv.z, d = Math.hypot(dx, dz); if (d < 2.1 && (dx * fx + dz * fz) / (d || 1) > .35 && Math.abs(b.mv.y - mv.y) < 1.5) b.hurt(fx, fz, heavy); }
}
function phoneTap() { if (carOn || sit || mv.climbing || phoneMode) return; if (act && act.name === 'Phone call') clearAct(); else if (has('Phone call')) playAct('Phone call', { loop: true }); }

/* =====================================================================
   BOTLAR va O'YINCHILAR (kontaktlar). Haqiqiy onlayn o'yinchilar uchun server kerak — bular o'yin ichidagi o'yinchi-botlar.
   ===================================================================== */
const CONTACTS = CHARS.map(d => ({ id: d.id, name: d.name, icon: d.icon, kind: 'bot', gender: d.id === 'girl' || d.id === 'girl2' ? 'f' : 'm' }));   // kontaktlar = personajlar (ro'yxat: CHAR_DEFS)
const cdef = id => CONTACTS.find(c => c.id === id);
const bots = [], MAXB = MOB ? 3 : 5;
/* ---- BOTLAR UCHUN CPU BYUDJETI: botlarning kadrdagi hisob vaqti BOT_MS dan oshmaydi (CPU doim bo'sh joyga ega). Eng yaqin bot har kadr yangilanadi,
   qolganlari byudjet tugasa keyingi kadrga qoladi; ko'rinmagan botlar kamdan-kam (har 4–8 kadrda) hisoblanadi; ko'rinadigan botlar soni botCap dan oshmaydi. ---- */
let botCap = MAXB, botBad = 0, botOk = 0; const BOT_MS = MOB ? 3 : 4, _bd = (a, b) => a.dist - b.dist;
function botGov(bm, t) {   // botlar byudjetga yaqinlashsa animatsiya siyraklashadi / soni kamayadi; bo'sh bo'lsa tiklanadi
  if (document.hidden || csOpen || $('#ld').style.display !== 'none' || t < govHold) return;
  if (bm > BOT_MS * .8) { botOk = 0; if (botBad < 3) botBad++; else if (botCap > 2) botCap--; }
  else if (bm < BOT_MS * .4) { if (++botOk >= 6) { botOk = 0; if (botCap < MAXB) botCap++; else if (botBad > 0) botBad--; } }
  else botOk = 0;
}
const botOf = id => bots.find(b => b.def.id === id);
function plate(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(10,16,26,.7)'; x.beginPath(); if (x.roundRect) x.roundRect(8, 8, 240, 48, 22); else x.rect(8, 8, 240, 48); x.fill();
  x.font = '700 28px system-ui,Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(text, 128, 33);
  const t = new THREE.CanvasTexture(c), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false })); s.scale.set(1.5, .375, 1); s.position.y = 2.2; return s;
}
/* Yo'l topish (A*, 2 m katak): bot binoga tiqilib qolsa aylanib o'tish yo'lini topadi */
function findPath(sx, sz, gx, gz) {
  const C = 2, key = (i, j) => (i + 4096) * 8192 + (j + 4096), okc = new Map(), t0 = performance.now();
  const ok = (i, j) => { const k = key(i, j); let v = okc.get(k); if (v === undefined) { const x = (i + .5) * C, z = (j + .5) * C, g = WLD.ground(x, z); v = g === g && !WLD.solidAt(x, z, .9, g); okc.set(k, v); } return v; };
  const si = Math.floor(sx / C), sj = Math.floor(sz / C), gi = Math.floor(gx / C), gj = Math.floor(gz / C);
  const hp = [[0, si, sj]], came = new Map(), cost = new Map(); cost.set(key(si, sj), 0);
  const push = it => { hp.push(it); let c = hp.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (hp[p][0] <= hp[c][0]) break; const t = hp[p]; hp[p] = hp[c]; hp[c] = t; c = p; } };
  const pop = () => { const top = hp[0], last = hp.pop(); if (hp.length) { hp[0] = last; let c = 0; for (;;) { const l = c * 2 + 1, r = l + 1; let m = c; if (l < hp.length && hp[l][0] < hp[m][0]) m = l; if (r < hp.length && hp[r][0] < hp[m][0]) m = r; if (m === c) break; const t = hp[m]; hp[m] = hp[c]; hp[c] = t; c = m; } } return top; };
  const h = (i, j) => Math.hypot(i - gi, j - gj); let n = 0, goal = null;
  while (hp.length && n++ < 2500) {
    if ((n & 63) === 0 && performance.now() - t0 > 4) break;   // kadrni qotirmaslik uchun 4 ms dan oshmaydi
    const [, ci, cj] = pop();
    if (Math.abs(ci - gi) <= 1 && Math.abs(cj - gj) <= 1) { goal = [ci, cj]; break; }
    const cg = WLD.ground((ci + .5) * C, (cj + .5) * C), c0 = cost.get(key(ci, cj));
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue; const ni = ci + di, nj = cj + dj, k = key(ni, nj); const nc = c0 + (di && dj ? 1.41 : 1);
      if (cost.has(k) && cost.get(k) <= nc) continue; if (Math.hypot(ni - si, nj - sj) > 45) continue;
      if (!ok(ni, nj)) continue; const ng = WLD.ground((ni + .5) * C, (nj + .5) * C); if (Math.abs(ng - cg) > 1.3) continue;
      cost.set(k, nc); came.set(k, [ci, cj]); push([nc + h(ni, nj), ni, nj]);
    }
  }
  if (!goal) return null; const path = []; let cur = goal;
  while (cur && !(cur[0] === si && cur[1] === sj)) { path.push([(cur[0] + .5) * C, (cur[1] + .5) * C]); cur = came.get(key(cur[0], cur[1])); }
  return path.reverse();
}
function spawnSpot(minR, maxR) {
  for (let k = 0; k < 24; k++) {
    const a = Math.random() * 6.283, r = minR + Math.random() * (maxR - minR), q = _W.findClear(w.ground, w.cols, mv.x + Math.cos(a) * r, mv.z + Math.sin(a) * r, 1.4, 14), g = WLD.ground(q[0], q[1]);
    if (g === g && !WLD.solidAt(q[0], q[1], .5, g)) return [q[0], q[1], g];
  }
  return [mv.x + 12, mv.z, mv.y];
}
function makeBot(def) {
  const bs = ents[def.id] || (SRC[def.id] ? (ents[def.id] = buildEnt(SRC[def.id])) : (Object.values(ents).find(e => e !== ent) || ent)), grp = new THREE.Group(), mod = SU.clone(bs.m);
  mod.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; const f = mt => { const c = mt.clone(); if (def.tint != null) c.color = new THREE.Color(def.tint); return c; }; o.material = Array.isArray(o.material) ? o.material.map(f) : f(o.material); });
  grp.add(mod); grp.add(plate(def.name)); S.add(grp);
  /* himoya: klon o'lchami odamga yaqin bo'lmasa (juda kichik/katta — ko'rinmas bo'lib qoladi) 1.75 m ga keltiriladi */
  { const bh = bodyBox(mod), hh = bh.max.y - bh.min.y;
    if (isFinite(hh) && hh > 1e-5 && (hh < 1.2 || hh > 2.6)) {
      console.warn('[bot] ' + def.name + ' balandligi ' + hh.toFixed(4) + ' m — 1.75 m ga keltirildi');
      mod.scale.multiplyScalar(1.75 / hh); const b2 = bodyBox(mod); mod.position.y -= b2.min.y;
    } else console.log('[bot] ' + def.name + ' balandligi ' + hh.toFixed(2) + ' m'); }
  const a = makeAnim(mod, bs.cl), r = XonaRig.createRig(THREE, mod), bm = new Mover(Wd, { r: .35, cfg: Object.assign({}, BOTCFG, { S: bs.cs }) });
  const b = { def, grp, mod, anim: a, rig: r, mv: bm, face: 0, state: 'come', st: 0, stuck: 0, side: 0, sideT: 0, t0: T, nextIdle: T + 6, hurtT: 0, gone: false, path: null, pi: 0, pT: 0, nextPath: 0, bestD: 1e9, bestT: T, vis: true, dist: 0, acc: 0, fr: 0, k: (Math.random() * 8) | 0, ae: 1 };
  a.play(LOCO.idle);
  b.hurt = (fx, fz, heavy) => {
    if (b.state === 'leave' || b.mv.climbing) return; b.state = 'hurt';
    for (let i = 0; i < 3; i++) { b.mv.x += fx * (heavy ? .35 : .2); b.mv.z += fz * (heavy ? .35 : .2); WLD.collide(b.mv, .35, b.mv.y); }
    const n = heavy && has('Knockdown') ? 'Knockdown' : (has('Hit from front') ? 'Hit from front' : (has('Hit reaction') ? 'Hit reaction' : LOCO.idle)); b.anim.play(n, { loop: false, fade: .06 });
    b.hurtT = T + (n === 'Knockdown' ? 3.3 : (clips[n] ? clips[n].duration : .8) + .1);
    if (n === 'Knockdown') later(1.5, () => { if (!b.gone && b.state === 'hurt' && has('Get up (from back)')) b.anim.play('Get up (from back)', { loop: false, fade: .1 }); });
  };
  b.update = dt => {
    const m2 = b.mv, dx = mv.x - m2.x, dz = mv.z - m2.z, d = Math.hypot(dx, dz);
    let ix = 0, iz = 0, spd = 0, look = Math.atan2(dx, dz);
    if (b.state === 'hurt') { if (T >= b.hurtT) b.state = (d < 3.5 || b.amb) ? 'idle' : 'come'; }
    else if (b.state === 'come') {
      if (d < 2.6) { b.state = 'greet'; b.st = T; b.gd = Math.max(1.8, (voicePlay(def, 'hi') || 0) + .5); if (has('Wave')) b.anim.play('Wave', { loop: false, fade: .15 }); }
      else {
        let tx = dx, tz = dz;
        if (b.path) { while (b.pi < b.path.length - 1 && Math.hypot(b.path[b.pi][0] - m2.x, b.path[b.pi][1] - m2.z) < 1.8) b.pi++; const q = b.path[b.pi]; if (T - b.pT > 12 || (b.pi >= b.path.length - 1 && Math.hypot(q[0] - m2.x, q[1] - m2.z) < 1.8)) b.path = null; else { tx = q[0] - m2.x; tz = q[1] - m2.z; } }
        const tl = Math.hypot(tx, tz) || 1; let ax = tx / tl, az = tz / tl;
        if (b.sideT > T && !b.path) { const c = Math.cos(b.side), s = Math.sin(b.side), t2 = ax * c - az * s; az = ax * s + az * c; ax = t2; }
        ix = ax; iz = az; spd = d > 12 ? 6.2 : 2.8;
        if (d < b.bestD - 2) { b.bestD = d; b.bestT = T; }
        if (T - b.bestT > 16) { const q = spawnSpot(10, 16); m2.place(q[0], q[2], q[1]); b.path = null; b.bestD = 1e9; b.bestT = T; }   // umuman yeta olmasa — yoniga olib kelamiz
      }
    } else if (b.state === 'greet') { if (T - b.st > (b.gd || 1.8)) { b.state = 'idle'; b.nextIdle = T + 5 + Math.random() * 6; b.st = 0; } }
    else if (b.state === 'idle') {
      if (b.amb) { look = b.face; strollTick(b, dt, m2); }
      if (b.amb && b.wx !== undefined) { ix = b._ix || 0; iz = b._iz || 0; spd = 1.9; }   // shaharda sayr qilib yuribdi
      else if (!b.amb && d > 7) b.state = 'come';
      else if (T > b.nextIdle) { b.nextIdle = T + 6 + Math.random() * 8; const L = ['Look around', 'Talk with gestures', 'Laugh', 'Clap', 'Thumbs up'].filter(has); if (L.length) { const n = L[Math.floor(Math.random() * L.length)]; b.anim.play(n, { loop: false, fade: .2 }); b.st = T + clips[n].duration; } }
    } else if (b.state === 'dance') { if (T > b.st) b.state = 'idle'; }
    else if (b.state === 'leave') { const l = Math.hypot(b.ax - m2.x, b.az - m2.z); ix = (b.ax - m2.x) / (l || 1); iz = (b.az - m2.z) / (l || 1); spd = 3; if (T > b.st) { b.amb = true; b.state = 'idle'; b.wx = undefined; b.wPause = T + 2; b.nextIdle = T + 4 + Math.random() * 6; } }
    /* to'siqqa tiqilib qolsa — yon tomonga aylanib o'tadi */
    if (spd > 0 && !m2.climbing) { if (m2.speed < spd * .3) b.stuck += dt; else b.stuck = Math.max(0, b.stuck - dt); if (b.stuck > .7) { b.stuck = 0; b.side = (Math.random() < .5 ? -1 : 1) * (1 + Math.random() * .6); b.sideT = T + 1.3; if (b.state === 'come' && T > b.nextPath) { b.nextPath = T + 2.5; const p = findPath(m2.x, m2.z, mv.x, mv.z); if (p && p.length > 1) { b.path = p; b.pi = 0; b.pT = T; } } } }
    const started = b.state === 'hurt' ? false : m2.step(dt, ix, iz, spd);
    WLD.limit(m2);
    if (m2.climbing) b.face = lerpA(b.face, m2.pose.yaw, Math.min(1, dt * 14)); else if (spd > 0 && (ix || iz)) b.face = lerpA(b.face, Math.atan2(ix, iz), Math.min(1, dt * 10)); else if (b.state === 'idle' || b.state === 'greet') b.face = lerpA(b.face, look, Math.min(1, dt * 5));
    if (!isFinite(b.face)) b.face = 0; if (!isFinite(m2.x + m2.y + m2.z)) { const q = spawnSpot(10, 16); m2.place(q[0], q[2], q[1]); }   // NaN himoyasi: bot ko'rinmas bo'lib qolmasin
    b.grp.position.set(m2.x, m2.y, m2.z); b.grp.rotation.y = b.face;
    if (b.state === 'dance') { const dn = pick('Dance (groove)', LOCO.idle); if (b.anim.name() !== dn) b.anim.play(dn, { fade: .2 }); }   // (klip yo'q bo'lsa har kadrda reset bo'lib qotib qolardi)
    else if (b.state === 'idle' || b.state === 'come' || b.state === 'leave' || b.state === 'greet') {
      const busy = b.state === 'greet' ? T - b.st < (b.gd || 1.8) - .1 : (b.state === 'idle' && T < b.st);
      if (m2.climbing) climbAnim(m2, b.anim);
      else if (!busy) { const n = !m2.grounded && m2.air > .25 ? LOCO.air : m2.speed > 4.5 ? LOCO.run : m2.speed > .4 ? LOCO.walk : LOCO.idle; if (b.anim.name() !== n) b.anim.play(n, { fade: .2, speed: locoSpeed(n) }); }
    }
    /* kamera ko'rmayotgan bot: animatsiya hisoblanmaydi (CPU tejaladi); uzoqdagi bot: har 3-kadrda */
    if (b.vis) {
      b.acc += dt;
      if (++b.fr >= (b.ae || 1)) { b.fr = 0; b.anim.update(b.acc); b.acc = 0; if (m2.climbing) { b.grp.updateMatrixWorld(true); b.rig.apply(m2.pose); } }
    } else b.acc = 0;
  };
  return b;
}
/* Botni sahnadan olib tashlash: klon materiallar, ism plastinkasi (tekstura), suyak teksturasi va mikser GPU/xotiradan bo'shatiladi.
   Geometriya va asosiy teksturalar personaj bilan UMUMIY — ularga tegilmaydi. */
function disposeBot(b) {
  b.gone = true; S.remove(b.grp);
  try { b.anim.mix.stopAllAction(); b.anim.mix.uncacheRoot(b.mod); } catch (e) {}
  b.grp.traverse(o => {
    if (o.isSprite) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    else if (o.isMesh) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); if (o.skeleton) o.skeleton.dispose(); }
  });
}
function summon(id) {
  if (!SU) { ui.toast('Botlar uchun SkeletonUtils yuklanmadi (internet?)'); return null; }
  const def = cdef(id); if (!def) return null; let b = botOf(id);
  if (b) { b.amb = false; b.wx = undefined; b.path = null; b.bestD = 1e9; b.bestT = T; if (b.state === 'leave' || b.state === 'dance' || b.state === 'idle') b.state = 'come'; b.t0 = T; return b; }
  while (bots.length >= MAXB) disposeBot(bots.shift());
  const q = spawnSpot(26, 40); b = makeBot(def); b.mv.place(q[0], q[2], q[1]); b.grp.position.set(q[0], q[2], q[1]); bots.push(b); return b;
}
/* ---- Botlar o'yin boshidan shaharda yuradi (sayr). Chaqirilganda yangi bot yaratilmaydi — mavjud bot yoniga keladi.
   Shu bilan model/tekstura/shader GPU ga o'yin boshida (bittadan, bo'sh paytda) yuklanadi, chaqiruv paytida qotish bo'lmaydi. ---- */
function strollSpot(x, z) {
  for (let k = 0; k < 10; k++) {
    const a = Math.random() * 6.283, r = 8 + Math.random() * 18, q = _W.findClear(w.ground, w.cols, x + Math.cos(a) * r, z + Math.sin(a) * r, 1.4, 10), g = WLD.ground(q[0], q[1]);
    if (g === g && !WLD.solidAt(q[0], q[1], .5, g) && Math.hypot(q[0] - mv.x, q[1] - mv.z) < 95) return q;
  }
  return null;
}
function strollTick(b, dt, m2) {
  if (!b.vis && Math.hypot(mv.x - m2.x, mv.z - m2.z) > 140) {   // o'yinchi uzoqlashib ketdi: bot ko'rinmaganda yaqinroqqa ko'chadi
    const q = spawnSpot(40, 90); m2.place(q[0], q[2], q[1]); b.wx = undefined; b.wPause = T + 1; return;
  }
  if (b.wx !== undefined) {
    const ex = b.wx - m2.x, ez = b.wz - m2.z, l = Math.hypot(ex, ez);
    if (m2.speed < .3) b.aStuck = (b.aStuck || 0) + dt; else b.aStuck = 0;
    if (l < 1.4 || T > b.wT || b.aStuck > 1.5) { b.wx = undefined; b.aStuck = 0; b.wPause = T + 3 + Math.random() * 7; }
    else { b._ix = ex / l; b._iz = ez / l; }
  } else if (T > (b.wPause || 0)) {
    const q = strollSpot(m2.x, m2.z);
    if (q) { b.wx = q[0]; b.wz = q[1]; b.wT = T + 18; b.aStuck = 0; const l0 = Math.hypot(q[0] - m2.x, q[1] - m2.z) || 1; b._ix = (q[0] - m2.x) / l0; b._iz = (q[1] - m2.z) / l0; } else b.wPause = T + 4;
  }
}
let popBusy = false;
const AMB_MAX = Math.min(MAXB, +Q.get('amb') || (MOB ? 2 : 3));   // sayr qiluvchi botlar soni (?amb=1); ?bots=0 — hammasi o'chiq
let lastFps = 60;
function populateBots() {
  if (!SU || popBusy || Q.get('bots') === '0') return; popBusy = true;
  const next = () => {
    if (csOpen || T < 8 || lastFps < 35) { setTimeout(next, 2000); return; }   // o'yin silliq ishlayotgandagina bot yaratiladi
    const d = CONTACTS.find(c => c.id !== curChar && !botOf(c.id));
    if (!d || bots.length >= AMB_MAX) { popBusy = false; return; }
    try {
      const q = spawnSpot(28, 70), b = makeBot(d); b.amb = true; b.state = 'idle'; b.nextIdle = T + 3 + Math.random() * 5; b.wPause = T + Math.random() * 3;
      b.mv.place(q[0], q[2], q[1]); b.grp.position.set(q[0], q[2], q[1]); bots.push(b);
      b.grp.traverse(o => { const ms = o.isMesh || o.isSprite ? (Array.isArray(o.material) ? o.material : [o.material]) : []; ms.forEach(mt => { if (mt && mt.map && R.initTexture) R.initTexture(mt.map); }); });   // tekstura GPU ga hozirdan
      R.compile(S, cam);
    } catch (x) { console.warn('[bot]', d.id, x); }
    setTimeout(next, 1500);
  };
  setTimeout(next, 800);
}
function dismiss(id) { const b = botOf(id); if (!b) return; const a = Math.atan2(b.mv.x - mv.x, b.mv.z - mv.z); b.state = 'leave'; b.ax = b.mv.x + Math.sin(a) * 40; b.az = b.mv.z + Math.cos(a) * 40; b.st = T + 9; }
/* Botlar faqat ovoz bilan javob beradi (matnli gap yo'q). Faqat harakat (fn) qaytariladi. */
function botReply(def, text) {
  const t = text.toLowerCase();
  if (/\b(kel|keling|yoningga|yetib|chaqir)/.test(t)) return { fn: () => { voicePlay(def); summon(def.id); } };
  if (/\b(ket|jo'na|yo'qol)/.test(t) || /\bxayr/.test(t)) return { fn: () => dismiss(def.id) };
  if (/raqs|dance/.test(t)) return { fn: () => { summon(def.id); later(6, () => { const x = botOf(def.id); if (x && x.state !== 'leave' && x.state !== 'hurt') { x.state = 'dance'; x.st = T + 8; } }); } };
  return {};
}

/* =====================================================================
   MASHINA (mashina.glb bo'lsa o'sha, bo'lmasa oddiy mashina)
   ===================================================================== */
const car = { g: new THREE.Group(), x: 0, y: 0, z: 0, yaw: 0, v: 0, steer: 0, pitch: 0, roll: 0, L: 2.7, src: '' };
car.g.rotation.order = 'YXZ'; S.add(car.g);
(function buildCar() {
  const inner = new THREE.Group();
  if (carGl && carGl.scene) {
    const cm = carGl.scene; inner.add(cm); cm.traverse(toLambert);
    cm.updateMatrixWorld(true); let b = new THREE.Box3().setFromObject(cm); const sz = b.getSize(new THREE.Vector3());
    if (sz.x > sz.z * 1.25) inner.rotation.y = Math.PI / 2;
    if (Q.get('carflip')) inner.rotation.y += Math.PI;
    const s = 4.4 / Math.max(sz.x, sz.z, .1); cm.scale.setScalar(s); inner.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(inner);
    inner.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); car.src = 'mashina.glb';
  } else {
    const body = lam(0xc8322d), glass = lam(0x1d2a38), tire = lam(0x15171a), lite = new THREE.MeshBasicMaterial({ color: 0xfff1b0 }), rear = new THREE.MeshBasicMaterial({ color: 0xff3030 });
    mk(inner, new THREE.BoxGeometry(1.9, .62, 4.3), body, 0, .62, 0); mk(inner, new THREE.BoxGeometry(1.7, .55, 2.1), glass, 0, 1.17, -.2); mk(inner, new THREE.BoxGeometry(1.74, .08, 2.15), body, 0, 1.47, -.2);
    for (const sx of [-.72, .72]) { mk(inner, new THREE.BoxGeometry(.4, .16, .06), lite, sx, .72, 2.16); mk(inner, new THREE.BoxGeometry(.4, .16, .06), rear, sx, .72, -2.16); }
    for (const [sx, sz] of [[-.95, 1.4], [.95, 1.4], [-.95, -1.4], [.95, -1.4]]) { const t = mk(inner, new THREE.CylinderGeometry(.38, .38, .3, 14), tire, sx, .38, sz); t.rotation.z = Math.PI / 2; }
    car.src = 'oddiy';
  }
  car.g.add(inner);
})();
{ const f = Math.sin(face), fz = Math.cos(face), q = _W.findClear(w.ground, w.cols, at.x + fz * 7, at.z - f * 7, 2.6, 40);   // boshlang'ich joydan o'ngda
  car.x = q[0]; car.z = q[1]; const g = WLD.ground(q[0], q[1]); car.y = g === g ? g : 0; car.yaw = face; car.g.position.set(car.x, car.y, car.z); car.g.rotation.y = car.yaw; }
/* ---- RADIO (music_game.mp3, mono 32 kbps): mashinaga o'tirganda o'zi chalinadi, chiqqanda to'xtaydi.
   Piyoda yurganda ham radio tugmasi (yoki M) bilan yoqib qo'ysa bo'ladi. <audio> oqim bilan o'ynaydi (35 min — to'liq dekodlanmaydi, xotira yemaydi). ---- */
const radio = (() => {
  const a = new Audio(); a.src = 'music_game.mp3'; a.loop = true; a.preload = 'none'; a.volume = 0;
  const MAXV = .7; let manual = false, off = false, vol = 0, playing = false, btn = null;
  const want = () => carOn ? !off : manual;
  function sync() {
    const w = want();
    if (w && !playing) { playing = true; const p = a.play(); if (p && p.catch) p.catch(() => { playing = false; }); }
    if (btn) btn.classList.toggle('on', w);
  }
  function toggle() { if (want()) { off = true; manual = false; } else { off = false; manual = !carOn; } sync(); }
  function tick(dt) {
    const t = want() ? MAXV : 0;
    if (vol !== t) { vol += Math.sign(t - vol) * Math.min(Math.abs(t - vol), dt * 1.2); try { a.volume = vol; } catch (e) {} }
    if (playing && !want() && vol <= .001) { a.pause(); playing = false; }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (playing) a.pause(); } else if (playing) { const p = a.play(); if (p && p.catch) p.catch(() => {}); } });
  return { sync, toggle, tick, setBtn(b) { btn = b; }, get on() { return want(); } };
})();
function enterCar() { carOn = true; clearAct(); hero.visible = false; car.v = 0; carSnd.door(); radio.sync(); }
function exitCar() {
  const c = Math.cos(car.yaw), s = Math.sin(car.yaw); let ok = false;
  for (const d of [2.2, -2.2, 3.2, -3.2]) { const x = car.x + c * d, z = car.z - s * d, g = WLD.ground(x, z); if (g === g && !WLD.solidAt(x, z, .4, g)) { mv.place(x, g, z); ok = true; break; } }
  if (!ok) mv.place(car.x + c * 2.2, car.y, car.z - s * 2.2);
  carOn = false; hero.visible = true; face = car.yaw; yaw = car.yaw; car.v = 0; carSnd.door(); radio.sync();
}
const _cp = { x: 0, y: 0, z: 0 };
function driveStep(dt, sx, sy) {
  const thr = clamp(-sy, -1, 1); car.thr = thr;
  if (thr > .05) car.v += thr * (car.v < 0 ? 22 : 13) * dt; else if (thr < -.05) car.v += thr * (car.v > 0 ? 24 : 7) * dt; else car.v -= Math.sign(car.v) * Math.min(Math.abs(car.v), 4 * dt);
  car.v -= car.v * .1 * dt; car.v = clamp(car.v, -7, 27);
  const smax = .6 / (1 + Math.abs(car.v) * .13); car.steer += (clamp(sx, -1, 1) * smax - car.steer) * Math.min(1, dt * 8);
  car.yaw -= car.v / car.L * Math.tan(car.steer) * dt;
  const n = Math.max(1, Math.ceil(Math.abs(car.v) * dt / .25));
  for (let i = 0; i < n; i++) {
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    car.x += fx * car.v * dt / n; car.z += fz * car.v * dt / n;
    let px = 0, pz = 0;
    for (const sg of [1, -1]) { _cp.x = car.x + fx * 1.25 * sg; _cp.z = car.z + fz * 1.25 * sg; _cp.y = car.y; const bx = _cp.x, bz = _cp.z; WLD.collide(_cp, 1.05, car.y); px += _cp.x - bx; pz += _cp.z - bz; }
    if (px || pz) { car.x += px / 2; car.z += pz / 2; if (Math.abs(car.v) > 2 && Math.hypot(px, pz) > .02) { carSnd.hit(Math.abs(car.v)); car.v *= .86; } }
  }
  WLD.limit(car);
  const f = Math.sin(car.yaw), fz = Math.cos(car.yaw), yy = [];
  for (const [a, b] of [[0, 1.4], [0, -1.4], [-.9, 0], [.9, 0]]) { const g = WLD.floor(car.x + f * b - fz * a, car.z + fz * b + f * a, car.y + .3); yy.push(g === g ? g : car.y); }
  const ty = (yy[0] + yy[1] + yy[2] + yy[3]) / 4, k = Math.min(1, dt * 12);
  car.y += (ty - car.y) * k; car.pitch += (Math.atan2(yy[0] - yy[1], 2.8) - car.pitch) * k; car.roll += (Math.atan2(yy[3] - yy[2], 1.8) - car.roll) * k;
  car.g.position.set(car.x, car.y, car.z); car.g.rotation.set(-car.pitch, car.yaw, car.roll);
}


/* =====================================================================
   SKAMEYKAGA O'TIRISH (worlds.js → WLD.benches()). Yaqinda skameyka bo'lsa o'tirish tugmasi (yoki F) chiqadi.
   O'tirgach: yurish / tik turish tugmasi / F — turadi. Suyanchiqli skameykada suyanchiq orqada qoladi.
   ===================================================================== */
const SEAT_CHAIR_H = .45;     // (zaxira) suyak topilmasa: 'Sit down (chair)' animatsiyasi mo'ljallangan o'rindiq balandligi (m)
const SEAT_PELVIS = -.02;      // o'tirganda tos suyagi (Hips) o'rindiq yuzasidan shuncha baland turadi (m)
const _hp = new THREE.Vector3(); let sitW = 0; const sitPose = { yaw: 0, pitch: 0, fwL: 0, fwR: 0, fL: [0, 0, 0], fR: [0, 0, 0], hw: 0, side: 0, pole: 'vault', hL: [0, 0, 0], hR: [0, 0, 0] };
const tune = (() => { try { return Object.assign({ h: 0, f: 0, ik: 0 }, JSON.parse(localStorage.getItem('sf_sit') || '{}')); } catch (e) { return { h: 0, f: 0, ik: 0 }; } })();   // o'yin ichida sozlanadi (balandlik h, old-orqa f, oyoq IK)
const saveTune = () => { try { localStorage.setItem('sf_sit', JSON.stringify(tune)); } catch (e) {} };
const SIT_FOOT = .42;      // o'tirganda oyoq tosdan shuncha oldinga (tizza ostiga) yerga qo'yiladi (m)
function pelvis() { const hb = rig && rig.bones && rig.bones.Hips; if (!hb) return null; hb.getWorldPosition(_hp); return _hp; }   // tos suyagining haqiqiy dunyo o'rni
function benchNear(maxD) {
  let best = null, bd = maxD;
  for (const b of WLD.benches()) {
    const dx = mv.x - b.x, dz = mv.z - b.z; if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
    const du = dx * b.u[0] + dz * b.u[1], dv = dx * b.v[0] + dz * b.v[1], d = Math.hypot(Math.max(Math.abs(du) - b.len / 2, 0), Math.max(Math.abs(dv) - b.wid / 2, 0));
    if (b.face && dx * b.face[0] + dz * b.face[1] < -.1) continue;      // suyanchiq orqasidan o'tirib bo'lmaydi
    if (d < bd && Math.abs(mv.y - b.y) < 1) { bd = d; best = { b, du, dv, d }; }
  }
  return best;
}
const canSit = () => !sit && !carOn && !phoneMode && !mv.climbing && mv.grounded && has('Sit down (chair)') && has('Sit idle (chair)') && !(act && act.lock);
function standSpot() {
  const c = []; for (const d of [1, 1.5, -1, -1.5]) c.push([sit.sx + sit.fx * d, sit.sz + sit.fz * d]);
  for (const [x, z] of c) { const g = WLD.ground(x, z); if (g === g && Math.abs(g - mv.y) < .8 && !WLD.solidAt(x, z, .3, g)) return [x, z]; }
  return c[0];
}
function startSit(nb) {
  const b = nb.b, half = Math.max(0, b.len / 2 - .45), du = clamp(nb.du, -half, half); let fx, fz;
  if (b.face) { fx = b.face[0]; fz = b.face[1]; } else { const s = nb.dv >= 0 ? 1 : -1; fx = b.v[0] * s; fz = b.v[1] * s; }   // suyanchiq yo'q: odam turgan tomonga qarab o'tiradi
  const off = b.face ? (b.sitOff === undefined ? -.08 : b.sitOff) : 0, sx = b.x + b.u[0] * du + fx * off, sz = b.z + b.u[1] * du + fz * off, c = clips['Sit down (chair)'];
  const H = pelvis();
  sit = { b, state: 'sitting', t0: T, slide: .55, from: H ? [H.x, H.z] : [mv.x, mv.z], to: [sx, sz], sx, sz, fx, fz, yaw: Math.atan2(fx, fz), dy: clamp((b.seatH || SEAT_CHAIR_H) - SEAT_CHAIR_H, -.2, .2), ty: b.y + (b.seatH || SEAT_CHAIR_H) + SEAT_PELVIS, hasH: !!H, dur: c ? c.duration : 1 };
  clearAct(); playAct('Sit down (chair)', { loop: false, fade: .15 });
}
function startStand() {
  if (!sit || sit.state === 'standing') return;
  const o = standSpot(), c = clips['Stand up (chair)'];
  const H = pelvis(); sit.state = 'standing'; sit.t0 = T; sit.from = H ? [H.x, H.z] : [mv.x, mv.z]; sit.to = o; sit.dur = c ? c.duration : .8; sit.slide = sit.dur * .85;
  if (c) playAct('Stand up (chair)', { lock: true, loop: false, fade: .15 }); else clearAct();
}
function toggleSit() {
  if (sit) { startStand(); return; }
  if (!canSit()) return; const nb = benchNear(1.7); if (nb) startSit(nb);
}
function sitTick(dt, mag) {
  if (!sit) { sitDy += (0 - sitDy) * Math.min(1, dt * 8); sitW = 0; return; }
  const H = pelvis(), ox = H ? H.x - mv.x : 0, oz = H ? H.z - mv.z : 0;     // tos suyagi qahramon markazidan qancha chetda (animatsiyaga qarab)
  if (sit.state !== 'standing') {
    if (!act || !/^Sit (down|idle) \(chair\)$/.test(act.name)) { const o = standSpot(); mv.x = o[0] - ox; mv.z = o[1] - oz; sit = null; sitW = 0; return; }   // boshqa harakat bekor qildi
    if (act.name === 'Sit idle (chair)' && sit.state !== 'seated') { sit.state = 'seated'; sit.seatT = T; }
    if (mag > .3) startStand();
  }
  const k = clamp((T - sit.t0) / sit.slide, 0, 1), e = k * k * (3 - 2 * k);
  const tf = sit.state === 'standing' ? 0 : tune.f, ex = sit.to[0] + sit.fx * tf, ez = sit.to[1] + sit.fz * tf;
  mv.x = sit.from[0] + (ex - sit.from[0]) * e - ox; mv.z = sit.from[1] + (ez - sit.from[1]) * e - oz;   // tos suyagi rejadagi nuqtaga tushadi
  face = lerpA(face, sit.yaw, Math.min(1, dt * 10));
  /* oyoqlar: o'tirganda yerga, tizza ostiga (animatsiya stul uchun — skameykada oyoq o'rindiqqa tegmasin) */
  let w = 0; if (sit.state === 'seated') w = clamp((T - (sit.seatT || T)) / .35, 0, 1); else if (sit.state === 'standing') w = clamp(1 - (T - sit.t0) / (sit.dur * .35), 0, 1);
  sitW = H && tune.ik ? w : 0;
  if (sitW > 0) {
    const bx = H.x + sit.fx * SIT_FOOT, bz = H.z + sit.fz * SIT_FOOT, gy = mv.y + .08, lx = sit.fz * .1, lz = -sit.fx * .1;
    sitPose.yaw = sit.yaw; sitPose.fwL = sitPose.fwR = sitW; sitPose.fL[0] = bx + lx; sitPose.fL[1] = gy; sitPose.fL[2] = bz + lz; sitPose.fR[0] = bx - lx; sitPose.fR[1] = gy; sitPose.fR[2] = bz - lz;
  }
  if (sit.state === 'standing') sitDy += (0 - sitDy) * Math.min(1, dt * 8);
  else if (sit.hasH && H) { if (sit.state === 'seated') sitDy = clamp(sitDy + (sit.ty + tune.h - H.y) * Math.min(1, dt * 8), -.4, .4); }   // tos o'rindiq ustida (balandligi bo'yicha) turadi
  else sitDy += (sit.dy - sitDy) * Math.min(1, dt * 8);
  if (sit.state === 'standing' && T - sit.t0 >= sit.dur) sit = null;
}

/* =====================================================================
   INTERFEYS (ui.js): zarba / halqa menyu / telefon / mashina
   ===================================================================== */
const CATS = [
  ["hand", "Qo'llar", [['Wave', 'hand', "Qo'l silkitish"], ['Clap', 'clap', 'Qarsak'], ['Thumbs up', 'thumbs-up', "Zo'r"], ['Point', 'pointer', "Ko'rsatish"], ['Handshake', 'handshake', "Qo'l siqish"], ['Cheer', 'cheer', 'Xursandlik'], ['Bow', 'bow', "Ta'zim"], ['Talk with gestures', 'megaphone', 'Imo bilan gap']]],
  ["wrench", 'Ish', [['Use / press', 'circle-dot', 'Tugma bosish'], ['Open door', 'door-open', 'Eshik ochish'], ['Push', 'push', 'Itarish'], ['Take a picture', 'camera', 'Rasmga olish'], ['Pick up (ground)', 'upload', 'Yerdan olish'], ['Put down / drop (ground)', 'download', "Yerga qo'yish"], ['Sweep', 'broom', 'Supurish'], ['Carry idle', 'package', "Yuk ko'tarish"], ['Head-load idle', 'basket', 'Boshda yuk']]],
  ["laugh", 'Hissiyot', [['Laugh', 'laugh', 'Kulish'], ['Laugh hard', 'laugh-hard', 'Qattiq kulish'], ['Cry', 'cry', "Yig'lash"], ['Talk', 'message', 'Gapirish'], ['Look around', 'eye', 'Atrofga qarash'], ['Stumble and recover', 'dizzy', 'Qoqilish']]],
  ["music", 'Raqs', [['Dance (groove)', 'music', 'Raqs 1'], ['Dance (party bounce)', 'sparkles', 'Raqs 2'], ['Model walk (catwalk)', 'star', 'Podium'], ['Full turn 360°', 'rotate-cw', 'Aylanish']]],
  ["fist", 'Jang', [['Fighting stance', 'fist', 'Jang holati'], ['Block (unarmed)', 'shield', 'Himoya'], ['Side dodge left', 'arrow-left', 'Chapga qochish'], ['Side dodge right', 'arrow-right', "O'ngga qochish"], ['Hit reaction', 'burst', 'Zarba yeyish'], ['Knockdown', 'chevrons-down', 'Yiqilish'], ['Death (fall forward)', 'skull', 'Oldinga yiqilish'], ['Death (fall backward)', 'ghost', 'Orqaga yiqilish'], ['Get up (from front)', 'stand', 'Turish (old)'], ['Get up (from back)', 'chevrons-up', 'Turish (orqa)']]],
  ["swords", 'Qurol', [['Sword idle (guard)', 'sword', 'Qilich holati'], ['Sword slash', 'swords', 'Qilich zarbasi'], ['Sword combo (three cuts)', 'zap', 'Qilich kombo'], ['Sword thrust', 'arrow-up-right', 'Sanchish'], ['Sword block', 'shield', 'Qilich himoyasi'], ['Pistol idle (low ready)', 'pistol', "To'pponcha tayyor"], ['Pistol aim', 'crosshair', "Mo'ljal"], ['Pistol aim (one hand)', 'target', "Bir qo'lda"], ['Pistol fire', 'burst', 'Otish']]],
  ["footprints", 'Harakat', [['Crouch idle', 'crouch', "Cho'kkalash"], ['Forward roll', 'rotate-ccw', 'Umbaloq'], ['Running slide', 'wind', 'Sirpanish'], ['Jump', 'chevrons-up', 'Sakrash'], ['Running jump', 'arrow-up-right', 'Yugurib sakrash'], ['Fall', 'arrow-down', 'Yiqilish'], ['Slouch walk', 'footprints', "Cho'kib yurish"], ['Walk backwards', 'undo', 'Orqaga yurish'], ['Take cover', 'brick-wall', 'Yashirinish'], ['Cover idle', 'eye-off', 'Pistirma'], ['Jump land', 'arrow-down-to-line', 'Yerga tushish']]],
  ["dumbbell", 'Sport', [['Squat', 'chevrons-down', "O'tirib-turish"], ['Lunges (alternating)', 'footprints', 'Chiqish'], ['Push-ups', 'arrow-up', 'Otjimaniya'], ['Plank', 'ruler', 'Plank'], ['Sit-ups', 'activity', 'Press'], ['Dumbbell curls', 'dumbbell', 'Gantel'], ['Kettlebell swing', 'kettlebell', 'Girya'], ['Barbell back squat', 'barbell', "Shtanga bilan o'tirish"], ['Deadlift', 'weight', 'Shtanga tortish'], ['Coach: clap and point', 'flag', 'Murabbiy']]],
  ["coffee", 'Dam olish', [['Sit down (chair)', 'armchair', "O'tirish"], ['Sit idle (chair)', 'sofa', "O'tirgan"], ['Stand up (chair)', 'stand', 'Turish'], ['Lie down', 'bed', 'Yotish'], ['Sleep', 'moon', 'Uxlash'], ['Lean on wall', 'brick-wall', 'Devorga suyanish']]],
  ["burst", 'Zarba yeyish', [['Hit from front', 'arrow-down', 'Old'], ['Hit from left', 'arrow-right', 'Chap'], ['Hit from right', 'arrow-left', "O'ng"], ['Hit from back', 'arrow-up', 'Orqa'], ['Shot in the head', 'hit-head', 'Bosh'], ['Shot in the chest', 'hit-chest', "Ko'krak"], ['Shot in the stomach', 'hit-belly', 'Qorin'], ['Shot in the arm', 'hit-arm', "Qo'l"], ['Shot in the leg', 'hit-leg', 'Oyoq'], ['Shot in the back', 'hit-back', 'Orqa']]]
].map(([icon, label, items]) => ({ icon, label, items: items.filter(i => has(i[0])).map(([id, ic, lb]) => ({ id, icon: ic, label: lb })) })).filter(c => c.items.length);

const ui = XonaUI.create({ cb: {
  onStrike: () => strike(),
  onEmote: id => { if (carOn || phoneMode || sit || mv.climbing) return; playAct(id, {}); },
  onPhoneTap: () => phoneTap(),
  onPhone: open => {
    if (open) { if (carOn) { ui.closePhone(); return; } phoneMode = true; if (!mv.climbing && !sit) playAct(has('Texting') ? 'Texting' : LOCO.idle, { loop: true, lock: true }); }
    else { phoneMode = false; callSeq++; if (act && /^(Texting|Phone call)/.test(act.name)) clearAct(); }
  },
  onCall: id => {
    const my = ++callSeq, d = cdef(id); if (has('Phone call') && !sit) playAct('Phone call', { loop: true, lock: true });
    later(1.6, () => { if (my !== callSeq) return; ui.setCall('talking', 'Ulandi · ' + d.name); voicePlay(heroDef(), 'call'); voicePlay(d); summon(id);
      later(1.6, () => { if (my !== callSeq) return; ui.endCall(); ui.closePhone(); }); });
  },
  onHangup: () => { callSeq++; if (phoneMode && !sit && has('Texting')) playAct('Texting', { loop: true, lock: true }); },
  onSend: (id, text) => { const d = cdef(id); if (/\b(kel|keling|yoningga|yetib|chaqir)/.test(text.toLowerCase())) voicePlay(heroDef(), 'call'); later(.5, () => ui.typing(id, true)); later(1.2 + Math.random() * .9, () => { ui.typing(id, false); const r = botReply(d, text); if (r.text) ui.receive(id, r.text); if (r.fn) r.fn(); }); },
  onSit: () => toggleSit(),
  onCar: () => { if (carOn) exitCar(); else if (Math.hypot(car.x - mv.x, car.z - mv.z) < 5 && !mv.climbing && !sit) enterCar(); },
  onRadial: () => {}
} });
const rdBtn = document.createElement('div'); rdBtn.id = 'radioBtn'; rdBtn.className = 'hud-btn ui'; rdBtn.innerHTML = '<b>' + ico('music') + '</b><small>Radio</small>'; document.body.appendChild(rdBtn); radio.setBtn(rdBtn);
rdBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
rdBtn.addEventListener('pointerup', e => { e.stopPropagation(); try { navigator.vibrate && navigator.vibrate(15); } catch (er) {} radio.toggle(); });
const chBtn = document.createElement('div'); chBtn.id = 'chBtn'; chBtn.className = 'hud-btn ui'; chBtn.innerHTML = '<b>' + ico('user') + '</b>'; document.body.appendChild(chBtn);
const stn = document.createElement('div'); stn.id = 'sitTune'; stn.className = 'ui hidden';
stn.innerHTML = '<span class="tv"></span><button data-k="h" data-d="1">' + ico('arrow-up') + 'Baland</button><button data-k="h" data-d="-1">' + ico('arrow-down') + 'Past</button><button data-k="f" data-d="-1">' + ico('chevron-left') + 'Orqaga</button><button data-k="f" data-d="1">' + ico('chevron-right') + 'Oldinga</button><button data-k="ik">' + ico('footprints') + 'IK</button><button data-k="r">' + ico('rotate-ccw') + 'Asl</button>';
document.body.appendChild(stn);
const tvEl = stn.querySelector('.tv'), tvShow = () => { tvEl.textContent = 'h ' + Math.round(tune.h * 100) + ' · f ' + Math.round(tune.f * 100) + ' · IK ' + (tune.ik ? 'ha' : "yo'q"); };
stn.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; if (k === 'r') { tune.h = 0; tune.f = 0; tune.ik = 0; } else if (k === 'ik') tune.ik = tune.ik ? 0 : 1; else tune[k] = Math.round((tune[k] + b.dataset.d * .01) * 100) / 100; saveTune(); tvShow(); }); tvShow();
/* =====================================================================
   PERSONAJ TANLASH: 3D sahna yo'q — faqat har bir personajning RASMI va ISMI ko'rsatiladi. Kartaga bosilsa personaj tanlanadi.
   Rasmlar modelning o'zidan bir marta olinadi (portret); olinmasa ikon ko'rinadi. O'yin vaqtida chap yuqoridagi foydalanuvchi ikonli tugma shu oynani ochadi.
   ===================================================================== */
const initSel = Promise.resolve();
let gameOn = false, csOpen = false, csBusy = false, csFirst = false;
/* rasm fayllari (model emas): Taiman.png, girl2.png — index.html bilan bir papkada (png / jpg / jpeg / webp). Topilmasa ikon ko'rinadi. */
const picCands = d => { const base = d.url.replace(/\.[^.]+$/, ''), out = []; for (const n of [base, d.id, base.toLowerCase()]) for (const x of ['png', 'jpg', 'jpeg', 'webp']) { const u = n + '.' + x; if (!out.includes(u)) out.push(u); } return out; };
const csEl = document.createElement('div'); csEl.id = 'cs'; csEl.className = 'ui hidden';
csEl.innerHTML = '<div class="cs-top">Personajni tanlang</div><button class="cs-x">' + ico('x') + '</button><div class="cs-grid"></div>';
document.body.appendChild(csEl);
const csGrid = csEl.querySelector('.cs-grid'), csX = csEl.querySelector('.cs-x');
function csRender() {
  csGrid.innerHTML = '';
  CHARS.forEach(d => {
    const b = document.createElement('button'); b.className = 'cs-card' + (d.id === curChar ? ' on' : ''); b.dataset.id = d.id;
    const pic = document.createElement('img'), c = picCands(d); let ci = 0; pic.className = 'cs-pic'; pic.alt = d.name; pic.draggable = false; pic.src = c[0];
    pic.onerror = () => { if (++ci < c.length) pic.src = c[ci]; else { const f = document.createElement('div'); f.className = 'cs-pic'; f.innerHTML = ico(d.icon || 'user'); pic.replaceWith(f); } };
    const nm = document.createElement('span'); nm.className = 'cs-name'; nm.textContent = d.name;
    b.append(pic, nm); csGrid.appendChild(b);
  });
}
function openCarousel(first) {      // (nomi eski: endi oddiy oyna ochiladi)
  if (csOpen || csBusy) return;
  if (!first && (sit || carOn || mv.climbing)) { ui.toast("Hozir personajni almashtirib bo'lmaydi"); return; }
  csFirst = !!first; ui.closeRadial(); if (ui.phoneOpen) ui.closePhone(); clearAct();
  csX.classList.toggle('hidden', csFirst); csRender();
  document.body.classList.add('cs-on'); csEl.classList.remove('hidden'); csOpen = true;
}
async function closeCarousel(pickId) {
  if (!csOpen) return; csOpen = false; csEl.classList.add('hidden'); document.body.classList.remove('cs-on');
  if (pickId && pickId !== curChar) await selectChar(pickId);
  gameOn = true;      // shahar shu paytdan boshlab chiziladi
  govHold = performance.now() + 3000; vLow = vHigh = 0;   // birinchi soniyalardagi tabiiy qotish (shader/tekstura) sifatni tushirib yubormasin
  prewarmChars();
  populateBots();
}
/* Tanlanmagan personajlarni o'yin boshlangach, bo'sh paytda BITTADAN quramiz (modeli + teksturasi GPU ga + shader). Aks holda bot birinchi marta
   chaqirilganda (yoki personaj almashtirilganda) o'yin 0.1–0.5 s qotardi. SUKUTDA O'CHIQ (qotish manbai bo'lishi mumkin); yoqish: ?prewarm=1. */
let prewarmed = false;
function prewarmChars() {
  if (prewarmed || Q.get('prewarm') !== '1' || (navigator.deviceMemory && navigator.deviceMemory < 4)) return; prewarmed = true;
  const todo = CHARS.filter(d => !ents[d.id]);
  const next = () => {
    const d = todo.shift(); if (!d) return;
    if (!ents[d.id] && SRC[d.id] && !csOpen) {
      try {
        const e = buildEnt(SRC[d.id]); ents[d.id] = e;
        e.m.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(mt => { if (mt && mt.map && R.initTexture) R.initTexture(mt.map); }); });
        e.m.visible = false; S.add(e.m); R.compile(S, cam); S.remove(e.m); e.m.visible = true;   // yashirin holda qo'shib, shaderlarni oldindan kompilyatsiya qilamiz
      } catch (x) { console.warn('[prewarm]', d.id, x); }
    }
    setTimeout(next, 2200);
  };
  setTimeout(next, 6000);
}
csGrid.addEventListener('click', e => { const b = e.target.closest('.cs-card'); if (b && csOpen) closeCarousel(b.dataset.id); });
csX.addEventListener('click', () => { if (csOpen && !csFirst) closeCarousel(null); });
function csKey(e) {
  if (e.code === 'Escape') { if (!csFirst) closeCarousel(null); return; }
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code); if (m && CHARS[+m[1] - 1]) closeCarousel(CHARS[+m[1] - 1].id);
}
chBtn.addEventListener('click', () => openCarousel(false));
/* Yuklash tugagach O'YNASH chiqadi. Tanlanmagan personaj modellari kerak bo'lganda qurladi (tanlash oynasida faqat rasm).
   Shahar personaj tanlanguncha CHIZILMAYDI (frame() da gameOn tekshiriladi). */
ltEl.innerHTML = 'Tayyor!' + loadWarn; $('#go').hidden = false;
ui.setEmotes(CATS); if (STRIKES.length) ui.setStrike(STRIKES[0].icon, STRIKES[0].label);
const contactsView = () => CONTACTS.map(c => { const b = botOf(c.id); return { id: c.id, name: c.name, icon: c.icon, kind: c.kind, online: true, sub: b ? (b.state === 'leave' ? 'ketyapti' : Math.round(Math.hypot(b.mv.x - mv.x, b.mv.z - mv.z)) + ' m · yaqin') : (c.id === curChar ? "o'zingiz" : 'shaharda') }; });
ui.setContacts(contactsView()); let subT = 0;

/* ---- boshqaruv: chap = yurish, o'ng = kamera ---- */
let sx = 0, sy = 0, sprint = false, sid = -1, lid = -1, bx = 0, by = 0, lx = 0, ly = 0; const key = {}, stEl = $('#st'), kn = $('#kn');
const R0 = 65;
addEventListener('pointerdown', e => {
  if (ui.isUI(e.target) || ui.phoneOpen) return;
  if (e.clientX < innerWidth*.45 && sid < 0) { sid = e.pointerId; bx = e.clientX; by = e.clientY; stEl.style.left = (bx-65)+'px'; stEl.style.bottom = (innerHeight-by-65)+'px'; }
  else if (lid < 0) { lid = e.pointerId; lx = e.clientX; ly = e.clientY; }
});
addEventListener('pointermove', e => {
  if (e.pointerId === sid) { let dx = e.clientX-bx, dy = e.clientY-by; const d = Math.hypot(dx, dy); if (d > R0) { dx *= R0/d; dy *= R0/d; } sx = dx/R0; sy = dy/R0; kn.style.transform = `translate(${dx}px,${dy}px)`; }
  else if (e.pointerId === lid) { yaw -= (e.clientX-lx)*.006; pit = Math.max(-.15, Math.min(1, pit+(e.clientY-ly)*.004)); lx = e.clientX; ly = e.clientY; }
});
const up = e => { if (e.pointerId === sid) { sid = -1; sx = sy = 0; kn.style.transform = ''; } if (e.pointerId === lid) lid = -1; };
addEventListener('pointerup', up); addEventListener('pointercancel', up);
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (csOpen) { csKey(e); return; }
  if (!gameOn) return;
  key[e.code] = 1; if (e.code === 'ShiftLeft') sprint = true;
  if (e.code === 'Space' || e.code === 'KeyJ') { e.preventDefault(); strike(); }
  else if (e.code === 'KeyR') { if (ui.radialOpen) ui.closeRadial(); else ui.openRadial(); }
  else if (e.code === 'KeyP') { if (ui.phoneOpen) ui.closePhone(); else ui.openPhone(); }
  else if (e.code === 'KeyT') phoneTap();
  else if (e.code === 'KeyF') toggleSit();
  else if (e.code === 'KeyM') radio.toggle();
  else if (e.code === 'KeyE') { if (carOn) exitCar(); else if (Math.hypot(car.x - mv.x, car.z - mv.z) < 5 && !mv.climbing && !sit) enterCar(); }
  else if (e.code === 'Escape') { ui.closeRadial(); if (ui.phoneOpen) ui.closePhone(); }
});
addEventListener('keyup', e => { key[e.code] = 0; if (e.code === 'ShiftLeft') sprint = false; });
addEventListener('contextmenu', e => e.preventDefault());

/* ---- asosiy sikl ---- */
const _pm = new THREE.Matrix4(), _fr = new THREE.Frustum(), _sp = new THREE.Sphere(), tgt = new THREE.Vector3(), back = new THREE.Vector3(), pp = new THREE.Vector3(), pl = new THREE.Vector3(), fpsEl = $('#fps'); let dbgT = 0, lastTn = 0, tUpd = 0, tRnd = 0, tBots = 0, maxDt = 0, spikes = 0, last = 0, fN = 0, fT = 0, camD = 3.0, phoneK = 0, talkK = 0, talkB = null; const tcp = new THREE.Vector3(), tcl = new THREE.Vector3();
/* f — o'rtacha FPS (0.5 s oynada), cpu — shu oynadagi kadrning CPU vaqti (ms). CPU kadr vaqtining >70% ini yesa — muammo CPU da:
   render aniqligini tushirish foyda bermaydi (faqat xiralashtiradi), shuning uchun faqat ko'rinish masofasi qisqartiriladi. */
function govern(f, t, cpu) {
  if (!ADAPT) return;
  if (f > qRef) qRef = Math.min(144, f); else qRef += (Math.max(24, f) - qRef) * .004;   // ekran yangilanish chastotasini taxminlaymiz (30/60/120 Hz)
  const ref = Math.max(30, Math.min(144, qRef)), lo = ref * .75, hi = ref * .93;
  if (t < govHold || document.hidden || csOpen || $('#ld').style.display !== 'none') { vLow = vHigh = 0; return; }
  const cpuBound = cpu > 1000 / Math.max(1, f) * .7;
  if (f < lo) {            // ~1 s past bo'lsa — keyingi (pastroq) pog'ona
    vHigh = 0;
    if (++vLow >= 2 && lvl < steps.length - 1) {
      vLow = 0; govHold = t + 1500;
      let i = lvl + 1; while (i < steps.length - 1 && (sameStep(steps[i], steps[lvl]) || (cpuBound && steps[i].v === steps[lvl].v))) i++;
      if (t - lastUp.t < 15000) banned[lastUp.l] = t + 90000;   // yaxshilanib ko'tarilgach darrov yana yomonlashdi — bu pog'onaga 90 s qaytmaymiz
      lvl = i; applyLvl(); saveLvl();
    }
  } else if (f >= hi) {    // ~8 s barqaror yaxshi bo'lsa — bitta pog'ona tiklanadi
    vLow = 0;
    if (++vHigh >= 16 && lvl > 0) {
      vHigh = 0; let i = lvl - 1; while (i > 0 && sameStep(steps[i], steps[lvl])) i--;
      if ((banned[i] || 0) > t) return;
      lastUp = { t, l: i }; govHold = t + 1500; lvl = i; applyLvl(); saveLvl();
    }
  } else vLow = vHigh = 0;
}
function heroStep(dt, mx, my, mag) {
  let ix = 0, iz = 0, spd = 0;
  if (mag > .1 && !mv.climbing) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw), dx = fx*-my+(-fz)*mx, dz = fz*-my+fx*mx, l = Math.hypot(dx, dz) || 1;
    ix = dx/l; iz = dz/l; spd = (sprint || mag > .75) ? 7 : 2.6;
  }
  sitTick(dt, mag); if (sit) { ix = iz = spd = 0; }
  /* harakat boshlansa: imo-ishora / holat bekor bo'ladi (kuchli zarba va qulflangan harakatdan tashqari) */
  if (act && mag > .3 && !act.slow && !act.lock) {
    if (STANDUP[act.name] && has(STANDUP[act.name])) playAct(STANDUP[act.name], { lock: true, loop: false });
    else if (act.holding) playAct(GETUP(act.name), { lock: true, loop: false });
    else clearAct();
  }
  if (act && act.lock) { if (!phoneMode && !act.loop && T - act.t0 >= act.dur - .04) clearAct(); ix = iz = spd = 0; }
  else if (act && act.slow) spd *= .25;
  const started = mv.step(dt, ix, iz, spd); WLD.limit(mv);
  if (started) clearAct();
  /* baland joydan tushish: yerga tushish / umbaloq */
  if (mv.landed > 9 && !act && !sit && !carOn) { if (mv.landed > 13 && mv.speed > 1 && has('Forward roll')) playAct('Forward roll', { lock: true, loop: false, speed: 1.1 }); else if (has('Jump land')) playAct('Jump land', { lock: true, loop: false }); }
  if (mv.climbing) face = lerpA(face, mv.pose.yaw, Math.min(1, dt * 14));
  else if (spd > 0 && !(act && act.lock)) face = lerpA(face, Math.atan2(ix, iz), Math.min(1, dt * 12));
  hero.position.set(mv.x, mv.y + sitDy, mv.z); hero.rotation.y = face;
  if (mv.climbing) climbAnim(mv, anim);
  else if (!act) { const sp = mv.speed; loco(!mv.grounded && mv.air > .25 ? LOCO.air : sp > 4.5 ? LOCO.run : sp > .4 ? LOCO.walk : LOCO.idle); }
  actTick();
}
document.addEventListener('visibilitychange', () => { last = 0; govHold = performance.now() + 2500; vLow = vHigh = 0; fN = 0; fT = 0; cpuMs = 0; cpuN = 0; });   // sahifaga qaytganda katta dt va "past FPS" noto'g'ri hisoblanmasin
function frame(t) {
  const c0 = performance.now();
  requestAnimationFrame(frame); const rawDt = last ? Math.min(1, (t-last)/1000) : .016, dt = Math.min(.05, rawDt); if (last && gameOn) { if (rawDt > maxDt) maxDt = rawDt; if (rawDt > .06 && rawDt < .8) spikes++; } last = t; T += dt; runLater();
  if (csOpen) return;      // tanlash oynasi ochiq: o'yin to'xtab turadi
  if (!gameOn) return;      // personaj tanlanmaguncha shahar na yangilanadi, na chiziladi
  let mx = 0, my = 0, mag = 0;
  if (!ui.phoneOpen) {
    mx = sx+((key.KeyD||key.ArrowRight)?1:0)-((key.KeyA||key.ArrowLeft)?1:0); my = sy+((key.KeyS||key.ArrowDown)?1:0)-((key.KeyW||key.ArrowUp)?1:0); mag = Math.min(1, Math.hypot(mx, my));
  }
  if (carOn) { driveStep(dt, mag > .08 ? mx : 0, mag > .08 ? my : 0); mv.x = car.x; mv.y = car.y; mv.z = car.z; hero.position.set(car.x, car.y, car.z); }
  else heroStep(dt, mx, my, mag);
  carSnd.update(dt, carOn, car.thr || 0, carOn ? car.v : 0, car.steer); radio.tick(dt);
  anim.update(dt); footTick();
  if (!carOn && mv.climbing) { hero.updateMatrixWorld(true); rig.apply(mv.pose); }
  else if (!carOn && sit && sitW > .001) { hero.updateMatrixWorld(true); rig.apply(sitPose); }
  for (const k of ['dumbbell', 'barbell', 'kettle']) { const gp = props[k]; if (gp && gp.visible && !carOn) gp.userData.upd(); }
  { const t0b = performance.now(); if (bots.length > 1) bots.sort(_bd);   // eng yaqin bot birinchi
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i]; b.ad = (b.ad || 0) + dt; b.af = (b.af || 0) + 1;
      const every = b.vis || b.state === 'greet' || b.state === 'hurt' ? 1 : (b.dist > 140 ? 8 : 4);   // ko'rinmagan bot kamdan-kam hisoblanadi
      if ((b.af + (b.k || 0)) % every === 0) {
        if (i === 0 || (b.ov || 0) >= 6 || performance.now() - t0b < BOT_MS) { b.update(Math.min(b.ad, .12)); b.ad = 0; b.ov = 0; } else b.ov = (b.ov || 0) + 1;   // byudjet tugadi — keyingi kadrga
      }
    }
    for (let i = bots.length - 1; i >= 0; i--) if (bots[i].gone) { disposeBot(bots[i]); bots.splice(i, 1); }
    tBots += performance.now() - t0b; }
  WLD.update(dt, mv.x, mv.z);
  /* mashina tugmasi */
  const cs = carOn ? 'out' : (!phoneMode && !mv.climbing && !sit && Math.hypot(car.x - mv.x, car.z - mv.z) < 5 ? 'in' : '');
  if (cs !== carBtnState) { carBtnState = cs; ui.showCar(cs !== '', cs === 'out' ? 'log-out' : 'car'); }
  /* skameyka tugmasi */
  { let sb = ''; if (sit) sb = sit.state === 'standing' ? '' : 'out';
    else if (!carOn && !phoneMode && !mv.climbing && mv.grounded) { if (T > sitChk) { sitChk = T + .15; sitNear = !!benchNear(1.7); } if (sitNear) sb = 'in'; }
    stn.classList.toggle('hidden', !(sit && sit.state === 'seated'));
    if (sb !== sitBtn) { sitBtn = sb; ui.showSit(sb !== '', sb === 'out' ? 'stand' : 'armchair'); } }
  if (T > subT) { subT = T + 1.2; if (ui.phoneOpen) ui.setContacts(contactsView()); }
  /* kamera */
  const bt = carOn ? 1.8 : 1.45, bd = carOn ? 7.5 : 3.0;
  if (carOn && lid < 0) yaw = lerpA(yaw, car.yaw, Math.min(1, dt * (Math.abs(car.v) > 1 ? 2.2 : .5)));
  phoneK += ((ui.phoneOpen ? 1 : 0) - phoneK) * Math.min(1, dt * 3.5);
  tgt.set(mv.x, mv.y+bt, mv.z); back.set(-Math.sin(yaw)*Math.cos(pit), Math.sin(pit), -Math.cos(yaw)*Math.cos(pit));
  const hd = WLD.rayHit(tgt, back, bd), want = Math.max(1, Math.min(bd, hd-.3)); camD += (want-camD)*Math.min(1, dt*(want < camD ? 30 : 4));
  cam.position.copy(tgt).addScaledVector(back, camD);
  if (phoneK > .002) {   // telefon ekrani: qahramon chapda, qo'lida telefon bilan, kamera oldidan
    const fx = Math.sin(face), fz = Math.cos(face);
    pp.set(mv.x + fx*2.5, mv.y + 1.45, mv.z + fz*2.5); pl.set(mv.x + fz*1.0, mv.y + 1.2, mv.z - fx*1.0);
    cam.position.lerp(pp, phoneK); tgt.lerp(pl, phoneK);
  }
  /* BOT KELIB GAPIRGANDA: kamera botning yuziga o'tadi; gap tugagach silliq qaytadi */
  { let tb = null; if (!carOn && !phoneMode && !sit && !ui.phoneOpen && !ui.radialOpen) for (const b of bots) if (b.state === 'greet' && !b.gone) { tb = b; break; }
    if (tb) talkB = tb;
    talkK += ((tb ? 1 : 0) - talkK) * Math.min(1, dt * (tb ? 4 : 3));
    if (talkB && (talkB.gone || talkK < .003)) { talkB = null; talkK = 0; }
    if (talkB && talkK > .003) {
      const m3 = talkB.mv, fx = Math.sin(talkB.face), fz = Math.cos(talkB.face), k = talkK * talkK * (3 - 2 * talkK);
      tcl.set(m3.x, m3.y + 1.55, m3.z);                                        // bot boshi
      tcp.set(m3.x + fx * 1.35 + fz * .35, m3.y + 1.6, m3.z + fz * 1.35 - fx * .35);   // yuz oldida, biroz yonda
      cam.position.lerp(tcp, k); tgt.lerp(tcl, k);
    } }
  cam.lookAt(tgt);
  /* KO'RINMAGANNI CHIZMASLIK: kamera ko'rmagan yoki uzoq botlar va mashina chizilmaydi (HD saqlanadi, qotmaydi) */
  cam.updateMatrixWorld(); _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
  { const bR = MOB ? 60 : 85;   // botlar faqat shu radiusda va kamera ko'rgan tomonda chiziladi/animatsiya qilinadi
    let rk = 0;
    for (const b of bots) {
      _sp.center.set(b.mv.x, b.mv.y + 1, b.mv.z); _sp.radius = 1.9; b.dist = cam.position.distanceTo(_sp.center); b.vis = b.dist < bR && _fr.intersectsSphere(_sp);
      if (b.vis) { rk++; if (rk > botCap && b.state !== 'greet') b.vis = false; else b.ae = Math.min(8, (rk <= 1 ? 1 : rk === 2 ? 2 : rk === 3 ? 3 : 4) * (1 + (botBad >> 1))); }   // yaqinlari silliq, uzoqlari siyrak; botCap dan ortig'i chizilmaydi
      b.grp.visible = b.vis;
    }
    if (T > dbgT) { dbgT = T + 1.5;   // diagnostika: chaqirilgan (sayr qilmayotgan) bot nega ko'rinmasligini aniqlash uchun
      for (const b of bots) if (!b.amb) { let nm = 0, nv = 0, mp = 0; b.mod.traverse(o => { if (o.isMesh) { nm++; if (o.visible) nv++; const ms = Array.isArray(o.material) ? o.material : [o.material]; if (ms[0] && ms[0].map && ms[0].map.image) mp++; } });
        console.log('[botdbg] ' + b.def.name + ' ' + b.state + ' vis=' + b.vis + ' grp=' + b.grp.visible + ' d=' + b.dist.toFixed(1) + ' bot=(' + b.mv.x.toFixed(1) + ',' + b.mv.y.toFixed(1) + ',' + b.mv.z.toFixed(1) + ') hero=(' + mv.x.toFixed(1) + ',' + mv.y.toFixed(1) + ',' + mv.z.toFixed(1) + ') mesh ' + nv + '/' + nm + ' tex ' + mp + ' scale ' + b.mod.scale.x.toFixed(3) + ' anim=' + b.anim.name()); } }
    _sp.center.set(car.x, car.y + .8, car.z); _sp.radius = 3.4; car.g.visible = carOn || (cam.position.distanceTo(_sp.center) < 150 && _fr.intersectsSphere(_sp)); }
  const tn = WLD.cull(cam.position, _fr);   // radiusdan tashqari shahar bo'laklari chizilmaydi
  w.follow(cam.position);   // osmon gumbazi kameraning shu kadrdagi o'rniga ergashadi (avval bir kadr orqada qolardi)
  const c1 = performance.now(); R.render(S, cam); const c2 = performance.now(); lastTn = tn; tUpd += c1 - c0; tRnd += c2 - c1;
  /* statistika: 0.5 s dan uzoq "qotish" (sahifa almashtirish, oyna ochilishi) o'rtachaga qo'shilmaydi — sifat bejiz tushmasin */
  if (rawDt < .5) { fN++; fT += rawDt; cpuMs += performance.now() - c0; cpuN++; }
  if (fT >= .5) { const f = fN/fT, cpu = cpuN ? cpuMs/cpuN : 0; const nF = Math.max(1, cpuN), u = tUpd / nF, r = tRnd / nF; fN = 0; fT = 0; cpuMs = 0; cpuN = 0; tUpd = 0; tRnd = 0; const bm = tBots / nF; tBots = 0; botGov(bm, t); const mx = Math.round(maxDt * 1000), sp = spikes, fd = WLD.takeFirst ? WLD.takeFirst() : 0; maxDt = 0; spikes = 0; lastFps = f; if (((t/500|0) & 1) === 0) fpsEl.textContent = Math.round(f)+' fps · '+R.domElement.width+'×'+R.domElement.height+' · '+(ADAPT ? 'L'+lvl : 'L0')+'\n'+R.info.render.calls+' dc · '+Math.round(R.info.render.triangles/1000)+'k/'+Math.round(triB/1000)+'k · bo\'lak '+lastTn+'/'+WLD.tileCount()+' · bot '+bots.filter(b => b.vis).length+'/'+botCap+' '+bm.toFixed(1)+'ms'+'\nlogika '+u.toFixed(1)+' ms · render '+r.toFixed(1)+' ms\nmaks '+mx+' ms · sakrash '+sp+' · yangi bo\'lak '+fd; govern(f, t, cpu); triGov(f, t); }
}
window.__game = { hero, mv, bots, car, ui, get anim() { return anim; }, get rig() { return rig; }, clips, WLD, selectChar, toggleSit, get sit() { return sit; }, strike, summon, dismiss, playAct, enterCar, exitCar, key, get act() { return act; }, get carOn() { return carOn; }, get yaw() { return yaw; }, set yaw(v) { yaw = v; }, set face(v) { face = v; }, T: () => T };
requestAnimationFrame(frame);
})();
