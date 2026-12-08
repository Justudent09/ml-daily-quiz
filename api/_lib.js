// Общие функции для вебхука бота и cron. Токен — только из переменной окружения BOT_TOKEN.
const crypto = require('crypto');
const { put, del, list } = require('@vercel/blob');

const TOKEN = () => process.env.BOT_TOKEN;

function webAppUrl() {
  if (process.env.WEBAPP_URL) return process.env.WEBAPP_URL.replace(/\/?$/, '/');
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  return host ? 'https://' + host + '/' : '';
}

async function tg(method, body) {
  const r = await fetch('https://api.telegram.org/bot' + TOKEN() + '/' + method, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  let j = null; try { j = await r.json(); } catch (e) {}
  return { ok: !!(j && j.ok), status: r.status, code: j && j.error_code, description: j && j.description };
}

function openButton(text) {
  return { inline_keyboard: [[{ text: text || '🧠 Открыть викторину', web_app: { url: webAppUrl() } }]] };
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/* ---------- подписчики: по одному пустому blob на чат (subs/<chatId>) — нет гонок «прочитал-записал» ---------- */
const PREFIX = 'subs/';
const subPath = (id) => PREFIX + String(id);

async function subscribe(chatId) {
  await put(subPath(chatId), String(Date.now()), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'text/plain' });
}
async function unsubscribe(chatId) { try { await del(subPath(chatId)); } catch (e) {} }
async function isSubscribed(chatId) {
  const r = await list({ prefix: subPath(chatId), limit: 5 });
  return r.blobs.some((b) => b.pathname === subPath(chatId));
}
async function allSubscribers() {
  const ids = []; let cursor;
  do {
    const r = await list({ prefix: PREFIX, cursor, limit: 1000 });
    r.blobs.forEach((b) => ids.push(b.pathname.slice(PREFIX.length)));
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return ids;
}

module.exports = { tg, openButton, webAppUrl, safeEqual, subscribe, unsubscribe, isSubscribed, allSubscribers };
