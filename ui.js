/* =====================================================================
   ui.js — Interfeys (faqat DOM, o'yin mantig'iga bog'liq emas). Ikonlar: icons.js (XIcon), emoji ishlatilmaydi.
     Zarba tugmasi: bosganda keyingi zarba; BOSIB TURSA halqa (radial) menyu — qolgan animatsiyalar
     Telefon tugmasi: bir marta — telefon qilish holati; QO'SH bosish — telefon ekrani (kontaktlar, qo'ng'iroq, xabar)
     Mashina tugmasi (yaqinda mashina bo'lsa)
   ===================================================================== */
(function (G) {
'use strict';
const $el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const I = G.XIcon || (n => (n ? esc(n) : ''));   // icons.js — SVG ikon (nom topilmasa matn)
const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };
const HOLD_MS = 360, DBL_MS = 300;

function create(o) {
  const root = o.root || document.body, cb = o.cb || {};
  const UI = { radialOpen: false, phoneOpen: false, cats: [], contacts: [], chats: {}, cur: null, view: 'list', call: null };
  const wrap = $el('div', 'ui-wrap'); root.appendChild(wrap);

  /* ---------- zarba tugmasi ---------- */
  const strike = $el('div', 'hud-btn ui', '<b>' + I('zap') + '</b><small></small>'); strike.id = 'strike'; wrap.appendChild(strike);
  const strikeLbl = strike.querySelector('small');
  UI.setStrike = (icon, label) => { strikeLbl.innerHTML = I(icon) + esc(label); };
  let tDown = 0, holdT = 0, opened = false, downId = -1;
  strike.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation(); if (downId >= 0) return; downId = e.pointerId; opened = false; tDown = performance.now(); strike.classList.add('on');
    try { strike.setPointerCapture(e.pointerId); } catch (x) {}
    holdT = setTimeout(() => { opened = true; buzz(25); UI.openRadial(); hover(e.clientX, e.clientY); }, HOLD_MS);
  });
  strike.addEventListener('pointermove', e => { if (e.pointerId === downId && opened) hover(e.clientX, e.clientY); });
  const endStrike = (e, cancel) => {
    if (e.pointerId !== downId) return; downId = -1; clearTimeout(holdT); strike.classList.remove('on');
    if (opened) { const t = hoverEl; if (!cancel && t && t.dataset.item) pickItem(t.dataset.item); else if (!cancel && t && t.dataset.cat) UI.selectCat(+t.dataset.cat); opened = false; }
    else if (!cancel && performance.now() - tDown < HOLD_MS) { buzz(10); cb.onStrike && cb.onStrike(); }
  };
  strike.addEventListener('pointerup', e => endStrike(e, false)); strike.addEventListener('pointercancel', e => endStrike(e, true));

  /* ---------- telefon tugmasi (bir marta / qo'sh bosish) ---------- */
  const pbtn = $el('div', 'hud-btn ui', '<b>' + I('phone') + '</b>'); pbtn.id = 'phoneBtn'; wrap.appendChild(pbtn);
  let lastTap = 0, singleT = 0;
  pbtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); pbtn.classList.add('on'); });
  const pUp = e => {
    e.stopPropagation(); pbtn.classList.remove('on'); const now = performance.now();
    if (lastTap && now - lastTap < DBL_MS) { clearTimeout(singleT); lastTap = 0; buzz(20); UI.openPhone(); }
    else { lastTap = now; singleT = setTimeout(() => { lastTap = 0; cb.onPhoneTap && cb.onPhoneTap(); }, DBL_MS); }
  };
  pbtn.addEventListener('pointerup', pUp); pbtn.addEventListener('pointercancel', () => pbtn.classList.remove('on'));

  /* ---------- mashina tugmasi ---------- */
  const car = $el('div', 'hud-btn ui hidden', '<b>' + I('car') + '</b>'); car.id = 'carBtn'; wrap.appendChild(car);
  car.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
  car.addEventListener('pointerup', e => { e.stopPropagation(); buzz(15); cb.onCar && cb.onCar(); });
  UI.showCar = (show, icon) => { car.classList.toggle('hidden', !show); if (icon) car.firstChild.innerHTML = I(icon); };

  /* ---------- o'tirish / turish tugmasi (skameyka yonida) ---------- */
  const sitB = $el('div', 'hud-btn ui hidden', '<b>' + I('armchair') + '</b>'); sitB.id = 'sitBtn'; wrap.appendChild(sitB);
  sitB.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
  sitB.addEventListener('pointerup', e => { e.stopPropagation(); buzz(15); cb.onSit && cb.onSit(); });
  UI.showSit = (show, icon) => { sitB.classList.toggle('hidden', !show); if (icon) sitB.firstChild.innerHTML = I(icon); };

  /* ---------- Halqa (radial) menyu ---------- */
  const rad = $el('div', 'ui radial hidden'); rad.id = 'radial'; wrap.appendChild(rad);
  const ringIn = $el('div', 'ring in'), ringOut = $el('div', 'ring out'), hub = $el('div', 'hub', '<b>' + I('x') + '</b><span></span>');
  rad.append(ringIn, ringOut, hub);
  const hubTxt = hub.querySelector('span');
  let hoverEl = null, curCat = 0;
  const size = () => Math.min(innerHeight, innerWidth * .8);
  function layout() {
    const S = size(), R2 = Math.max(110, S * .39), R1 = Math.max(62, R2 * .52), it = Math.max(38, Math.min(58, S * .13)), ct = Math.max(36, Math.min(50, S * .115));
    rad.style.setProperty('--R2', R2 + 'px'); rad.style.setProperty('--it', it + 'px'); rad.style.setProperty('--ct', ct + 'px');
    const place = (nodes, R, ang0) => nodes.forEach((n, i) => { const a = ang0 + i / nodes.length * Math.PI * 2; n.style.transform = `translate(${Math.cos(a) * R}px,${Math.sin(a) * R}px)`; });
    place([...ringIn.children], R1, -Math.PI / 2); place([...ringOut.children], R2, -Math.PI / 2);
  }
  UI.setEmotes = cats => { UI.cats = cats; ringIn.innerHTML = ''; cats.forEach((c, i) => { const b = $el('button', 'slot cat', I(c.icon)); b.dataset.cat = i; b.title = c.label; ringIn.appendChild(b); }); UI.selectCat(0); };
  UI.selectCat = i => {
    curCat = i; const c = UI.cats[i]; if (!c) return;
    [...ringIn.children].forEach((b, k) => b.classList.toggle('sel', k === i));
    ringOut.innerHTML = ''; c.items.forEach(it => { const b = $el('button', 'slot item', `<i>${it.icon ? I(it.icon) : '•'}</i>`); b.dataset.item = it.id; b.title = it.label; b._label = it.label; ringOut.appendChild(b); });
    hubTxt.textContent = c.label; layout();
  };
  UI.openRadial = () => { if (!UI.cats.length) return; UI.radialOpen = true; rad.classList.remove('hidden'); layout(); hubTxt.textContent = (UI.cats[curCat] || {}).label || ''; cb.onRadial && cb.onRadial(true); };
  UI.closeRadial = () => { UI.radialOpen = false; rad.classList.add('hidden'); hoverEl = null; cb.onRadial && cb.onRadial(false); };
  function pickItem(id) { buzz(15); UI.closeRadial(); cb.onEmote && cb.onEmote(id); }
  function hover(x, y) {
    const e = document.elementFromPoint(x, y), s = e && e.closest && e.closest('.slot');
    if (hoverEl !== s) { if (hoverEl) hoverEl.classList.remove('hov'); hoverEl = s; if (s) { s.classList.add('hov'); hubTxt.textContent = s.dataset.item ? (s._label || '') : (UI.cats[+s.dataset.cat] || {}).label; buzz(6); } }
  }
  rad.addEventListener('pointerdown', e => { e.stopPropagation(); });
  rad.addEventListener('click', e => {
    e.stopPropagation(); const s = e.target.closest && e.target.closest('.slot');
    if (s && s.dataset.item) pickItem(s.dataset.item); else if (s && s.dataset.cat) UI.selectCat(+s.dataset.cat); else UI.closeRadial();
  });
  addEventListener('resize', () => { if (UI.radialOpen) layout(); });

  /* ---------- Telefon ekrani ---------- */
  const ph = $el('div', 'ui phone hidden'); ph.id = 'phone'; wrap.appendChild(ph);
  const bar = $el('div', 'pbar', '<span class="pt">9:41</span><span class="pn"></span><button class="px">' + I('x') + '</button>');
  const body = $el('div', 'pbody'); ph.append(bar, body);
  const pn = bar.querySelector('.pn'); bar.querySelector('.px').onclick = () => UI.closePhone();
  ph.addEventListener('pointerdown', e => e.stopPropagation()); ph.addEventListener('pointerup', e => e.stopPropagation());
  const clock = () => { const d = new Date(); bar.querySelector('.pt').textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const find = id => UI.contacts.find(c => c.id === id);
  UI.setContacts = list => {
    const same = UI.contacts.length === list.length && UI.contacts.every((c, i) => c.id === list[i].id);
    UI.contacts = list;
    if (!(UI.phoneOpen && UI.view === 'list')) return;
    const rows = body.querySelectorAll('.crow');
    if (same && rows.length === list.length) rows.forEach((r, i) => { const k = list[i], s = r.querySelector('.ci small'); if (s) s.textContent = tag(k) + ' · ' + (k.sub || (k.online === false ? 'oflayn' : 'onlayn')); });   // o'rniga qo'yamiz: bosish yo'qolmasin
    else render();
  };
  UI.updateContact = (id, patch) => { const c = find(id); if (!c) return; Object.assign(c, patch); if (UI.phoneOpen && (UI.view === 'list' || (UI.view !== 'list' && UI.cur === id))) render(true); };
  UI.openPhone = () => { UI.phoneOpen = true; ph.classList.remove('hidden'); clock(); UI.view = 'list'; render(); cb.onPhone && cb.onPhone(true); };
  UI.closePhone = () => { UI.phoneOpen = false; ph.classList.add('hidden'); if (UI.call && UI.call.state !== 'ended') { cb.onHangup && cb.onHangup(UI.call.id); UI.call = null; } cb.onPhone && cb.onPhone(false); };
  const avatar = c => `<span class="av ${c.kind}">${I(c.icon || 'smile')}${c.online === false ? '' : '<u></u>'}</span>`;
  const tag = c => c.kind === 'player' ? "O'yinchi" : 'Bot';
  function render(soft) {
    clock(); const v = UI.view, c = UI.cur && find(UI.cur);
    if (v === 'list') {
      pn.textContent = 'Kontaktlar';
      const keep = body.querySelector('.clist'), sc = keep ? keep.scrollTop : 0;
      body.innerHTML = '<div class="clist"></div>'; const L = body.firstChild;
      UI.contacts.forEach(k => {
        const r = $el('div', 'crow', `${avatar(k)}<div class="ci"><b>${esc(k.name)}</b><small>${tag(k)} · ${esc(k.sub || (k.online === false ? 'oflayn' : 'onlayn'))}</small></div><button class="cb call" title="Chaqirish">${I('phone')}</button><button class="cb msg" title="Xabar">${I('message')}</button>`);
        r.querySelector('.call').onclick = e => { e.stopPropagation(); startCall(k.id); };
        r.querySelector('.msg').onclick = e => { e.stopPropagation(); UI.cur = k.id; UI.view = 'chat'; render(); };
        r.onclick = () => { UI.cur = k.id; UI.view = 'contact'; render(); };
        L.appendChild(r);
      });
      L.scrollTop = sc;
    } else if (v === 'contact' && c) {
      pn.textContent = c.name;
      body.innerHTML = `<div class="cdet"><button class="back">${I('chevron-left')}Orqaga</button>${avatar(c).replace('class="av', 'class="av big')}<h3>${esc(c.name)}</h3><p>${tag(c)} · ${esc(c.sub || 'onlayn')}</p><div class="acts"><button class="act call">${I('phone')}<small>Chaqirish</small></button><button class="act msg">${I('message')}<small>Xabar yozish</small></button></div></div>`;
      body.querySelector('.back').onclick = () => { UI.view = 'list'; render(); };
      body.querySelector('.call').onclick = () => startCall(c.id);
      body.querySelector('.msg').onclick = () => { UI.view = 'chat'; render(); };
    } else if (v === 'chat' && c) {
      pn.textContent = c.name;
      if (soft && body.querySelector('.msgs')) { fillMsgs(); return; }
      body.innerHTML = `<div class="chead"><button class="back">${I('chevron-left')}</button>${avatar(c)}<div class="ci"><b>${esc(c.name)}</b><small>${tag(c)} · ${esc(c.sub || 'onlayn')}</small></div><button class="cb call">${I('phone')}</button></div><div class="msgs"></div><div class="chips"><button>Salom</button><button>Yoningga kel</button><button>Qayerdasan?</button><button>Rahmat</button><button>Raqsga tush</button></div><div class="inrow"><input id="chatIn" type="text" maxlength="120" placeholder="Xabar yozing…" autocomplete="off"><button class="send">${I('send')}</button></div>`;
      body.querySelector('.back').onclick = () => { UI.view = 'list'; render(); };
      body.querySelector('.chead .call').onclick = () => startCall(c.id);
      const inp = body.querySelector('#chatIn'), send = t => { t = (t || '').trim(); if (!t) return; sendMsg(c.id, t); inp.value = ''; };
      body.querySelector('.send').onclick = () => send(inp.value); inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') send(inp.value); }); inp.addEventListener('keyup', e => e.stopPropagation());
      body.querySelectorAll('.chips button').forEach(b => b.onclick = () => send(b.textContent.trim()));
      fillMsgs();
    } else if (v === 'call' && UI.call) {
      const k = find(UI.call.id) || {}; pn.textContent = 'Qo\'ng\'iroq';
      body.innerHTML = `<div class="callv">${avatar(k).replace('class="av', 'class="av big')}<h3>${esc(k.name || '')}</h3><p class="cs"></p><button class="hang">${I('phone-off')}Tugatish</button></div>`;
      body.querySelector('.hang').onclick = () => endCall(true); callText();
    }
  }
  function fillMsgs() {
    const m = body.querySelector('.msgs'); if (!m) return; const arr = UI.chats[UI.cur] || [];
    m.innerHTML = arr.length ? arr.map(x => `<div class="m ${x.from}">${esc(x.text)}</div>`).join('') : '<div class="empty">Hali xabar yo\'q. Birinchi bo\'lib yozing.</div>';
    m.scrollTop = m.scrollHeight;
  }
  function sendMsg(id, text) {
    (UI.chats[id] = UI.chats[id] || []).push({ from: 'me', text }); if (UI.view === 'chat' && UI.cur === id) fillMsgs();
    cb.onSend && cb.onSend(id, text);
  }
  UI.receive = (id, text) => {
    (UI.chats[id] = UI.chats[id] || []).push({ from: 'them', text });
    if (UI.phoneOpen && UI.view === 'chat' && UI.cur === id) fillMsgs(); else { const k = find(id); toast((k ? k.name : 'Xabar') + ': ' + text); }
  };
  UI.typing = (id, on) => { if (!(UI.phoneOpen && UI.view === 'chat' && UI.cur === id)) return; const m = body.querySelector('.msgs'); if (!m) return; let t = m.querySelector('.typing'); if (on && !t) { t = $el('div', 'm them typing', '<i></i><i></i><i></i>'); m.appendChild(t); m.scrollTop = m.scrollHeight; } else if (!on && t) t.remove(); };
  /* qo'ng'iroq */
  function startCall(id) { if (UI.call && UI.call.state !== 'ended') return; UI.cur = id; UI.view = 'call'; UI.call = { id, state: 'ringing', t0: performance.now(), text: 'Chaqirilmoqda…' }; render(); buzz(20); cb.onCall && cb.onCall(id); }
  function callText() { const e = body.querySelector('.cs'); if (e && UI.call) e.textContent = UI.call.text; }
  UI.setCall = (state, text) => { if (!UI.call) return; UI.call.state = state; UI.call.text = text || UI.call.text; callText(); };
  function endCall(byUser) { const id = UI.call && UI.call.id; if (UI.call) UI.call.state = 'ended'; UI.call = null; UI.view = 'contact'; if (byUser && id) cb.onHangup && cb.onHangup(id); if (UI.phoneOpen) render(); }
  UI.endCall = () => endCall(false);

  /* ---------- Xabarnoma ---------- */
  const tw = $el('div', 'ui toast hidden'); wrap.appendChild(tw); let tt = 0;
  function toast(t, ms) { tw.textContent = t; tw.classList.remove('hidden'); clearTimeout(tt); tt = setTimeout(() => tw.classList.add('hidden'), ms || 2400); }
  UI.toast = toast;
  UI.isUI = el => !!(el && el.closest && el.closest('.ui'));
  UI.busy = () => UI.radialOpen || UI.phoneOpen;
  return UI;
}
const API = { create };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.XonaUI = API;
})(typeof window !== 'undefined' ? window : globalThis);
