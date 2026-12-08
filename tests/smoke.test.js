// Дымовой тест приложения в jsdom: полный проход по экранам с эмуляцией Telegram.WebApp (CloudStorage, MainButton, BackButton, Haptics)
const test = require('node:test'), assert = require('node:assert/strict');
const http = require('http'), fs = require('fs'), path = require('path');
let JSDOM, ResourceLoader;
try { ({ JSDOM, ResourceLoader } = require('jsdom')); } catch (e) { JSDOM = null; }
const root = path.join(__dirname, '..');

function serve() {
  return new Promise(res => {
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
    const srv = http.createServer((req, rsp) => {
      const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
      fs.readFile(p, (err, buf) => { if (err) { rsp.writeHead(404); rsp.end(); } else { rsp.writeHead(200, { 'content-type': types[path.extname(p)] || 'text/plain' }); rsp.end(buf); } });
    }).listen(0, () => { srv.unref(); res(srv); });
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

function mockTelegram(cloud, calls) {
  return {
    initData: 'query_id=x', initDataUnsafe: { user: { first_name: 'Зелимхан' } }, version: '8.0', platform: 'android',
    isVersionAtLeast: () => true, ready() { calls.ready++; }, expand() { calls.expand++; },
    setHeaderColor() {}, setBackgroundColor() {}, disableVerticalSwipes() {}, onEvent() {},
    showConfirm(m, cb) { cb(true); },
    HapticFeedback: { impactOccurred() { calls.haptic++; }, notificationOccurred(t) { calls.haptic++; calls.notif.push(t); }, selectionChanged() { calls.haptic++; } },
    MainButton: { _h: null, text: '', visible: false, setText(t) { this.text = t; }, show() { this.visible = true; }, hide() { this.visible = false; }, enable() {}, onClick(f) { this._h = f; }, click() { this._h(); } },
    BackButton: { _h: null, visible: false, show() { this.visible = true; }, hide() { this.visible = false; }, onClick(f) { this._h = f; }, click() { this._h(); } },
    CloudStorage: {
      setItem(k, v, cb) { cloud[k] = v; calls.cloudSet++; setTimeout(() => cb(null, true), 0); },
      getItem(k, cb) { setTimeout(() => cb(null, cloud[k] || ''), 0); },
      getItems(ks, cb) { const o = {}; ks.forEach(k => o[k] = cloud[k] || ''); setTimeout(() => cb(null, o), 0); },
      removeItems(ks, cb) { ks.forEach(k => delete cloud[k]); setTimeout(() => cb(null, true), 0); }
    }
  };
}

async function open(srv, cloud, calls, preLocal, tune) {
  const url = 'http://localhost:' + srv.address().port + '/';
  const errors = [];
  const dom = await JSDOM.fromURL(url, {
    runScripts: 'dangerously', pretendToBeVisual: true,
    resources: new (class extends ResourceLoader { fetch(u, o) { return (u.includes('telegram.org') || u.includes('jsdelivr')) ? Promise.resolve(Buffer.from('')) : super.fetch(u, o); } })(),
    beforeParse(w) {
      w.Telegram = { WebApp: mockTelegram(cloud, calls) };
      if (tune) tune(w.Telegram.WebApp);
      w.fetch = (u, o) => require('node:http') && fetch(new URL(u, url), o);
      w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
      if (preLocal) w.localStorage.setItem('mlq_state_v1', preLocal);
      w.addEventListener('error', e => errors.push(e.message));
    }
  });
  for (let i = 0; i < 50 && !dom.window.document.querySelector('.hello'); i++) await sleep(50);
  return { dom, w: dom.window, d: dom.window.document, errors, tg: dom.window.Telegram.WebApp };
}

test('мини-приложение: полный сценарий', { skip: !JSDOM && 'jsdom не установлен (npm i)', timeout: 30000 }, async () => {
  const srv = await serve(), cloud = {}, calls = { ready: 0, expand: 0, haptic: 0, cloudSet: 0, notif: [] };
  let { w, d, errors, tg } = await open(srv, cloud, calls);
  assert.ok(d.querySelector('.hello h1').textContent.includes('Зелимхан'));
  assert.equal(calls.ready, 1); assert.equal(calls.expand, 1);
  assert.ok(tg.MainButton.visible); assert.match(tg.MainButton.text, /Начать набор дня/);
  assert.equal(tg.BackButton.visible, false);

  // набор дня: отвечаем на 10 вопросов, первый — неверно
  tg.MainButton.click();
  const total = 10; let wrongPicked = false;
  for (let i = 0; i < total; i++) {
    const qid = w.__mlquiz.state.daily.ids[i], q = w.__mlquiz.data.questions.find(x => x.id === qid);
    assert.equal(d.querySelectorAll('.opt').length, 4);
    assert.equal(d.querySelector('.qtext').textContent, q.q);
    assert.equal(tg.BackButton.visible, true);
    const pick = i === 0 ? (q.a + 1) % 4 : q.a; if (i === 0) wrongPicked = true;
    d.querySelectorAll('.opt')[pick].click();
    assert.ok(d.querySelector('.opt.correct') && d.querySelector('.explain'), 'обратная связь с пояснением');
    assert.equal(!!d.querySelector('.opt.wrong'), i === 0);
    assert.match(tg.MainButton.text, i === total - 1 ? /Завершить/ : /Далее/);
    tg.MainButton.click();
  }
  assert.ok(wrongPicked);
  assert.ok(d.querySelector('.result .score').textContent.includes('9 из 10'));
  assert.ok(calls.notif.includes('success') && calls.notif.includes('error'), 'вибро-отклик');
  assert.equal(w.__mlquiz.state.done.length, 1);

  // главная после набора: серия 1 день, бейдж ошибок = 1
  tg.MainButton.click(); // «На главную»
  assert.ok(d.querySelector('.streak .num').textContent.startsWith('1 день'));
  assert.equal(d.querySelector('.badge').textContent, '1');
  assert.match(tg.MainButton.text, /Ещё тренировка/);

  // режим ошибок
  d.querySelector('[data-act=mistakes]').click();
  assert.equal(d.querySelectorAll('.opt').length, 4);
  const shown = d.querySelector('.qtext').textContent, mq = w.__mlquiz.data.questions.find(x => x.q === shown);
  assert.equal(w.__mlquiz.state.p[mq.id][5], 1, 'в режим ошибок попал неверно отвеченный вопрос');
  d.querySelectorAll('.opt')[mq.a].click(); tg.MainButton.click();
  assert.equal(w.__mlquiz.state.p[mq.id][5], 0, 'ошибка исправлена');
  tg.BackButton.click();

  // темы → тема → практика
  d.querySelector('[data-act=topics]').click();
  assert.equal(d.querySelectorAll('.trow').length, 29);
  d.querySelector('.trow[data-id="12"]').click();
  assert.ok(d.querySelector('.quote').textContent.includes('ID3'));
  tg.MainButton.click();
  assert.ok(d.querySelector('.chip').textContent.includes('Решающие деревья'));
  tg.BackButton.click(); tg.BackButton.click(); tg.BackButton.click();
  // статистика
  d.querySelector('[data-act=stats]').click();
  assert.equal(d.querySelectorAll('.tb').length, 29);

  // прогресс ушёл в CloudStorage
  await sleep(900);
  assert.ok(cloud.mlq_n && Number(cloud.mlq_n) >= 1 && cloud.mlq_0, 'CloudStorage заполнен');
  const saved = JSON.parse(Array.from({ length: Number(cloud.mlq_n) }, (_, i) => cloud['mlq_' + i]).join(''));
  assert.equal(saved.done.length, 1);
  assert.deepEqual(Object.keys(saved.p).sort(), Object.keys(w.__mlquiz.state.p).sort());
  assert.deepEqual(errors, []);
  w.close();

  // «новая сессия»: состояние восстанавливается из CloudStorage (localStorage пуст)
  const calls2 = { ready: 0, expand: 0, haptic: 0, cloudSet: 0, notif: [] };
  const s2 = await open(srv, cloud, calls2);
  assert.equal(s2.w.__mlquiz.state.done.length, 1, 'серия восстановлена из CloudStorage');
  assert.ok(s2.d.querySelector('.streak .num').textContent.startsWith('1 день'));
  assert.match(s2.tg.MainButton.text, /Ещё тренировка/);
  // сброс прогресса
  s2.d.querySelector('[data-act=stats]').click(); s2.d.querySelector('[data-act=reset]').click();
  assert.ok(s2.d.querySelector('.streak .num').textContent.startsWith('0 дней'));
  assert.deepEqual(s2.errors, []);
  s2.w.close(); srv.close();
});

test('мини-приложение работает в обычном браузере (без Telegram, localStorage)', { skip: !JSDOM && 'jsdom не установлен (npm i)', timeout: 30000 }, async () => {
  const srv = await serve(), url = 'http://localhost:' + srv.address().port + '/', errors = [];
  const dom = await JSDOM.fromURL(url, {
    runScripts: 'dangerously', pretendToBeVisual: true,
    resources: new (class extends ResourceLoader { fetch(u, o) { return (u.includes('telegram.org') || u.includes('jsdelivr')) ? Promise.resolve(Buffer.from('')) : super.fetch(u, o); } })(),
    beforeParse(w) { w.fetch = (u, o) => fetch(new URL(u, url), o); w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {}; w.addEventListener('error', e => errors.push(e.message)); }
  });
  const w = dom.window, d = w.document;
  for (let i = 0; i < 50 && !d.querySelector('.hello'); i++) await sleep(50);
  assert.ok(d.querySelector('.hello h1').textContent.includes('ML Daily'));
  const bar = d.getElementById('mainbar'); assert.equal(bar.hidden, false, 'запасная нижняя кнопка вместо MainButton');
  d.getElementById('mainbtn').click();
  d.querySelectorAll('.opt')[0].click();
  assert.ok(d.querySelector('.explain'));
  assert.ok(d.querySelector('.back'), 'в браузере есть своя кнопка «назад»');
  await sleep(800);
  assert.ok(w.localStorage.getItem('mlq_state_v1'));
  assert.deepEqual(errors, []);
  w.close(); srv.close();
});

// ---- полноэкранный режим и безопасные зоны ----
function withFullscreen(platform, version, extra) {
  const log = { fs: 0, events: {} };
  const tune = (tg) => {
    tg.platform = platform;
    tg.isVersionAtLeast = (v) => parseFloat(version) >= parseFloat(v);
    tg.requestFullscreen = () => { log.fs++; tg.isFullscreen = true; };
    tg.setBottomBarColor = () => {};
    tg.safeAreaInset = { top: 47, bottom: 34, left: 0, right: 0 };
    tg.contentSafeAreaInset = { top: 46, bottom: 0, left: 0, right: 0 };
    tg.onEvent = (e, h) => { log.events[e] = h; };
    if (extra) extra(tg);
  };
  return { log, tune };
}
test('полноэкранный режим: запрашивается на мобильном (8.0+), не на десктопе; отступы безопасных зон', { skip: !JSDOM && 'jsdom не установлен', timeout: 30000 }, async () => {
  const srv = await serve();
  for (const [platform, version, want] of [['android', '8.0', 1], ['ios', '8.0', 1], ['tdesktop', '8.0', 0], ['web', '8.0', 0], ['macos', '8.0', 0], ['android', '7.10', 0]]) {
    const calls = { ready: 0, expand: 0, haptic: 0, cloudSet: 0, notif: [] };
    const { log, tune } = withFullscreen(platform, version);
    const { w, d } = await open(srv, {}, calls, null, tune);
    assert.equal(log.fs, want, platform + ' ' + version);
    assert.ok(log.events.fullscreenFailed && log.events.safeAreaChanged && log.events.contentSafeAreaChanged, 'подписка на события');
    if (platform === 'android' && version === '8.0') {
      const st = w.document.documentElement.style;
      assert.equal(st.getPropertyValue('--tg-safe-area-inset-top'), '47px');
      assert.equal(st.getPropertyValue('--tg-content-safe-area-inset-top'), '46px');
      assert.equal(st.getPropertyValue('--tg-safe-area-inset-bottom'), '34px');
      // событие об изменении безопасной зоны обновляет переменную
      w.Telegram.WebApp.safeAreaInset.top = 0; w.Telegram.WebApp.contentSafeAreaInset.top = 20;
      log.events.contentSafeAreaChanged();
      assert.equal(st.getPropertyValue('--tg-content-safe-area-inset-top'), '20px');
      log.events.fullscreenFailed({ error: 'UNSUPPORTED' }); // не должно падать
    }
    assert.deepEqual(w.__mlquiz && [], []);
  }
});
