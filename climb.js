/* =====================================================================
   climb.js — Odamdek harakat: yurish, tushish va TO'SIQDAN TIRMASHIB / SAKRAB O'TISH
   (THREE ga bog'liq emas: faqat sonlar. Qahramon ham, botlar ham shuni ishlatadi.)

   W (dunyo) quyidagilarni berishi kerak:
     W.floor(x,z,y)        — oyoq y da turgan odam uchun tayanch balandligi (yer yoki to'siq usti), yer yo'q bo'lsa NaN
     W.ground(x,z)         — sof yer balandligi
     W.obst(x,z,out)       — katakda to'siq bormi (out.hi / out.lo = eng baland / eng past nuqta)
     W.solid(x,z,r,y)      — bu joyda doira to'siqqa tegadimi (bino ham)
     W.collide(p,r,y)      — p.x, p.z ni to'siqdan chiqaradi

   Harakat turlari (to'siq balandligi h = tepasi − oyoq):
     h < 0.5 m      — oddiy qadam (zinapoya, chekka tosh): o'zi chiqadi
     0.5 … 1.45 m   — VAULT (ingichka: skameyka, past devor — qo'l tayab, oyoqni oshirib sakraydi)
                      yoki MOUNT (keng: qo'llab, tizza bilan ustiga chiqadi)
     1.45 … 2.5 m   — CLIMB (sakrab chekkasidan ushlaydi, oyoqlari devorga tiralib tortilib chiqadi;
                      ingichka bo'lsa narigi tomonga oshib tushadi, keng bo'lsa ustida turadi)
     > 2.5 m        — o'tib bo'lmaydi
   ===================================================================== */
(function (G) {
'use strict';
const STEP = .5, HEAD = 1.7, REACH = 2.5, GRAV = 24, ARM_H = 1.9;   // ARM_H: osilganda oyoq ostidan qo'l ushlagan joygacha (m)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const AHEAD_D = [.12, .3, .55], AHEAD_L = [0, .2, -.2];

/* Kalitlar bo'yicha silliq (Hermit) interpolyatsiya: K = [[t, qiymat], ...] */
function spl(K, t) {
  const n = K.length; if (t <= K[0][0]) return K[0][1]; if (t >= K[n - 1][0]) return K[n - 1][1];
  let i = 1; while (t > K[i][0]) i++;
  const p0 = K[Math.max(0, i - 2)], p1 = K[i - 1], p2 = K[i], p3 = K[Math.min(n - 1, i + 1)], dt = p2[0] - p1[0], u = (t - p1[0]) / dt;
  const m1 = (p2[1] - p0[1]) / ((p2[0] - p0[0]) || 1), m2 = (p3[1] - p1[1]) / ((p3[0] - p1[0]) || 1), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p1[1] + (u3 - 2 * u2 + u) * dt * m1 + (-2 * u3 + 3 * u2) * p2[1] + (u3 - u2) * dt * m2;
}
const lin = (K, t) => {   // chiziqli (og'irlik uchun, 0..1)
  const n = K.length; if (t <= K[0][0]) return K[0][1]; if (t >= K[n - 1][0]) return K[n - 1][1];
  let i = 1; while (t > K[i][0]) i++; const a = K[i - 1], b = K[i]; return lerp(a[1], b[1], (t - a[0]) / (b[0] - a[0]));
};


/* ---------- Haqiqiy animatsiya (The_Adventurer_1.glb: "Climb up ledge", "Vault over obstacle") ----------
   Klip joyida turadi (ildiz siljishi olib tashlangan) — ildizni biz siljitamiz. "Climb up ledge" klipida qo'llar
   to'siq chekkasida; qo'l balandligi/oldinga masofasi klipdan (FK orqali) o'lchab olingan (0.1 s qadam, Adventurer birligida).
   S = personaj o'lchami / Adventurer o'lchami (cfg.S). Qo'l chekkada turishi uchun ildiz y = T − qo'lY·S. */
const LH = { y: [2.047, 1.971, 1.895, 1.82, 1.744, 1.668, 1.592, 1.565, 1.525, 1.471, 1.398, 1.322, 1.246, 1.171, 1.095, 1.012, 1.044, 1.071, 1.028, 1.073, 1.17, 1.246, 1.235, 1.174, 1.131, 1.092, 1.051, 1.001, 0.936], z: [0.222, 0.2, 0.178, 0.156, 0.135, 0.113, 0.091, 0.075, 0.103, 0.162, 0.156, 0.135, 0.113, 0.091, 0.069, 0.042, 0.047, 0.067, 0.062, 0.105, 0.169, 0.215, 0.221, 0.196, 0.171, 0.154, 0.148, 0.144, 0.131] }, LSTEP = .1, LDUR = 2.8, LREL = 1.9;   // LREL: qo'l chekkadan qo'yib yuboriladigan vaqt
const tab = (A, tau) => { const i = clamp(Math.floor(tau / LSTEP), 0, A.length - 2); return lerp(A[i], A[i + 1], clamp(tau / LSTEP - i, 0, 1)); };
const sm01 = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
function clipTracks(p) {
  const cfg = p.cfg, S = cfg.S || 1, T = p.T, y0 = p.y0, h = T - y0, a0 = p.a0, D = p.D, cl = cfg.clips || {}, air = cfg.air || 'Jump';
  const K = { type: p.type, clipMode: true, pole: 'vault', hw: [[0, 0]], fw: [[0, 0]], ha: [[0, 0]], side: [[0, 0]], pitch: [[0, 0]], a: [], y: [] };
  if (p.type === 'vault' || p.type === 'mount') {
    if (!cl.vault) return null;
    const d = 1.2, land = p.type === 'vault', endA = land ? D + .6 : .55, endY = land ? p.land.y : T, b = clamp(h - 1.0 * S + .05, 0, .6);
    K.dur = d; K.endAt = land ? 'land' : 'top'; K.seq = [{ t: 0, clip: 'Vault over obstacle', fade: .12 }];
    const bump = [[0, 0], [.3, .8], [.5, 1], [.7, .7], [.9, .2], [1.2, 0]];
    for (const tau of [0, .15, .3, .45, .6, .75, .9, 1.05, d]) {
      let y;
      if (land) y = lerp(y0 + b * lin(bump, tau), endY, sm01((tau - .6) / .6));
      else y = y0 + (T - y0) * sm01((tau - .1) / .65);
      K.y.push([tau, y]);
    }
    K.a = [[0, a0], [.3, a0 * .7], [.6, .15], [.9, lerp(.15, endA, .55)], [d, endA]];
    return K;
  }
  /* climb: osilib, tortilib chiqish */
  if (!cl.ledge) return null;
  const rel = h / S, top = p.end ? p.end === 'top' : !!p.top, topA = top ? .55 : Math.max(.1, Math.min(.3, D * .5));   // p.end (planFor qarori): 'over' bo'lsa narigi tomonga tushadi (avval p.top bo'yicha edi — ingichka devor ustida qolib ketardi)
  let tS = 0, pre = 0;
  if (rel <= LH.y[0]) { tS = 1.5; for (let i = 0; i <= 15; i++) if (LH.y[i] <= rel) { tS = i > 0 ? (i - 1) * LSTEP + LSTEP * (LH.y[i - 1] - rel) / (LH.y[i - 1] - LH.y[i]) : 0; break; } }
  else pre = .3;                                   // juda baland: avval sakrab osiladi
  const yAt = tau => tau <= LREL ? T - tab(LH.y, tau) * S : T - tab(LH.y, LREL) * S * Math.pow(1 - clamp((tau - LREL) / (LDUR - LREL), 0, 1), 2);
  const a1 = .1 - tab(LH.z, LREL) * S;
  const aAt = tau => tau <= LREL ? .1 - tab(LH.z, tau) * S : lerp(a1, topA, sm01((tau - LREL) / (LDUR - LREL)));
  const tEnd = pre + (LDUR - tS);
  K.seq = pre > 0 ? [{ t: 0, clip: air, loop: true, fade: .12 }, { t: pre, clip: 'Climb up ledge', from: 0, fade: .1 }] : [{ t: 0, clip: 'Climb up ledge', from: tS, fade: .12 }];
  K.a.push([0, a0]); K.y.push([0, y0]);
  if (pre > 0) { K.a.push([pre, aAt(0)]); K.y.push([pre, yAt(0)]); }
  else { K.a.push([.2, aAt(tS + .2)]); K.y.push([.2, Math.max(y0, yAt(tS + .2))]); }
  for (let k = Math.floor((tS + (pre > 0 ? 0 : .2)) / LSTEP) + 1; k * LSTEP < LDUR - 1e-6; k++) { const tau = k * LSTEP; K.a.push([pre + tau - tS, aAt(tau)]); K.y.push([pre + tau - tS, yAt(tau)]); }
  K.a.push([tEnd, topA]); K.y.push([tEnd, T]);
  K.dur = tEnd; K.endAt = top ? 'top' : 'land';
  if (!top) { if (!p.land) return null; K.dur = tEnd + .5; K.seq.push({ t: tEnd, clip: air, loop: true, fade: .1 }); K.a.push([K.dur, D + .6]); K.y.push([K.dur, p.land.y]); }
  return K;
}

/* ---------- Tirmashish rejasi: vaqt bo'yicha poza ---------- */
function tracks(p) {
  if (p.cfg && p.cfg.clips) { const KC = clipTracks(p); if (KC) return KC; }   // animatsiya klipi bor — shuni ishlatamiz; bo'lmasa IK (quyida)
  const T = p.T, y0 = p.y0, h = T - y0, a0 = p.a0, D = p.D, K = {};
  K.type = p.type;
  if (p.type === 'climb') {
    const yh = Math.max(y0, T - ARM_H), over = p.end === 'over';
    K.dur = over ? 2.0 : 1.6;
    K.a = [[0, a0], [.28, -.3], [.55, -.28], [.95, -.16], [1.25, .12], [1.45, .3], [1.6, over ? Math.min(.35, D * .5) : .55]];
    K.y = [[0, y0], [.28, yh], [.55, yh], [.95, Math.max(y0, T - 1.45)], [1.25, Math.max(y0, T - 1.0)], [1.45, T - .5], [1.6, over ? T - .35 : T]];
    K.pitch = [[0, 0], [.28, .1], [.95, .28], [1.25, .38], [1.6, over ? .25 : 0]];
    K.hw = [[0, 0], [.1, 0], [.3, 1], [1.32, 1], [1.5, 0]];
    K.ha = [[0, -.04], [.95, -.04], [1.25, .14], [1.6, .2]];
    K.fw = [[0, 0], [.38, 0], [.58, 1], [1.2, 1], [1.4, over ? 0 : 0]];
    K.fa = -.17; K.scr = true; K.pole = 'hang'; K.top = true;
    if (over) {   // ingichka: ustidan oshib narigi tomonga tushadi (oyoqni oshiradi)
      K.a.push([1.8, D + .5], [2.0, D + .6]); K.y.push([1.8, p.land.y + .35], [2.0, p.land.y]);
      K.pitch.push([2.0, -.05]);
    }
  } else if (p.type === 'vault') {
    K.dur = clamp(.62 + h * .22, .72, .95);
    const d = K.dur;
    K.a = [[0, a0], [d * .26, -.25], [d * .52, Math.min(D * .5, .9) - .05], [d * .78, D + .45], [d, D + .6]];
    K.y = [[0, y0], [d * .26, Math.max(y0, T - .8)], [d * .52, T - .55], [d * .78, p.land.y + .25], [d, p.land.y]];
    K.pitch = [[0, 0], [d * .26, 1.1], [d * .52, .9], [d * .78, .3], [d, -.04]];
    K.hw = [[0, 0], [d * .1, 0], [d * .26, 1], [d * .44, 1], [d * .58, 0]];
    K.ha = [[0, .05], [d, .05]];
    K.fw = [[0, 0]]; K.side = [[0, 0], [d * .3, 0], [d * .52, .5], [d * .7, .25], [d, 0]]; K.pole = 'vault';
  } else {   // mount: ustiga chiqib turadi
    K.dur = clamp(.5 + h * .3, .6, .95);
    const d = K.dur;
    K.a = [[0, a0], [d * .25, -.22], [d * .55, .02], [d, .55]];
    K.y = [[0, y0], [d * .25, Math.max(y0, T - .85)], [d * .55, T - .7], [d * .8, T - .25], [d, T]];
    K.pitch = [[0, 0], [d * .3, 1.0], [d * .6, .9], [d * .85, .3], [d, 0]];
    K.hw = [[0, 0], [d * .12, 0], [d * .3, 1], [d * .58, 1], [d * .78, 0]];
    K.ha = [[0, .02], [d, .22]];
    K.fw = [[0, 0], [d * .4, 0], [d * .58, 1], [d * .88, 0]]; K.fa = .14; K.scr = false; K.pole = 'vault'; K.top = true;
  }
  return K;
}
/* t (s) momentidagi poza: ildiz (oyoq) o'rni, qo'l/oyoq IK nishonlari (dunyo koordinatasida) va og'irliklari */
function pose(p, K, t, o) {
  const f = p.f, s = p.s, a = spl(K.a, t), y = spl(K.y, t), T = p.T;
  o.x = p.Fx + f.x * a; o.z = p.Fz + f.z * a; o.y = y; o.yaw = p.yaw; o.pitch = spl(K.pitch, t);
  o.t = t; o.dur = K.dur; o.pole = K.pole;
  if (K.seq) { let si = 0; for (let j = 0; j < K.seq.length; j++) if (t >= K.seq[j].t - 1e-6) si = j; const e = K.seq[si]; o.clip = { i: si, name: e.clip, t: (e.from || 0) + (t - e.t), loop: !!e.loop, fade: e.fade }; } else o.clip = null;
  const hw = clamp(lin(K.hw, t), 0, 1), ha = spl(K.ha, t), lat = K.type === 'vault' ? .26 : .22;
  o.hw = hw;
  o.hL[0] = p.Fx + f.x * ha + s.x * lat; o.hL[1] = T + .02; o.hL[2] = p.Fz + f.z * ha + s.z * lat;
  o.hR[0] = p.Fx + f.x * ha - s.x * lat; o.hR[1] = T + .02; o.hR[2] = p.Fz + f.z * ha - s.z * lat;
  // oyoqlar
  const fw = clamp(lin(K.fw, t), 0, 1); o.fwL = fw; o.fwR = fw;
  if (K.type === 'vault') {   // oyoqlar bir yonga oshiriladi (yon sakrash)
    const sd = spl(K.side, t); o.fwL = o.fwR = 0; o.side = sd;
  } else o.side = 0;
  if (fw > 0 && K.fa !== undefined) {
    if (K.scr) {          // devorda: oyoqlar navbatma-navbat tayanadi
      const sw = Math.sin(t * 10), rise = clamp((t - .95) / .3, 0, 1);
      const fx = p.Fx + f.x * K.fa, fz = p.Fz + f.z * K.fa;
      o.fL[0] = fx + s.x * .1; o.fL[2] = fz + s.z * .1; o.fL[1] = y + .42 + .13 * sw;
      const ty = T + .1, tx = p.Fx + f.x * .16 - s.x * .08, tz = p.Fz + f.z * .16 - s.z * .08;   // o'ng oyoq tepaga qadam qo'yadi
      o.fR[0] = lerp(fx - s.x * .1, tx, rise); o.fR[2] = lerp(fz - s.z * .1, tz, rise); o.fR[1] = lerp(y + .42 - .13 * sw, ty, rise);
      o.fwL = fw * (1 - clamp((t - 1.3) / .15, 0, 1));
    } else {              // mount: o'ng oyoq ustiga qo'yiladi
      o.fR[0] = p.Fx + f.x * K.fa - s.x * .08; o.fR[2] = p.Fz + f.z * K.fa - s.z * .08; o.fR[1] = T + .08; o.fwL = 0;
    }
  }
  return o;
}
const newPose = () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, t: 0, dur: 1, hw: 0, fwL: 0, fwR: 0, side: 0, clip: null, pole: 'hang', hL: [0, 0, 0], hR: [0, 0, 0], fL: [0, 0, 0], fR: [0, 0, 0] });

/* ---------- Harakatlanuvchi (qahramon / bot) ---------- */
class Mover {
  constructor(W, o) {
    this.W = W; this.r = (o && o.r) || .35; this.x = 0; this.y = 0; this.z = 0; this.vy = 0; this.face = 0;
    this.grounded = true; this.air = 0; this.mode = 'walk'; this.speed = 0; this.blockT = 0; this.cool = 0; this.cl = null; this.landed = 0; this.moved = 0;
    this._o = { hi: 0, lo: 0 }; this.pose = newPose(); this.plan = null; this.ok = !o || o.climb !== false; this.lastPlan = null; this.cfg = (o && o.cfg) || null; this._ci = -1;   // cfg = { clips: {vault, ledge}, S, air } — animatsiya klipi bilan tirmashish
  }
  place(x, y, z) { this.x = x; this.y = y; this.z = z; this.vy = 0; this.grounded = true; this.mode = 'walk'; this.cl = null; this.air = 0; }
  /* (ix,iz) — birlik yo'nalish (yoki 0), speed — m/s. Qaytaradi: true = tirmashish boshlandi */
  step(dt, ix, iz, speed) {
    this.landed = 0; this.cool = Math.max(0, this.cool - dt);
    if (this.mode === 'climb') { this._climb(dt); return false; }
    const W = this.W, moving = speed > 0 && (ix || iz);
    let started = false; this.moved = 0;
    if (moving) {
      const x0 = this.x, z0 = this.z, n = Math.max(1, Math.ceil(speed * dt / .2));
      for (let i = 0; i < n; i++) { this.x += ix * speed * dt / n; this.z += iz * speed * dt / n; W.collide(this, this.r, this.y); }
      this.moved = Math.hypot(this.x - x0, this.z - z0) / (speed * dt);
    }
    this.speed = moving ? speed * Math.min(1, this.moved + .05) : 0;
    /* tik harakat */
    const g = W.floor(this.x, this.z, this.y);
    if (g === g) {
      if (this.grounded) {
        if (g < this.y - .4) { this.grounded = false; this.vy = 0; this.air = 0; }
        else this.y += (g - this.y) * Math.min(1, dt * 18);
      }
      if (!this.grounded) {
        this.vy -= GRAV * dt; this.y += this.vy * dt; this.air += dt;
        if (this.y <= g) { this.landed = -this.vy; this.y = g; this.vy = 0; this.grounded = true; this.air = 0; }
      }
    }
    /* to'siqqa tirmashish: yo'nalish bo'yicha to'siq bor va unga bosib turibdi */
    if (this.ok && moving && this.grounded && this.cool <= 0) {
      if (this.ahead(ix, iz)) { this.blockT += dt; if (this.blockT > .09 && this.begin(ix, iz)) { started = true; this.blockT = 0; } }
      else this.blockT = 0;
    } else this.blockT = 0;
    return started;
  }
  blk(x, z) { const o = this._o; return this.W.obst(x, z, o) && o.hi - this.y > STEP && o.lo - this.y < HEAD; }
  ahead(ix, iz) {   // oldinda 0.7 m ichida to'siq bormi (massivlar har kadrda yangidan yaratilmaydi — GC qotishi bo'lmasin)
    const sx = iz, sz = -ix, r = this.r;
    for (let a = 0; a < 3; a++) { const d = r + AHEAD_D[a]; for (let b = 0; b < 3; b++) { const l = AHEAD_L[b]; if (this.blk(this.x + ix * d + sx * l, this.z + iz * d + sz * l)) return true; } }
    return false;
  }
  /* Rejalashtirish: to'siqni o'lchaydi, tur va tushish joyini tanlaydi. null = chiqib bo'lmaydi */
  begin(ix, iz) {
    const p = this.planFor(ix, iz); this.lastPlan = p; if (!p) { this.cool = .35; return false; }
    p.cfg = this.cfg; const K = tracks(p); this._ci = -1; this.cl = { p, K, t: 0 }; pose(p, K, 0, this.pose); this.mode = 'climb'; this.grounded = false; this.vy = 0; this.plan = p;
    return true;
  }
  planFor(ix, iz) {
    const W = this.W, o = this._o, y = this.y;
    let l = Math.hypot(ix, iz); if (l < 1e-6) return null; let fx = ix / l, fz = iz / l;
    /* 1) devorga kirish nuqtasi */
    let tw = -1; for (let t = .1; t <= 1.3; t += .05) if (this.blk(this.x + fx * t, this.z + fz * t)) { tw = t; break; }
    if (tw < 0) { for (const lat of [.2, -.2]) { for (let t = .1; t <= 1.3; t += .05) if (this.blk(this.x + fx * t + fz * lat, this.z + fz * t - fx * lat)) { tw = t; break; } if (tw >= 0) break; } if (tw < 0) return null; }
    const qx = this.x + fx * tw, qz = this.z + fz * tw;
    /* 2) devor normali: atrofdagi band kataklarning og'irlik markazidan hero tomonga */
    let cx = 0, cz = 0, cn = 0;
    for (let dj = -4; dj <= 4; dj++) for (let di = -4; di <= 4; di++) { const x = qx + di * .25, z = qz + dj * .25; if (this.blk(x, z)) { cx += x - qx; cz += z - qz; cn++; } }
    if (cn > 3) { const m = Math.hypot(cx, cz) / cn; if (m > .08) { const nx = cx / cn / m, nz = cz / cn / m; if (nx * fx + nz * fz > .5) { fx = nx; fz = nz; } } }   // devor tomon qaragan birlik vektor (oldingisidan unchalik farq qilmasa)
    const f = { x: fx, z: fz }, s = { x: fz, z: -fx };
    const dist = (qx - this.x) * fx + (qz - this.z) * fz;           // hero → devor yuzasi (f bo'yicha)
    const Fx = this.x + fx * dist, Fz = this.z + fz * dist, a0 = -dist;
    /* 3) tepa balandligi T (qo'l ushlaydigan joy) */
    let T = -1e9;
    for (const dd of [.08, .25, .45]) for (const lat of [0, .2, -.2]) { const x = Fx + fx * dd + s.x * lat, z = Fz + fz * dd + s.z * lat; if (W.obst(x, z, o) && o.hi - y > STEP && o.hi > T) T = o.hi; }
    if (T < -1e8) return null;
    const h = T - y; if (h < STEP || h > REACH) return null;
    /* 4) chuqurlik D: tepa yuzasi qanchalik davom etadi */
    let D = 4;
    for (let a = .25; a <= 4; a += .25) {
      /* tepa yuzasi to'siqning o'zi: katakning pasti odam boshidan baland bo'lsa ham (baland devor ichki kataklari faqat tepa yuzadan iborat), uning balandligi T ga yaqin bo'lsa to'siq hisoblanadi */
      const x = Fx + fx * a, z = Fz + fz * a; let top; if (W.obst(x, z, o) && (o.lo - y < HEAD || o.hi >= T - .45)) top = o.hi; else { top = W.ground(x, z); if (!(top === top)) top = -1e9; }
      if (top < T - .45) { D = a - .125; break; }
    }
    /* 5) tushish va tepada turish joylari */
    const land = (a) => { const x = Fx + fx * a, z = Fz + fz * a, yl = W.floor(x, z, T); if (!(yl === yl) || T - yl > 3.2 || W.solid(x, z, this.r, yl)) return null; return { x, z, y: yl }; };
    const topAt = (a) => { const x = Fx + fx * a, z = Fz + fz * a, yt = W.floor(x, z, T - .15); if (!(yt === yt) || Math.abs(yt - T) > .5 || W.solid(x, z, .3, yt)) return null; return { x, z, y: yt }; };
    let type, end = 'top', L = null, S = null;
    if (D <= 1.7) L = land(D + .6);
    if (D >= .8) S = topAt(.55);
    if (h < 1.45) { if (D <= 1.7 && L) type = 'vault'; else if (S) type = 'mount'; else return null; }
    else { type = 'climb'; if (D <= 1.7 && L) end = 'over'; else if (S) end = 'top'; else return null; }
    return { type, end, f, s, Fx, Fz, a0, T, y0: y, D, yaw: Math.atan2(fx, fz), land: L, top: S, h };
  }
  _climb(dt) {
    const c = this.cl; c.t += dt; const t = Math.min(c.t, c.K.dur), P = pose(c.p, c.K, t, this.pose);
    this.x = P.x; this.z = P.z; this.y = P.y; this.face = c.p.yaw; this.speed = 0;
    if (c.t >= c.K.dur) {
      const p = c.p, e = c.K.endAt ? (c.K.endAt === 'land' ? p.land : p.top) : ((p.type === 'vault' || p.end === 'over') ? p.land : p.top);
      this.x = e.x; this.z = e.z; this.y = e.y; this.vy = 0; this.grounded = true; this.mode = 'walk'; this.cl = null; this.cool = .25; this.done = (this.done || 0) + 1;
    }
  }
  get climbing() { return this.mode === 'climb'; }
}

const API = { Mover, tracks, clipTracks, pose, newPose, spl, lin, STEP, HEAD, REACH };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.XonaClimb = API;
})(typeof window !== 'undefined' ? window : globalThis);
