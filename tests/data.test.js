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
