/* Чистая логика викторины: без DOM и Telegram, чтобы её можно было тестировать в Node.
 * Подключается и в браузере (window.QuizLogic), и в Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QuizLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAILY_SIZE = 10;
  var INTERVALS = [0, 1, 2, 4, 8, 16, 32]; // дни до повторения для коробок Лейтнера 0..6
  var MAX_BOX = INTERVALS.length - 1;
  var MASTERED_BOX = 4;
  var LOG_DAYS = 120;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateStr(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  // номер дня (целое), не зависит от часового пояса и перехода на летнее время
  function dayNum(s) { var p = s.split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000); }
  function addDays(s, n) { var d = new Date(dayNum(s) * 86400000 + n * 86400000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }

  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function newState() { return { v: 1, p: {}, log: {}, done: [], best: 0, daily: null, t: 0 }; }

  // p[qid] = [box, dueDayNum, seen, right, wrong, lastWrong]
  function getP(state, id) {
    var p = state.p[id];
    return p ? { box: p[0], due: p[1], seen: p[2], right: p[3], wrong: p[4], last: p[5] } : { box: 0, due: 0, seen: 0, right: 0, wrong: 0, last: 0 };
  }

  function applyAnswer(state, id, correct, today) {
    var p = getP(state, id), dn = dayNum(today);
    p.seen++;
    if (correct) {
      p.right++; p.last = 0;
      p.box = Math.min(MAX_BOX, p.box + 1);
      p.due = dn + INTERVALS[p.box];
    } else {
      p.wrong++; p.last = 1;
      p.box = Math.max(0, p.box - 2); // ошибка отбрасывает назад, но не в самый ноль
      p.due = dn + 1;
    }
    state.p[id] = [p.box, p.due, p.seen, p.right, p.wrong, p.last];
    var l = state.log[today] || [0, 0];
    l[0]++; if (correct) l[1]++;
    state.log[today] = l;
    pruneLog(state, today);
    return p;
  }

  function pruneLog(state, today) {
    var keys = Object.keys(state.log), dn = dayNum(today);
    for (var i = 0; i < keys.length; i++) if (dn - dayNum(keys[i]) > LOG_DAYS) delete state.log[keys[i]];
    if (state.done.length > LOG_DAYS * 2) state.done = state.done.slice(-LOG_DAYS * 2);
  }

  // приоритет вопроса: ошибки > пора повторять > новые; слегка рандомизируется
  function priority(state, q, today, rnd) {
    var p = getP(state, q.id), dn = dayNum(today), s = 0;
    if (p.last) s += 3;
    if (p.seen === 0) s += 2;
    else if (p.due <= dn) s += 2 + Math.min(3, (dn - p.due) * 0.2);
    else s -= 1 + Math.min(3, (p.due - dn) * 0.1);
    return s + rnd() * 1.5;
  }

  function rank(state, questions, today, seedKey, filter) {
    var rnd = mulberry32(hashStr(seedKey));
    var list = questions.filter(filter || function () { return true; });
    var scored = list.map(function (q) { return { q: q, s: priority(state, q, today, rnd) }; });
    scored.sort(function (a, b) { return b.s - a.s || (a.q.id < b.q.id ? -1 : 1); });
    return scored.map(function (x) { return x.q; });
  }

  // набор дня: детерминирован датой и состоянием на момент формирования; сохраняется в state.daily
  function pickDaily(state, questions, today, size) {
    return rank(state, questions, today, 'daily|' + today, null).slice(0, size || DAILY_SIZE).map(function (q) { return q.id; });
  }

  function ensureDaily(state, questions, today, size) {
    if (!state.daily || state.daily.date !== today) {
      state.daily = { date: today, ids: pickDaily(state, questions, today, size), ans: {} };
    }
    return state.daily;
  }

  function pickTopic(state, questions, topicId, today, salt, size) {
    return rank(state, questions, today, 'topic|' + topicId + '|' + today + '|' + (salt || 0), function (q) { return topicId == null || q.t === topicId; })
      .slice(0, size || DAILY_SIZE).map(function (q) { return q.id; });
  }

  function mistakeIds(state, questions) {
    return questions.filter(function (q) { return getP(state, q.id).last === 1; }).map(function (q) { return q.id; });
  }

  function pickMistakes(state, questions, today, salt, size) {
    var ids = mistakeIds(state, questions), rnd = mulberry32(hashStr('mist|' + today + '|' + (salt || 0)));
    var arr = ids.map(function (id) { return { id: id, r: rnd() }; }).sort(function (a, b) { return a.r - b.r; });
    return arr.slice(0, size || DAILY_SIZE).map(function (x) { return x.id; });
  }

  function markDailyDone(state, today) {
    if (state.done.indexOf(today) < 0) state.done.push(today);
    var s = streak(state, today);
    if (s.current > (state.best || 0)) state.best = s.current;
  }

  function streak(state, today) {
    var set = {}; state.done.forEach(function (d) { set[d] = 1; });
    var cur = 0, d = set[today] ? today : addDays(today, -1);
    while (set[d]) { cur++; d = addDays(d, -1); }
    var sorted = Object.keys(set).sort(), best = 0, run = 0, prev = null;
    sorted.forEach(function (x) {
      run = (prev && dayNum(x) - dayNum(prev) === 1) ? run + 1 : 1;
      if (run > best) best = run; prev = x;
    });
    return { current: cur, best: Math.max(best, state.best || 0), todayDone: !!set[today] };
  }

  function topicStats(state, questions, topics) {
    var out = {};
    topics.forEach(function (t) { out[t.id] = { id: t.id, total: 0, seen: 0, right: 0, wrong: 0, mastered: 0, mistakes: 0 }; });
    questions.forEach(function (q) {
      var p = getP(state, q.id), o = out[q.t];
      o.total++; if (p.seen) o.seen++; o.right += p.right; o.wrong += p.wrong;
      if (p.box >= MASTERED_BOX && p.seen) o.mastered++;
      if (p.last) o.mistakes++;
    });
    Object.keys(out).forEach(function (k) { var o = out[k], n = o.right + o.wrong; o.acc = n ? o.right / n : null; });
    return out;
  }

  function totals(state, questions) {
    var r = 0, w = 0, seen = 0, mastered = 0, mistakes = 0;
    questions.forEach(function (q) {
      var p = getP(state, q.id); r += p.right; w += p.wrong;
      if (p.seen) seen++; if (p.seen && p.box >= MASTERED_BOX) mastered++; if (p.last) mistakes++;
    });
    return { answers: r + w, right: r, wrong: w, seen: seen, mastered: mastered, mistakes: mistakes, acc: r + w ? r / (r + w) : null };
  }

  function lastDays(state, today, n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) { var d = addDays(today, -i), l = state.log[d]; out.push({ date: d, n: l ? l[0] : 0, c: l ? l[1] : 0 }); }
    return out;
  }

  // сериализация и разбиение на куски для CloudStorage (значение ограничено 4096 символами)
  function chunkString(s, size) { var out = []; for (var i = 0; i < s.length; i += size) out.push(s.slice(i, i + size)); return out.length ? out : ['']; }
  function normalize(st) {
    var s = newState();
    if (!st || typeof st !== 'object') return s;
    s.p = (st.p && typeof st.p === 'object') ? st.p : {};
    s.log = (st.log && typeof st.log === 'object') ? st.log : {};
    s.done = Array.isArray(st.done) ? st.done : [];
    s.best = +st.best || 0; s.t = +st.t || 0;
    s.daily = (st.daily && st.daily.date && Array.isArray(st.daily.ids)) ? { date: st.daily.date, ids: st.daily.ids, ans: st.daily.ans || {} } : null;
    return s;
  }

  return {
    DAILY_SIZE: DAILY_SIZE, INTERVALS: INTERVALS, MASTERED_BOX: MASTERED_BOX,
    dateStr: dateStr, dayNum: dayNum, addDays: addDays, hashStr: hashStr, mulberry32: mulberry32,
    newState: newState, normalize: normalize, getP: getP, applyAnswer: applyAnswer,
    pickDaily: pickDaily, ensureDaily: ensureDaily, pickTopic: pickTopic, pickMistakes: pickMistakes, mistakeIds: mistakeIds,
    markDailyDone: markDailyDone, streak: streak, topicStats: topicStats, totals: totals, lastDays: lastDays,
    chunkString: chunkString
  };
});
