import asyncio
import re
import json
import os
from datetime import datetime, timedelta, timezone
from html import escape

from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import Command, CommandStart
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    Message,
    WebAppInfo,
)

import supabase_storage as db
import schedule_reminders as reminders
import notification_messages

BOT_USERNAME = os.getenv("BOT_USERNAME", "bk8_shop_bot")
MINI_APP_RELEASE = os.getenv("MINI_APP_RELEASE", "winter-master1")
MINI_APP_URL = os.getenv(
    "MINI_APP_URL",
    f"https://katan2z.github.io/telegram-balance-shop-bot/?v={MINI_APP_RELEASE}",
)
ROOT_ADMINS = {818748106, 747818163, 5311640125}
ADMIN_STATES = {}
TASK_NOTIFY_CHAT_TITLE = os.getenv("TASK_NOTIFY_CHAT_TITLE", "Администрация нбучей бутербродной")
TASK_NOTIFY_SETTING_KEY = "task_notify_chat_id"
TASK_NOTIFY_THREAD_SETTING_KEY = "task_notify_thread_id"
INSTRUCTOR_NOTIFY_CHAT_SETTING_KEY = "instructor_notify_chat_id"
INSTRUCTOR_NOTIFY_THREAD_SETTING_KEY = "instructor_notify_thread_id"
MANAGER_TASK_NOTIFY_ENABLED_KEY = "manager_task_notify_enabled"
INSTRUCTOR_TASK_NOTIFY_ENABLED_KEY = "instructor_task_notify_enabled"
SCHEDULE_NOTIFY_ENABLED_KEY = "schedule_notify_enabled"
SCHEDULE_NOTIFY_SETTING_KEY = "schedule_notify_chat_id"
SCHEDULE_NOTIFY_THREAD_SETTING_KEY = "schedule_notify_thread_id"
SCHEDULE_NOTIFY_LAST_SENT_KEY = "schedule_notify_last_sent_at"
SCHEDULE_NOTIFY_INTERVAL_KEY = "schedule_notify_interval_hours"
NOTIFICATION_TOGGLE_KEYS = {
    "managers": MANAGER_TASK_NOTIFY_ENABLED_KEY,
    "instructors": INSTRUCTOR_TASK_NOTIFY_ENABLED_KEY,
    "schedule": SCHEDULE_NOTIFY_ENABLED_KEY,
}
MOSCOW_OFFSET = timedelta(hours=3)
router = Router()


def root_admin_ids():
    ids = set(ROOT_ADMINS)
    for part in os.getenv("ADMIN_IDS", "").split(","):
        part = part.strip()
        if part.isdigit():
            ids.add(int(part))
    return ids


def admin_ids():
    ids = root_admin_ids()
    if db.enabled():
        ids |= db.manager_ids()
    return ids


def is_admin(user_id):
    return int(user_id) in admin_ids()


def bot_url(payload="app"):
    return f"https://t.me/{BOT_USERNAME}?start={payload}"


def moscow_now():
    return datetime.utcnow() + MOSCOW_OFFSET


def previous_month_key_for(dt: datetime) -> str:
    first_day = dt.replace(day=1)
    previous = first_day - timedelta(days=1)
    return previous.strftime("%Y-%m")


def should_run_monthly_reset(dt: datetime | None = None) -> bool:
    local = dt or moscow_now()
    return local.day == 1


def safe_coin_sync(user_id: int) -> dict:
    """Give coins for each completed 5-spasibki step, but keep spasibki balance unchanged."""
    try:
        rows = db.request("GET", f"users?telegram_id=eq.{int(user_id)}&select=balance,coins,coin_checkpoint&limit=1") or []
        if not rows:
            return {"balance": 0, "coins": 0, "added_coins": 0, "coin_checkpoint": 0}
        row = rows[0]
        balance = int(row.get("balance", 0) or 0)
        coins = int(row.get("coins", 0) or 0)
        checkpoint = int(row.get("coin_checkpoint", 0) or 0)
        new_checkpoint = balance // 5
        added = max(0, new_checkpoint - checkpoint)
        if added > 0:
            coins += added
            db.request(
                "PATCH",
                f"users?telegram_id=eq.{int(user_id)}",
                headers=db.headers("return=minimal"),
                json={"coins": coins, "coin_checkpoint": new_checkpoint, "updated_at": db.now()},
            )
        return {"balance": balance, "coins": coins, "added_coins": added, "coin_checkpoint": max(checkpoint, new_checkpoint)}
    except Exception as error:
        print(f"Coin sync skipped: {error}")
        try:
            return {"balance": db.get_balance(int(user_id)), "coins": 0, "added_coins": 0, "coin_checkpoint": 0}
        except Exception:
            return {"balance": 0, "coins": 0, "added_coins": 0, "coin_checkpoint": 0}


def safe_monthly_reset(month_key: str) -> dict:
    """At the start of a new month burn current spasibki only; coins stay untouched."""
    if db.monthly_conversion_exists(month_key):
        return {"ok": False, "already_done": True, "month_key": month_key}
    users = db.request("GET", "users?select=telegram_id,balance,coins,coin_checkpoint") or []
    total_spasibki = 0
    total_burned = 0
    converted_users = 0
    for user in users:
        user_id = int(user["telegram_id"])
        balance = int(user.get("balance", 0) or 0)
        if balance > 0:
            converted_users += 1
            total_spasibki += balance
            total_burned += balance
        db.request(
            "PATCH",
            f"users?telegram_id=eq.{user_id}",
            headers=db.headers("return=minimal"),
            json={"balance": 0, "coin_checkpoint": 0, "updated_at": db.now()},
        )
    payload = {
        "month_key": month_key,
        "converted_users": converted_users,
        "total_spasibki": total_spasibki,
        "total_coins": 0,
        "total_burned": total_burned,
        "created_at": db.now(),
    }
    db.request("POST", "monthly_conversions", headers=db.headers("return=minimal"), json=payload)
    return {"ok": True, "already_done": False, **payload}


# Protect old storage logic: coins are awarded, but spasibki are not reduced.
db.auto_convert_user_balance = safe_coin_sync
db.run_monthly_coin_conversion = safe_monthly_reset


def conversion_text(result: dict) -> str:
    if result.get("already_done"):
        return f"🔥 Остатки спасибок за {result.get('month_key')} уже были обнулены."
    return (
        f"🔥 Остатки спасибок за {result.get('month_key')} обнулены\n\n"
        f"Сотрудников с остатком: {result.get('converted_users', 0)}\n"
        f"Сгорело спасибок: {result.get('total_burned', 0)}\n"
        "Монетки сохранены и не списывались."
    )


def main_menu(user_id=None, private=False):
    rows = [
        [InlineKeyboardButton(text="🚀 Открыть приложение", url=bot_url())],
        [InlineKeyboardButton(text="💰 Баланс", callback_data="balance")],
        [InlineKeyboardButton(text="ℹ️ Помощь", callback_data="help")],
    ]
    if user_id and is_admin(user_id):
        rows.append([InlineKeyboardButton(text="👑 Админка", callback_data="admin")])
    if private:
        rows[0] = [InlineKeyboardButton(text="❄️ Открыть BK8 Staff", web_app=WebAppInfo(url=MINI_APP_URL))]
        rows.insert(1, [InlineKeyboardButton(
            text="🍔 Бургер-мастер", web_app=WebAppInfo(url=MINI_APP_URL + ("&" if "?" in MINI_APP_URL else "?") + "game=master"),
        )])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def admin_keyboard():
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="👥 Пользователи", callback_data="admin_users")],
        [InlineKeyboardButton(text="💰 Начислить спасибки", callback_data="admin_add_balance")],
        [InlineKeyboardButton(text="➖ Списать спасибки", callback_data="admin_remove_balance")],
        [InlineKeyboardButton(text="📊 Статистика", callback_data="admin_stats")],
        [InlineKeyboardButton(text="🧾 Последние операции", callback_data="admin_transactions")],
        [InlineKeyboardButton(text="🔔 Настройки уведомлений", callback_data="notify_settings")],
        [InlineKeyboardButton(text="⬅️ Назад", callback_data="menu")],
    ])


def done_keyboard():
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="↩️ Вернуться в бота", url=bot_url())],
        [InlineKeyboardButton(text="👑 Админка", callback_data="admin")],
    ])


def name_for(user_id):
    try:
        return db.get_user_name(int(user_id))
    except Exception:
        return "Сотрудник"


def format_task_due(value):
    if not value:
        return "без срока"
    text = str(value).replace("T", " ").replace("Z", "")
    return text[:16]


def task_notify_text(task: dict) -> str:
    title = escape(str(task.get("title") or "Без названия"))
    description = escape(str(task.get("description") or "").strip())
    assignee = escape(name_for(task.get("assigned_to"))) if task.get("assigned_to") else "Не назначен"
    creator = escape(name_for(task.get("created_by"))) if task.get("created_by") else "Неизвестно"
    due = escape(format_task_due(task.get("due_at")))
    lines = ["🧩 <b>Новая задача</b>", "", f"<b>{title}</b>"]
    if description:
        lines.extend(["", description])
    lines.extend(["", f"👤 Ответственный: <b>{assignee}</b>", f"🕒 Срок: <b>{due}</b>", f"✍️ Создал: <b>{creator}</b>", "", "Открой Mini App → Задачи"])
    return "\n".join(lines)


def notification_enabled(key: str) -> bool:
    return db.get_setting(key) != "0"


def notification_destination(chat_key: str, thread_key: str) -> tuple[int, int | None] | None:
    chat = db.get_setting(chat_key)
    if not chat or not chat.lstrip("-").isdigit():
        return None
    thread = db.get_setting(thread_key)
    thread_id = int(thread) if thread and thread.isdigit() and int(thread) > 0 else None
    return int(chat), thread_id


def save_notification_destination(message: Message, chat_key: str, thread_key: str, enabled_key: str) -> None:
    db.save_chat(message.chat)
    db.set_setting(chat_key, str(message.chat.id))
    db.set_setting(thread_key, str(message.message_thread_id or 0))
    db.set_setting(enabled_key, "1")


def notification_status_line(title: str, enabled_key: str, destination: tuple[int, int | None] | None) -> str:
    enabled = "включены" if notification_enabled(enabled_key) else "выключены"
    configured = "чат настроен" if destination else "чат не настроен"
    return f"{title}: {enabled} · {configured}"


def notification_settings_text() -> str:
    manager_chat = notification_destination(TASK_NOTIFY_SETTING_KEY, TASK_NOTIFY_THREAD_SETTING_KEY)
    instructor_chat = notification_destination(INSTRUCTOR_NOTIFY_CHAT_SETTING_KEY, INSTRUCTOR_NOTIFY_THREAD_SETTING_KEY)
    schedule_chat = notification_destination(SCHEDULE_NOTIFY_SETTING_KEY, SCHEDULE_NOTIFY_THREAD_SETTING_KEY)
    return "\n".join([
        "🔔 <b>Настройки уведомлений</b>",
        "",
        notification_status_line("Задачи менеджеров", MANAGER_TASK_NOTIFY_ENABLED_KEY, manager_chat),
        notification_status_line("Задачи инструкторов", INSTRUCTOR_TASK_NOTIFY_ENABLED_KEY, instructor_chat),
        notification_status_line("Напоминания расписания", SCHEDULE_NOTIFY_ENABLED_KEY, schedule_chat),
        "",
        "Команды нужно отправить в нужной группе или теме:",
        "/uved — задачи менеджеров",
        "/uved_instr — задачи инструкторов",
        "/uved_chbr — расписание сотрудников",
    ])


def notification_settings_keyboard() -> InlineKeyboardMarkup:
    def toggle(text: str, key: str, callback: str) -> InlineKeyboardButton:
        marker = "✅" if notification_enabled(key) else "❌"
        return InlineKeyboardButton(text=f"{marker} {text}", callback_data=f"notify_toggle:{callback}")

    return InlineKeyboardMarkup(inline_keyboard=[
        [toggle("Задачи менеджеров", MANAGER_TASK_NOTIFY_ENABLED_KEY, "managers")],
        [toggle("Задачи инструкторов", INSTRUCTOR_TASK_NOTIFY_ENABLED_KEY, "instructors")],
        [toggle("Напоминания расписания", SCHEDULE_NOTIFY_ENABLED_KEY, "schedule")],
        [InlineKeyboardButton(text="🔄 Обновить", callback_data="notify_settings")],
        [InlineKeyboardButton(text="⬅️ В админку", callback_data="admin")],
    ])


def users_text(limit=25):
    users = db.list_users() if db.enabled() else []
    if not users:
        return "Пользователей пока нет."
    lines = [f"Пользователей: {len(users)}", ""]
    for user in users[:limit]:
        username = user.get("username")
        nick = f"@{username}" if username else "без username"
        lines.append(f"{user.get('telegram_id')} | {user.get('first_name') or 'Без имени'} | {nick} | спасибки: {user.get('balance', 0)} | монетки: {user.get('coins', 0)}")
    return "\n".join(lines)


def stats_text():
    stats = db.get_stats() if db.enabled() else {"users_count": 0, "chats_count": 0, "transactions_count": 0, "total_balance": 0, "total_coins": 0}
    return (
        "📊 Статистика\n\n"
        f"Хранилище: Supabase\n"
        f"Пользователей: {stats['users_count']}\n"
        f"Чатов: {stats['chats_count']}\n"
        f"Операций: {stats['transactions_count']}\n"
        f"Спасибок у команды: {stats['total_balance']}\n"
        f"Монеток у команды: {stats.get('total_coins', 0)}\n"
        f"Менеджеров: {len(db.manager_ids()) if db.enabled() else 0}"
    )


def transactions_text(limit=10):
    rows = db.list_transactions(limit) if db.enabled() else []
    if not rows:
        return "Операций пока нет."
    lines = ["🧾 Последние операции", ""]
    for item in rows:
        lines.append(f"user_id: {item.get('user_id')}\nсумма: {item.get('amount')}\nкомментарий: {item.get('comment') or ''}\n")
    return "\n".join(lines)


async def answer(message, text, **kwargs):
    try:
        await message.answer(text, **kwargs)
    except Exception as error:
        print(f"Telegram answer error: {error}")


def get_task_notify_chat_id():
    saved = db.get_setting(TASK_NOTIFY_SETTING_KEY)
    if saved and saved.lstrip("-").isdigit():
        return int(saved)
    chat = db.find_chat_by_title(TASK_NOTIFY_CHAT_TITLE)
    if chat:
        return int(chat["chat_id"])
    return None


def manager_task_destination() -> tuple[int, int | None] | None:
    destination = notification_destination(TASK_NOTIFY_SETTING_KEY, TASK_NOTIFY_THREAD_SETTING_KEY)
    if destination:
        return destination
    fallback = get_task_notify_chat_id()
    return (fallback, None) if fallback else None


def instructor_task_destination() -> tuple[int, int | None] | None:
    return notification_destination(INSTRUCTOR_NOTIFY_CHAT_SETTING_KEY, INSTRUCTOR_NOTIFY_THREAD_SETTING_KEY)


def schedule_target_week(local_now: datetime | None = None) -> str:
    return reminders.target_week(local_now or moscow_now())


def schedule_reminder_is_due(now_utc: datetime | None = None) -> bool:
    saved_interval = db.get_setting(SCHEDULE_NOTIFY_INTERVAL_KEY)
    try:
        interval_hours = int(saved_interval or 4)
    except (TypeError, ValueError):
        interval_hours = 4
    return reminders.reminder_is_due(db.get_setting(SCHEDULE_NOTIFY_LAST_SENT_KEY), now_utc, interval_hours)


def is_management_profile(profile: dict, manager_ids: set[int] | None = None) -> bool:
    return reminders.is_management_profile(profile, root_admin_ids(), manager_ids)


def schedule_missing_employees(payload: dict) -> list[dict]:
    return [
        {
            "telegram_id": entry["employee_telegram_id"],
            "full_name": entry.get("employee_name") or "Сотрудник",
        }
        for entry in payload.get("entries", [])
        if entry.get("employee_telegram_id") is not None and not entry.get("submitted_at")
    ]


def schedule_reminder_text(week_start: str, employees: list[dict]) -> str:
    return reminders.reminder_text(week_start, employees)


def saved_schedule_thread_id() -> int | None:
    saved = db.get_setting(SCHEDULE_NOTIFY_THREAD_SETTING_KEY)
    return int(saved) if saved and saved.isdigit() and int(saved) > 0 else None


async def send_topic_html(bot: Bot, chat_id: int, text: str, message_thread_id: int | None = None) -> None:
    await bot.send_message(
        chat_id,
        text,
        parse_mode="HTML",
        message_thread_id=message_thread_id,
    )


def schedule_week_payload(week_start: str) -> dict:
    return db.request(
        "POST",
        "rpc/schedule_get_week",
        json={"p_actor_id": 818748106, "p_week_start": week_start},
    ) or {}


async def send_schedule_reminder(
    bot: Bot,
    force: bool = False,
    chat_id: int | None = None,
    record_send: bool = True,
    message_thread_id: int | None = None,
) -> bool:
    if not force and not notification_enabled(SCHEDULE_NOTIFY_ENABLED_KEY):
        return False
    if not force and not reminders.reminder_window_open(moscow_now()):
        return False
    use_saved_destination = chat_id is None
    saved_chat = db.get_setting(SCHEDULE_NOTIFY_SETTING_KEY) if use_saved_destination else str(chat_id)
    if not saved_chat or not saved_chat.lstrip("-").isdigit():
        return False
    if use_saved_destination:
        message_thread_id = saved_schedule_thread_id()
    if not force and not schedule_reminder_is_due():
        return False
    week_start = schedule_target_week()
    payload = schedule_week_payload(week_start)
    if not payload.get("employee_can_submit"):
        return False
    missing = schedule_missing_employees(payload)
    if not missing:
        return False
    await send_topic_html(
        bot,
        int(saved_chat),
        schedule_reminder_text(week_start, missing),
        message_thread_id,
    )
    if record_send:
        db.set_setting(SCHEDULE_NOTIFY_LAST_SENT_KEY, datetime.now(timezone.utc).isoformat())
    return True


async def schedule_reminder_loop(bot: Bot):
    await asyncio.sleep(10)
    while True:
        try:
            await send_schedule_reminder(bot)
        except Exception as error:
            print(f"Schedule reminder loop error: {error}")
        await asyncio.sleep(300)


async def notify_new_tasks_loop(bot: Bot):
    await asyncio.sleep(5)
    while True:
        try:
            instructor_ids = db.instructor_ids()
            for task in db.list_unnotified_admin_tasks(limit=100):
                try:
                    is_instructor_task = int(task.get("assigned_to") or 0) in instructor_ids
                    direct_chat_id = task.get("notification_chat_id")
                    direct_thread_id = task.get("notification_thread_id")
                    if direct_chat_id:
                        destination = (int(direct_chat_id), int(direct_thread_id) if direct_thread_id else None)
                    elif is_instructor_task:
                        if not notification_enabled(INSTRUCTOR_TASK_NOTIFY_ENABLED_KEY):
                            continue
                        destination = instructor_task_destination()
                    else:
                        if not notification_enabled(MANAGER_TASK_NOTIFY_ENABLED_KEY):
                            continue
                        destination = manager_task_destination()
                    if not destination:
                        continue
                    chat_id, thread_id = destination
                    await send_topic_html(bot, chat_id, task_notify_text(task), thread_id)
                    db.mark_admin_task_notified(int(task["id"]))
                except Exception as error:
                    print(f"Task notification send error: {error}")
            await asyncio.sleep(15)
        except Exception as error:
            print(f"Task notification loop error: {error}")
            await asyncio.sleep(30)


def custom_notification_text(notification: dict) -> str:
    text = escape(str(notification.get("message") or "").strip())
    mentions = []
    for telegram_id in notification.get("recipient_ids") or []:
        try:
            user_id = int(telegram_id)
            mentions.append(f'<a href="tg://user?id={user_id}">{escape(name_for(user_id))}</a>')
        except (TypeError, ValueError):
            continue
    title = escape(str(notification.get("title") or "Уведомление"))
    return f"🔔 <b>{title}</b>\n\n{text}" + (f"\n\n{' · '.join(mentions)}" if mentions else "")


async def custom_notification_loop(bot: Bot):
    await asyncio.sleep(8)
    while True:
        try:
            notifications = await asyncio.to_thread(db.list_due_admin_notifications)
            profiles = await asyncio.to_thread(db.request, 'GET', 'employee_profiles?activation_status=eq.active&select=telegram_id,full_name,activation_status') if notifications else []
            for notification in notifications:
                try:
                    for text in notification_messages.messages(notification, profiles or []):
                        await send_topic_html(bot, int(notification["chat_id"]), text, int(notification["thread_id"]) if notification.get("thread_id") else None)
                    await asyncio.to_thread(db.finish_notification_delivery, notification)
                except Exception as error:
                    print(f"Custom notification send error: {error}")
                    await asyncio.to_thread(db.finish_notification_delivery, notification, str(error)[:1000])
        except Exception as error:
            print(f"Custom notification loop error: {error}")
        await asyncio.sleep(15)


async def monthly_reset_loop(bot: Bot):
    await asyncio.sleep(10)
    while True:
        try:
            local = moscow_now()
            month_key = previous_month_key_for(local)
            if should_run_monthly_reset(local) and not db.monthly_conversion_exists(month_key):
                result = db.run_monthly_coin_conversion(month_key)
                destination = manager_task_destination()
                if destination and notification_enabled(MANAGER_TASK_NOTIFY_ENABLED_KEY):
                    chat_id, thread_id = destination
                    await send_topic_html(bot, chat_id, conversion_text(result), thread_id)
            await asyncio.sleep(60)
        except Exception as error:
            print(f"Monthly reset loop error: {error}")
            await asyncio.sleep(60)


_score_lock = asyncio.Lock()


def master_score(orders, perfect):
    if not 0 <= perfect <= orders <= 9999 or orders == 0:
        raise ValueError("Invalid series")
    return 100 * orders + 25 * perfect + 10 * sum(min(i, 5) for i in range(orders))


def publish_master_score(uid, orders, perfect):
    points = master_score(orders, perfect)
    profiles = db.request("GET", f"employee_profiles?activation_status=eq.active&telegram_id=eq.{int(uid)}&select=id&limit=1")
    if not profiles:
        return "Нужен активный профиль сотрудника."
    key = "bk8master1-" + str(int(profiles[0]["id"]))
    rows = db.request("GET", f"bot_settings?key=eq.{key}&select=value&limit=1")
    if rows:
        old = json.loads(rows[0]["value"])
        if int(old["points"]) >= points:
            return f"В рейтинге уже есть твой лучший результат: {old['points']}."
    db.set_setting(key, json.dumps({"points": points, "orders": orders}))
    return f"🍔 Рекорд опубликован: {points} очков. Таблица лидеров — на главной BK8 Staff."


async def handle_payload(message, payload):
    if payload.startswith("bm_"):
        if message.chat.type != "private":
            return True
        match = re.fullmatch(r"bm_([1-9][0-9]{0,3})_([0-9]{1,4})", payload)
        if not match or int(match[2]) > int(match[1]):
            await answer(message, "Некорректный результат.")
            return True
        try:
            async with _score_lock:
                text = await asyncio.to_thread(publish_master_score, message.from_user.id, int(match[1]), int(match[2]))
        except Exception:
            text = "Не удалось обновить рейтинг. Повтори отправку из игры позже."
        await answer(message, text, reply_markup=main_menu(message.from_user.id, True))
        return True
    if payload == "app":
        await answer(message, "Нажми кнопку меню «Спасибки» рядом с полем ввода, чтобы открыть Mini App.", reply_markup=main_menu(message.from_user.id if message.from_user else None))
        return True
    if payload.startswith("manager_"):
        if not message.from_user or message.from_user.id not in root_admin_ids():
            await answer(message, "⛔ Управлять менеджерами может только главный админ.")
            return True
        parts = payload.split("_")
        if len(parts) != 3 or parts[1] not in {"add", "remove"}:
            await answer(message, "Неверная команда менеджеров.")
            return True
        target = int(parts[2])
        if parts[1] == "add":
            db.add_manager(target, created_by=message.from_user.id)
            await answer(message, f"✅ Менеджер добавлен\nСотрудник: {name_for(target)}\nID: {target}", reply_markup=done_keyboard())
        else:
            if target in root_admin_ids():
                await answer(message, "Главного админа нельзя убрать.")
                return True
            db.remove_manager(target)
            await answer(message, f"✅ Менеджер убран\nСотрудник: {name_for(target)}\nID: {target}", reply_markup=done_keyboard())
        return True
    if payload.startswith("admin_"):
        if not message.from_user or not is_admin(message.from_user.id):
            await answer(message, "⛔ Нет доступа к админке.")
            return True
        try:
            _, target, amount_text = payload.split("_", 2)
            target_id = int(target)
            amount = int(amount_text)
            new_balance = db.change_balance(target_id, amount, admin_id=message.from_user.id, comment=f"Mini App admin {message.from_user.id}")
            coin_result = safe_coin_sync(target_id)
        except Exception as error:
            await answer(message, str(error))
            return True
        action = "начислено" if amount > 0 else "списано"
        coin_line = f"\n🪙 Добавлено монеток: {coin_result.get('added_coins', 0)}" if coin_result.get("added_coins", 0) else ""
        await answer(message, f"✅ Готово\nСотрудник: {name_for(target_id)}\n{action.capitalize()}: {abs(amount)}\nСпасибки: {new_balance}\nМонетки: {coin_result.get('coins', 0)}{coin_line}\nХранилище: Supabase", reply_markup=done_keyboard())
        return True
    return False


@router.message(CommandStart())
async def start_handler(message: Message):
    args = message.text.split(maxsplit=1)
    if len(args) > 1 and await handle_payload(message, args[1].strip()):
        return
    menu = main_menu(message.from_user.id if message.from_user else None, message.chat.type == "private")
    await answer(message, "❄️ Зимняя смена в BK8 Staff! Открой приложение или загляни в «Бургер-мастер».", reply_markup=menu)


@router.message(Command("app"))
async def app_handler(message: Message):
    if message.chat.type == "private":
        await answer(message, "❄️ BK8 Staff · Зимняя смена", reply_markup=main_menu(message.from_user.id, True))
        return
    await answer(message, "Открой личный чат с ботом и нажми кнопку меню «Спасибки».", reply_markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="Открыть бота", url=bot_url())]]))


@router.message(Command("settings"))
async def settings_command(message: Message):
    if not message.from_user or message.from_user.id not in root_admin_ids():
        await answer(message, "⛔ Настройки уведомлений доступны только главному администратору.")
        return
    if message.chat.type != "private":
        await answer(message, "Открой личный чат с ботом и отправь /settings")
        return
    await answer(
        message,
        notification_settings_text(),
        parse_mode="HTML",
        reply_markup=notification_settings_keyboard(),
    )


@router.message(Command("uved"))
async def uved_command(message: Message):
    if message.chat.type == "private":
        await answer(message, "Эту команду нужно отправить в беседе, куда должны приходить уведомления о задачах.")
        return
    if not message.from_user or not is_admin(message.from_user.id):
        await answer(message, "⛔ Команда доступна только админам и менеджерам.")
        return
    if db.enabled():
        save_notification_destination(
            message,
            TASK_NOTIFY_SETTING_KEY,
            TASK_NOTIFY_THREAD_SETTING_KEY,
            MANAGER_TASK_NOTIFY_ENABLED_KEY,
        )
    await answer(message, f"✅ Уведомления о новых задачах будут приходить в эту беседу.\nЧат: {message.chat.title or message.chat.id}")


@router.message(Command("uved_instr"))
async def uved_instr_command(message: Message):
    if message.chat.type == "private":
        await answer(message, "Эту команду нужно отправить в группе или теме инструкторов.")
        return
    if not message.from_user or message.from_user.id not in root_admin_ids():
        await answer(message, "⛔ Команда доступна только главному администратору.")
        return
    save_notification_destination(
        message,
        INSTRUCTOR_NOTIFY_CHAT_SETTING_KEY,
        INSTRUCTOR_NOTIFY_THREAD_SETTING_KEY,
        INSTRUCTOR_TASK_NOTIFY_ENABLED_KEY,
    )
    await answer(message, "✅ Новые задачи инструкторов будут приходить в эту группу и тему.")


@router.message(Command("uved_chbr"))
async def uved_chbr_command(message: Message, bot: Bot):
    if message.chat.type == "private":
        await answer(message, "Эту команду нужно отправить в группе сотрудников.")
        return
    if not message.from_user or message.from_user.id not in root_admin_ids():
        await answer(message, "⛔ Команда доступна только главному администратору.")
        return
    save_notification_destination(
        message,
        SCHEDULE_NOTIFY_SETTING_KEY,
        SCHEDULE_NOTIFY_THREAD_SETTING_KEY,
        SCHEDULE_NOTIFY_ENABLED_KEY,
    )
    await answer(
        message,
        "✅ Напоминания о расписании включены в этой группе.\n"
        "Бот будет отмечать не заполнивших сотрудников каждые 4 часа, пока приём открыт.",
    )
    try:
        await send_schedule_reminder(bot, force=True)
    except Exception as error:
        print(f"Initial schedule reminder error: {error}")


@router.message(Command("raspes"))
async def raspes_command(message: Message, bot: Bot):
    if message.chat.type == "private":
        await answer(message, "Эту команду нужно отправить в группе сотрудников.")
        return
    if not message.from_user or message.from_user.id not in root_admin_ids():
        await answer(message, "⛔ Команда доступна только главному администратору.")
        return
    try:
        sent = await send_schedule_reminder(
            bot,
            force=True,
            chat_id=message.chat.id,
            record_send=False,
            message_thread_id=message.message_thread_id,
        )
        if not sent:
            await answer(message, "✅ Сейчас должников нет или приём возможностей уже закрыт.")
    except Exception as error:
        print(f"Manual schedule reminder error: {error}")
        await answer(message, "Не получилось проверить должников. Попробуй ещё раз через минуту.")


@router.message(Command("a"))
async def announce_all_command(message: Message, bot: Bot):
    if message.chat.type == "private":
        await answer(message, "Эту команду нужно отправить в группе сотрудников.")
        return
    if not message.from_user or message.from_user.id not in root_admin_ids():
        await answer(message, "⛔ Команда доступна только главному администратору.")
        return
    parts = (message.text or "").split(maxsplit=1)
    if len(parts) < 2 or not parts[1].strip():
        await answer(message, "Напиши сообщение после команды. Например: /a Собрание в 15:00")
        return
    employees = db.request(
        "GET",
        "employee_profiles?activation_status=eq.active&telegram_id=not.is.null"
        "&select=full_name,telegram_id&order=full_name.asc",
    ) or []
    user_rows = db.request("GET", "users?select=telegram_id,username") or []
    usernames = {int(row["telegram_id"]): row.get("username") for row in user_rows if row.get("telegram_id") is not None}
    for employee in employees:
        employee["username"] = usernames.get(int(employee["telegram_id"]))
    for text in reminders.announcement_messages(parts[1], employees):
        await send_topic_html(
            bot,
            message.chat.id,
            text,
            message.message_thread_id,
        )


@router.message(Command("admin"))
async def admin_command(message: Message):
    if not message.from_user or not is_admin(message.from_user.id):
        await answer(message, "⛔ Нет доступа к админке.")
        return
    await answer(message, "👑 Админка", reply_markup=admin_keyboard())


@router.message(Command("add_balance"))
async def add_balance_command(message: Message):
    if not message.from_user or not is_admin(message.from_user.id):
        await answer(message, "⛔ Нет доступа к админке.")
        return
    parts = message.text.split()
    if len(parts) != 3:
        await answer(message, "Использование: /add_balance user_id сумма")
        return
    try:
        user_id = int(parts[1])
        amount = int(parts[2])
        new_balance = db.change_balance(user_id, amount, admin_id=message.from_user.id, comment=f"Bot admin {message.from_user.id}")
        coin_result = safe_coin_sync(user_id)
    except Exception as error:
        await answer(message, str(error))
        return
    coin_line = f" Добавлено монеток: {coin_result.get('added_coins', 0)}." if coin_result.get("added_coins", 0) else ""
    await answer(message, f"✅ Готово. Спасибки: {new_balance}. Монетки: {coin_result.get('coins', 0)}.{coin_line} Хранилище: Supabase")


@router.message(Command("reset_month"))
async def reset_month_command(message: Message):
    if not message.from_user or message.from_user.id not in root_admin_ids():
        await answer(message, "⛔ Обнулять месяц может только главный админ.")
        return
    month_key = previous_month_key_for(moscow_now())
    result = db.run_monthly_coin_conversion(month_key)
    await answer(message, conversion_text(result))


@router.message(Command("users"))
async def users_command(message: Message):
    if not message.from_user or not is_admin(message.from_user.id):
        await answer(message, "⛔ Нет доступа к админке.")
        return
    await answer(message, users_text())


@router.message(Command("sync"))
async def sync_command(message: Message):
    if not message.from_user or not is_admin(message.from_user.id):
        await answer(message, "⛔ Нет доступа к админке.")
        return
    await answer(message, "✅ Supabase работает напрямую. Синхронизация GitHub больше не нужна.")


@router.message()
async def text_handler(message: Message):
    if not message.from_user or not is_admin(message.from_user.id):
        return
    state = ADMIN_STATES.get(message.from_user.id)
    if not state:
        return
    parts = message.text.split()
    if len(parts) != 2:
        await answer(message, "Отправь так: user_id сумма")
        return
    try:
        user_id = int(parts[0])
        amount = int(parts[1])
        if amount <= 0:
            raise ValueError("Сумма должна быть больше 0")
        real_amount = amount if state == "add" else -amount
        new_balance = db.change_balance(user_id, real_amount, admin_id=message.from_user.id, comment=f"Bot admin {message.from_user.id}")
        coin_result = safe_coin_sync(user_id)
    except Exception as error:
        await answer(message, str(error))
        return
    ADMIN_STATES.pop(message.from_user.id, None)
    coin_line = f" Добавлено монеток: {coin_result.get('added_coins', 0)}." if coin_result.get("added_coins", 0) else ""
    await answer(message, f"✅ Готово. Изменение: {real_amount}. Спасибки: {new_balance}. Монетки: {coin_result.get('coins', 0)}.{coin_line} Хранилище: Supabase", reply_markup=admin_keyboard())


@router.callback_query(F.data == "menu")
async def menu_callback(callback: CallbackQuery):
    await callback.message.edit_text("Меню", reply_markup=main_menu(callback.from_user.id, callback.message.chat.type == "private"))
    await callback.answer()


@router.callback_query(F.data == "balance")
async def balance_callback(callback: CallbackQuery):
    balance = db.get_balance(callback.from_user.id) if db.enabled() else 0
    await callback.message.edit_text(f"Спасибки: {balance}", reply_markup=main_menu(callback.from_user.id, callback.message.chat.type == "private"))
    await callback.answer()


@router.callback_query(F.data == "help")
async def help_callback(callback: CallbackQuery):
    await callback.message.edit_text(
        "/admin — админка\n"
        "/users — пользователи\n"
        "/add_balance user_id сумма — начислить спасибки\n"
        "/uved — включить уведомления о задачах в текущей беседе\n"
        "/reset_month — вручную обнулить спасибки за месяц",
        reply_markup=main_menu(callback.from_user.id, callback.message.chat.type == "private"),
    )
    await callback.answer()


@router.callback_query(F.data == "admin")
async def admin_callback(callback: CallbackQuery):
    if not is_admin(callback.from_user.id):
        await callback.answer("⛔ Нет доступа к админке.", show_alert=True)
        return
    await callback.message.edit_text("👑 Админка", reply_markup=admin_keyboard())
    await callback.answer()


@router.callback_query(F.data == "notify_settings")
async def notification_settings_callback(callback: CallbackQuery):
    if callback.from_user.id not in root_admin_ids():
        await callback.answer("⛔ Только для главного администратора.", show_alert=True)
        return
    await callback.message.edit_text(
        notification_settings_text(),
        parse_mode="HTML",
        reply_markup=notification_settings_keyboard(),
    )
    await callback.answer()


@router.callback_query(F.data.startswith("notify_toggle:"))
async def notification_toggle_callback(callback: CallbackQuery):
    if callback.from_user.id not in root_admin_ids():
        await callback.answer("⛔ Только для главного администратора.", show_alert=True)
        return
    setting_name = (callback.data or "").split(":", 1)[-1]
    key = NOTIFICATION_TOGGLE_KEYS.get(setting_name)
    if not key:
        await callback.answer("Неизвестная настройка.", show_alert=True)
        return
    db.set_setting(key, "0" if notification_enabled(key) else "1")
    await callback.message.edit_text(
        notification_settings_text(),
        parse_mode="HTML",
        reply_markup=notification_settings_keyboard(),
    )
    await callback.answer("Настройка сохранена")


@router.callback_query(F.data == "admin_users")
async def admin_users_callback(callback: CallbackQuery):
    if not is_admin(callback.from_user.id):
        await callback.answer("⛔ Нет доступа к админке.", show_alert=True)
        return
    await callback.message.edit_text(users_text(), reply_markup=admin_keyboard())
    await callback.answer()


@router.callback_query(F.data == "admin_stats")
async def admin_stats_callback(callback: CallbackQuery):
    if not is_admin(callback.from_user.id):
        await callback.answer("⛔ Нет доступа к админке.", show_alert=True)
        return
    await callback.message.edit_text(stats_text(), reply_markup=admin_keyboard())
    await callback.answer()


@router.callback_query(F.data == "admin_transactions")
async def admin_transactions_callback(callback: CallbackQuery):
    if not is_admin(callback.from_user.id):
        await callback.answer("⛔ Нет доступа к админке.", show_alert=True)
        return
    await callback.message.edit_text(transactions_text(), reply_markup=admin_keyboard())
    await callback.answer()


@router.callback_query(F.data == "admin_add_balance")
async def admin_add_callback(callback: CallbackQuery):
    if not is_admin(callback.from_user.id):
        await callback.answer("⛔ Нет доступа к админке.", show_alert=True)
        return
    ADMIN_STATES[callback.from_user.id] = "add"
    await callback.message.edit_text("Отправь так: user_id сумма", reply_markup=admin_keyboard())
    await callback.answer()


@router.callback_query(F.data == "admin_remove_balance")
async def admin_remove_callback(callback: CallbackQuery):
    if not is_admin(callback.from_user.id):
        await callback.answer("⛔ Нет доступа к админке.", show_alert=True)
        return
    ADMIN_STATES[callback.from_user.id] = "remove"
    await callback.message.edit_text("Отправь так: user_id сумма", reply_markup=admin_keyboard())
    await callback.answer()


async def run_bot(extra_routers=()):
    token = os.getenv("BOT_TOKEN")
    if not token:
        raise RuntimeError("BOT_TOKEN не указан")
    if not db.enabled():
        raise RuntimeError("Supabase не настроен")
    print("Supabase storage enabled")
    bot = Bot(token=token)
    await bot.set_chat_menu_button(
        menu_button=MenuButtonWebApp(
            text="Спасибки",
            web_app=WebAppInfo(url=MINI_APP_URL),
        )
    )
    print(f"Mini App menu updated: {MINI_APP_URL}")
    dp = Dispatcher()
    for extra_router in extra_routers:
        dp.include_router(extra_router)
    dp.include_router(router)
    jobs = [asyncio.create_task(worker(bot)) for worker in (
        notify_new_tasks_loop, schedule_reminder_loop,
        custom_notification_loop, monthly_reset_loop,
    )]
    try:
        await dp.start_polling(bot)
    finally:
        for job in jobs:
            job.cancel()
        await asyncio.gather(*jobs, return_exceptions=True)
        await bot.session.close()


async def main():
    from bot_runner import priority_router
    await run_bot((priority_router,))


if __name__ == "__main__":
    asyncio.run(main())
