"""問題回報：把玩家寫的內容寄到團隊信箱。

用 Resend 的 HTTPS API，而不是 SMTP：Render 免費方案擋掉 25 / 465 / 587 連接埠，SMTP 連不出去。
寄件人用 Resend 內建的 onboarding@resend.dev，不必自己買網域；代價是只能寄到「註冊 Resend 的那個信箱」，
所以 Resend 帳號要用 REPORT_TO（yuntechfreshman@gmail.com）註冊。
"""
import logging

import requests
from fastapi import HTTPException, status
from redis.asyncio import Redis
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.schemas.report import ReportIn

log = logging.getLogger(__name__)
_DAY = 24 * 3600

# 不能直接送出的原因 → 給玩家看的說明。這幾種都回 503，前端看到 503 就換成「目前不支援直接送出」的介面。
_UNAVAILABLE = {
    "off": "這個功能還沒開通。",
    "daily": "今天的回報寄送額度已經用完，請明天再試。",
    "monthly": "這個月的回報寄送額度已經用完，下個月會恢復。",
}
# Resend 說額度用完後，先記著多久（秒）不再去問；過了就讓下一封試試看是不是恢復了
_FULL_KEY = "report:full"
_FULL_TTL = {"daily": 3600, "monthly": 6 * 3600}
_QUOTA_ERRORS = {"daily_quota_exceeded": "daily", "monthly_quota_exceeded": "monthly"}


class QuotaExceeded(Exception):
    def __init__(self, period: str) -> None:
        self.period = period


def _unavailable(reason: str) -> HTTPException:
    return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, _UNAVAILABLE[reason])


async def unavailable_reason(redis: Redis) -> str | None:
    """現在不能直接送出的原因（_UNAVAILABLE 的 key），可以送就是 None。"""
    s = get_settings()
    if not s.resend_api_key:
        return "off"
    full = await redis.get(_FULL_KEY)
    if isinstance(full, bytes):
        full = full.decode()
    if full in _FULL_TTL:
        return full
    if int(await redis.get("report:all") or 0) >= s.report_limit_per_day:
        return "daily"
    return None


async def report_status(redis: Redis) -> dict:
    reason = await unavailable_reason(redis)
    return {"available": reason is None, "message": _UNAVAILABLE[reason] if reason else ""}


async def _limit(redis: Redis, key: str, most: int, seconds: int, message: str) -> None:
    count = await redis.incr(key)
    if count == 1:
        await redis.expire(key, seconds)
    if count > most:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, message)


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


async def send_report(redis: Redis, body: ReportIn, ip: str | None, reply_to: str | None) -> None:
    s = get_settings()
    # IP 可以偽造，所以全部加起來也要有上限（report_limit_per_day），免得寄信額度被一個人用光
    if reason := await unavailable_reason(redis):
        raise _unavailable(reason)
    if ip:
        await _limit(redis, f"report:ip:{ip}", s.report_limit_per_hour, 3600, "回報太頻繁了，請晚一點再試")
    await _limit(redis, "report:all", s.report_limit_per_day, _DAY, _UNAVAILABLE["daily"])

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
        await run_in_threadpool(_post, payload)
    except QuotaExceeded as e:
        await redis.set(_FULL_KEY, e.period, ex=_FULL_TTL[e.period])
        raise _unavailable(e.period)
    except requests.RequestException:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "寄信服務暫時有問題，請再試一次或改用 Gmail 寄出")
