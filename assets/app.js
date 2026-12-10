/* London Business Trip — interaksi halaman (click-through, peta animasi, Google Maps, harga) */
(() => {
  'use strict';
  const D = JSON.parse(document.getElementById('trip-data').textContent);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const RM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const enc = encodeURIComponent;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = window.localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* storage blocked in sandbox */ } }
  };

  const state = { i: 0, office: store.get('ldn.office', 'kx') === 'rp' ? 'rp' : 'kx', sunday: D.defaultSunday, auto: 0,
    gmMode: {}, gmOpt: {}, gmOverride: null, itinSeen: false, inited: false };
  const savedSun = store.get('ldn.sunday', '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(savedSun)) state.sunday = savedSun;

  /* ------------------------------------------------------------ dates */
  const HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const DAY = 864e5;
  const toUTC = (s) => { const p = s.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); };
  const two = (n) => String(n).padStart(2, '0');
  const fmtD = (t, y) => { const d = new Date(t); return HARI[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + BLN[d.getUTCMonth()] + (y ? ' ' + d.getUTCFullYear() : ''); };
  const fmtDT = (t) => { const d = new Date(t); return fmtD(t) + ' ' + two(d.getUTCHours()) + ':' + two(d.getUTCMinutes()); };
  const parseLT = (s) => { const a = s.split('T'); const hm = (a[1] || '00:00').split(':').map(Number); return toUTC(a[0]) + hm[0] * 36e5 + hm[1] * 6e4; };
  function snapSunday(s) {
    let t = toUTC(s); const wd = new Date(t).getUTCDay();
    if (wd !== 0) t += (7 - wd) * DAY;
    return new Date(t).toISOString().slice(0, 10);
  }
  function lastSun(y, m) { const t = Date.UTC(y, m + 1, 0); return t - new Date(t).getUTCDay() * DAY; }
  function isBST(s) { const t = toUTC(s) + 12 * 36e5; const y = new Date(t).getUTCFullYear(); return t >= lastSun(y, 2) + 36e5 && t < lastSun(y, 9) + 36e5; }
  const hm = (mins) => { const m = Math.round(mins); return two(Math.floor(m / 60)) + ':' + two(m % 60); };
  function sunTimes(dateStr) {
    const lat = 51.5074, lon = -0.1278, rad = Math.PI / 180;
    const jd = (toUTC(dateStr) + 12 * 36e5) / DAY + 2440587.5; const T = (jd - 2451545) / 36525;
    const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const C = Math.sin(M * rad) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * rad) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * rad) * 0.000289;
    const om = 125.04 - 1934.136 * T; const lam = L0 + C - 0.00569 - 0.00478 * Math.sin(om * rad);
    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    const eps = eps0 + 0.00256 * Math.cos(om * rad);
    const dec = Math.asin(Math.sin(eps * rad) * Math.sin(lam * rad));
    const y = Math.pow(Math.tan(eps * rad / 2), 2);
    const eot = (4 / rad) * (y * Math.sin(2 * L0 * rad) - 2 * e * Math.sin(M * rad) + 4 * e * y * Math.sin(M * rad) * Math.cos(2 * L0 * rad) - 0.5 * y * y * Math.sin(4 * L0 * rad) - 1.25 * e * e * Math.sin(2 * M * rad));
    const ha = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) - Math.tan(lat * rad) * Math.tan(dec)) / rad;
    const noon = 720 - 4 * lon - eot; const off = isBST(dateStr) ? 60 : 0;
    return { rise: noon - 4 * ha + off, set: noon + 4 * ha + off, len: 8 * ha };
  }

  /* ------------------------------------------------------------ alerts */
  const ALLOW = { arr: ['pic', 'cab-xmas', 'bank'], dep: ['pic', 'cab-xmas', 'bank'], sun: ['ww', 'bank', 'cab-xmas'], wk: ['bank', 'cab-xmas'] };
  function alertHits(r0, r1) {
    const out = [];
    D.alerts.forEach((a) => a.windows.forEach((w) => {
      const w0 = parseLT(w[0]), w1 = parseLT(w[1]);
      if (!(w0 <= r1 && r0 <= w1)) return;
      if (a.weekendOnly) {
        let ok = false;
        for (let t = Math.max(w0, r0); t <= Math.min(w1, r1); t += DAY) { const wd = new Date(t).getUTCDay(); if (wd === 0 || wd === 6) { ok = true; break; } }
        if (!ok) return;
      }
      out.push({ a, w0, w1 });
    }));
    return out;
  }
  function srcLink(id) { const s = D.srcs[id]; return s ? ' <a href="' + esc(s.url) + '" target="_blank" rel="noopener">Sumber ↗</a>' : ''; }
  function renderAlerts() {
    const sun = toUTC(state.sunday);
    const hits = alertHits(sun - DAY, sun + 7 * DAY - 6e4);
    const box = $('#alerts');
    if (box) {
      box.innerHTML = hits.length ? hits.map((h) => '<li class="al lv-' + h.a.level + '"><svg class="ic" aria-hidden="true"><use href="#i-' + (h.a.level === 'warn' ? 'warn' : 'info') + '"/></svg><div><b>' + esc(h.a.title) + '</b><span class="when">' + fmtDT(h.w0) + ' – ' + fmtDT(h.w1) + '</span><p>' + esc(h.a.text) + srcLink(h.a.src) + '</p></div></li>').join('')
        : '<li class="al lv-ok"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg><div><b>Tidak ada gangguan terjadwal yang tercatat</b><p>Tetap cek aplikasi TfL Go sebelum berangkat.</p></div></li>';
    }
    $$('.step').forEach((el) => {
      const s = D.steps[+el.dataset.i]; const holder = $('.step-alerts', el); if (!holder) return;
      const list = [];
      (s.alertDays || []).forEach((off) => {
        const d0 = sun + off * DAY;
        alertHits(d0, d0 + DAY - 6e4).forEach((h) => {
          if (h.a.level !== 'warn' && (ALLOW[s.day] || []).indexOf(h.a.id) < 0) return;
          if (!list.some((x) => x.a.id === h.a.id && x.w0 === h.w0)) list.push(h);
        });
      });
      holder.innerHTML = list.map((h) => '<div class="sa lv-' + h.a.level + '"><svg class="ic" aria-hidden="true"><use href="#i-' + (h.a.level === 'warn' ? 'warn' : 'info') + '"/></svg><span><b>' + esc(h.a.title) + '</b> · ' + fmtDT(h.w0) + ' – ' + fmtDT(h.w1) + '. ' + esc(h.a.text) + '</span></div>').join('');
    });
  }

  function applyDates() {
    const sun = toUTC(state.sunday);
    $$('.js-dd').forEach((el) => {
      const a = +el.dataset.off; const b = el.dataset.offEnd;
      el.textContent = b === undefined ? fmtD(sun + a * DAY) : fmtD(sun + a * DAY) + ' – ' + fmtD(sun + (+b) * DAY);
    });
    $$('.js-range').forEach((el) => { el.textContent = fmtD(sun - DAY) + ' – ' + fmtD(sun + 6 * DAY, true); });
    const st = sunTimes(state.sunday);
    $$('.js-sunset').forEach((el) => { el.textContent = hm(st.set); });
    $$('.js-sunrise').forEach((el) => { el.textContent = hm(st.rise); });
    $$('.js-sun').forEach((el) => { el.textContent = hm(st.rise) + ' – ' + hm(st.set); });
    $$('.js-daylen').forEach((el) => { el.textContent = Math.floor(st.len / 60) + ' jam ' + Math.round(st.len % 60) + ' mnt'; });
    const inp = $('#sunday'); if (inp && inp.value !== state.sunday) inp.value = state.sunday;
    renderAlerts();
  }

  /* ------------------------------------------------------------ steps */
  const stepEls = $$('.step');
  const tlBtns = $$('#timeline button');
  const N = D.steps.length;
  function resolved(i) {
    const s = D.steps[i]; const o = (s.office && s.office[state.office]) || {};
    return { s, gm: o.gm || s.gm, routes: o.routes || s.routes || [], pins: o.pins || s.pins || [] };
  }
  function go(i, opt) {
    opt = opt || {};
    i = Math.max(0, Math.min(N - 1, i));
    const prev = state.i; const dir = i >= prev ? 1 : -1;
    const changed = i !== prev || !state.inited;
    state.i = i; state.gmOverride = null;
    stepEls.forEach((el, k) => {
      const on = k === i; el.classList.toggle('active', on); el.setAttribute('aria-hidden', on ? 'false' : 'true');
      if (on && changed && !RM) { el.classList.remove('in-l', 'in-r'); void el.offsetWidth; el.classList.add(dir > 0 ? 'in-r' : 'in-l'); }
    });
    tlBtns.forEach((b, k) => { b.classList.toggle('done', k < i); if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    const tl = $('#timeline'); const cur = tlBtns[i];
    if (tl && cur) { const left = cur.offsetLeft - tl.clientWidth / 2 + cur.clientWidth / 2; tl.scrollTo({ left: Math.max(0, left), behavior: RM || !state.inited ? 'auto' : 'smooth' }); }
    const pf = $('#prog'); if (pf) pf.style.width = ((i + 1) / N * 100).toFixed(2) + '%';
    const c = $('#counter'); if (c) c.textContent = (i + 1) + ' / ' + N;
    $$('#daytabs button').forEach((b) => b.classList.toggle('on', b.dataset.day === D.steps[i].day));
    const pv = $('#prev'), nx = $('#next'); if (pv) pv.disabled = i === 0; if (nx) nx.disabled = i === N - 1;
    if (!opt.noHash && window.history && history.replaceState) { try { history.replaceState(null, '', '#s-' + D.steps[i].id); } catch (e) { /* sandbox */ } }
    mapShow(i);
    gmStep(i);
    if (opt.scroll) { const it = $('#itin-ctl') || $('#itinerary'); if (it) it.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' }); }
    state.inited = true;
  }

  /* gallery */
  $$('.gal').forEach((g) => {
    const imgs = $$('.gal-img', g), ths = $$('.gal-th', g);
    ths.forEach((b, k) => b.addEventListener('click', () => {
      imgs.forEach((im, j) => im.classList.toggle('is-on', j === k));
      ths.forEach((t, j) => t.classList.toggle('is-on', j === k));
    }));
  });

  /* ------------------------------------------------------------ animated SVG map */
  const svg = $('#citymap');
  const MAP = { vb: null, s: 1, raf: 0, travRaf: 0, trav: null, bb: null };
  const routeEls = {}; $$('#citymap .route').forEach((g) => { routeEls[g.dataset.r] = g; });
  const pinEls = {}; $$('#citymap .pin').forEach((g) => { pinEls[g.dataset.p] = g; });
  const csEls = $$('#citymap [data-cs]');
  const trav = $('#trav');
  function boxW() { if (!MAP.bw) { MAP.bw = svg.getBoundingClientRect().width || 560; } return MAP.bw; }
  function setVB(v) {
    MAP.vb = v;
    svg.setAttribute('viewBox', v.x.toFixed(1) + ' ' + v.y.toFixed(1) + ' ' + v.w.toFixed(1) + ' ' + v.h.toFixed(1));
    const s = v.w / boxW(); MAP.s = s; /* 1 unit inside pins = 1 screen px */
    csEls.forEach((el) => el.setAttribute('transform', 'translate(' + el.dataset.x + ' ' + el.dataset.y + ') scale(' + s.toFixed(3) + ')'));
    if (MAP.trav) placeTrav(MAP.trav);
  }
  function placeTrav(p) { MAP.trav = p; if (trav) trav.setAttribute('transform', 'translate(' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ') scale(' + MAP.s.toFixed(3) + ')'); }
  function fit(bb) {
    const box = svg.getBoundingClientRect(); const r = (box.width || 4) / (box.height || 3);
    let x0 = bb[0], y0 = bb[1], w = bb[2] - bb[0], h = bb[3] - bb[1];
    const minW = 850; if (w < minW) { x0 -= (minW - w) / 2; w = minW; }
    if (h < minW * 0.65) { y0 -= (minW * 0.65 - h) / 2; h = minW * 0.65; }
    const pad = Math.max(w, h) * 0.16 + 170; x0 -= pad; y0 -= pad; w += 2 * pad; h += 2 * pad;
    if (w / h > r) { const nh = w / r; y0 -= (nh - h) / 2; h = nh; } else { const nw = h * r; x0 -= (nw - w) / 2; w = nw; }
    return { x: x0, y: y0, w, h };
  }
  function tweenVB(to, ms) {
    cancelAnimationFrame(MAP.raf);
    if (RM || !MAP.vb || ms <= 0) { setVB(to); return; }
    const from = Object.assign({}, MAP.vb); const t0 = performance.now();
    const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = ease(k);
      setVB({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e });
      if (k < 1) MAP.raf = requestAnimationFrame(tick);
    };
    MAP.raf = requestAnimationFrame(tick);
  }
  const maskPath = (id) => document.getElementById('mkp-' + id);
  function maskSet(id, frac) { const m = maskPath(id); if (!m) return; const L = D.routes[id].len + 40; m.style.strokeDasharray = L + ' ' + L; m.style.strokeDashoffset = String(L * (1 - frac)); }
  function pointAt(rt, d) {
    const c = rt.cum, p = rt.pts;
    if (d <= 0) return p[0];
    for (let k = 1; k < p.length; k++) {
      if (c[k] >= d) { const f = (d - c[k - 1]) / ((c[k] - c[k - 1]) || 1); return [p[k - 1][0] + (p[k][0] - p[k - 1][0]) * f, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * f]; }
    }
    return p[p.length - 1];
  }
  function mapShow(i, replay) {
    if (!svg) return;
    const r = resolved(i); const day = r.s.day;
    cancelAnimationFrame(MAP.travRaf);
    const past = new Set(), ghost = new Set(), pastPins = new Set();
    D.steps.forEach((s, k) => {
      if (s.day !== day) return; const rr = resolved(k);
      rr.routes.forEach((id) => (k < i ? past : ghost).add(id));
      if (k < i) rr.pins.forEach((p) => pastPins.add(p));
    });
    Object.keys(routeEls).forEach((id) => {
      const g = routeEls[id]; const on = r.routes.indexOf(id) >= 0;
      g.classList.toggle('on', on); g.classList.toggle('past', !on && past.has(id)); g.classList.toggle('ghost', !on && !past.has(id) && ghost.has(id));
      if (!on) maskSet(id, 1);
    });
    Object.keys(pinEls).forEach((id) => {
      const g = pinEls[id]; const on = r.pins.indexOf(id) >= 0;
      g.classList.toggle('on', on); g.classList.toggle('past', !on && pastPins.has(id));
      if (on && !RM) { g.classList.remove('pop'); void g.getBoundingClientRect(); g.classList.add('pop'); }
    });
    const bb = [Infinity, Infinity, -Infinity, -Infinity];
    const add = (x, y) => { bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], y); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], y); };
    r.routes.forEach((id) => { const b = D.routes[id].bb; add(b[0], b[1]); add(b[2], b[3]); });
    r.pins.forEach((p) => { const c = D.pins[p]; if (c) add(c[0], c[1]); });
    if (!isFinite(bb[0])) { const c = D.pins.HIL; add(c[0], c[1]); }
    MAP.bb = bb;
    tweenVB(fit(bb), replay ? 300 : 1100);
    // sequential reveal + traveller
    const seq = []; let delay = RM ? 0 : 500;
    r.routes.forEach((id) => { const dur = RM ? 0 : Math.max(650, Math.min(2300, D.routes[id].len / 1.4)); seq.push({ id, delay, dur }); delay += dur + 150; maskSet(id, RM ? 1 : 0); });
    const cap = $('#map-cap'); if (cap) { cap.textContent = r.s.time + ' · ' + r.s.title; cap.classList.remove('flash'); void cap.offsetWidth; cap.classList.add('flash'); }
    if (!trav) return;
    if (!seq.length) { trav.classList.add('hide'); MAP.trav = null; return; }
    trav.classList.remove('hide');
    const icon = $('use', trav);
    if (RM) { const lt = D.routes[seq[seq.length - 1].id]; placeTrav(lt.pts[lt.pts.length - 1]); icon.setAttribute('href', '#i-' + (lt.mode === 'walk' ? 'walk' : 'tube')); return; }
    const t0 = performance.now(); const end = seq[seq.length - 1].delay + seq[seq.length - 1].dur;
    const tick = (t) => {
      const el = t - t0; let cur = { q: seq[0], e: 0 };
      seq.forEach((q) => {
        const k = Math.max(0, Math.min(1, (el - q.delay) / q.dur)); const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        maskSet(q.id, e); if (el >= q.delay) cur = { q, e };
      });
      const rt = D.routes[cur.q.id];
      placeTrav(pointAt(rt, cur.e * rt.len));
      trav.setAttribute('data-mode', rt.mode);
      icon.setAttribute('href', '#i-' + (rt.mode === 'walk' ? 'walk' : 'tube'));
      if (el < end + 40) MAP.travRaf = requestAnimationFrame(tick);
    };
    MAP.travRaf = requestAnimationFrame(tick);
  }
  if (svg && window.ResizeObserver) { let rt = 0; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { MAP.bw = 0; if (MAP.bb) setVB(fit(MAP.bb)); }, 120); }).observe(svg); }

  /* ------------------------------------------------------------ Google Maps embeds */
  const MODE_LABEL = { r: 'Tube/transit', w: 'Jalan kaki', d: 'Mobil' };
  const placeQ = (id) => D.places[id].q;
  const shortName = (id) => (id === 'hotel' ? 'Hotel' : D.places[id].name);
  function embedUrl(spec, mode) {
    if (spec.q) return 'https://maps.google.com/maps?q=' + enc(placeQ(spec.q)) + '&z=16&hl=id&output=embed';
    return 'https://maps.google.com/maps?saddr=' + enc(placeQ(spec.o)) + '&daddr=' + enc(placeQ(spec.d)) + (mode === 'd' ? '' : '&dirflg=' + mode) + '&hl=id&output=embed';
  }
  function openUrl(spec, mode) {
    const au = '&authuser=' + enc(D.account);
    if (spec.q) return 'https://www.google.com/maps/search/?api=1&query=' + enc(placeQ(spec.q)) + au;
    const tm = { r: 'transit', w: 'walking', d: 'driving' }[mode] || 'transit';
    return 'https://www.google.com/maps/dir/?api=1&origin=' + enc(placeQ(spec.o)) + '&destination=' + enc(placeQ(spec.d)) + '&travelmode=' + tm + au;
  }
  function makeFrame(pre) {
    const o = { frame: $('#' + pre + '-frame'), skel: $('#' + pre + '-skel'), title: $('#' + pre + '-title'), open: $('#' + pre + '-open'), modes: $$('#' + pre + '-modes button'), t: 0, fail: 0, src: '', spec: null, mode: 'r' };
    if (o.frame) o.frame.addEventListener('load', () => { if (o.src) o.skel.classList.remove('show'); });
    return o;
  }
  const GM = makeFrame('gm');
  function loadFrame(o, spec, mode, immediate, allowLoad) {
    if (!o.frame) return;
    clearTimeout(o.t); o.spec = spec; o.mode = mode;
    o.title.textContent = spec.q ? D.places[spec.q].name : shortName(spec.o) + ' → ' + shortName(spec.d) + ' · ' + MODE_LABEL[mode];
    o.open.href = openUrl(spec, mode);
    o.modes.forEach((b) => { b.classList.toggle('on', !spec.q && b.dataset.m === mode); b.disabled = !!spec.q; });
    if (!allowLoad) return;
    const url = embedUrl(spec, mode); if (url === o.src) return;
    o.skel.classList.add('show'); o.skel.textContent = 'Memuat Google Maps…';
    o.t = setTimeout(() => {
      o.src = url; o.frame.src = url; clearTimeout(o.fail);
      o.fail = setTimeout(() => {
        if (o.skel.classList.contains('show')) o.skel.innerHTML = 'Peta Google belum tampil di tampilan ini. <a href="' + esc(openUrl(spec, mode)) + '" target="_blank" rel="noopener">Buka di Google Maps ↗</a>';
      }, 9000);
    }, immediate ? 0 : 450);
  }
  function gmStep(i, immediate) {
    const r = resolved(i); const spec = state.gmOverride || r.gm;
    if (!spec) return;
    const key = state.gmOverride ? 'ov:' + spec.d : r.s.id;
    const mode = state.gmMode[key] || spec.m || 'r';
    loadFrame(GM, spec, mode, immediate, state.itinSeen);
    const act = stepEls[i];
    if (act) {
      const all = $$('.opt-map', act); const vis = all.filter((b) => b.getClientRects().length);
      let sel = -1;
      if (!state.gmOverride && !spec.q) {
        const want = state.gmOpt[key];
        sel = (want !== undefined && vis[want] && vis[want].dataset.gm === mode) ? want : vis.findIndex((b) => b.dataset.gm === mode);
      }
      all.forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
      if (sel >= 0) { vis[sel].classList.add('on'); vis[sel].setAttribute('aria-pressed', 'true'); }
    }
  }
  $$('.opt-map').forEach((b) => b.addEventListener('click', () => {
    const r = resolved(state.i); if (!r.gm || r.gm.q) return;
    const vis = $$('.opt-map', stepEls[state.i]).filter((x) => x.getClientRects().length);
    state.gmOverride = null; state.gmMode[r.s.id] = b.dataset.gm; state.gmOpt[r.s.id] = vis.indexOf(b); state.itinSeen = true; gmStep(state.i, true);
    const card = $('.gmcard'); if (card && window.innerWidth < 1060) card.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'center' });
  }));
  GM.modes.forEach((b) => b.addEventListener('click', () => {
    const r = resolved(state.i); const spec = state.gmOverride || r.gm; if (!spec || spec.q) return;
    state.gmMode[state.gmOverride ? 'ov:' + spec.d : r.s.id] = b.dataset.m; state.itinSeen = true; gmStep(state.i, true);
  }));
  $$('.js-route').forEach((b) => b.addEventListener('click', () => {
    state.gmOverride = { o: b.dataset.o, d: b.dataset.d, m: b.dataset.m }; state.itinSeen = true; gmStep(state.i, true);
    const card = $('.gmcard'); if (card && window.innerWidth < 1000) card.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'center' });
  }));

  /* ------------------------------------------------------------ per-destination cards: one Google map each (hotel → destination) */
  const dcards = $$('.dcard');
  function dcLoad(card) {
    const fr = $('iframe', card), sk = $('.skel', card), op = $('.dc-open', card); if (!fr) return;
    const id = card.dataset.place, m = card.dataset.mode || 'r';
    const spec = id === 'hotel' ? { q: 'hotel' } : { o: 'hotel', d: id };
    $$('.dc-modes button', card).forEach((b) => { const on = b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    if (op) op.href = openUrl(spec, m);
    const url = embedUrl(spec, m); if (fr.dataset.src === url) return;
    fr.dataset.src = url; sk.classList.add('show'); sk.innerHTML = '<span>Memuat Google Maps…</span>';
    clearTimeout(card._t);
    card._t = setTimeout(() => {
      if (sk.classList.contains('show')) sk.innerHTML = '<span>Peta Google belum tampil di tampilan ini. <a href="' + esc(openUrl(spec, m)) + '" target="_blank" rel="noopener">Buka di Google Maps ↗</a></span>';
    }, 9000);
    fr.src = url;
  }
  dcards.forEach((card) => {
    const fr = $('iframe', card); if (fr) fr.addEventListener('load', () => { if (fr.dataset.src) $('.skel', card).classList.remove('show'); });
    $$('.dc-modes button', card).forEach((b) => b.addEventListener('click', () => { card.dataset.mode = b.dataset.m; dcLoad(card); }));
  });
  $$('#dir-filter button').forEach((b) => b.addEventListener('click', () => {
    $$('#dir-filter button').forEach((x) => x.classList.toggle('on', x === b));
    const cat = b.dataset.cat;
    dcards.forEach((c) => { c.hidden = !(cat === 'all' || c.dataset.cat === cat); if (!c.hidden) c.classList.add('in'); });
  }));
  /* anchors to a destination/halal card: make sure it is visible, then flash it */
  $$('a[href^="#d-"],a[href^="#h-"]').forEach((a) => a.addEventListener('click', () => {
    const t = document.getElementById(a.getAttribute('href').slice(1)); if (!t) return;
    if (t.hidden) { const all = $('#dir-filter button[data-cat="all"]'); if (all) all.click(); }
    t.classList.add('in'); if (t.classList.contains('dcard')) dcLoad(t);
  }));
  $$('.js-goday').forEach((b) => b.addEventListener('click', () => {
    stopAuto(); state.itinSeen = true; go(D.steps.findIndex((s) => s.day === b.dataset.day), { scroll: true });
  }));
  const th = $('#theme');
  if (th) th.addEventListener('click', () => {
    const root = document.documentElement; const cur = root.getAttribute('data-theme');
    const dark = cur ? cur === 'dark' : !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const nextT = dark ? 'light' : 'dark'; root.setAttribute('data-theme', nextT); store.set('ldn.theme', nextT);
  });
  if (RM) $$('svg').forEach((s) => { if (s.pauseAnimations) s.pauseAnimations(); });

  /* ------------------------------------------------------------ transport bars */
  const ICON = { walk: 'walk', tube: 'tube', bus: 'bus', car: 'car', taxi: 'taxi', rail: 'rail', hex: 'rail' };
  function renderBars(id) {
    const sc = D.scenarios.find((s) => s.id === id); const box = $('#bars'); if (!sc || !box) return;
    $$('#sc-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.sc === id));
    const t = $('#sc-title'); if (t) t.textContent = sc.title;
    const max = Math.max.apply(null, sc.modes.map((m) => m.p[1])) || 1;
    box.classList.remove('grow');
    box.innerHTML = sc.modes.map((m) => {
      const w = Math.max(1.5, m.p[1] / max * 100), w0 = m.p[0] / max * 100;
      return '<div class="bar-row k-' + m.key + '"><div class="bar-label"><svg class="ic" aria-hidden="true"><use href="#i-' + ICON[m.key] + '"/></svg><span>' + esc(m.label) + '</span></div>'
        + '<div class="bar-track"><div class="bar-fill" style="--w:' + w.toFixed(1) + '%"><i style="--w0:' + (m.p[0] === m.p[1] ? 100 : (w0 / w * 100)).toFixed(1) + '%"></i></div></div>'
        + '<div class="bar-val"><b>' + esc(m.gbpText) + '</b><small>' + esc(m.idrText) + '</small></div>'
        + '<div class="bar-note">' + esc(m.time) + ' · ' + esc(m.note) + '</div></div>';
    }).join('');
    requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('grow')));
  }
  $$('#sc-tabs button').forEach((b) => b.addEventListener('click', () => renderBars(b.dataset.sc)));

  /* ------------------------------------------------------------ office & date controls */
  function setOffice(o) {
    state.office = o === 'rp' ? 'rp' : 'kx'; store.set('ldn.office', state.office);
    document.body.setAttribute('data-office', state.office);
    $$('[data-set-office]').forEach((b) => { const on = b.dataset.setOffice === state.office; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    if (state.inited) { mapShow(state.i); gmStep(state.i); }
  }
  $$('[data-set-office]').forEach((b) => b.addEventListener('click', () => {
    setOffice(b.dataset.setOffice);
    const sc = $('#sc-tabs button.on'); if (sc && sc.dataset.sc.indexOf('wk-') === 0) renderBars('wk-' + state.office);
  }));
  const sunInp = $('#sunday');
  if (sunInp) sunInp.addEventListener('change', () => {
    if (!sunInp.value) return; state.sunday = snapSunday(sunInp.value); store.set('ldn.sunday', state.sunday); applyDates();
  });

  /* ------------------------------------------------------------ navigation controls */
  const next = () => go(state.i + 1), prev = () => go(state.i - 1);
  const nb = $('#next'), pb = $('#prev');
  if (nb) nb.addEventListener('click', () => { stopAuto(); next(); });
  if (pb) pb.addEventListener('click', () => { stopAuto(); prev(); });
  tlBtns.forEach((b) => b.addEventListener('click', () => { stopAuto(); go(+b.dataset.i); }));
  $$('#daytabs button').forEach((b) => b.addEventListener('click', () => { stopAuto(); go(D.steps.findIndex((s) => s.day === b.dataset.day)); }));
  const rp = $('#replay'); if (rp) rp.addEventListener('click', () => mapShow(state.i, true));
  function stopAuto() { if (state.auto) { clearInterval(state.auto); state.auto = 0; } const a = $('#auto'); if (a) { a.classList.remove('on'); $('span', a).textContent = 'Autoplay'; $('use', a).setAttribute('href', '#i-play'); } }
  function startAuto() {
    const a = $('#auto'); if (state.i >= N - 1) go(0);
    state.auto = setInterval(() => { if (state.i >= N - 1) { stopAuto(); return; } next(); }, 9000);
    if (a) { a.classList.add('on'); $('span', a).textContent = 'Jeda'; $('use', a).setAttribute('href', '#i-pause'); }
  }
  const ab = $('#auto'); if (ab) ab.addEventListener('click', () => (state.auto ? stopAuto() : startAuto()));
  function toggleFs() {
    const it = $('#itinerary'); if (!it) return;
    try { if (document.fullscreenElement) document.exitFullscreen(); else if (it.requestFullscreen) it.requestFullscreen(); } catch (e) { /* not allowed */ }
  }
  const fb = $('#fs'); if (fb) fb.addEventListener('click', toggleFs);
  document.addEventListener('keydown', (e) => {
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { stopAuto(); next(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { stopAuto(); prev(); e.preventDefault(); }
    else if (e.key === 'Home') { stopAuto(); go(0); } else if (e.key === 'End') { stopAuto(); go(N - 1); }
    else if (e.key === 'a' || e.key === 'A') { state.auto ? stopAuto() : startAuto(); }
    else if (e.key === 'f' || e.key === 'F') toggleFs();
    else if (/^[1-4]$/.test(e.key)) { const d = D.days[+e.key - 1]; if (d) { stopAuto(); go(D.steps.findIndex((s) => s.day === d.id)); } }
  });
  const cards = $('#steps');
  if (cards) {
    let sx = 0, sy = 0;
    cards.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    cards.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) { stopAuto(); dx < 0 ? next() : prev(); }
    }, { passive: true });
  }
  const startBtn = $('#start');
  if (startBtn) startBtn.addEventListener('click', (e) => { e.preventDefault(); state.itinSeen = true; go(0, { scroll: true }); });

  /* ------------------------------------------------------------ reveal, counters, nav */
  function countUp(el) {
    const to = parseFloat(el.dataset.to), dec = +(el.dataset.dec || 0); if (RM || !isFinite(to)) return;
    const t0 = performance.now(), ms = 1300;
    const f = (t) => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = (to * e).toFixed(dec).replace('.', ','); if (k < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((ents) => ents.forEach((en) => {
      if (!en.isIntersecting) return; const el = en.target; el.classList.add('in'); io.unobserve(el);
      $$('.count', el).forEach(countUp);
    }), { threshold: 0.12 });
    $$('.reveal').forEach((el) => io.observe(el));
    const lazy = new IntersectionObserver((ents) => ents.forEach((en) => {
      if (!en.isIntersecting) return;
      if (en.target.id === 'itinerary' && !state.itinSeen) { state.itinSeen = true; gmStep(state.i, true); }
    }), { rootMargin: '200px 0px' });
    ['itinerary'].forEach((id) => { const el = document.getElementById(id); if (el) lazy.observe(el); });
    const cardIO = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { dcLoad(en.target); cardIO.unobserve(en.target); } }), { rootMargin: '250px 0px' });
    dcards.forEach((c) => cardIO.observe(c));
    const links = $$('.topnav a[href^="#"]');
    const spy = new IntersectionObserver((ents) => ents.forEach((en) => {
      if (!en.isIntersecting) return; const id = en.target.id;
      links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + id));
    }), { rootMargin: '-45% 0px -50% 0px' });
    $$('main section[id]').forEach((s) => spy.observe(s));
  } else {
    $$('.reveal').forEach((el) => el.classList.add('in')); state.itinSeen = true; dcards.forEach(dcLoad);
  }
  const sp = $('#scrollprog');
  const onScroll = () => { if (!sp) return; const h = document.documentElement; const k = h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight); sp.style.width = (k * 100).toFixed(1) + '%'; $('.topnav').classList.toggle('solid', h.scrollTop > 40); };
  window.addEventListener('scroll', onScroll, { passive: true });

  /* packing checklist */
  $$('#packing input[type=checkbox]').forEach((cb) => {
    cb.checked = store.get('ldn.pack.' + cb.dataset.k, '0') === '1';
    cb.addEventListener('change', () => { store.set('ldn.pack.' + cb.dataset.k, cb.checked ? '1' : '0'); packCount(); });
  });
  function packCount() { const all = $$('#packing input'); const done = all.filter((c) => c.checked).length; const el = $('#pack-count'); if (el) el.textContent = done + ' / ' + all.length; }

  /* ------------------------------------------------------------ init */
  setOffice(state.office);
  applyDates();
  renderBars('sun');
  packCount();
  const h = (location.hash || '').replace('#', '');
  const k0 = D.steps.findIndex((s) => 's-' + s.id === h);
  if (svg) setVB({ x: 0, y: 0, w: D.W, h: D.H });
  go(k0 >= 0 ? k0 : 0, { noHash: true });
  if (k0 >= 0) { state.itinSeen = true; gmStep(state.i, true); const it = $('#itin-ctl'); if (it) setTimeout(() => it.scrollIntoView({ block: 'start' }), 60); }
  onScroll();
  document.documentElement.classList.add('js');
})();
