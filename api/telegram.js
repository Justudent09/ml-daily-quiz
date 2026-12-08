// Вебхук Telegram: /start, /remind, /stop, /help. Проверяет секретный заголовок X-Telegram-Bot-Api-Secret-Token.
const L = require('./_lib');

const HELP =
  '🧠 <b>ML Daily</b> — ежедневная викторина по машинному обучению.\n\n' +
  '/start — открыть викторину\n' +
  '/remind — включить ежедневное напоминание (около 9:00 по Москве)\n' +
  '/stop — выключить напоминания\n' +
  '/help — эта справка';

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('Method Not Allowed'); return; }
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret || !L.safeEqual(req.headers['x-telegram-bot-api-secret-token'], secret)) { res.status(401).send('Unauthorized'); return; }

  try {
    const m = req.body && req.body.message;
    if (m && m.chat && m.chat.type === 'private' && typeof m.text === 'string') {
      const chatId = m.chat.id;
      const parts = m.text.trim().split(/\s+/);
      const cmd = parts[0].split('@')[0].toLowerCase();
      const send = (text, markup) => L.tg('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', reply_markup: markup });
      if (cmd === '/start') {
        await send('Привет, ' + esc(m.from && m.from.first_name || 'студент') + '! 👋\n\nЭто ежедневная викторина по машинному обучению: 10 вопросов в день, формулы, разбор ошибок и серия дней подряд.\n\nНажмите кнопку ниже, чтобы начать. А командой /remind можно включить ежедневное напоминание.', L.openButton());
      } else if (cmd === '/remind') {
        await L.subscribe(chatId);
        const extra = parts[1] ? '\n\nℹ️ Время менять нельзя: напоминание приходит раз в день, около 9:00 по Москве (в пределах часа).' : '';
        await send('✅ Напоминания включены: каждый день около 9:00 по Москве я буду присылать кнопку для набора дня. Отключить — /stop.' + extra, L.openButton());
      } else if (cmd === '/stop') {
        await L.unsubscribe(chatId);
        await send('🔕 Напоминания выключены. Включить снова — /remind.');
      } else if (cmd === '/help') {
        await send(HELP, L.openButton());
      }
    }
  } catch (e) {
    console.error('webhook error:', e && e.message);
  }
  res.status(200).json({ ok: true }); // всегда 200, чтобы Telegram не повторял обновление
};

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
