/* =====================================================================
   worlds.js — XONA: SAN FRANCISCO
   Faqat San Francisco dunyosi (Old Bar binosi va bar ichi olib tashlangan).

     const WLD = XonaWorlds.create({THREE, GLTFLoader, scene, renderer, camera, sf});
     WLD.load('sf')                   — dunyoni fonda yuklaydi (Promise)
     WLD.st(name)                     — {state:'idle'|'loading'|'ready'|'error', prog}
     WLD.enter('sf')                  — dunyoga kiradi; w.at = kelish joyi
     WLD.update(dt, hx, hz)           — har kadrda
     WLD.setView(k)                   — ko'rinish masofasi koeffitsienti
     WLD.collide(p, r) / rayHit(...)  — to'qnashuv
     WLD.ground(x, z) / limit(p)      — yer balandligi / dunyo chegarasi

   Eng ko'p o'zgartiriladigan joylar (faylning boshida):
     SF_SHIFT                — SF modelini koordinata boshiga yaqinlashtirish
     SF_PREFER / SF_LOOK     — SF da tushish joyi va qarash yo'nalishi
   ===================================================================== */
(function () {
'use strict';

/* ---------- SOZLAMALAR ---------- */
const SF_SHIFT = [-172, -42, 0];    // SF modeli shu qiymatga siljitiladi (shahar markazi ~ (0,0), ko'cha ~ 0 m)
const SF_GRID = { x0: -390, z0: -568, w: 782, h: 1136, cell: 1 };   // yer balandligi xaritasi (siljitilgan koordinatada)
const SF_PREFER = [53, 225];        // SF da tushish uchun ma'qul joy (City Hall shimoli)
const SF_LOOK = [53, 315];          // (zaxira) tushganda qaraladigan nuqta
const SF_SKIP = /LOD|Collider|Coin|Zone_|Flash|Radar|Crashable|Trial|Island/i;       // ko'rinmas/yordamchi/past sifatli nusxalar
const SF_GROUND = /Road|Pavement|Terrain|Grass|Rampa|Lombard|Ground/i;               // yurish mumkin bo'lgan yuzalar
const SF_NOGROUND = /Border|Bridge|Island|Water|Plank/i;
const SF_SOLID = /^(Building|House|Houses|City_?Hall|Workshop|Wall)/i;               // to'qnashuvli binolar
const SF_TRUNK = /Trunk/i;                                                           // daraxt tanasi (faqat poydevori)
const SF_GRASSMAT = /Grass/i;                                                         // o't materiali: yashil maydon (Border_xx_02 ham) — YURILADIGAN yer
const SF_HEDGE = /Hedge/i;                                                            // buta/to'siq: yer EMAS, to'siq
const SF_LOWOBS = /^(Bench|Pot|Border|Wall|Lombard_Hedge|Hedge)/i;                    // past/o'rta to'siqlar (skameyka, tosh chekka, past devor, buta)
const SOLID_MIN_H = 2.4;      // shundan baland bino/devor = o'tib bo'lmaydigan "qattiq" (footprint orqali)
const STEP_H = .5;            // shuncha balandlikka odam qadam bilan chiqadi (zinapoya, chekka)
const HEAD_H = 1.7;           // bundan balandda osilib turgan narsa (shox) yo'lni to'smaydi
const OB = .5;                // to'siq xaritasi katagi (m)

/* ---------- Yordamchilar ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const tick = () => new Promise(r => setTimeout(r, 0));
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/* Vaqtni bo'lib ishlash: og'ir ishlar o'yinni qotirmasligi uchun har ~10 ms da kadrga qaytadi */
function slicer(budget) {
  let t0 = performance.now();
  return async () => { if (performance.now() - t0 > (budget || 10)) { await tick(); t0 = performance.now(); return true; } return false; };
}

/* Qavariq qobiq (XZ tekisligi): aylanib turgan binolar uchun aniqroq to'qnashuv */
function hull2d(P, vo, nv) {
  const ids = new Array(nv);
  for (let i = 0; i < nv; i++) ids[i] = vo + i;
  ids.sort((a, b) => (P[a * 3] - P[b * 3]) || (P[a * 3 + 2] - P[b * 3 + 2]));
  const pts = []; let lx = NaN, lz = NaN;
  for (const i of ids) {
    const x = P[i * 3], z = P[i * 3 + 2];
    if (Math.abs(x - lx) < .01 && Math.abs(z - lz) < .01) continue;
    pts.push(x, z); lx = x; lz = z;
  }
  const n = pts.length / 2;
  if (n < 3) return new Float32Array(pts);
  const cr = (o, a, b) => (pts[2 * a] - pts[2 * o]) * (pts[2 * b + 1] - pts[2 * o + 1]) - (pts[2 * a + 1] - pts[2 * o + 1]) * (pts[2 * b] - pts[2 * o]);
  const H = [];
  for (let i = 0; i < n; i++) { while (H.length >= 2 && cr(H[H.length - 2], H[H.length - 1], i) <= 0) H.pop(); H.push(i); }
  const t = H.length + 1;
  for (let i = n - 2; i >= 0; i--) { while (H.length >= t && cr(H[H.length - 2], H[H.length - 1], i) <= 0) H.pop(); H.push(i); }
  H.pop();
  const out = new Float32Array(H.length * 2);
  for (let j = 0; j < H.length; j++) { out[2 * j] = pts[2 * H[j]]; out[2 * j + 1] = pts[2 * H[j] + 1]; }
  return out;
}
function polyArea(P) {
  let s = 0; const n = P.length / 2;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; s += P[2 * i] * P[2 * j + 1] - P[2 * j] * P[2 * i + 1]; }
  return Math.abs(s) / 2;
}

/* ---------- To'qnashuv to'ri (8 m katakli) ---------- */
const GS = 8;
function polyPush(c, p, r) {            // doira (p, r) ni qavariq ko'pburchak (c.poly) dan chiqarib yuboradi
  const P = c.poly, n = P.length / 2;
  let bd = Infinity, bx = 0, bz = 0, inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = P[2 * i], zi = P[2 * i + 1], xj = P[2 * j], zj = P[2 * j + 1];
    if (((zi > p.z) !== (zj > p.z)) && (p.x < (xj - xi) * (p.z - zi) / (zj - zi) + xi)) inside = !inside;
    const ex = xi - xj, ez = zi - zj, l2 = ex * ex + ez * ez;
    let t = l2 > 0 ? ((p.x - xj) * ex + (p.z - zj) * ez) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = xj + ex * t, qz = zj + ez * t, d = (p.x - qx) * (p.x - qx) + (p.z - qz) * (p.z - qz);
    if (d < bd) { bd = d; bx = qx; bz = qz; }
  }
  const d = Math.sqrt(bd);
  if (inside) {
    let nx = bx - p.x, nz = bz - p.z; const l = Math.hypot(nx, nz);
    if (l > 1e-6) { nx /= l; nz /= l; } else { nx = 1; nz = 0; }
    p.x = bx + nx * r; p.z = bz + nz * r;
  } else if (d < r) {
    const nx = (p.x - bx) / d, nz = (p.z - bz) / d; p.x = bx + nx * r; p.z = bz + nz * r;
  }
}
class Cols {
  constructor(THREE) { this.T = THREE; this.g = new Map(); this.stamp = 0; if (THREE) { this.ray = new THREE.Ray(); this.tmp = new THREE.Vector3(); } }
  key(a, b) { return (a + 8192) * 16384 + (b + 8192); }
  /* c = {x0,x1,z0,z1,y0,y1,cb,poly}: cb = kamera ham to'siladimi; poly = qavariq ko'pburchak (ixtiyoriy) */
  add(c) {
    c.st = 0;
    if (c.cb && this.T) c.box = new this.T.Box3(new this.T.Vector3(c.x0, c.y0, c.z0), new this.T.Vector3(c.x1, c.y1, c.z1));
    for (let gx = Math.floor(c.x0 / GS); gx <= Math.floor(c.x1 / GS); gx++)
      for (let gz = Math.floor(c.z0 / GS); gz <= Math.floor(c.z1 / GS); gz++) {
        const k = this.key(gx, gz); let a = this.g.get(k); if (!a) this.g.set(k, a = []); a.push(c);
      }
  }
  collide(p, r = .45) {
    const ax = Math.floor((p.x - r) / GS), bx = Math.floor((p.x + r) / GS), az = Math.floor((p.z - r) / GS), bz = Math.floor((p.z + r) / GS);
    for (let gx = ax; gx <= bx; gx++) for (let gz = az; gz <= bz; gz++) {
      const a = this.g.get(this.key(gx, gz)); if (!a) continue;
      for (const c of a) {
        if (p.x < c.x0 - r || p.x > c.x1 + r || p.z < c.z0 - r || p.z > c.z1 + r) continue;
        if (c.poly) { polyPush(c, p, r); continue; }
        const x = Math.max(c.x0, Math.min(p.x, c.x1)), z = Math.max(c.z0, Math.min(p.z, c.z1)), dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
        if (d < r) {
          if (d > 0) { p.x += dx / d * (r - d); p.z += dz / d * (r - d); }
          else {   // quti ichida: eng yaqin tomonga chiqaramiz
            const l = p.x - c.x0, rr = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rr, t, b);
            if (m === l) p.x = c.x0 - r; else if (m === rr) p.x = c.x1 + r; else if (m === t) p.z = c.z0 - r; else p.z = c.z1 + r;
          }
        }
      }
    }
  }
  hit(x, z, r) { const q = { x, z }; this.collide(q, r); return Math.abs(q.x - x) > 1e-6 || Math.abs(q.z - z) > 1e-6; }
  rayHit(o, d, len) {      // kamera devorga kirib ketmasin
    let best = Infinity; this.stamp++;
    this.ray.origin.copy(o); this.ray.direction.copy(d);
    for (let t = 0; t <= len + 3; t += 3) {
      const tt = Math.min(t, len);
      const a = this.g.get(this.key(Math.floor((o.x + d.x * tt) / GS), Math.floor((o.z + d.z * tt) / GS))); if (!a) continue;
      for (const b of a) {
        if (!b.cb || b.st === this.stamp) continue; b.st = this.stamp;
        if (this.ray.intersectBox(b.box, this.tmp)) best = Math.min(best, this.tmp.distanceTo(o));
      }
    }
    return best;
  }
}

/* ---------- Past/o'rta to'siqlar: 0.5 m katakli balandlik xaritasi (katak = eng baland / eng past nuqta) ----------
   Bo'laklarga (64x64 katak) bo'lib saqlanadi: xotira kam. Odam balandligiga qarab: qadam / sakrash / tirmashish / o'tib bo'lmaydi */
class Obs {
  constructor() { this.ch = new Map(); this.n = 0; }
  chunk(ci, cj, make) {
    const k = (ci + 4096) * 8192 + (cj + 4096); let c = this.ch.get(k);
    if (!c && make) this.ch.set(k, c = { hi: new Float32Array(4096).fill(-1e9), lo: new Float32Array(4096).fill(1e9) });
    return c;
  }
  mark(x, y, z) {
    const i = Math.floor(x / OB), j = Math.floor(z / OB), c = this.chunk(i >> 6, j >> 6, true), k = (j & 63) * 64 + (i & 63);
    if (c.hi[k] < -1e8) this.n++;
    if (y > c.hi[k]) c.hi[k] = y; if (y < c.lo[k]) c.lo[k] = y;
  }
  tri(a, b, c) {       // uchburchakni zich nuqtalar bilan "bo'yaymiz" (ingichka devor/chekka tosh ham teshilmasin)
    const e = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]));
    const n = Math.min(160, Math.max(1, Math.ceil(e / (OB * .5))));
    for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
      const w = n - u - v;
      this.mark((a[0] * w + b[0] * u + c[0] * v) / n, (a[1] * w + b[1] * u + c[1] * v) / n, (a[2] * w + b[2] * u + c[2] * v) / n);
    }
  }
  cell(i, j, out) {    // out.hi / out.lo — katak ichidagi eng baland / eng past y. true = katakda to'siq bor
    const c = this.chunk(i >> 6, j >> 6, false); if (!c) return false;
    const k = (j & 63) * 64 + (i & 63), h = c.hi[k]; if (h < -1e8) return false;
    out.hi = h; out.lo = c.lo[k]; return true;
  }
  at(x, z, out) { return this.cell(Math.floor(x / OB), Math.floor(z / OB), out); }
  blocks(i, j, y, o) { return this.cell(i, j, o) && o.hi - y > STEP_H && o.lo - y < HEAD_H; }
  collide(p, r, y) {   // doira (p, r) ni to'siq kataklaridan chiqaradi; y = oyoq balandligi (undan STEP_H dan past narsa to'sqinlik qilmaydi)
    const o = this._o || (this._o = { hi: 0, lo: 0 });
    for (let it = 0; it < 3; it++) {
      const i0 = Math.floor((p.x - r) / OB), i1 = Math.floor((p.x + r) / OB), j0 = Math.floor((p.z - r) / OB), j1 = Math.floor((p.z + r) / OB);
      let moved = false;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (!this.blocks(i, j, y, o)) continue;
        const cx = (i + .5) * OB, cz = (j + .5) * OB, qx = Math.max(cx - OB / 2, Math.min(p.x, cx + OB / 2)), qz = Math.max(cz - OB / 2, Math.min(p.z, cz + OB / 2));
        const dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz);
        if (d < r) {
          if (d > 1e-6) { p.x += dx / d * (r - d); p.z += dz / d * (r - d); }
          else { const ex = p.x - cx, ez = p.z - cz, l = Math.hypot(ex, ez) || 1; p.x += ex / l * r; p.z += ez / l * r; }
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
  hit(x, z, r, y) { const q = { x, z }; this.collide(q, r, y); return Math.abs(q.x - x) > 1e-6 || Math.abs(q.z - z) > 1e-6; }
}

/* ---------- San Francisco: yer balandligi va to'qnashuvlarni hisoblash (sof JS, THREE kerak emas) ----------
   recs: [{name, pos(Float32 xyz, siljitilgan dunyo koordinatasi), idx(Uint32, pos ga mutlaq), vo, nv, io, ni, min[3], max[3]}] */
/* Yurish mumkin bo'lgan yuzami? O't materiali (Border_xx_02 — yashil maydon) doim YER; buta (Lombard_Hedge) hech qachon yer emas */
function isGroundRec(r) {
  const m = r.mat || '';
  if (SF_HEDGE.test(r.name) || SF_HEDGE.test(m)) return false;
  if (SF_GRASSMAT.test(m)) return true;
  return SF_GROUND.test(r.name) && !SF_NOGROUND.test(r.name);
}
async function analyzeSF(recs, G, prog) {
  const sl = slicer(10);
  const H = new Float32Array(G.w * G.h).fill(-1e9);
  /* 1) Yer balandligi: yurish mumkin uchburchaklarni 1 m katakka "chizamiz" (eng baland qiymat qoladi) */
  const gr = recs.filter(isGroundRec);
  let done = 0, total = 0; for (const r of gr) total += r.ni / 3;
  for (const r of gr) {
    const P = r.pos, I = r.idx;
    for (let t = r.io; t < r.io + r.ni; t += 3) {
      if ((++done & 255) === 0) { await sl(); if (prog) prog(done / total); }
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (nl < 1e-9 || Math.abs(ny) / nl < .55) continue;                    // tik devorlar/tomlar emas
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
      const inv = 1 / d;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - G.x0) / G.cell)), i1 = Math.min(G.w - 1, Math.floor((Math.max(ax, bx, cx) - G.x0) / G.cell));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - G.z0) / G.cell)), j1 = Math.min(G.h - 1, Math.floor((Math.max(az, bz, cz) - G.z0) / G.cell));
      for (let j = j0; j <= j1; j++) {
        const pz = G.z0 + (j + .5) * G.cell;
        for (let i = i0; i <= i1; i++) {
          const px = G.x0 + (i + .5) * G.cell;
          const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) * inv, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) * inv, l3 = 1 - l1 - l2;
          if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
          const y = l1 * ay + l2 * by + l3 * cy, k = j * G.w + i;
          if (y > H[k]) H[k] = y;
        }
      }
    }
  }
  /* 2) To'qnashuvlar: binolar (qutilar yoki qobiq), daraxt tanasi (faqat poydevor) */
  const cols = [], obs = new Obs();
  for (const r of recs) {
    const h = r.max[1] - r.min[1], w = r.max[0] - r.min[0], d = r.max[2] - r.min[2];
    if (isGroundRec(r)) continue;
    const low = (SF_LOWOBS.test(r.name) || SF_HEDGE.test(r.mat || '')) && !SF_TRUNK.test(r.name) && !(/^Wall/i.test(r.name) && h >= SOLID_MIN_H);
    if (low) {     // past to'siq: har bir uchburchak katakka "bo'yaladi" (balandligi bilan)
      await sl();
      const P = r.pos, I = r.idx, a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
      for (let t = r.io; t < r.io + r.ni; t += 3) {
        for (let q = 0; q < 3; q++) { a[q] = P[I[t] * 3 + q]; b[q] = P[I[t + 1] * 3 + q]; c[q] = P[I[t + 2] * 3 + q]; }
        obs.tri(a, b, c);
      }
      continue;
    }
    if (SF_TRUNK.test(r.name)) {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = r.vo; i < r.vo + r.nv; i++) {
        if (r.pos[i * 3 + 1] > r.min[1] + 1.2) continue;
        const x = r.pos[i * 3], z = r.pos[i * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      if (x1 < x0) continue;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = clamp((x1 - x0) / 2 + .15, .3, .9), hz = clamp((z1 - z0) / 2 + .15, .3, .9);
      cols.push({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz, y0: r.min[1], y1: r.max[1], cb: false });
    } else if (SF_SOLID.test(r.name) && h >= SOLID_MIN_H && w * d >= 2) {
      await sl();
      const c = { x0: r.min[0], x1: r.max[0], z0: r.min[2], z1: r.max[2], y0: r.min[1], y1: r.max[1], cb: true };
      if (w * d > 12) {   // burilgan bino bo'lsa qobiq ishlatamiz (qutiga qaraganda aniqroq)
        const hl = hull2d(r.pos, r.vo, r.nv);
        if (hl.length >= 6 && w * d / Math.max(polyArea(hl), 1e-6) > 1.2) c.poly = hl;
      }
      cols.push(c);
    }
  }
  return { H, cols, obs };
}

/* Bilinear balandlik (yaroqsiz kataklar hisobga olinmaydi). Yer yo'q joyda NaN */
function heightAt(H, G, x, z) {
  const fx = (x - G.x0) / G.cell - .5, fz = (z - G.z0) / G.cell - .5, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  let s = 0, w = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const cx = ix + i, cz = iz + j; if (cx < 0 || cz < 0 || cx >= G.w || cz >= G.h) continue;
    const v = H[cz * G.w + cx]; if (v < -1e8) continue;
    const k = (i ? tx : 1 - tx) * (j ? tz : 1 - tz); s += v * k; w += k;
  }
  return w > .05 ? s / w : NaN;
}

/* SF da ochiq, tekis joy qidirish (spiral) */
function findClear(ground, cols, x0, z0, r, maxR) {
  const ok = (x, z) => {
    const g = ground(x, z); if (!(g === g)) return false;
    if (cols.hit(x, z, r)) return false;
    const g2 = ground(x + 2.5, z), g3 = ground(x, z + 2.5);
    return Math.abs(g2 - g) < .4 && Math.abs(g3 - g) < .4;
  };
  for (let rad = 0; rad <= maxR; rad += 2) {
    const n = Math.max(1, Math.round(rad * Math.PI * 2 / 3));
    for (let k = 0; k < n; k++) { const a = k / n * 6.2832 + rad * .7, x = x0 + Math.cos(a) * rad, z = z0 + Math.sin(a) * rad; if (ok(x, z)) return [x, z]; }
  }
  return [x0, z0];
}


/* ---------- Skameykalarni topish ----------
   "Bench..." meshlarining uchlarini 0.3 m katakchalarda bog'lab, har bir skameyka uchun aniqlaymiz:
   u — uzun o'q, v — ko'ndalang o'q, face — yuz tomoni (suyanchiq teskarisi; suyanchiq bo'lmasa null),
   len/wid — o'lchami, seatH — o'rindiq balandligi (yerdan). Sof JS (THREE kerak emas). */
function findBenches(recs, groundF) {
  const C = .3, px = [], py = [], pz = [], cells = new Map();
  const put = (x, y, z) => {
    const ci = Math.floor(x / C), cj = Math.floor(z / C), k = (ci + 8192) * 16384 + (cj + 8192);
    let c = cells.get(k); if (!c) cells.set(k, c = { ci, cj, ids: [] });
    c.ids.push(px.length); px.push(x); py.push(y); pz.push(z);
  };
  for (const r of recs) {
    if (!/^Bench/i.test(r.name)) continue;
    const P = r.pos, I = r.idx;
    for (let t = r.io; t < r.io + r.ni; t += 3) {      // uchburchaklarni zich nuqtalar bilan to'ldiramiz (taxta faqat burchaklari bilan ulanmaydi)
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const e = Math.max(Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]), Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2]), Math.hypot(P[a] - P[c], P[a + 1] - P[c + 1], P[a + 2] - P[c + 2]));
      const n = Math.min(24, Math.max(1, Math.ceil(e / .2)));
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
        const w = n - u - v;
        put((P[a] * w + P[b] * u + P[c] * v) / n, (P[a + 1] * w + P[b + 1] * u + P[c + 1] * v) / n, (P[a + 2] * w + P[b + 2] * u + P[c + 2] * v) / n);
      }
    }
  }
  const seen = new Set(), out = [];
  for (const [k0, c0] of cells) {
    if (seen.has(k0)) continue; seen.add(k0);
    const stack = [c0], ids = [];
    while (stack.length) {
      const c = stack.pop(); for (const i of c.ids) ids.push(i);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const k = (c.ci + di + 8192) * 16384 + (c.cj + dj + 8192); if (seen.has(k)) continue;
        const n = cells.get(k); if (n) { seen.add(k); stack.push(n); }
      }
    }
    const n = ids.length; if (n < 12) continue;
    let sx = 0, sz = 0, miny = 1e9, maxy = -1e9;
    for (const i of ids) { sx += px[i]; sz += pz[i]; if (py[i] < miny) miny = py[i]; if (py[i] > maxy) maxy = py[i]; }
    const mx = sx / n, mz = sz / n; let cxx = 0, czz = 0, cxz = 0;
    for (const i of ids) { const dx = px[i] - mx, dz = pz[i] - mz; cxx += dx * dx; czz += dz * dz; cxz += dx * dz; }
    const th = .5 * Math.atan2(2 * cxz, cxx - czz), ux = Math.cos(th), uz = Math.sin(th), vx = -uz, vz = ux;
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const i of ids) { const dx = px[i] - mx, dz = pz[i] - mz, u = dx * ux + dz * uz, v = dx * vx + dz * vz; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const len = u1 - u0, wid = v1 - v0, h = maxy - miny;
    if (len < .8 || len > 6 || wid < .2 || wid > 1.5 || h < .35 || h > 1.6) continue;   // skameykaga o'xshamaydi
    let bs = 0, bn = 0, ls = 0, ln = 0; const bins = new Map();
    for (const i of ids) {
      const v = (px[i] - mx) * vx + (pz[i] - mz) * vz, hy = py[i] - miny;
      if (hy > .62 * h) { bs += v; bn++; } else if (hy < .5 * h) { ls += v; ln++; }
      if (hy >= .25 && hy <= .56) { const b = Math.round(hy / .02); bins.set(b, (bins.get(b) || 0) + 1); }
    }
    let face = null;
    if (bn >= 4 && ln >= 4) { const d = bs / bn - ls / ln; if (Math.abs(d) > Math.max(.04, wid * .08)) { const s = d > 0 ? -1 : 1; face = [vx * s, vz * s]; } }
    let mxc = 0; for (const cnt of bins.values()) if (cnt > mxc) mxc = cnt;
    let sb = -1; for (const [b, cnt] of bins) if (cnt >= mxc * .5 && b > sb) sb = b;    // o'rindiqning ustki yuzi: yetarlicha nuqtali eng baland qatlam
    const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, x = mx + ux * cu + vx * cv, z = mz + uz * cu + vz * cv;
    let y = groundF ? groundF(x, z) : NaN; if (!(y === y)) y = miny;
    const seatH = sb >= 0 ? sb * .02 + Math.max(0, miny - y) : .45;
    /* o'rindiq chuqurligi (yuz yo'nalishida): orqa va old chet -> odam tosi o'rindiqning orqa qismiga yaqin o'tiradi */
    let sitOff = 0;
    if (face) {
      const s = face[0] * vx + face[1] * vz, band = (sb >= 0 ? sb * .02 : .45) ; let rear = 1e9, front = -1e9;
      for (const i of ids) { const hy = py[i] - miny; if (hy < band - .07 || hy > band + .06) continue; const f = s * ((px[i] - mx) * vx + (pz[i] - mz) * vz); if (f < rear) rear = f; if (f > front) front = f; }
      if (front > rear + .15) sitOff = Math.min(rear + .15, (rear + front) / 2) - s * cv;
    }
    out.push({ x, y, z, u: [ux, uz], v: [vx, vz], len, wid, h, face, seatH, sitOff });
  }
  return out;
}


/* ====================================================================== */
function create(env) {
  const { THREE, GLTFLoader, scene: S, renderer: R, camera: cam } = env;
  const URL_SF = env.sf || 'car_driving_simulator_sf_-_san_francisco.glb';
  const V3 = THREE.Vector3, Col = THREE.Color;
  const loader = new GLTFLoader();
  const load = (url, onp) => new Promise((ok, no) => loader.load(url, ok, onp, no));
  const maxAni = Math.min(/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 4 : 8, (R.capabilities && R.capabilities.getMaxAnisotropy) ? R.capabilities.getMaxAnisotropy() : 1);   // yo'l/devor qiya burchakda aniq (HD); GPU ga yuki juda kam

  /* Umumiy yorug'lik va tuman (dunyoga qarab sozlanadi: yorug'lik soni doim bir xil — shaderlar qayta kompilyatsiya bo'lmaydi) */
  const hemi = new THREE.HemisphereLight(0xdbe9ff, 0x8d8072, 2.1), sun = new THREE.DirectionalLight(0xfff1d6, 1.3);
  S.add(hemi, sun);
  const SF_NEAR = 60, SF_FAR = 300; let viewK = 1;   // ko'rinish masofasi: o'yin tezligiga qarab game.js o'zgartiradi (setView)
  S.fog = new THREE.Fog(0xbfdcf7, SF_NEAR, SF_FAR); S.background = new Col(0xbfdcf7);
  cam.near = .25; cam.far = SF_FAR+30; cam.updateProjectionMatrix();
  const ENV = {
    sf: { fog: 0xbfdcf7, near: 110, far: 470, hemi: [0xdbe9ff, 0x8d8072, 2.1], sun: [0xfff1d6, 1.3, [0.43, 0.86, 0.27]] }
  };
  const SKY = {
    day:   { fog: 0xbfdcf7, hemi: [0xdbe9ff, 0x8d8072, 2.1],  sun: [0xfff1d6, 1.3, [.43, .86, .27]], tint: 0xffffff },
    dusk:  { fog: 0xe3a07a, hemi: [0xffc9a0, 0x6a4a50, 1.6],  sun: [0xff9a55, .95, [.8, .22, .3]],   tint: 0xe0a088 },
    night: { fog: 0x0e1434, hemi: [0x7f94d6, 0x1f2236, 1.3],  sun: [0x9db2ff, .55, [.3, .8, -.3]],   tint: 0x1c2448 },
    dawn:  { fog: 0xf2c3a0, hemi: [0xffe0c8, 0x8a6a60, 1.75], sun: [0xffb06a, 1.0, [-.7, .3, .4]],   tint: 0xe8b8a0 }
  };
  let sfSky = { a: 'day', b: 'day', k: 0 }, skyMesh = null;
  const _cb = new Col();
  function applySky() {
    const A = SKY[sfSky.a], Bq = SKY[sfSky.b], k = sfSky.k, L = (x, y) => x+(y-x)*k;
    S.fog.color.setHex(A.fog).lerp(_cb.setHex(Bq.fog), k); S.background.copy(S.fog.color); S.fog.near = SF_NEAR*viewK; S.fog.far = SF_FAR*viewK;
    hemi.color.setHex(A.hemi[0]).lerp(_cb.setHex(Bq.hemi[0]), k); hemi.groundColor.setHex(A.hemi[1]).lerp(_cb.setHex(Bq.hemi[1]), k); hemi.intensity = L(A.hemi[2], Bq.hemi[2]);
    sun.color.setHex(A.sun[0]).lerp(_cb.setHex(Bq.sun[0]), k); sun.intensity = L(A.sun[1], Bq.sun[1]);
    sun.position.set(L(A.sun[2][0], Bq.sun[2][0]), L(A.sun[2][1], Bq.sun[2][1]), L(A.sun[2][2], Bq.sun[2][2])).multiplyScalar(100);
    if (skyMesh) skyMesh.material.color.setHex(A.tint).lerp(_cb.setHex(Bq.tint), k);
  }
  function applyView() {
    cam.far = SF_FAR*viewK+30; if (skyMesh) skyMesh.scale.setScalar(cam.far*.92/450);
    cam.updateProjectionMatrix();
  }
  function applyEnv() { applySky(); }

  function shrink(t, max) {
    const im = t && t.image; if (!im || !im.width || (im.width <= max && im.height <= max)) return;
    try {
      const s = max / Math.max(im.width, im.height), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.width * s)); c.height = Math.max(1, Math.round(im.height * s));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); t.image = c; t.needsUpdate = true;
    } catch (e) {}
  }
  const lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
  const bas = (c, o) => new THREE.MeshBasicMaterial(Object.assign({ color: c }, o || {}));

  /* Gradient osmon */
  function gradSky(topHex, horHex) {
    const g = new THREE.SphereGeometry(450, 24, 20), p = g.attributes.position, col = new Float32Array(p.count * 3);
    const top = new Col(topHex), hor = new Col(horHex), tmp = new Col();
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / 450;
      if (t >= 0) tmp.copy(hor).lerp(top, Math.pow(t, .55)); else tmp.copy(hor).multiplyScalar(clamp(1 + t * 1.6, .35, 1));
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false }));
    m.renderOrder = -100; m.frustumCulled = false; return m;
  }

  /* ---------- SAN FRANCISCO ---------- */
  const stt = { sf: { state: 'idle', prog: 0, err: null } };
  const worlds = {};

  async function buildSF(gltf, setProg) {
    const sc = gltf.scene; sc.updateMatrixWorld(true);
    const SX = SF_SHIFT[0], SY = SF_SHIFT[1], SZ = SF_SHIFT[2];
    const items = [];
    sc.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position && !SF_SKIP.test(o.name || '')) items.push(o); });

    /* 1) Materiallar bo'yicha guruhlash (1741 ta mesh -> ~80 ta chizish chaqiruvi) */
    const QS = new URLSearchParams(location.search), FS = QS.get('fs') === '1';   // ?fs=1 — orqa yuzlar chizilmaydi (GPU yengillashadi)
    const groups = new Map(), TILE = +QS.get('tile') || 64, _c = new V3();   // ?tile=128 — katta bo'laklar (chizish chaqiruvlari kamayadi)   // material + 110 m li katak: kamera ko'rmagan qismlar chizilmaydi (frustum culling)
    for (const o of items) {
      const mt = Array.isArray(o.material) ? o.material[0] : o.material, g = o.geometry, n = g.attributes.position.count, ni = g.index ? g.index.count : n;
      if (!g.boundingBox) g.computeBoundingBox(); g.boundingBox.getCenter(_c).applyMatrix4(o.matrixWorld);
      const key = mt.uuid+'|'+Math.floor((_c.x+SX-SF_GRID.x0)/TILE)+','+Math.floor((_c.z+SZ-SF_GRID.z0)/TILE);
      let gr = groups.get(key); if (!gr) groups.set(key, gr = { mt, items: [], nv: 0, ni: 0 });
      gr.items.push(o); gr.nv += n; gr.ni += ni;
    }
    const recs = [], sl = slicer(9); let doneItems = 0;
    for (const gr of groups.values()) {
      gr.pos = new Float32Array(gr.nv * 3); gr.nor = new Float32Array(gr.nv * 3); gr.uv = new Float32Array(gr.nv * 2); gr.idx = new Uint32Array(gr.ni);
      let vo = 0, io = 0;
      for (const o of gr.items) {
        if (await sl()) setProg(.55 * (doneItems / items.length));
        doneItems++;
        const g = o.geometry, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, ix = g.index, n = pa.count, ni = ix ? ix.count : n;
        const e = o.matrixWorld.elements;
        const m00 = e[0], m01 = e[4], m02 = e[8], m03 = e[12] + SX, m10 = e[1], m11 = e[5], m12 = e[9], m13 = e[13] + SY, m20 = e[2], m21 = e[6], m22 = e[10], m23 = e[14] + SZ;
        const det = m00 * (m11 * m22 - m12 * m21) - m01 * (m10 * m22 - m12 * m20) + m02 * (m10 * m21 - m11 * m20);
        const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
        for (let i = 0; i < n; i++) {
          const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), k = (vo + i) * 3;
          const wx = m00 * x + m01 * y + m02 * z + m03, wy = m10 * x + m11 * y + m12 * z + m13, wz = m20 * x + m21 * y + m22 * z + m23;
          gr.pos[k] = wx; gr.pos[k + 1] = wy; gr.pos[k + 2] = wz;
          if (wx < mn[0]) mn[0] = wx; if (wx > mx[0]) mx[0] = wx; if (wy < mn[1]) mn[1] = wy; if (wy > mx[1]) mx[1] = wy; if (wz < mn[2]) mn[2] = wz; if (wz > mx[2]) mx[2] = wz;
          if (na) {
            const a = na.getX(i), b = na.getY(i), c = na.getZ(i);
            let nx = m00 * a + m01 * b + m02 * c, ny = m10 * a + m11 * b + m12 * c, nz = m20 * a + m21 * b + m22 * c; const l = Math.hypot(nx, ny, nz) || 1;
            gr.nor[k] = nx / l; gr.nor[k + 1] = ny / l; gr.nor[k + 2] = nz / l;
          } else { gr.nor[k] = 0; gr.nor[k + 1] = 1; gr.nor[k + 2] = 0; }
          if (ua) { gr.uv[(vo + i) * 2] = ua.getX(i); gr.uv[(vo + i) * 2 + 1] = ua.getY(i); }
        }
        if (ix) for (let q = 0; q < ni; q++) gr.idx[io + q] = vo + ix.getX(q); else for (let q = 0; q < ni; q++) gr.idx[io + q] = vo + q;
        if (det < 0) for (let q = 0; q < ni; q += 3) { const t = gr.idx[io + q + 1]; gr.idx[io + q + 1] = gr.idx[io + q + 2]; gr.idx[io + q + 2] = t; }   // ko'zgu aks etganda tomonlar aylanib qolmasin
        recs.push({ name: o.name || '', mat: (Array.isArray(o.material) ? o.material[0] : o.material || {}).name || '', pos: gr.pos, idx: gr.idx, vo, nv: n, io, ni, min: mn, max: mx });
        vo += n; io += ni;
      }
    }

    /* 2) Yer balandligi + to'qnashuvlar */
    const A = await analyzeSF(recs, SF_GRID, p => setProg(.55 + .35 * p));
    const cols = new Cols(THREE); for (const c of A.cols) cols.add(c);
    const groundF = (x, z) => heightAt(A.H, SF_GRID, x, z), obs = A.obs;
    let benches = []; try { benches = findBenches(recs, groundF); } catch (e) { console.warn('skameykalar topilmadi', e); }
    const hit0 = cols.hit.bind(cols); cols.hitBase = hit0; cols.hit = (x, z, r) => hit0(x, z, r) || obs.hit(x, z, r, groundF(x, z));   // joy qidirishda to'siqlar ham hisobga olinadi
    const _fo = { hi: 0, lo: 0 };
    /* Tayanch balandligi: oyoq y da turgan odam uchun. To'siq ustiga chiqib olgan bo'lsa (tepasi y dan <= STEP_H baland) — o'sha ustida turadi */
    const OFF = [[0, 0], [.3, 0], [-.3, 0], [0, .3], [0, -.3]];
    const floorF = (x, z, y) => {      // markaz + 4 nuqta: ingichka to'siq (buta, devor) tepasida turganda teshikka tushib ketmasin
      const g = groundF(x, z); if (!(g === g)) return g;
      let best = g;
      for (const [dx, dz] of OFF) if (obs.at(x + dx, z + dz, _fo) && _fo.hi - y <= STEP_H + .05 && _fo.hi > g + .05 && _fo.lo - y < HEAD_H && _fo.hi > best) best = _fo.hi;
      return best;
    };

    /* 3) Materiallar va meshlar */
    const root = new THREE.Group(), matCache = new Map(), tiles = [];
    const matFor = mt => {
      let m = matCache.get(mt.uuid); if (m) return m;
      if (mt.map) { shrink(mt.map, /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 1024 : 2048); mt.map.anisotropy = maxAni; }
      const leaf = mt.transparent && mt.map && /tree|bush|atlas/i.test(mt.name || '');
      m = new THREE.MeshLambertMaterial({ color: mt.color ? mt.color.clone() : 0xffffff, map: mt.map || null, side: (FS && !leaf && !mt.transparent && !mt.alphaTest) ? THREE.FrontSide : THREE.DoubleSide, alphaTest: leaf ? .45 : (mt.alphaTest || 0), transparent: leaf ? false : mt.transparent, opacity: mt.opacity === undefined ? 1 : mt.opacity, depthWrite: leaf ? true : mt.depthWrite });
      matCache.set(mt.uuid, m); return m;
    };
    for (const gr of groups.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(gr.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(gr.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(gr.uv, 2)); g.setIndex(new THREE.BufferAttribute(gr.idx, 1));
      g.computeBoundingSphere();   /* oldindan: aks holda kamera yangi bo'lakka birinchi marta kirganda butun bo'lak uchlari sanalib o'yin qotardi */
      const m = new THREE.Mesh(g, matFor(gr.mt)); m.matrixAutoUpdate = false; root.add(m); const bs = g.boundingSphere; tiles.push({ m, x: bs.center.x, y: bs.center.y, z: bs.center.z, r: bs.radius, tris: gr.idx.length / 3, d: 0 });
    }
    const skyM = gradSky(0x3d86e0, ENV.sf.fog); root.add(skyM); skyMesh = skyM; if (cur && cur.name === 'sf') applySky();

    /* 4) Tushish joyi */
    const sp = findClear(groundF, cols, SF_PREFER[0], SF_PREFER[1], 6, 90);
    const face = Math.atan2(SF_LOOK[0] - sp[0], SF_LOOK[1] - sp[1]);
    const fX = Math.sin(face), fZ = Math.cos(face), rX = fZ, rZ = -fX;   // oldinga va o'ngga birlik vektorlar
    const m1 = findClear(groundF, cols, sp[0] + fX * 5 + rX * 3.5, sp[1] + fZ * 5 + rZ * 3.5, 1.5, 16);   // tanishuv joyi
    const m2 = findClear(groundF, cols, sp[0] - rX * 6 + fX * 2, sp[1] - rZ * 6 + fZ * 2, 1.5, 16);       // tongda kutib turgan joy

    root.visible = false; S.add(root);
    const bx0 = SF_GRID.x0 + 1.5, bx1 = SF_GRID.x0 + SF_GRID.w * SF_GRID.cell - 1.5, bz0 = SF_GRID.z0 + 1.5, bz1 = SF_GRID.z0 + SF_GRID.h * SF_GRID.cell - 1.5;
    return {
      name: 'sf', label: 'San Francisco', toast: 'San Francisco', root, cols, obs, benches, ground: groundF, floor: floorF, portals: [],
      arrive: { x: sp[0], z: sp[1], face, camYaw: face + Math.PI },
      tiles,
      story: { meet: { x: m1[0], z: m1[1] }, meet2: { x: m2[0], z: m2[1] }, away: { x: -rX, z: -rZ } },
      limit(p) { p.x = clamp(p.x, bx0, bx1); p.z = clamp(p.z, bz0, bz1); },
      follow(cp) { skyM.position.copy(cp); }
    };
  }

  /* ---------- GPU ga oldindan yuklash (qotishsiz): bo'laklab, har kadrda bir oz ---------- */
  function warmWith(show, meshes) {
    const rv = [], sv = show.map(o => [o, o.visible]), fc = meshes.map(o => [o, o.frustumCulled]);
    for (const x of Object.values(worlds)) { rv.push([x.root, x.root.visible]); x.root.visible = false; }
    show.forEach(o => { o.visible = true; }); meshes.forEach(o => { o.frustumCulled = false; });
    try { R.setScissorTest(true); R.setScissor(0, 0, 1, 1); R.render(S, cam); } catch (e) {}
    R.setScissorTest(false);
    fc.forEach(([o, v]) => { o.frustumCulled = v; }); sv.forEach(([o, v]) => { o.visible = v; }); rv.forEach(([r, v]) => { r.visible = v; });
  }
  function warmPrep(w) { w.wq = []; w.wi = 0; w.wdone = false; w.root.traverse(o => { if (o.isMesh) { w.wq.push(o); o.visible = false; } }); }
  function warmDone(w) { if (w.wdone) return; w.wdone = true; for (const o of w.wq) o.visible = true; }
  function warmTick() {   // true = hali yuklanadigan narsa bor
    for (const name of ['sf']) {
      const w = worlds[name]; if (!w || w.wdone) continue;
      if (w === cur) { warmDone(w); continue; }
      const batch = []; let tri = 0;
      while (w.wi < w.wq.length && batch.length < 6 && tri < 50000) { const o = w.wq[w.wi++], g = o.geometry; batch.push(o); tri += (g.index ? g.index.count : g.attributes.position.count) / 3; }
      if (batch.length) warmWith([w.root, ...batch], batch);
      if (w.wi >= w.wq.length) warmDone(w);
      return true;
    }
    return false;
  }

  /* ---------- Boshqaruv ---------- */
  let cur = null, armed = true, T = 0;
  /* UCHBURCHAK BYUDJETI: kadrda chiziladigan uchburchaklar soni chegaralanadi. Kameraga eng yaqin bo'laklar birinchi chiziladi,
     byudjet tugagach uzoqroqlari chizilmaydi, tuman (fog) esa o'sha chegaragacha yaqinlashadi — shuning uchun chekka sezilmaydi. */
  let triBudget = Infinity, fogFar = SF_FAR; const _cand = [], _sph = new THREE.Sphere(), byD = (a, b) => a.d - b.d;
  const proms = {};
  function loadWorld(name) {
    if (name !== 'sf') return Promise.reject(new Error('Dunyo yo\'q: ' + name));
    if (proms[name]) return proms[name];
    const s = stt[name]; s.state = 'loading'; s.prog = 0;
    const urls = [URL_SF], build = buildSF;
    const fail = (err, no) => { s.state = 'error'; s.err = err; delete proms[name]; setTimeout(() => { if (s.state === 'error') s.state = 'idle'; }, 3000); no(err); };   // 3 s dan keyin qayta urinish mumkin
    proms[name] = new Promise((ok, no) => {
      const tryLoad = i => load(urls[i], e => { if (e && e.lengthComputable && e.total) s.prog = e.loaded / e.total * .35; }).then(async g => {
        try {
          const w = await build(g, p => { s.prog = .35 + p * .65; }); worlds[name] = w;
          w.wdone = true;
          s.state = 'ready'; s.prog = 1; ok(w);
        } catch (err) { console.error(err); fail(err, no); }
      }, err => { if (i+1 < urls.length) tryLoad(i+1); else fail(err, no); });
      tryLoad(0);
    });
    proms[name].catch(() => {});
    return proms[name];
  }
  function enter(name) {
    const w = worlds[name]; if (!w) return null;
    if (cur) cur.root.visible = false;
    warmDone(w); cur = w; w.root.name = 'world_'+name; w.root.visible = true; applyEnv(name); applyView(); armed = false;
    w.at = (w.seen && w.back) ? w.back : w.arrive; w.seen = true;
    return w;
  }
  function warm() {   // shader va teksturalarni GPU ga oldindan yuklash (qotish portal chaqnashi ichida bo'lsin)
    try { R.compile(S, cam); R.render(S, cam); } catch (e) {}
  }
  function update(dt, hx, hz) {
    T += dt; if (!cur) return;
    cur.follow(cam.position); if (cur.tick) cur.tick(T, dt);
    for (const p of cur.portals) {
      const d = Math.hypot(hx - p.x, hz - p.z);
      p.update(T, dt, Math.hypot(cam.position.x - p.x, cam.position.z - p.z));
      if (!armed && d > 5) armed = true;
    }
  }
  return {
    load: loadWorld, enter, warm, update, warmTick, warmWith,
    get cur() { return cur; },
    /* Radiusdan tashqaridagi bo'laklar umuman chizilmaydi (kadr CPU/GPU tejaladi); kamera ko'rmagan tomonni three.js frustum bilan o'zi tashlaydi.
       p — kamera o'rni. Qaytaradi: chizilayotgan bo'laklar soni */
    cull(p, fr) {   // fr — kamera frustumi (ixtiyoriy): byudjet faqat ko'rinadigan bo'laklarga sarflanadi
      if (!cur || !cur.tiles) return 0;
      const full = SF_FAR * viewK, R = full + 8, tl = cur.tiles; let n = 0; _cand.length = 0;
      for (let i = 0; i < tl.length; i++) {
        const t = tl[i], dx = t.x - p.x, dy = t.y - p.y, dz = t.z - p.z, rr = R + t.r, d2 = dx * dx + dy * dy + dz * dz;
        let v = d2 < rr * rr;
        if (v && fr) { _sph.center.set(t.x, t.y, t.z); _sph.radius = t.r; v = fr.intersectsSphere(_sph); }
        if (v) { t.d = Math.max(0, Math.sqrt(d2) - t.r); _cand.push(t); }
        else if (t.m.visible) t.m.visible = false;
      }
      let cut = Infinity;
      if (triBudget < Infinity && _cand.length > 1) _cand.sort(byD);
      let sum = 0, ok = true;
      for (let i = 0; i < _cand.length; i++) {
        const t = _cand[i];
        if (ok && triBudget < Infinity) { sum += t.tris; if (sum > triBudget && i > 0) { ok = false; cut = t.d; } }
        if (t.m.visible !== ok) t.m.visible = ok;
        if (ok) n++;
      }
      const tgt = cut < Infinity ? Math.min(full, Math.max(cut + 25, 70)) : full;
      fogFar += (tgt - fogFar) * .06; if (fogFar > full) fogFar = full;
      S.fog.far = fogFar; S.fog.near = Math.min(SF_NEAR * viewK, fogFar * .3);
      return n;
    },
    setTriBudget(n) { triBudget = n > 0 ? n : Infinity; },
    tileCount() { return cur && cur.tiles ? cur.tiles.length : 0; },
    setView(k) { viewK = k; if (cur) { applyEnv(cur.name); } applyView(); },
    setSky(a, b, k) { sfSky = { a, b, k }; if (cur && cur.name === 'sf') applySky(); },
    st: name => stt[name], world: name => worlds[name],
    collide: (p, r, y) => { if (!cur) return; cur.cols.collide(p, r); if (cur.obs) cur.obs.collide(p, r, y === undefined ? p.y : y); },
    floor: (x, z, y) => cur ? (cur.floor ? cur.floor(x, z, y) : cur.ground(x, z)) : NaN,
    obstAt: (x, z, out) => !!(cur && cur.obs && cur.obs.at(x, z, out)),
    solidAt: (x, z, r, y) => !!(cur && ((cur.cols.hitBase || cur.cols.hit).call(cur.cols, x, z, r) || (cur.obs && cur.obs.hit(x, z, r, y)))),
    story: () => cur && cur.story,
    benches: () => (cur && cur.benches) || [],
    rayHit: (o, d, l) => cur ? cur.cols.rayHit(o, d, l) : Infinity,
    limit: p => { if (cur) cur.limit(p); },
    blockedAt: (x, z) => !!(cur && cur.cols.blockedAt && cur.cols.blockedAt(x, z)),
    ground: (x, z) => cur ? cur.ground(x, z) : NaN,
    portalAt(x, z) {
      if (!cur || !armed) return null;
      for (const p of cur.portals) if (Math.hypot(x - p.x, z - p.z) < (p.r || 1.5)) return p;
      return null;
    },
    nav(x, z) {
      if (!cur || !cur.portals.length) return null;
      const p = cur.portals[0], dx = p.x - x, dz = p.z - z; return { d: Math.hypot(dx, dz), dx, dz, label: p.label };
    }
  };
}

window.XonaWorlds = { create, _t: { Cols, Obs, hull2d, polyArea, analyzeSF, findBenches, heightAt, findClear, isGroundRec, SF_GRID, SF_SHIFT, SF_PREFER, STEP_H, HEAD_H, OB } };
})();
