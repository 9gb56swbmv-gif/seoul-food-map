// 서울 맛집·카페 지도 · 화면
(function () {
'use strict';
const C = window.Core;
const $ = i => document.getElementById(i);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const col = t => t === '음식점' ? 'var(--food)' : 'var(--cafe)';
const GL = {
  음식점: '<path d="M8 3v7a2 2 0 0 0 2 2v9M8 3v5M12 3v5M10 3v5M17 3c-1.7 1-2.5 3-2.5 6s1 3.5 2.5 3.5V21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  카페: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V9ZM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5c0 1 1 1.2 1 2.3M11.5 3.5c0 1 1 1.2 1 2.3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
};
const icon = (t, s) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24">${GL[t]}</svg>`;
// 지도 배경 공급자: 바꾸려면 이 두 줄만 고치면 됨
const TILE = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attr: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 기여자'
};

let P = [], recs = {};
let S = { f: 'all', g: '', q: '', show: 'all', sel: null, st: 'peek' };

/* ---------- 내 기록 저장 (IndexedDB, 안 되면 localStorage) ---------- */
const LS = 'seoulmap.records.v1';
const idb = () => new Promise((res, rej) => {
  try {
    const o = indexedDB.open('seoul-food-map', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('kv');
    o.onsuccess = () => res(o.result); o.onerror = () => rej(o.error);
  } catch (e) { rej(e); }
});
async function loadRecs() {
  try {
    const db = await idb();
    const v = await new Promise((res, rej) => { const r = db.transaction('kv').objectStore('kv').get('records'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    if (v && typeof v === 'object') return v;
  } catch (e) {}
  try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { return {}; }
}
let saveT = 0;
function persist() {
  clearTimeout(saveT);
  saveT = setTimeout(async () => {
    try { localStorage.setItem(LS, JSON.stringify(recs)); } catch (e) {}
    try {
      const db = await idb();
      db.transaction('kv', 'readwrite').objectStore('kv').put(recs, 'records');
    } catch (e) {}
  }, 250);
}
function rec(id, patch) { recs = C.setRec(recs, id, patch); persist(); }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- 가게 데이터 ---------- */
async function loadData() {
  const r = await fetch('places.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('places.json ' + r.status);
  return C.loadPlaces(await r.json()).places;
}

/* ---------- 지도: Leaflet(실제 지도) 또는 간이 지도 ---------- */
const app = $('app'), sheet = $('sheet');
const topH = () => document.querySelector('.top').getBoundingClientRect().bottom;
let MAP;

function leafletMap() {
  const m = L.map('map', { zoomControl: false, attributionControl: false, minZoom: 10, maxZoom: 19 }).setView([37.553, 126.99], 13);
  L.control.attribution({ position: 'topright', prefix: false }).addTo(m);
  L.tileLayer(TILE.url, { attribution: TILE.attr, maxZoom: 19 }).addTo(m);
  const layer = L.layerGroup().addTo(m);
  let last = [];
  function pin(p) {
    const r = recs[p.id] || {}, c = col(p.type), lab = m.getZoom() >= 15;
    if (p.id === S.sel) {
      return L.divIcon({ className: 'pw', iconSize: [40, 52], iconAnchor: [20, 52],
        html: `<div class="sp"><svg width="40" height="52" viewBox="0 0 40 52"><path d="M20 51C20 51 2 31 2 19a18 18 0 0 1 36 0c0 12-18 32-18 32Z" fill="#1b2a6b" stroke="#fff" stroke-width="2.5"/><g transform="translate(9 8) scale(.92)" color="#fff">${GL[p.type]}</g></svg><span class="lb">${esc(p.name)}</span></div>` });
    }
    const cls = 'mk' + (p.precision === '확인' ? '' : ' o') + (r.been ? ' b' : '') + (r.saved ? ' s' : '');
    return L.divIcon({ className: 'pw', iconSize: [28, 28], iconAnchor: [14, 14],
      html: `<div class="${cls}" style="--c:${c}">${p.precision === '확인' ? icon(p.type, 16) : ''}${lab ? `<span class="lb">${esc(p.name)}</span>` : ''}</div>` });
  }
  function draw(list) {
    last = list; layer.clearLayers();
    list.filter(p => p.lat).forEach(p => {
      L.marker([p.lat, p.lng], { icon: pin(p), zIndexOffset: p.id === S.sel ? 1000 : 0, keyboard: false, title: p.name })
        .on('click', e => { L.DomEvent.stopPropagation(e); pick(p.id, false); }).addTo(layer);
    });
  }
  m.on('zoomend', () => draw(last));
  m.on('click', () => { if (S.sel) unpick(); });
  m.on('moveend', snap);
  const pad = () => ({ paddingTopLeft: [24, topH() + 16], paddingBottomRight: [24, sheetVis() + 16] });
  return {
    draw,
    fit(list) { const pts = list.filter(p => p.lat); if (!pts.length) return; m.fitBounds(L.latLngBounds(pts.map(p => [p.lat, p.lng])), Object.assign(pad(), { maxZoom: 16 })); },
    focus(p) {
      const z = Math.max(m.getZoom(), 15), top = topH(), bot = sheetVis();
      const pt = m.project([p.lat, p.lng], z).add([0, (bot - top) / 2]);
      m.setView(m.unproject(pt, z), z);
    },
    zoom(d) { d > 0 ? m.zoomIn() : m.zoomOut(); },
    resize() { m.invalidateSize(); },
    view() { const c = m.getCenter(); return [c.lat, c.lng, m.getZoom()]; },
    setView(v) { m.setView([v[0], v[1]], v[2]); }
  };
}

// Leaflet을 못 불러왔을 때(인터넷 끊김 등) 쓰는 간이 지도
function svgMap() {
  const host = $('map'), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('style', 'width:100%;height:100%;display:block;touch-action:none'); host.appendChild(svg);
  const LAT0 = 37.60, LNG0 = 126.88, KX = 88.2, KY = 111, X = g => (g - LNG0) * KX, Y = a => (LAT0 - a) * KY;
  const river = [[37.585,126.80],[37.574,126.84],[37.563,126.87],[37.553,126.895],[37.545,126.915],[37.537,126.935],[37.527,126.952],[37.519,126.968],[37.514,126.985],[37.517,127.003],[37.523,127.018],[37.527,127.035],[37.528,127.052],[37.526,127.068],[37.524,127.085],[37.530,127.100],[37.541,127.112],[37.552,127.125],[37.562,127.140],[37.575,127.16]];
  const areas = [['성수',37.547,127.056],['연남',37.5665,126.921],['망원',37.5545,126.902],['서촌',37.5835,126.967],['북촌',37.586,126.986],['을지로',37.568,126.99],['명동',37.5595,126.983],['한남',37.537,127.003],['용산',37.529,126.966],['강남',37.4985,127.035],['한강',37.5165,126.94]];
  let V = { x: 2, y: 1, w: 17 }, last = [];
  const ar = () => app.clientHeight / Math.max(1, app.clientWidth);
  function draw(list) {
    last = list; const W = app.clientWidth, px = V.w / Math.max(1, W), h = V.w * ar(), r = 11 * px, showN = V.w < 3.2, boxes = [];
    svg.setAttribute('viewBox', `${V.x} ${V.y} ${V.w} ${h}`);
    const T = (x, y, sz, a, s) => `<text transform="translate(${x} ${y}) scale(${px})" font-size="${sz}" ${a}>${s}</text>`;
    const rv = river.map(p => X(p[1]) + ',' + Y(p[0])).join(' ');
    let o = `<rect x="${V.x - 5}" y="${V.y - 5}" width="${V.w + 10}" height="${h + 10}" fill="var(--land)"/><polyline points="${rv}" fill="none" stroke="var(--water)" stroke-width=".95" stroke-linecap="round" stroke-linejoin="round"/>`;
    o += areas.map(a => T(X(a[2]), Y(a[1]), 15, `text-anchor="middle" font-weight="700" fill="${a[0] === '한강' ? 'var(--water)' : 'var(--mute)'}" opacity="${a[0] === '한강' ? 1 : .55}"`, a[0])).join('');
    let selG = '';
    const vis = list.filter(p => p.lat);
    o += vis.map(p => {
      const c = col(p.type), x = X(p.lng), y = Y(p.lat), rr = recs[p.id] || {};
      if (p.id === S.sel) {
        selG = `<g data-id="${p.id}"><g transform="translate(${x - 20 * px} ${y - 52 * px}) scale(${px})"><path d="M20 51C20 51 2 31 2 19a18 18 0 0 1 36 0c0 12-18 32-18 32Z" fill="#1b2a6b" stroke="#fff" stroke-width="2.5"/><g transform="translate(9 8) scale(.92)" color="#fff">${GL[p.type]}</g></g>${T(x, y + 18 * px, 14, 'font-weight="800" text-anchor="middle" fill="var(--ink)" stroke="var(--land)" stroke-width="4" paint-order="stroke"', esc(p.name))}</g>`;
        return '';
      }
      const body = p.precision === '확인'
        ? `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="#fff" stroke-width="${px * 2}"/><g transform="translate(${x - r * .64},${y - r * .64}) scale(${r * 1.28 / 24})" color="#fff">${GL[p.type]}</g>`
        : `<circle cx="${x}" cy="${y}" r="${r * .8}" fill="var(--bg)" stroke="${c}" stroke-width="${px * 2.6}" stroke-dasharray="${px * 3} ${px * 2}"/>`;
      const chk = rr.been ? `<circle cx="${x + r * .8}" cy="${y - r * .8}" r="${r * .45}" fill="var(--sel)" stroke="#fff" stroke-width="${px * 1.5}"/>` : '';
      return `<g data-id="${p.id}" style="cursor:pointer"><circle cx="${x}" cy="${y}" r="${r * 2}" fill="transparent"/>${body}${chk}</g>`;
    }).join('');
    if (showN) vis.filter(p => p.id !== S.sel).forEach(p => {
      const x = X(p.lng) + r * 1.35, y = Y(p.lat), w = p.name.length * 13 * px * .98, b = [x, y - 9 * px, x + w, y + 8 * px];
      if (boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return; boxes.push(b);
      o += T(x, y + 4.7 * px, 13, 'font-weight="700" fill="var(--ink)" stroke="var(--land)" stroke-width="3.5" paint-order="stroke" pointer-events="none"', esc(p.name));
    });
    svg.innerHTML = o + selG;
  }
  function zoomAt(f, cx, cy) { const nw = Math.min(40, Math.max(.6, V.w * f)), h = V.w * ar(); cx ??= V.x + V.w / 2; cy ??= V.y + h / 2; V.x = cx - (cx - V.x) * nw / V.w; V.y = cy - (cy - V.y) * nw / V.w; V.w = nw; draw(last); }
  const pts = new Map(); let moved = 0, lastD = 0;
  const toMap = (cx, cy) => { const r = svg.getBoundingClientRect(); return [V.x + (cx - r.left) / r.width * V.w, V.y + (cy - r.top) / r.height * V.w * ar()]; };
  svg.addEventListener('pointerdown', e => { svg.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; $('q').blur(); if (pts.size === 2) { const [a, b] = [...pts.values()]; lastD = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  svg.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const o = pts.get(e.pointerId), r = svg.getBoundingClientRect();
    if (pts.size === 1) { const dx = e.clientX - o[0], dy = e.clientY - o[1]; moved += Math.abs(dx) + Math.abs(dy); V.x -= dx / r.width * V.w; V.y -= dy / r.height * V.w * ar(); pts.set(e.pointerId, [e.clientX, e.clientY]); draw(last); }
    else { pts.set(e.pointerId, [e.clientX, e.clientY]); const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); moved += 99; if (lastD) { const c = toMap((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); zoomAt(lastD / d, c[0], c[1]); } lastD = d; }
  });
  svg.addEventListener('pointerup', e => { pts.delete(e.pointerId); if (pts.size < 2) lastD = 0; if (!pts.size) { if (moved < 8) { const g = document.elementFromPoint(e.clientX, e.clientY)?.closest('g[data-id]'); if (g) pick(g.dataset.id, false); else if (S.sel) unpick(); } snap(); } });
  svg.addEventListener('pointercancel', e => { pts.delete(e.pointerId); lastD = 0; });
  svg.addEventListener('wheel', e => { e.preventDefault(); const c = toMap(e.clientX, e.clientY); zoomAt(e.deltaY > 0 ? 1.15 : 1 / 1.15, c[0], c[1]); }, { passive: false });
  return {
    draw,
    fit(list) {
      const ps = list.filter(p => p.lat); if (!ps.length) return;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      ps.forEach(p => { const x = X(p.lng), y = Y(p.lat); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
      const H = app.clientHeight, W = app.clientWidth, top = topH() + 10, us = Math.max(120, H - top - sheetVis() - 10);
      V.w = Math.min(40, Math.max(Math.max(1.2, x1 - x0 + 1.2), Math.max(1.2, y1 - y0 + 1.2) * W / us));
      const k = V.w / W; V.x = (x0 + x1) / 2 - V.w / 2; V.y = (y0 + y1) / 2 - (top + us / 2) * k; draw(last);
    },
    focus(p) { if (V.w > 5) V.w = 4; const k = V.w / app.clientWidth, top = topH(), cy = top + (app.clientHeight - top - sheetVis()) / 2; V.x = X(p.lng) - V.w / 2; V.y = Y(p.lat) - cy * k; draw(last); },
    zoom(d) { zoomAt(d > 0 ? .6 : 1 / .6); },
    resize() { draw(last); },
    view() { return [V.x, V.y, V.w, 'svg']; },
    setView(v) { if (v[3] === 'svg') { V = { x: v[0], y: v[1], w: v[2] }; draw(last); } }
  };
}

/* ---------- 목록·상세 ---------- */
const visible = () => C.filter(P, recs, S);
function item(p) {
  const r = recs[p.id] || {}, c = col(p.type), ok = p.precision === '확인';
  const bd = p.precision === '대략' ? '<span class="bd w">대략 위치</span>' : p.precision === '없음' ? '<span class="bd">위치 확인 중</span>' : '';
  return `<li><button class="it${p.id === S.sel ? ' on' : ''}" data-id="${esc(p.id)}"><span class="ic${ok ? '' : ' o'}" style="background:${c};color:${ok ? '#fff' : c}">${icon(p.type, 22)}</span><span><span class="nm">${esc(p.name)}</span><span class="mn">${p.menu ? esc(p.menu) : '대표 메뉴 확인 중'}</span><span class="sm">${esc(p.area)}${r.been ? ' · 가봤어요' : ''}${bd}</span></span><span class="rt">${r.saved ? '<span class="h">♥</span> ' : ''}${r.stars ? '★ ' + r.stars : ''}</span></button></li>`;
}
function list() {
  const v = visible(), nf = v.filter(p => p.type === '음식점').length, gb = $('chips').querySelector(`[data-g="${S.g}"]`);
  $('ttl').textContent = gb ? `${gb.textContent} ${v.length}곳` : `서울 맛집·카페 ${v.length}곳`;
  $('sum').textContent = `음식점 ${nf} · 카페 ${v.length - nf} · 지도 핀 ${v.filter(p => p.lat).length}곳`;
  $('tog').textContent = S.st === 'full' ? '지도 보기' : '목록 펼치기';
  $('body').innerHTML = (v.length ? `<ul class="items">${v.map(item).join('')}</ul>` : '<p class="none">조건에 맞는 곳이 없어요. 필터를 바꿔 보세요.</p>') +
    `<p class="foot">꽉 찬 핀은 위치를 확인한 곳, 점선 핀은 주소로 잡은 대략 위치예요. 위치를 못 찾은 곳은 목록에만 있어요. 메뉴·가격은 조사 시점(${esc(window.DATA_UPDATED || '')}) 기준이라 바뀌었을 수 있어요.<br>별점·메모·가봤어요·찜은 이 기기에만 저장돼요. 휴대폰을 바꾸거나 사파리 기록을 지우기 전에 백업해 두세요.</p>
    <div class="bk"><button id="bkSave" type="button">내 기록 백업 파일 받기</button><label for="bkLoad">백업 파일로 복원<input id="bkLoad" type="file" accept="application/json,.json"></label></div>`;
}
function detail() {
  const p = P.find(x => x.id === S.sel); if (!p) return list();
  const r = recs[p.id] || {}, enc = encodeURIComponent, c = col(p.type);
  const kk = p.lat ? `https://map.kakao.com/link/map/${enc(p.name)},${p.lat},${p.lng}` : `https://map.kakao.com/link/search/${enc(p.name)}`;
  const nv = `https://map.naver.com/p/search/${enc(p.name + ' ' + p.area)}`;
  $('ttl').textContent = p.name;
  $('sum').innerHTML = `<span class="kind" style="background:${c}">${p.type}</span> ${esc(p.area)}${r.stars ? ' · <b style="color:#f5a623">★ ' + r.stars + '</b>' : ''}`;
  $('tog').textContent = '← 목록';
  const ban = p.precision === '대략' ? '<p class="ban">대략 위치예요. 가기 전에 카카오맵에서 정확한 위치를 확인하세요.</p>' : p.precision === '없음' ? '<p class="ban">아직 지도 위치를 확인하는 중이라 핀이 없어요. 지도 버튼은 가게 이름으로 검색해요.</p>' : '';
  $('body').innerHTML = `<p class="ad">${esc(p.address)}</p>${ban}
  <div class="acts"><a class="k" href="${kk}" target="_blank" rel="noopener">카카오맵</a><a class="n" href="${nv}" target="_blank" rel="noopener">네이버 지도</a>
  <button class="tg" id="been" aria-pressed="${!!r.been}">${r.been ? '가봤어요 ✓' : '가봤어요'}</button><button class="tg" id="save" aria-pressed="${!!r.saved}">${r.saved ? '♥ 찜했어요' : '♡ 찜하기'}</button></div>
  <p class="lab">대표 메뉴</p><div class="menu"><div style="font-weight:700">${p.menu ? esc(p.menu) : '확인 중'}</div>${p.prices ? `<ul>${p.prices.map(x => `<li><span>${esc(x.item)}</span><span>${x.won.toLocaleString('ko-KR')}원</span></li>`).join('')}</ul>` : ''}</div>
  <p class="lab">내 별점</p><div class="stars">${[1, 2, 3, 4, 5].map(i => `<button data-s="${i}" class="${(r.stars || 0) >= i ? 'on' : ''}" aria-label="${i}점">★</button>`).join('')}</div>
  <p class="lab">한줄평·메모</p><textarea id="memo" placeholder="같이 간 사람, 다음에 먹을 메뉴…">${esc(r.note || '')}</textarea>
  <p class="src">출처 ${esc(p.source)}${p.prices ? ' · 가격은 바뀌었을 수 있어요' : ''}</p>`;
}

/* ---------- 아래 시트 ---------- */
const SH = () => { const H = app.clientHeight; return { peek: S.sel ? Math.min(300, H * .46) : 150, half: Math.round(H * .55), full: Math.max(260, H - topH() + 40) }; };
function sheetVis() { return SH()[S.st]; }
function place() { const h = SH(); sheet.style.height = h.full + 'px'; sheet.style.transform = `translateY(${h.full - h[S.st]}px)`; $('ctrl').style.bottom = (h[S.st === 'full' ? 'peek' : S.st] + 14) + 'px'; }
function setSt(st) { S.st = st; place(); if (!S.sel) $('tog').textContent = st === 'full' ? '지도 보기' : '목록 펼치기'; snap(); }

function render() { MAP && MAP.draw(visible()); S.sel ? detail() : list(); place(); snap(); }
function keepScroll(fn) { const b = $('body'), t = b.scrollTop; fn(); b.scrollTop = t; }
function pick(id, center) { S.sel = id; if (S.st !== 'half') S.st = 'peek'; render(); $('body').scrollTop = 0; const p = P.find(x => x.id === id); if (center && p && p.lat) MAP.focus(p); }
function unpick() { S.sel = null; S.st = 'peek'; render(); }
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2600); }
function snap() { try { sessionStorage.setItem('seoulmap.view', JSON.stringify({ S, v: MAP && MAP.view() })); } catch (e) {} }

/* ---------- 이벤트 ---------- */
$('chips').onclick = e => {
  const b = e.target.closest('.chip'); if (!b) return;
  if (b.dataset.f) S.f = b.dataset.f;
  if (b.dataset.s) S.show = S.show === b.dataset.s ? 'all' : b.dataset.s;
  if (b.dataset.g) S.g = S.g === b.dataset.g ? '' : b.dataset.g;
  syncChips(); S.sel = null; render(); MAP.fit(visible());
};
function syncChips() {
  $('chips').querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x.dataset.f ? x.dataset.f === S.f : x.dataset.s ? x.dataset.s === S.show : x.dataset.g === S.g));
}
$('q').oninput = e => { S.q = e.target.value; $('qx').hidden = !S.q; S.sel = null; if (S.st === 'peek' && S.q) S.st = 'half'; render(); };
$('q').onkeydown = e => { if (e.key === 'Enter') { e.target.blur(); MAP.fit(visible()); } };
$('qx').onclick = () => { $('q').value = ''; S.q = ''; $('qx').hidden = true; render(); MAP.fit(visible()); };
$('tog').onclick = e => { e.stopPropagation(); if (S.sel) return unpick(); setSt(S.st === 'full' ? 'peek' : 'full'); };
$('zin').onclick = () => MAP.zoom(1); $('zout').onclick = () => MAP.zoom(-1); $('zfit').onclick = () => MAP.fit(visible());
$('body').onclick = e => {
  const it = e.target.closest('.it'); if (it) return pick(it.dataset.id, true);
  if (e.target.id === 'bkSave') return backup();
  if (!S.sel) return;
  const s = e.target.closest('[data-s]');
  if (s) { const v = +s.dataset.s; rec(S.sel, { stars: (recs[S.sel] || {}).stars === v ? 0 : v }); return keepScroll(detail); }
  if (e.target.id === 'been') { rec(S.sel, { been: !(recs[S.sel] || {}).been }); MAP.draw(visible()); return keepScroll(detail); }
  if (e.target.id === 'save') { rec(S.sel, { saved: !(recs[S.sel] || {}).saved }); MAP.draw(visible()); return keepScroll(detail); }
};
$('body').oninput = e => { if (e.target.id === 'memo' && S.sel) rec(S.sel, { note: e.target.value }); };
$('body').onchange = async e => {
  if (e.target.id !== 'bkLoad' || !e.target.files[0]) return;
  try {
    const next = C.parseBackup(await e.target.files[0].text());
    recs = next; persist(); render(); toast(`복원했어요 · 기록 ${Object.keys(next).length}곳`);
  } catch (err) { toast(err.message + ' · 기존 기록은 그대로예요'); }
  e.target.value = '';
};
function backup() {
  const blob = new Blob([C.exportBackup(recs)], { type: 'application/json' }), d = new Date();
  const name = `맛집지도-내기록-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
  const f = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: name }).catch(() => {}); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// 시트 끌기
{
  let y0 = 0, t0 = 0, drag = false, moved = 0; const g = $('grab');
  g.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; drag = true; moved = 0; y0 = e.clientY; const h = SH(); t0 = h.full - h[S.st]; sheet.classList.add('drag'); g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointermove', e => { if (!drag) return; const h = SH(), d = e.clientY - y0; moved = Math.max(moved, Math.abs(d)); sheet.style.transform = `translateY(${Math.min(h.full - h.peek + 40, Math.max(0, t0 + d))}px)`; });
  const end = e => {
    if (!drag) return; drag = false; sheet.classList.remove('drag'); const h = SH(), vis = h.full - (t0 + (e.clientY - y0));
    if (moved < 6) return setSt(S.st === 'peek' ? 'half' : S.st === 'half' ? 'full' : 'peek');
    let best = 'peek', bd = 1e9; ['peek', 'half', 'full'].forEach(o => { const d = Math.abs(h[o] - vis); if (d < bd) { bd = d; best = o; } }); setSt(best);
  };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
}
const ro = new ResizeObserver(() => { place(); MAP && MAP.resize(); }); ro.observe(app);
// 키보드·자동 스크롤로 화면 틀이 밀리면 바로 되돌림
app.addEventListener('scroll', () => { if (app.scrollTop || app.scrollLeft) { app.scrollTop = 0; app.scrollLeft = 0; } });
window.addEventListener('scroll', () => { if (window.scrollY) window.scrollTo(0, 0); });

/* ---------- 시작 ---------- */
(async function start() {
  try { MAP = window.L ? leafletMap() : svgMap(); } catch (e) { $('map').innerHTML = ''; MAP = svgMap(); }
  window.MAP_KIND = window.L ? 'leaflet' : 'svg';
  recs = await loadRecs();
  try {
    const r = await fetch('places.json', { cache: 'no-cache' }); const d = await r.json();
    window.DATA_UPDATED = d.updated || ''; P = C.loadPlaces(d).places;
  } catch (e) { $('sum').textContent = '가게 정보를 못 불러왔어요'; $('body').innerHTML = '<p class="none">인터넷 연결을 확인하고 다시 열어 주세요.</p>'; return; }
  let saved = null; try { saved = JSON.parse(sessionStorage.getItem('seoulmap.view') || 'null'); } catch (e) {}
  if (saved && saved.S) { S = Object.assign(S, saved.S); if (S.sel && !P.some(p => p.id === S.sel)) S.sel = null; $('q').value = S.q; $('qx').hidden = !S.q; syncChips(); }
  render();
  if (saved && saved.v) MAP.setView(saved.v); else MAP.fit(P.filter(p => p.lat && p.lng > 126.9 && p.lng < 127.07 && p.lat > 37.52));
  window.APP_READY = true;
})();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
