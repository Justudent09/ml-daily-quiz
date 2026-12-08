// Ежедневная рассылка напоминаний. Вызывается Vercel Cron (Authorization: Bearer CRON_SECRET).
const L = require('./_lib');

const TEXTS = [
  '🧠 Доброе утро! Набор дня ждёт: 10 вопросов по ML. Заходите — серия не должна прерваться 🔥',
  '📐 Время формул! Сегодняшние 10 вопросов уже готовы. Пара минут — и день засчитан.',
  '🔥 Не теряйте серию! Загляните в викторину: набор дня на месте.',
  '🎯 Небольшая тренировка перед экзаменом: 10 вопросов, разбор ошибок и повторение.',
];

module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  const auth = String(req.headers.authorization || '');
  if (!secret || !L.safeEqual(auth, 'Bearer ' + secret)) { res.status(401).send('Unauthorized'); return; }
  const dry = req.query && req.query.dry === '1';
  const ids = await L.allSubscribers();
  const day = Math.floor(Date.now() / 86400000);
  const text = TEXTS[day % TEXTS.length];
  let sent = 0, removed = 0, failed = 0;
  if (!dry) {
    for (const id of ids) {
      const r = await L.tg('sendMessage', { chat_id: id, text, reply_markup: L.openButton('🧠 Начать набор дня') });
      if (r.ok) sent++;
      else if (r.code === 403 || r.code === 400) { await L.unsubscribe(id); removed++; } // бот заблокирован / чат недоступен
      else failed++;
      await new Promise((ok) => setTimeout(ok, 40)); // ≤ ~25 сообщений/с
    }
  }
  res.status(200).json({ subscribers: ids.length, sent, removed, failed, dry });
};
