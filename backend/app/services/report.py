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
        r.raise_for_status()


async def send_report(redis: Redis, body: ReportIn, ip: str | None, reply_to: str | None) -> None:
    s = get_settings()
    if not s.resend_api_key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "「直接送出」還沒開通，請改用 Gmail 寄出")
    if ip:
        await _limit(redis, f"report:ip:{ip}", s.report_limit_per_hour, 3600, "回報太頻繁了，請晚一點再試")
    # IP 可以偽造，所以全部加起來也要有上限，免得寄信額度被一個人用光
    await _limit(redis, "report:all", s.report_limit_per_day, _DAY, "今天的回報已經滿了，請改用 Gmail 寄出")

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
    except requests.RequestException:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "寄信服務暫時有問題，請再試一次或改用 Gmail 寄出")
