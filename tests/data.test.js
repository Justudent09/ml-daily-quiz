// Проверка questions.json
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const D = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'questions.json'), 'utf8'));

test('структура и количество', () => {
  assert.equal(D.topics.length, 29);
  assert.ok(D.questions.length >= 100, 'вопросов: ' + D.questions.length);
  assert.equal(D.parts.length, 3);
});
test('у каждой темы есть вопросы и формулировка из источника', () => {
  const cnt = {}; D.questions.forEach(q => cnt[q.t] = (cnt[q.t] || 0) + 1);
  D.topics.forEach(t => { assert.ok(t.exam && t.exam.length > 20, 'exam ' + t.id); assert.ok((cnt[t.id] || 0) >= 4, 'тема ' + t.id); });
});
test('вопросы корректны', () => {
  const ids = new Set(), topicIds = new Set(D.topics.map(t => t.id));
  for (const q of D.questions) {
    assert.ok(!ids.has(q.id), 'дубль id ' + q.id); ids.add(q.id);
    assert.ok(topicIds.has(q.t), q.id);
    assert.equal(q.o.length, 4, q.id);
    assert.equal(new Set(q.o).size, 4, 'одинаковые варианты ' + q.id);
    assert.ok(Number.isInteger(q.a) && q.a >= 0 && q.a < 4, q.id);
    assert.ok(q.q.trim() && q.e.trim(), q.id);
    q.o.forEach(o => assert.ok(o.trim(), q.id));
  }
});
test('правильные ответы распределены по позициям', () => {
  const c = [0, 0, 0, 0]; D.questions.forEach(q => c[q.a]++);
  c.forEach(x => assert.ok(x > D.questions.length * 0.1));
});

// ---- часть 1 (по лекциям) и формулы ----
const part1 = D.topics.filter(t => t.part === 1).map(t => t.id);
const texOf = s => (s.match(/\$\$[\s\S]+?\$\$|\$[^$]+\$/g) || []);
const allStrings = q => [q.q, q.e, q.s || '', ...q.o];

test('часть 1: 9 тем, по ≥8 вопросов, id вида m###, есть ссылка на слайд или пометка «вне лекций»', () => {
  assert.equal(part1.length, 9);
  for (const tid of part1) {
    const qs = D.questions.filter(q => q.t === tid);
    assert.ok(qs.length >= 8, 'тема ' + tid + ': ' + qs.length);
    qs.forEach(q => { assert.match(q.id, /^m\d{3}$/); assert.ok(q.s || q.x === 1, 'нет источника ' + q.id); });
  }
});
test('часть 1: преобладают формулы и доля «вне лекций» небольшая', () => {
  const qs = D.questions.filter(q => part1.includes(q.t));
  const withTex = qs.filter(q => allStrings(q).some(s => texOf(s).length)).length;
  assert.ok(withTex / qs.length > 0.7, 'формулы в ' + withTex + '/' + qs.length);
  assert.ok(qs.filter(q => q.x).length / qs.length < 0.25);
});
test('LaTeX: $ парные, нет управляющих символов и «<» внутри формул, скобки сбалансированы', () => {
  for (const q of D.questions) for (const s of allStrings(q)) {
    assert.ok(!/[\x00-\x08\x0b-\x1f]/.test(s), 'управляющий символ в ' + q.id + ': ' + JSON.stringify(s));
    assert.equal((s.replace(/\$\$/g, '').match(/\$/g) || []).length % 2, 0, 'непарный $ ' + q.id + ': ' + s);
    for (const f of texOf(s)) {
      assert.ok(!/[<>]/.test(f), 'знак < или > внутри формулы ' + q.id + ': ' + f);
      let d = 0; for (const ch of f.replace(/\\[{}]/g, '')) { if (ch === '{') d++; if (ch === '}') d--; assert.ok(d >= 0, q.id + ' ' + f); }
      assert.equal(d, 0, 'скобки {} не сбалансированы ' + q.id + ': ' + f);
    }
  }
});
test('части 2–3 сохранили прежние id (прогресс не ломается)', () => {
  const legacy = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'legacy_ids.json'), 'utf8'));
  const ids = new Set(D.questions.map(q => q.id));
  for (const tid of Object.keys(legacy)) legacy[tid].forEach(id => assert.ok(ids.has(id), 'пропал id ' + id));
});
