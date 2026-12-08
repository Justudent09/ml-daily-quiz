#!/usr/bin/env python3
"""УСТАРЕЛО: основной бот теперь работает на Vercel (папка api/, см. README). Этот polling-скрипт — только для запуска на своём сервере.

ОПЦИОНАЛЬНЫЙ бот для мини-приложения ML Daily.

Мини-приложение работает и без этого бота (достаточно кнопки меню в @BotFather).
Бот нужен, если хотите:
  * /start с кнопкой «Открыть викторину»;
  * ежедневное напоминание:  /remind 09:00   и   /stop

Токен бота берётся ТОЛЬКО из переменной окружения BOT_TOKEN. Не храните его в репозитории.

Запуск:
    pip install -r bot/requirements.txt
    export BOT_TOKEN="токен от @BotFather"
    export WEBAPP_URL="https://<ваш-логин>.github.io/ml-daily-quiz/"
    export TZ_NAME="Europe/Moscow"        # необязательно
    python3 bot/bot.py
"""
import json
import logging
import os
import sys
from datetime import time
from pathlib import Path
from zoneinfo import ZoneInfo

from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update, WebAppInfo
from telegram.ext import Application, CommandHandler, ContextTypes

logging.basicConfig(format="%(asctime)s %(levelname)s %(name)s: %(message)s", level=logging.INFO)
log = logging.getLogger("ml-daily-bot")

TOKEN = os.environ.get("BOT_TOKEN")
WEBAPP_URL = os.environ.get("WEBAPP_URL", "")
TZ = ZoneInfo(os.environ.get("TZ_NAME", "Europe/Moscow"))
STORE = Path(os.environ.get("REMINDERS_FILE", Path(__file__).with_name("reminders.json")))  # {chat_id: "HH:MM"}


def load() -> dict:
    try:
        return json.loads(STORE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def dump(data: dict) -> None:
    STORE.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([[InlineKeyboardButton("🧠 Открыть викторину", web_app=WebAppInfo(url=WEBAPP_URL))]])


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(
        "Привет! Это ежедневная викторина по машинному обучению: 10 вопросов в день, "
        "повторение ошибок и серия дней подряд.\n\n"
        "Напоминание каждый день: /remind 09:00 (отключить: /stop)",
        reply_markup=keyboard(),
    )


async def remind_job(context: ContextTypes.DEFAULT_TYPE) -> None:
    await context.bot.send_message(
        context.job.chat_id, "⏰ Время для ежедневного набора по машинному обучению. Не прерывайте серию 🔥",
        reply_markup=keyboard(),
    )


def schedule(app: Application, chat_id: int, hhmm: str) -> None:
    for job in app.job_queue.get_jobs_by_name(f"remind-{chat_id}"):
        job.schedule_removal()
    h, m = map(int, hhmm.split(":"))
    app.job_queue.run_daily(remind_job, time(h, m, tzinfo=TZ), chat_id=chat_id, name=f"remind-{chat_id}")


async def remind(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    arg = context.args[0] if context.args else "09:00"
    try:
        h, m = map(int, arg.split(":"))
        assert 0 <= h < 24 and 0 <= m < 60
    except (ValueError, AssertionError):
        await update.message.reply_text("Формат: /remind ЧЧ:ММ, например /remind 09:00")
        return
    hhmm = f"{h:02d}:{m:02d}"
    schedule(context.application, update.effective_chat.id, hhmm)
    data = load(); data[str(update.effective_chat.id)] = hhmm; dump(data)
    await update.message.reply_text(f"Готово! Буду напоминать каждый день в {hhmm} ({TZ.key}).")


async def stop(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    for job in context.application.job_queue.get_jobs_by_name(f"remind-{update.effective_chat.id}"):
        job.schedule_removal()
    data = load(); data.pop(str(update.effective_chat.id), None); dump(data)
    await update.message.reply_text("Напоминания отключены.")


def main() -> None:
    if not TOKEN:
        sys.exit("Задайте переменную окружения BOT_TOKEN (токен от @BotFather).")
    if not WEBAPP_URL.startswith("https://"):
        sys.exit("Задайте WEBAPP_URL — HTTPS-адрес мини-приложения (GitHub Pages).")
    app = Application.builder().token(TOKEN).build()
    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler("remind", remind))
    app.add_handler(CommandHandler("stop", stop))
    for chat_id, hhmm in load().items():
        schedule(app, int(chat_id), hhmm)
    app.run_polling()


if __name__ == "__main__":
    main()
