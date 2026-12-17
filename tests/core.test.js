// node tests/core.test.js  — 합격 기준 1~4 (가게 데이터·내 기록 규칙)
const fs = require('fs'), path = require('path'), assert = require('assert');
require('../core.js'); const C = globalThis.Core;
const doc = JSON.parse(fs.readFileSync(path.join(__dirname, '../places.json'), 'utf8'));
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('통과 ·', name); };
const P = C.loadPlaces(doc).places;

ok('데이터 79곳·고유 id·좌표 범위', () => {
  assert.strictEqual(P.length, 79);
  assert.strictEqual(new Set(P.map(p => p.id)).size, 79);
  assert.strictEqual(P.filter(p => p.lat).length, 58);
});

ok('기준1 필터 조합 결과가 직접 센 값과 일치 (종류×동네×보기×검색 전부)', () => {
  const recs = { p01: { been: true }, p02: { saved: true }, p45: { been: true, saved: true } };
  const qs = ['', '성수', '라멘', '카페', '없는가게'];
  for (const f of ['all', '음식점', '카페']) for (const g of ['', ...Object.keys(C.GROUP)]) for (const show of ['all', 'new', 'saved']) for (const q of qs) {
    const got = C.filter(P, recs, { f, g, show, q }).map(p => p.id);
    const want = P.filter(p => (f === 'all' || p.type === f) && (!g || C.GROUP[g].includes(p.area)) &&
      (show !== 'new' || !(recs[p.id] || {}).been) && (show !== 'saved' || (recs[p.id] || {}).saved) &&
      (!q || (p.name + p.area + p.menu + p.address).replace(/\s+/g, '').toLowerCase().includes(q))).map(p => p.id);
    assert.deepStrictEqual(got, want, JSON.stringify({ f, g, show, q }));
  }
});

ok('기준2 같은 파일을 두 번 불러와도 핀·가게 수 그대로', () => {
  const twice = C.loadPlaces(doc, doc).places;
  assert.strictEqual(twice.length, P.length);
  assert.strictEqual(twice.filter(p => p.lat).length, P.filter(p => p.lat).length);
  // 다른 id로 같은 가게(이름+주소 같음)가 들어와도 한 곳으로 합침
  const dup = JSON.parse(JSON.stringify(doc)); dup.places = [Object.assign({}, doc.places[0], { id: 'p999' })];
  assert.strictEqual(C.loadPlaces(doc, dup).places.length, 79);
});

ok('기준3 가게 이름·메뉴·좌표가 바뀌거나 병합돼도 내 기록 유지', () => {
  let recs = C.setRec({}, 'p01', { stars: 5, note: '최고', been: true });
  const upd = JSON.parse(JSON.stringify(doc));
  upd.places[0].name = '담린 (이름 변경)'; upd.places[0].menu = '새 메뉴'; upd.places[0].lat = 37.5466;
  const merged = C.loadPlaces(doc, upd).places;
  const p = merged.find(x => x.id === 'p01');
  assert.strictEqual(p.name, '담린 (이름 변경)');
  assert.deepStrictEqual({ s: recs[p.id].stars, n: recs[p.id].note, b: recs[p.id].been }, { s: 5, n: '최고', b: true });
  // 다른 가게를 고쳐도 내 기록 개수 그대로
  recs = C.setRec(recs, 'p02', { saved: true });
  assert.strictEqual(Object.keys(recs).length, 2);
});

ok('기준4 손상되거나 다른 앱의 백업 파일은 거부, 정상 파일은 그대로 복원', () => {
  const recs = C.setRec(C.setRec({}, 'p01', { stars: 4, note: '메모' }), 'p10', { saved: true, been: true });
  const back = C.parseBackup(C.exportBackup(recs));
  const pick = r => ({ been: !!r.been, saved: !!r.saved, stars: r.stars || 0, note: r.note || '' });
  for (const id of Object.keys(recs)) assert.deepStrictEqual(pick(back[id]), pick(recs[id]), id);
  assert.deepStrictEqual(Object.keys(back).sort(), Object.keys(recs).sort());
  const bad = ['', '{', 'null', '[]', '{"app":"x","kind":"my-records","v":1,"records":{}}',
    JSON.stringify({ app: 'seoul-food-map', kind: 'my-records', v: 1, records: [] }),
    JSON.stringify({ app: 'seoul-food-map', kind: 'my-records', v: 1, records: { p01: { stars: 9 } } }),
    JSON.stringify({ app: 'seoul-food-map', kind: 'my-records', v: 1, records: { p01: 'x' } }),
    C.exportBackup(recs).slice(0, 40)];
  for (const b of bad) assert.throws(() => C.parseBackup(b), b.slice(0, 30));
});

ok('잘못된 가게 행(이름·종류 없음, 서울 밖 좌표)은 빼거나 핀 없음 처리', () => {
  const r = C.loadPlaces({ places: [{ id: 'x1', name: '', type: '카페' }, { id: 'x2', name: 'a', type: '술집' }, { id: 'x3', name: 'b', type: '카페', precision: '확인', lat: 35.1, lng: 129 }] });
  assert.strictEqual(r.bad.length, 2); assert.strictEqual(r.places[0].precision, '없음'); assert.ok(!r.places[0].lat);
});
console.log(`\n${n}개 모두 통과`);
