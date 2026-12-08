/* ML Daily — Telegram Mini App: ежедневная викторина по машинному обучению.
 * Без бэкенда. Прогресс: Telegram CloudStorage + localStorage (резерв / обычный браузер). */
(function () {
  'use strict';
  var L = window.QuizLogic;
  var tg = (window.Telegram && window.Telegram.WebApp) || null;
  var inTg = !!(tg && tg.initData);           // реально открыто внутри Telegram
  var $app = document.getElementById('app');
  var $bar = document.getElementById('mainbar');
  var $btn = document.getElementById('mainbtn');
  var LS_KEY = 'mlq_state_v1', CHUNK = 3000;

  var DATA = null, BY_ID = {}, state = L.newState();
  var stack = [];                              // стек экранов {name, params}
  var session = null;                          // текущая серия вопросов

  /* ---------- утилиты ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pl(n, f) { var a = Math.abs(n) % 100, b = a % 10; if (a > 10 && a < 20) return f[2]; if (b > 1 && b < 5) return f[1]; if (b === 1) return f[0]; return f[2]; }
  function pct(x) { return x == null ? '—' : Math.round(x * 100) + '%'; }
  function today() { return L.dateStr(new Date()); }
  function topicOf(id) { for (var i = 0; i < DATA.topics.length; i++) if (DATA.topics[i].id === id) return DATA.topics[i]; return null; }

  /* ---------- Telegram-обёртки ---------- */
  var haptic = {
    impact: function (s) { try { if (inTg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred(s || 'light'); } catch (e) {} },
    notify: function (t) { try { if (inTg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred(t); } catch (e) {} },
    select: function () { try { if (inTg && tg.HapticFeedback) tg.HapticFeedback.selectionChanged(); } catch (e) {} }
  };
  var mainHandler = null, backHandler = null;
  function setMain(text, handler) {
    mainHandler = handler;
    if (inTg && tg.MainButton) {
      try { tg.MainButton.setText(text); tg.MainButton.show(); tg.MainButton.enable(); } catch (e) {}
    } else { $btn.textContent = text; $bar.hidden = false; }
  }
  function hideMain() {
    mainHandler = null;
    if (inTg && tg.MainButton) { try { tg.MainButton.hide(); } catch (e) {} } else { $bar.hidden = true; }
  }
  function onMainClick() { if (mainHandler) { haptic.impact('light'); mainHandler(); } }
  function setBack(show) {
    backHandler = show ? back : null;
    if (inTg && tg.BackButton) { try { show ? tg.BackButton.show() : tg.BackButton.hide(); } catch (e) {} }
  }
  function confirmBox(msg, cb) {
    if (inTg && tg.showConfirm) { try { tg.showConfirm(msg, cb); return; } catch (e) {} }
    cb(window.confirm(msg));
  }

  /* ---------- хранилище: CloudStorage + localStorage ---------- */
  var cloudOK = inTg && !!tg.CloudStorage && (!tg.isVersionAtLeast || tg.isVersionAtLeast('6.9'));
  var lastChunks = 0, saveTimer = null;
  function withTimeout(fn, ms) {
    return new Promise(function (resolve) {
      var done = false, to = setTimeout(function () { if (!done) { done = true; resolve(null); } }, ms || 3500);
      try { fn(function (err, val) { if (done) return; done = true; clearTimeout(to); resolve(err ? null : (val === undefined ? true : val)); }); }
      catch (e) { if (!done) { done = true; clearTimeout(to); resolve(null); } }
    });
  }
  function cloudLoad() {
    if (!cloudOK) return Promise.resolve(null);
    return withTimeout(function (cb) { tg.CloudStorage.getItem('mlq_n', cb); }).then(function (n) {
      n = parseInt(n, 10); if (!n || n < 1 || n > 20) return null; lastChunks = n;
      var keys = []; for (var i = 0; i < n; i++) keys.push('mlq_' + i);
      return withTimeout(function (cb) { tg.CloudStorage.getItems(keys, cb); }).then(function (vals) {
        if (!vals) return null;
        var s = ''; for (var i = 0; i < n; i++) { if (typeof vals['mlq_' + i] !== 'string') return null; s += vals['mlq_' + i]; }
        try { return L.normalize(JSON.parse(s)); } catch (e) { return null; }
      });
    });
  }
  function localLoad() {
    try { var s = localStorage.getItem(LS_KEY); return s ? L.normalize(JSON.parse(s)) : null; } catch (e) { return null; }
  }
  function loadState() {
    var local = localLoad();
    return cloudLoad().then(function (cloud) {
      if (cloud && local) return cloud.t >= local.t ? cloud : local;
      return cloud || local || L.newState();
    });
  }
  function cloudSave(json) {
    if (!cloudOK) return;
    var parts = L.chunkString(json, CHUNK), n = parts.length;
    Promise.all(parts.map(function (p, i) { return withTimeout(function (cb) { tg.CloudStorage.setItem('mlq_' + i, p, cb); }); })).then(function (r) {
      if (r.some(function (x) { return x === null; })) return;
      return withTimeout(function (cb) { tg.CloudStorage.setItem('mlq_n', String(n), cb); }).then(function () {
        if (lastChunks > n) { var stale = []; for (var i = n; i < lastChunks; i++) stale.push('mlq_' + i); withTimeout(function (cb) { tg.CloudStorage.removeItems(stale, cb); }); }
        lastChunks = n;
      });
    });
  }
  function saveNow() {
    clearTimeout(saveTimer); saveTimer = null;
    state.t = Date.now();
    var json = JSON.stringify(state);
    try { localStorage.setItem(LS_KEY, json); } catch (e) {}
    cloudSave(json);
  }
  function save() { try { state.t = Date.now(); localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {} clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 600); }
  document.addEventListener('visibilitychange', function () { if (document.hidden && saveTimer) saveNow(); });
  window.addEventListener('pagehide', function () { if (saveTimer) saveNow(); });

  /* ---------- навигация ---------- */
  function go(name, params, replace) {
    if (replace) stack[stack.length - 1] = { name: name, params: params || {} }; else stack.push({ name: name, params: params || {} });
    render();
  }
  function back() {
    if (stack.length > 1) { stack.pop(); haptic.select(); render(); }
  }
  function home() { stack = [{ name: 'home', params: {} }]; render(); }
  function render() {
    var s = stack[stack.length - 1];
    hideMain(); setBack(stack.length > 1);
    window.scrollTo(0, 0);
    (screens[s.name] || screens.home)(s.params);
  }
  function topbar(title, right) {
    return '<div class="topbar">' + (!inTg && stack.length > 1 ? '<button class="back" data-act="back" aria-label="Назад">‹</button>' : '') +
      '<div class="title">' + esc(title) + '</div>' + (right ? '<div class="count">' + right + '</div>' : '') + '</div>';
  }
  // формулы: KaTeX (auto-render) подключается из CDN; $...$ — строчные, $$...$$ — выносные
  var MATH_OPTS = { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }], throwOnError: false, strict: false };
  function typeset(el) {
    try { if (window.renderMathInElement) window.renderMathInElement(el || $app, MATH_OPTS); } catch (e) {}
  }
  window.addEventListener('load', function () { if ($app.textContent.indexOf('$') >= 0) typeset($app); }); // если KaTeX догрузился после первого рендера
  function put(html) { $app.innerHTML = '<div class="screen">' + html + '</div>'; typeset($app); }

  /* ---------- экраны ---------- */
  var screens = {};

  screens.home = function () {
    var t = today(), daily = L.ensureDaily(state, DATA.questions, t, L.DAILY_SIZE);
    var answered = Object.keys(daily.ans).length, total = daily.ids.length, done = answered >= total;
    var st = L.streak(state, t), tot = L.totals(state, DATA.questions);
    var name = inTg && tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user.first_name : '';
    var dateLbl = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    var week = L.lastDays(state, t, 7).map(function (d) {
      var isDone = state.done.indexOf(d.date) >= 0, wd = new Date(L.dayNum(d.date) * 86400000).toLocaleDateString('ru-RU', { weekday: 'short', timeZone: 'UTC' });
      return '<span><i class="' + (isDone ? 'on' : d.n ? 'part' : '') + '"></i>' + esc(wd) + '</span>';
    }).join('');
    var R = 26, C = 2 * Math.PI * R, off = C * (1 - answered / total);
    var ring = '<svg class="ring' + (done ? ' done' : '') + '" viewBox="0 0 64 64" aria-hidden="true"><circle class="bg" cx="32" cy="32" r="' + R + '"/><circle class="fg" cx="32" cy="32" r="' + R + '" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"/><text x="32" y="33">' + (done ? '✓' : answered + '/' + total) + '</text></svg>';
    put(
      '<div class="hello"><h1>' + (name ? 'Привет, ' + esc(name) + '!' : 'ML Daily') + '</h1><p class="hint">' + esc(dateLbl) + ' · Введение в машинное обучение 2</p></div>' +
      '<div class="card"><div class="streak"><div class="flame">' + (st.current ? '🔥' : '💤') + '</div><div class="grow"><div class="num">' + st.current + ' ' + pl(st.current, ['день', 'дня', 'дней']) + '</div><div class="hint small">' +
        (st.todayDone ? 'Серия продлена сегодня. Рекорд: ' + st.best : st.current ? 'Выполните набор дня, чтобы не потерять серию' : 'Выполните набор дня, чтобы начать серию') + '</div></div></div><div class="week">' + week + '</div></div>' +
      '<div class="card daily"><div class="row">' + ring + '<div class="grow"><h2>Набор на сегодня</h2><div class="hint small">' + (done ? 'Готово! Возвращайтесь завтра за новым набором' : total + ' ' + pl(total, ['вопрос', 'вопроса', 'вопросов']) + ': ошибки, повторение и новое') + '</div></div></div>' +
      '</div>' +
      '<div class="tiles">' +
        '<button class="tile" data-act="topics"><span class="ic">📚</span><span class="tt">Практика по темам<br><span class="hint small">' + DATA.topics.length + ' ' + pl(DATA.topics.length, ['тема', 'темы', 'тем']) + '</span></span></button>' +
        '<button class="tile" data-act="mistakes">' + (tot.mistakes ? '<span class="badge">' + tot.mistakes + '</span>' : '') + '<span class="ic">🩹</span><span class="tt">Работа над ошибками<br><span class="hint small">' + (tot.mistakes ? 'нужно повторить' : 'пока нет ошибок') + '</span></span></button>' +
        '<button class="tile" data-act="random"><span class="ic">🎲</span><span class="tt">Быстрая тренировка<br><span class="hint small">10 вопросов</span></span></button>' +
        '<button class="tile" data-act="stats"><span class="ic">📊</span><span class="tt">Статистика<br><span class="hint small">освоено ' + tot.mastered + ' из ' + DATA.questions.length + '</span></span></button>' +
      '</div>' +
      '<div class="footer">' + DATA.questions.length + ' вопросов · ' + DATA.topics.length + ' тем · прогресс сохраняется в Telegram</div>'
    );
    if (done) setMain('Ещё тренировка', function () { startSession('random'); });
    else setMain(answered ? 'Продолжить набор дня (' + answered + '/' + total + ')' : 'Начать набор дня', function () { startSession('daily'); });
  };

  screens.topics = function () {
    var ts = L.topicStats(state, DATA.questions, DATA.topics), html = topbar('Практика по темам');
    DATA.parts.forEach(function (p) {
      html += '<div class="part-title">' + esc(p.title) + '</div><div class="tgroup">';
      DATA.topics.filter(function (t) { return t.part === p.id; }).forEach(function (t) {
        var s = ts[t.id];
        html += '<button class="trow" data-act="topic" data-id="' + t.id + '"><span class="ic">' + t.icon + '</span><span class="grow"><span class="nm">' + esc(t.title) + '</span>' +
          '<div class="bar thin" style="margin-top:6px"><i style="width:' + Math.round(s.mastered / s.total * 100) + '%"></i></div>' +
          '<span class="meta"><span>освоено ' + s.mastered + ' из ' + s.total + '</span><span>' + (s.acc == null ? 'не начато' : 'точность ' + pct(s.acc)) + '</span></span></span><span class="chev">›</span></button>';
      });
      html += '</div>';
    });
    put(html);
  };

  screens.topic = function (p) {
    var t = topicOf(p.id), s = L.topicStats(state, DATA.questions, DATA.topics)[t.id];
    var part = DATA.parts.filter(function (x) { return x.id === t.part; })[0];
    put(topbar(t.title) +
      '<div class="card"><div class="chip">' + esc(part.title) + ' · тема ' + t.id + '</div><h2>' + t.icon + ' ' + esc(t.title) + '</h2>' +
      '<div class="quote">' + esc(t.exam) + '</div><div class="hint small" style="margin-top:6px">Формулировка из списка экзаменационных вопросов курса</div></div>' +
      '<div class="stats-grid"><div class="stat"><div class="v">' + s.total + '</div><div class="k">вопросов в теме</div></div><div class="stat"><div class="v">' + s.mastered + '</div><div class="k">освоено</div></div>' +
      '<div class="stat"><div class="v">' + pct(s.acc) + '</div><div class="k">точность</div></div><div class="stat"><div class="v">' + s.mistakes + '</div><div class="k">в ошибках</div></div></div>' +
      '');
    setMain('Практика по теме', function () { startSession('topic', { topicId: t.id }); });
  };

  screens.empty = function () {
    put(topbar('Работа над ошибками') + '<div class="empty"><div class="big">🎉</div><p>Ошибок для повторения нет. Так держать!</p></div>');
    setMain('На главную', home);
  };

  screens.stats = function () {
    var t = today(), tot = L.totals(state, DATA.questions), st = L.streak(state, t);
    var ts = L.topicStats(state, DATA.questions, DATA.topics), days = L.lastDays(state, t, 14);
    var mx = Math.max.apply(null, days.map(function (d) { return d.n; }).concat([5]));
    var chart = '<div class="chart">' + days.map(function (d) { return '<div class="col' + (d.n ? '' : ' zero') + '" title="' + d.date + ': ' + d.n + '"><b style="height:' + Math.round(d.n / mx * 100) + '%"></b></div>'; }).join('') + '</div>' +
      '<div class="axis">' + days.map(function (d, i) { return '<span>' + (i % 2 === (days.length - 1) % 2 ? Number(d.date.slice(8)) : '') + '</span>'; }).join('') + '</div>';
    var rows = DATA.topics.slice().sort(function (a, b) {
      var A = ts[a.id], B = ts[b.id], x = A.acc == null ? 2 : A.acc, y = B.acc == null ? 2 : B.acc; return x - y || a.id - b.id;
    }).map(function (tp) {
      var s = ts[tp.id];
      return '<div class="tb"><div class="top"><span>' + tp.icon + ' ' + esc(tp.title) + '</span><span>' + (s.acc == null ? '—' : pct(s.acc)) + ' · ' + s.mastered + '/' + s.total + '</span></div>' +
        '<div class="bar thin ' + (s.acc != null && s.acc >= .8 ? 'ok' : '') + '" style="margin-top:6px"><i style="width:' + (s.acc == null ? 0 : Math.round(s.acc * 100)) + '%"></i></div></div>';
    }).join('');
    put(topbar('Статистика') +
      '<div class="stats-grid">' +
      '<div class="stat"><div class="v">🔥 ' + st.current + '</div><div class="k">серия, дней (рекорд ' + st.best + ')</div></div>' +
      '<div class="stat"><div class="v">' + pct(tot.acc) + '</div><div class="k">точность ответов</div></div>' +
      '<div class="stat"><div class="v">' + tot.answers + '</div><div class="k">ответов всего</div></div>' +
      '<div class="stat"><div class="v">' + tot.mastered + '/' + DATA.questions.length + '</div><div class="k">вопросов освоено</div></div></div>' +
      '<div class="card"><h3>Активность за 14 дней</h3>' + chart + '</div>' +
      '<div class="card"><h3>По темам</h3><div class="hint small">от самых слабых к самым сильным</div>' + rows + '</div>' +
      '<div class="card"><div class="hint small" style="margin-bottom:10px">«Освоено» — вопрос отвечен верно подряд несколько раз и ушёл на длинные интервалы повторения.</div><button class="btn danger" data-act="reset">Сбросить прогресс</button></div>');
  };

  /* ---------- серии вопросов ---------- */
  function startSession(mode, opts) {
    opts = opts || {};
    var t = today(), ids, daily = null;
    if (mode === 'daily') { daily = L.ensureDaily(state, DATA.questions, t, L.DAILY_SIZE); ids = daily.ids; save(); }
    else if (mode === 'topic') ids = L.pickTopic(state, DATA.questions, opts.topicId, t, opts.salt || Date.now() % 100000, L.DAILY_SIZE);
    else if (mode === 'random') ids = L.pickTopic(state, DATA.questions, null, t, opts.salt || Date.now() % 100000, L.DAILY_SIZE);
    else if (mode === 'mistakes') ids = L.pickMistakes(state, DATA.questions, t, opts.salt || Date.now() % 100000, L.DAILY_SIZE);
    if (!ids || !ids.length) { go('empty', {}); return; }
    session = { mode: mode, ids: ids, idx: 0, topicId: opts.topicId, answers: [], picked: null };
    if (mode === 'daily') {
      session.idx = ids.length;
      for (var i = 0; i < ids.length; i++) if (daily.ans[ids[i]] === undefined) { session.idx = i; break; }
      for (var j = 0; j < ids.length; j++) if (daily.ans[ids[j]] !== undefined) session.answers.push({ id: ids[j], idx: daily.ans[ids[j]], ok: daily.ans[ids[j]] === BY_ID[ids[j]].a });
    }
    if (session.idx >= ids.length) { go('result', {}); return; }
    stack = stack.filter(function (s) { return s.name !== 'quiz' && s.name !== 'result'; });
    go('quiz', {});
  }

  var MODE_LABEL = { daily: 'Набор дня', topic: 'Практика', random: 'Тренировка', mistakes: 'Работа над ошибками' };
  screens.quiz = function () {
    var q = BY_ID[session.ids[session.idx]], tp = topicOf(q.t), n = session.ids.length;
    var title = MODE_LABEL[session.mode] + (session.mode === 'topic' ? ': ' + tp.title : '');
    var answered = session.picked != null;
    var opts = q.o.map(function (o, i) {
      return '<button class="opt" data-act="answer" data-i="' + i + '" style="animation-delay:' + (i * 40) + 'ms"><span class="l">' + 'ABCD'[i] + '</span><span class="t">' + esc(o) + '</span></button>';
    }).join('');
    put(topbar(title, (session.idx + 1) + ' / ' + n) + '<div class="bar quizbar"><i style="width:' + Math.round(session.idx / n * 100) + '%"></i></div>' +
      '<div class="chip">' + tp.icon + ' ' + esc(tp.title) + '</div>' + (q.x ? '<div class="chip warn">вне лекций</div>' : '') + '<div class="qtext">' + esc(q.q) + '</div><div class="opts">' + opts + '</div><div id="fb"></div>');
    session.picked = null; session.lock = false;
  };

  function answer(i) {
    if (!session || session.lock) return;
    var q = BY_ID[session.ids[session.idx]], ok = i === q.a, t = today();
    session.lock = true; session.picked = i;
    var daily = session.mode === 'daily' ? state.daily : null;
    if (!daily || daily.ans[q.id] === undefined) {
      L.applyAnswer(state, q.id, ok, t);
      if (daily) {
        daily.ans[q.id] = i;
        if (Object.keys(daily.ans).length >= daily.ids.length) L.markDailyDone(state, t);
      }
      save();
    }
    session.answers.push({ id: q.id, idx: i, ok: ok });
    ok ? haptic.notify('success') : haptic.notify('error');
    var btns = $app.querySelectorAll('.opt');
    for (var k = 0; k < btns.length; k++) {
      btns[k].disabled = true;
      if (k === q.a) btns[k].classList.add('correct');
      else if (k === i) btns[k].classList.add('wrong');
      else btns[k].classList.add('dim');
    }
    var src = q.x ? '<div class="src extra">вне лекций: тема не разобрана в ваших лекциях, вопрос по стандартному курсу</div>' : q.s ? '<div class="src">📖 ' + esc(q.s) + '</div>' : '';
    var fbEl = document.getElementById('fb');
    fbEl.innerHTML = '<div class="explain ' + (ok ? 'ok' : 'bad') + '"><div class="verdict">' + (ok ? '✓ Верно!' : '✗ Неверно') + '</div><div class="etext">' + esc(q.e).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>') + '</div>' + src + '</div>';
    typeset(fbEl);
    var last = session.idx + 1 >= session.ids.length;
    setMain(last ? 'Завершить' : 'Далее →', next);
    var fb = document.getElementById('fb'); if (fb && fb.scrollIntoView) setTimeout(function () { try { fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {} }, 60);
  }
  function next() {
    if (!session || session.picked == null) return;
    session.idx++;
    if (session.idx >= session.ids.length) go('result', {}, true); else { session.picked = null; render(); }
  }

  screens.result = function () {
    var res = session.answers, right = res.filter(function (r) { return r.ok; }).length, n = session.ids.length, ratio = n ? right / n : 0;
    var emoji = ratio >= .9 ? '🏆' : ratio >= .7 ? '🎉' : ratio >= .5 ? '👍' : '📚';
    var msg = ratio >= .9 ? 'Отличный результат!' : ratio >= .7 ? 'Хорошо! Ещё немного — и будет идеально.' : ratio >= .5 ? 'Неплохо. Разберите ошибки, и результат вырастет.' : 'Не беда: повторение закрепляет знания.';
    var st = L.streak(state, today()), wrong = res.filter(function (r) { return !r.ok; });
    var html = '<div class="card result"><div class="big">' + emoji + '</div><div class="score">' + right + ' из ' + n + '</div><div class="hint">' + msg + '</div>' +
      (session.mode === 'daily' ? '<p>🔥 Серия: <b>' + st.current + ' ' + pl(st.current, ['день', 'дня', 'дней']) + '</b></p>' : '') + '</div>';
    if (wrong.length) {
      html += '<div class="card"><h3>Что стоит повторить</h3>' + wrong.map(function (r) {
        var q = BY_ID[r.id]; return '<div style="margin-top:12px"><div class="chip">' + esc(topicOf(q.t).title) + '</div><div><b>' + esc(q.q) + '</b></div><div class="hint small">Верный ответ: ' + esc(q.o[q.a]) + '</div></div>';
      }).join('') + '</div>';
    }
    html += (session.mode === 'daily' ? '' : '<button class="btn ghost" data-act="home">На главную</button>') + (wrong.length ? '<button class="btn ghost" data-act="mistakes">Работа над ошибками</button>' : '');
    put(html);
    setMain(session.mode === 'daily' ? 'На главную' : 'Ещё 10 вопросов', function () {
      if (session.mode === 'daily') home(); else startSession(session.mode, { topicId: session.topicId, salt: Date.now() % 100000 });
    });
    if (ratio >= .7) haptic.notify('success');
  };

  /* ---------- обработка кликов ---------- */
  $app.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el) return;
    var act = el.getAttribute('data-act'), id = parseInt(el.getAttribute('data-id'), 10);
    haptic.select();
    switch (act) {
      case 'back': back(); break;
      case 'home': home(); break;
      case 'daily': startSession('daily'); break;
      case 'random': startSession('random'); break;
      case 'mistakes': startSession('mistakes'); break;
      case 'topics': go('topics'); break;
      case 'topic': go('topic', { id: id }); break;
      case 'practice': startSession('topic', { topicId: id }); break;
      case 'stats': go('stats'); break;
      case 'answer': answer(parseInt(el.getAttribute('data-i'), 10)); break;
      case 'reset':
        confirmBox('Сбросить весь прогресс, серию и статистику? Это действие нельзя отменить.', function (ok) {
          if (!ok) return; state = L.newState(); saveNow(); haptic.notify('warning'); home();
        }); break;
      case 'reload': boot(); break;
    }
  });
  $btn.addEventListener('click', onMainClick);

  /* ---------- запуск ---------- */
  var DESKTOP = { tdesktop: 1, macos: 1, web: 1, weba: 1, webk: 1, unigram: 1 };
  function ver(v) { try { return !!(tg && tg.isVersionAtLeast && tg.isVersionAtLeast(v)); } catch (e) { return false; } }
  function isMobileTg() { return !!tg && !DESKTOP[String(tg.platform || '').toLowerCase()]; }

  // безопасные зоны: --tg-* (Telegram 8.0+) + env(safe-area-inset-*) как запасной вариант
  function applyInsets() {
    if (!tg) return;
    var root = document.documentElement;
    [['safeAreaInset', '--tg-safe-area-inset-'], ['contentSafeAreaInset', '--tg-content-safe-area-inset-']].forEach(function (pair) {
      var o = tg[pair[0]];
      if (!o) return;
      ['top', 'bottom', 'left', 'right'].forEach(function (k) { if (typeof o[k] === 'number') root.style.setProperty(pair[1] + k, o[k] + 'px'); });
    });
    root.classList.toggle('tg-fullscreen', !!tg.isFullscreen);
  }
  function applyTheme() {
    if (!inTg) return;
    try { tg.setHeaderColor('secondary_bg_color'); } catch (e) {}
    try { tg.setBackgroundColor('secondary_bg_color'); } catch (e) {}
    try { if (tg.setBottomBarColor && ver('7.10')) tg.setBottomBarColor('secondary_bg_color'); } catch (e) {}
    document.documentElement.classList.add('tg-native');
  }
  function tryFullscreen() {
    if (!inTg || !ver('8.0') || !isMobileTg() || !tg.requestFullscreen) return;
    try { if (tg.isFullscreen) return; tg.requestFullscreen(); } catch (e) {}
  }
  function initTelegram() {
    if (!tg) return;
    try { tg.ready(); tg.expand(); } catch (e) {}
    try { if (tg.disableVerticalSwipes && ver('7.7')) tg.disableVerticalSwipes(); } catch (e) {}
    applyTheme();
    applyInsets();
    if (inTg) {
      try { tg.MainButton.onClick(onMainClick); } catch (e) {}
      try { tg.BackButton.onClick(function () { if (backHandler) backHandler(); }); } catch (e) {}
      try { tg.onEvent('themeChanged', applyTheme); } catch (e) {}
      ['safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged'].forEach(function (ev) { try { tg.onEvent(ev, applyInsets); } catch (e) {} });
      try { tg.onEvent('fullscreenFailed', function () { applyInsets(); }); } catch (e) {}   // UNSUPPORTED / ALREADY_FULLSCREEN — просто работаем как есть
      try { tg.onEvent('activated', tryFullscreen); } catch (e) {}
    }
    tryFullscreen();
  }
  function boot() {
    $app.innerHTML = '<div class="boot">Загрузка…</div>';
    Promise.all([
      fetch('questions.json?v=3', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      loadState()
    ]).then(function (res) {
      DATA = res[0]; state = res[1]; BY_ID = {};
      DATA.questions.forEach(function (q) { BY_ID[q.id] = q; });
      // защита от устаревших id в сохранённом прогрессе после обновления вопросов
      if (state.daily && state.daily.ids.some(function (id) { return !BY_ID[id]; })) state.daily = null;
      Object.keys(state.p).forEach(function (id) { if (!BY_ID[id]) delete state.p[id]; });
      home();
    }).catch(function (err) {
      $app.innerHTML = '<div class="empty"><div class="big">😕</div><p>Не удалось загрузить вопросы.<br><span class="small">' + esc(err && err.message || err) + '</span></p><button class="btn" data-act="reload">Повторить</button></div>';
    });
  }
  initTelegram();
  boot();
  window.__mlquiz = { get state() { return state; }, get data() { return DATA; } }; // для отладки и тестов
})();
