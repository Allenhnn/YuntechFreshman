"""問題回報：先存進 PostgreSQL（dashboard 看得到），再寄信通知團隊。

存進資料庫就算送出成功；寄信在回應之後才做，失敗、額度用完或沒設定 key 都只記 log。

寄信用 Resend 的 HTTPS API，而不是 SMTP：Render 免費方案擋掉 25 / 465 / 587 連接埠，SMTP 連不出去。
寄件人用 Resend 內建的 onboarding@resend.dev，不必自己買網域；代價是只能寄到「註冊 Resend 的那個信箱」，
所以 Resend 帳號要用 REPORT_TO（yuntechfreshman@gmail.com）註冊。
"""
import logging

import requests
from fastapi import HTTPException, status
from redis.asyncio import Redis
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.models import Report
from app.schemas.report import ReportIn

log = logging.getLogger(__name__)
_DAY = 24 * 3600
_SAVED_KEY = "report:saved"  # 今天存了幾則
_MAILED_KEY = "report:all"  # 今天寄了幾封

# 這兩種都回 503，前端看到 503 就換成「目前不支援直接送出」的介面，請玩家改用 Gmail
_DAILY_FULL = "今天收到的回報已經達到上限，請明天再試。"
_DB_DOWN = "伺服器暫時存不了回報。"

# Resend 說額度用完後，先記著多久（秒）不再去問；過了就讓下一封試試看是不是恢復了
_FULL_KEY = "report:full"
_FULL_TTL = {"daily": 3600, "monthly": 6 * 3600}
_QUOTA_ERRORS = {"daily_quota_exceeded": "daily", "monthly_quota_exceeded": "monthly"}


class QuotaExceeded(Exception):
    def __init__(self, period: str) -> None:
        self.period = period


async def report_status(redis: Redis) -> dict:
    full = int(await redis.get(_SAVED_KEY) or 0) >= get_settings().report_limit_per_day
    return {"available": not full, "message": _DAILY_FULL if full else ""}


async def _count(redis: Redis, key: str, seconds: int) -> int:
    count = await redis.incr(key)
    if count == 1:
        await redis.expire(key, seconds)
    return count


async def save_report(db: AsyncSession, redis: Redis, body: ReportIn, ip: str | None, reply_to: str | None) -> None:
    s = get_settings()
    if ip and await _count(redis, f"report:ip:{ip}", 3600) > s.report_limit_per_hour:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "回報太頻繁了，請晚一點再試")
    # IP 可以偽造，所以全部加起來也要有上限，免得資料庫被一個人塞滿
    if await _count(redis, _SAVED_KEY, _DAY) > s.report_limit_per_day:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, _DAILY_FULL)
    db.add(Report(kind=body.kind, text=body.text, details=body.details, reply_email=reply_to))
    try:
        await db.commit()
    except (SQLAlchemyError, OSError):  # 連不上資料庫時 asyncpg 丟的是 OSError
        log.exception("回報存不進資料庫")
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, _DB_DOWN)


def _post(payload: dict) -> None:
    s = get_settings()
    r = requests.post(s.resend_api_url, json=payload, timeout=15,
                      headers={"Authorization": f"Bearer {s.resend_api_key}"})
    if not r.ok:
        log.error("Resend 拒絕寄信 %s：%s", r.status_code, r.text[:300])
        try:
            name = r.json().get("name")
        except (ValueError, AttributeError):
            name = None
        if name in _QUOTA_ERRORS:  # 同樣是 429 的 rate_limit_exceeded 只是太快，不算額度用完
            raise QuotaExceeded(_QUOTA_ERRORS[name])
        r.raise_for_status()


async def mail_report(redis: Redis, body: ReportIn, reply_to: str | None) -> None:
    """寄信通知團隊。回報已經存好了，所以這裡出任何錯都不往外丟。"""
    s = get_settings()
    if not s.resend_api_key:
        return
    text = body.text
    if reply_to:
        text += f"\n\n回覆信箱：{reply_to}"
    if body.details:
        text += f"\n\n---- 遊戲狀態 ----\n{body.details}"
    payload: dict = {
        "from": s.report_from,
        "to": [s.report_to],
        "subject": f"[雲寶寶上學趣] 問題回報：{body.kind}",
        "text": text,
    }
    if reply_to:
        payload["reply_to"] = reply_to  # 在 Gmail 按「回覆」就會回給玩家
    try:
        if await redis.get(_FULL_KEY):
            return
        if await _count(redis, _MAILED_KEY, _DAY) > s.report_mail_limit_per_day:
            return
        await run_in_threadpool(_post, payload)
    except QuotaExceeded as e:
        await redis.set(_FULL_KEY, e.period, ex=_FULL_TTL[e.period])
    except Exception:
        log.exception("回報已存進資料庫，但通知信沒寄出去")
