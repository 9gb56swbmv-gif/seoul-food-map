// 서울 맛집·카페 지도 · 화면과 상관없는 규칙 (브라우저와 시험 스크립트가 같이 씀)
(function (g) {
  const TYPES = ['음식점', '카페'];
  const PREC = ['확인', '대략', '없음'];
  const GROUP = {
    성수: ['성수', '서울숲'],
    연남: ['연남', '망원', '대흥'],
    서촌: ['서촌', '북촌', '안국', '계동', '정동'],
    을지로: ['을지로', '명동', '익선', '종로3가', '광화문', '신당', '약수'],
    한남: ['한남', '용산', '해방촌', '신용산']
  };
  const norm = s => String(s || '').toLowerCase().replace(/\s+/g, '');

  // places.json 하나 또는 여러 개를 받아 고유 지점 목록으로 만든다.
  // 같은 id, 또는 같은 이름+주소는 한 곳으로 합친다 (같은 파일을 두 번 읽어도 개수 불변).
  function loadPlaces(...docs) {
    const byId = new Map(), byKey = new Map(), bad = [];
    for (const d of docs) {
      const list = Array.isArray(d) ? d : d && Array.isArray(d.places) ? d.places : null;
      if (!list) throw new Error('places.json 형식이 아니에요');
      for (const raw of list) {
        const p = clean(raw);
        if (!p) { bad.push(raw); continue; }
        const key = norm(p.name) + '|' + norm(p.address);
        const prev = byId.get(p.id) || byKey.get(key);
        if (prev) Object.assign(prev, p, { id: prev.id });
        else { byId.set(p.id, p); byKey.set(key, p); }
      }
    }
    return { places: [...byId.values()], bad };
  }

  function clean(r) {
    if (!r || typeof r.id !== 'string' || !r.id || typeof r.name !== 'string' || !r.name.trim()) return null;
    if (!TYPES.includes(r.type)) return null;
    const p = {
      id: r.id, name: r.name.trim(), type: r.type, area: String(r.area || ''), menu: String(r.menu || ''),
      address: String(r.address || ''), source: String(r.source || ''),
      precision: PREC.includes(r.precision) ? r.precision : '없음'
    };
    const lat = +r.lat, lng = +r.lng;
    // 서울 범위 밖이거나 없는 좌표는 핀을 만들지 않는다 (추정 금지)
    if (p.precision !== '없음' && lat > 37.4 && lat < 37.72 && lng > 126.75 && lng < 127.2) { p.lat = lat; p.lng = lng; }
    else p.precision = '없음';
    if (Array.isArray(r.prices)) p.prices = r.prices.filter(x => x && x.item && Number.isFinite(+x.won)).map(x => ({ item: String(x.item), won: +x.won }));
    return p;
  }

  // f: 'all'|'음식점'|'카페', g: 동네 묶음, q: 검색어, show: 'all'|'new'(안 가본 곳)|'saved'(찜)
  function filter(places, recs, o) {
    const q = norm(o.q), grp = GROUP[o.g];
    return places.filter(p => {
      const r = recs[p.id] || {};
      if (o.f && o.f !== 'all' && p.type !== o.f) return false;
      if (grp && !grp.includes(p.area)) return false;
      if (o.show === 'new' && r.been) return false;
      if (o.show === 'saved' && !r.saved) return false;
      if (q && !norm(p.name + p.area + p.menu + p.address).includes(q)) return false;
      return true;
    });
  }

  // 내 기록: { id: { been, saved, stars(0~5), note, at } } — 가게 id로만 묶어서 가게 이름·데이터가 바뀌어도 유지
  function setRec(recs, id, patch) {
    const r = Object.assign({}, recs[id], patch, { at: Date.now() });
    const out = Object.assign({}, recs);
    if (!r.been && !r.saved && !r.stars && !r.note) delete out[id]; else out[id] = r;
    return out;
  }

  function exportBackup(recs) {
    return JSON.stringify({ app: 'seoul-food-map', kind: 'my-records', v: 1, exported: new Date().toISOString(), records: recs }, null, 1);
  }

  // 손상되거나 다른 앱의 파일이면 오류를 던지고 아무것도 바꾸지 않는다
  function parseBackup(text) {
    let d;
    try { d = JSON.parse(text); } catch (e) { throw new Error('백업 파일이 손상됐어요'); }
    if (!d || d.app !== 'seoul-food-map' || d.kind !== 'my-records' || d.v !== 1 || !d.records || typeof d.records !== 'object' || Array.isArray(d.records))
      throw new Error('이 앱의 백업 파일이 아니에요');
    const out = {};
    for (const [id, r] of Object.entries(d.records)) {
      if (!r || typeof r !== 'object') throw new Error('백업 파일이 손상됐어요');
      const stars = r.stars == null ? 0 : +r.stars;
      if (!Number.isInteger(stars) || stars < 0 || stars > 5) throw new Error('백업 파일이 손상됐어요');
      out[id] = { been: !!r.been, saved: !!r.saved, stars, note: String(r.note || '').slice(0, 2000), at: +r.at || 0 };
    }
    return out;
  }

  g.Core = { GROUP, loadPlaces, filter, setRec, exportBackup, parseBackup };
})(typeof window !== 'undefined' ? window : globalThis);
