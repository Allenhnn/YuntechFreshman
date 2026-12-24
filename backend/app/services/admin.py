"""後台 dashboard 的登入、問題回報與玩家統計。

全組共用一組帳密（環境變數 ADMIN_USERNAME / ADMIN_PASSWORD），和玩家帳號完全分開；沒設定就整個關閉。
"""
import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import HTTPException, status
from redis.asyncio import Redis
from sqlalchemy import Date, case, cast, func, literal_column, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.models import GameSave, LoginLog, OAuthAccount, Report, User
from app.schemas.admin import ReportUpdate

PAGE_SIZE = 50
_TAIPEI = timezone(timedelta(hours=8))  # 台灣沒有夏令時間；不用 zoneinfo，免得映像沒裝時區資料
# 遊戲中約每 20 秒上傳一次存檔（frontend/src/net/cloudSave.ts），所以 1 分鐘內有存檔就當作正在玩
_PLAYING = timedelta(minutes=1)
_HAS_GOOGLE = select(OAuthAccount.id).where(
    OAuthAccount.user_id == User.id, OAuthAccount.provider == "google").exists()
_KIND = case((_HAS_GOOGLE, "google"), (User.is_guest, "guest"), else_="password").label("kind")


def _enabled() -> Settings:
    s = get_settings()
    if not (s.admin_username and s.admin_password):
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE,
                            "還沒設定管理帳密（ADMIN_USERNAME、ADMIN_PASSWORD），dashboard 目前關閉")
    return s


def _key(s: Settings) -> bytes:
    """簽章金鑰混入帳密：改了帳密，之前發出去的 token 就全部失效；也不會和玩家的 token 互通。"""
    return hashlib.sha256("\0".join((s.jwt_secret_key, s.admin_username, s.admin_password)).encode()).digest()


async def login(redis: Redis, username: str, password: str, ip: str | None) -> str:
    s = _enabled()
    fail_key = f"admin:login_fail:{ip or 'unknown'}"
    # 先計次再比對，同時送很多個請求也不會多猜到
    tries = await redis.incr(fail_key)
    if tries <= s.login_max_failures:
        await redis.expire(fail_key, s.login_lock_minutes * 60)
    else:
        ttl = await redis.ttl(fail_key)
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS,
                            f"登入失敗次數過多，請 {max(ttl, 60) // 60} 分鐘後再試")
    # 兩個都比完才判斷，不讓回應時間透露是哪一個錯
    user_ok = secrets.compare_digest(username.encode(), s.admin_username.encode())
    pass_ok = secrets.compare_digest(password.encode(), s.admin_password.encode())
    if not (user_ok and pass_ok):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "帳號或密碼錯誤")
    await redis.delete(fail_key)
    exp = datetime.now(timezone.utc) + timedelta(hours=s.admin_session_hours)
    return jwt.encode({"type": "admin", "exp": exp}, _key(s), algorithm="HS256")


def check_token(token: str | None) -> None:
    s = _enabled()
    try:
        ok = jwt.decode(token or "", _key(s), algorithms=["HS256"], options={"require": ["exp"]}).get("type") == "admin"
    except jwt.PyJWTError:
        ok = False
    if not ok:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "登入已過期，請重新登入")


async def list_reports(db: AsyncSession, show: str, kind: str | None, q: str, page: int) -> dict:
    where = []
    if show == "active":
        where.append(Report.status != "done")
    elif show != "all":
        where.append(Report.status == show)
    if kind:
        where.append(Report.kind == kind)
    if q:
        where.append(Report.text.icontains(q, autoescape=True))  # % 和 _ 當一般文字找
    counts = (await db.execute(select(Report.status, func.count()).group_by(Report.status))).all()
    total = await db.scalar(select(func.count()).select_from(Report).where(*where))
    items = await db.scalars(
        select(Report).where(*where).order_by(Report.created_at.desc(), Report.id.desc())
        .limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE))
    return {"items": items.all(), "total": total, "page": page, "page_size": PAGE_SIZE,
            "counts": {name: n for name, n in counts}}


async def _get(db: AsyncSession, report_id: int) -> Report:
    report = await db.get(Report, report_id)
    if report is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "找不到這則回報，可能已經被刪除")
    return report


async def update_report(db: AsyncSession, report_id: int, body: ReportUpdate) -> Report:
    report = await _get(db, report_id)
    for name, value in body.model_dump(exclude_none=True).items():
        setattr(report, name, value)
    await db.commit()
    await db.refresh(report)  # updated_at 由資料庫填
    return report


async def delete_report(db: AsyncSession, report_id: int) -> None:
    await db.delete(await _get(db, report_id))
    await db.commit()


async def list_players(db: AsyncSession, q: str, sort: str, page: int) -> dict:
    """已註冊玩家（帳號密碼或 Google），不含訪客。"""
    where = [or_(_HAS_GOOGLE, User.is_guest.is_(False))]
    if q:
        where.append(or_(User.username.icontains(q, autoescape=True), User.display_name.icontains(q, autoescape=True)))
    total = await db.scalar(select(func.count()).select_from(User).where(*where))
    order = GameSave.updated_at.desc().nulls_last() if sort == "played" else User.created_at.desc()
    # 只取要用的欄位：不讀整份存檔，也不會帶到 email 和密碼雜湊
    rows = (await db.execute(
        select(User.id, User.username, User.display_name, _KIND, User.is_active, User.created_at, User.last_login_at,
               GameSave.updated_at.label("last_played_at"))
        .outerjoin(GameSave, GameSave.user_id == User.id).where(*where)
        .order_by(order, User.id).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE))).mappings().all()
    since = datetime.now(timezone.utc) - _PLAYING
    items = [{**r, "playing_now": r["last_played_at"] is not None and r["last_played_at"] >= since} for r in rows]
    return {"items": items, "total": total, "page": page, "page_size": PAGE_SIZE}


async def player_stats(db: AsyncSession, days: int) -> dict:
    now = datetime.now(_TAIPEI)
    first = now.date() - timedelta(days=days - 1)
    start = datetime(first.year, first.month, first.day, tzinfo=_TAIPEI)

    each = select(_KIND).subquery()
    kinds = dict((await db.execute(select(each.c.kind, func.count()).group_by(each.c.kind))).tuples().all())

    async def per_day(when, count, *where) -> dict:
        # 時區寫成常數：若用綁定參數，SELECT 和 GROUP BY 會被 PostgreSQL 當成兩個不同的運算式
        day = cast(func.timezone(literal_column("'Asia/Taipei'"), when), Date)
        return dict((await db.execute(select(day, count).where(when >= start, *where).group_by(day))).tuples().all())

    new = await per_day(User.created_at, func.count())
    # 註冊和建立訪客也會直接登入，所以都算
    logins = await per_day(LoginLog.created_at, func.count(LoginLog.user_id.distinct()), LoginLog.success)
    playing, played = (await db.execute(
        select(func.count().filter(GameSave.updated_at >= now - _PLAYING), func.count())
        .where(GameSave.updated_at >= now - timedelta(days=7)))).one()
    dates = [first + timedelta(days=i) for i in range(days)]
    return {**{k: kinds.get(k, 0) for k in ("password", "google", "guest")}, "playing_now": playing, "played_7d": played,
            "days": [{"day": d, "new": new.get(d, 0), "logins": logins.get(d, 0)} for d in dates]}
