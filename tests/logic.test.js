const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const L = require('../logic.js');
const D = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'questions.json'), 'utf8'));

test('даты', () => {
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(L.dayNum('2026-12-07') - L.dayNum('2026-12-06'), 1);
});
test('набор дня детерминирован, уникален и нужного размера', () => {
  const s = L.newState();
  const a = L.pickDaily(s, D.questions, '2026-12-06', 10), b = L.pickDaily(s, D.questions, '2026-12-06', 10), c = L.pickDaily(s, D.questions, '2026-12-07', 10);
  assert.deepEqual(a, b); assert.equal(a.length, 10); assert.equal(new Set(a).size, 10);
  assert.notDeepEqual(a, c);
});
test('ensureDaily фиксирует набор в течение дня', () => {
  const s = L.newState(), d1 = L.ensureDaily(s, D.questions, '2026-12-06', 10).ids.slice();
  L.applyAnswer(s, d1[0], false, '2026-12-06');
  assert.deepEqual(L.ensureDaily(s, D.questions, '2026-12-06', 10).ids, d1);
  assert.notDeepEqual(L.ensureDaily(s, D.questions, '2026-12-07', 10).ids, d1);
});
test('интервальное повторение: ошибка и верные ответы', () => {
  const s = L.newState(), id = D.questions[0].id, t = '2026-12-06';
  let p = L.applyAnswer(s, id, true, t); assert.equal(p.box, 1); assert.equal(p.due, L.dayNum(t) + 1);
  p = L.applyAnswer(s, id, true, t); assert.equal(p.box, 2); assert.equal(p.due, L.dayNum(t) + 2);
  p = L.applyAnswer(s, id, true, t); assert.equal(p.box, 3);
  p = L.applyAnswer(s, id, false, t); assert.equal(p.box, 1); assert.equal(p.last, 1);
  assert.deepEqual(L.mistakeIds(s, D.questions), [id]);
  L.applyAnswer(s, id, true, t); assert.deepEqual(L.mistakeIds(s, D.questions), []);
});
test('приоритет: ошибки и повторения идут раньше новых и «непросроченных»', () => {
  const s = L.newState(), t = '2026-12-06', qs = D.questions;
  L.applyAnswer(s, qs[0].id, false, '2026-12-01');
  L.applyAnswer(s, qs[1].id, true, t); L.applyAnswer(s, qs[1].id, true, t); L.applyAnswer(s, qs[1].id, true, t); // далеко вперёд
  const daily = L.pickDaily(s, qs, t, 10);
  assert.ok(daily.includes(qs[0].id), 'ошибочный вопрос должен попасть в набор');
  assert.ok(!daily.includes(qs[1].id), 'недавно выученный вопрос не должен попасть');
});
test('серия дней', () => {
  const s = L.newState();
  ['2026-12-01', '2026-12-02', '2026-12-03'].forEach(d => L.markDailyDone(s, d));
  assert.equal(L.streak(s, '2026-12-03').current, 3);
  assert.equal(L.streak(s, '2026-12-04').current, 3, 'серия жива, если вчера был выполнен набор');
  assert.equal(L.streak(s, '2026-12-05').current, 0, 'пропущенный день обнуляет серию');
  assert.equal(L.streak(s, '2026-12-05').best, 3);
  L.markDailyDone(s, '2026-12-05'); assert.equal(L.streak(s, '2026-12-05').current, 1);
});
test('статистика по темам и общая', () => {
  const s = L.newState(), t = '2026-12-06', q = D.questions[0];
  L.applyAnswer(s, q.id, true, t); L.applyAnswer(s, D.questions[1].id, false, t);
  const ts = L.topicStats(s, D.questions, D.topics), tot = L.totals(s, D.questions);
  assert.equal(tot.answers, 2); assert.equal(tot.right, 1); assert.equal(tot.mistakes, 1);
  assert.equal(ts[q.t].right + ts[D.questions[1].t].right >= 1, true);
});
test('сериализация и разбиение на куски', () => {
  const s = L.newState(); D.questions.forEach((q, i) => L.applyAnswer(s, q.id, i % 3 !== 0, '2026-12-06'));
  const json = JSON.stringify(s), parts = L.chunkString(json, 3000);
  assert.equal(parts.join(''), json); assert.ok(parts.every(p => p.length <= 3000));
  assert.deepEqual(L.normalize(JSON.parse(json)).p, s.p);
  assert.doesNotThrow(() => L.normalize(null)); assert.doesNotThrow(() => L.normalize({ p: 1, done: 'x' }));
});
test('практика по теме и ошибки', () => {
  const s = L.newState(), ids = L.pickTopic(s, D.questions, 12, '2026-12-06', 1, 10);
  assert.ok(ids.length >= 4 && ids.every(id => D.questions.find(q => q.id === id).t === 12));
  assert.deepEqual(L.pickMistakes(s, D.questions, '2026-12-06', 1, 10), []);
});
