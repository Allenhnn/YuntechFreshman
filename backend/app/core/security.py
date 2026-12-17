import asyncio
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings

# argon2id。參數用 OWASP 建議值（m=19 MiB, t=2, p=1），而不是 pwdlib 的 recommended()
# （m=64 MiB, t=3, p=4）：正式環境的機器只有 0.1 CPU / 512 MB RAM，每次雜湊要 64 MiB
# 的話，幾個人同時登入就可能把記憶體吃光，單次也要 1~2 秒。
# 舊密碼的參數存在 hash 字串裡，驗證時照舊參數跑，登入成功後會自動升級成新參數
# （見 verify_password 的回傳值）。
_MEMORY_COST_KIB = 19 * 1024
_password_hasher = PasswordHash((Argon2Hasher(time_cost=2, memory_cost=_MEMORY_COST_KIB, parallelism=1),))

# 同時最多幾個密碼在算。每一個都要吃 _MEMORY_COST_KIB 的記憶體，而 threadpool 預設放行 40 條，
# 40 × 19 MiB = 760 MB 會超過正式環境 512 MB 的上限直接被 OOM 砍掉。超過的請求在這裡排隊，
# 不會失敗；排隊期間 event loop 照常處理其他人的存檔。
_MAX_CONCURRENT_HASHES = 4
_hash_slots = asyncio.Semaphore(_MAX_CONCURRENT_HASHES)


def _hash_sync(password: str) -> str:
    return _password_hasher.hash(password)


async def hash_password(password: str) -> str:
    """計算密碼雜湊。

    argon2 是刻意設計成吃 CPU 和記憶體的，直接在 async 函式裡呼叫會卡住整個 event loop
    ——同一時間所有人的存檔、/me、/health 都會排在它後面。丟到 threadpool 執行，
    argon2 跑的時候會放掉 GIL，其他請求才能繼續。
    """
    async with _hash_slots:
        return await run_in_threadpool(_hash_sync, password)


async def verify_password(password: str, password_hash: str) -> tuple[bool, str | None]:
    """驗證密碼，回傳 (密碼是否正確, 要寫回資料庫的新雜湊或 None)。

    第二個值只有在這筆 hash 是用舊參數存的、而且密碼正確時才不是 None；
    呼叫端把它寫回 user.password_hash 就完成升級。和 hash_password 一樣跑在 threadpool。
    """
    async with _hash_slots:
        return await run_in_threadpool(_password_hasher.verify_and_update, password, password_hash)


# 帳號不存在時也跑一次驗證，避免用回應時間判斷帳號是否存在
DUMMY_PASSWORD_HASH = _hash_sync("dummy-password-for-timing")


def create_access_token(user_id: uuid.UUID, is_guest: bool) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "type": "access",
        "guest": is_guest,
        "iat": now,
        "exp": now + timedelta(minutes=s.access_token_expire_minutes),
    }
    return jwt.encode(payload, s.jwt_secret_key, algorithm=s.jwt_algorithm)


def decode_access_token(token: str) -> dict | None:
    s = get_settings()
    try:
        payload = jwt.decode(token, s.jwt_secret_key, algorithms=[s.jwt_algorithm])
    except jwt.PyJWTError:
        return None
    return payload if payload.get("type") == "access" else None


def new_refresh_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Redis 只存 refresh token 的 SHA-256，不存明文。"""
    return hashlib.sha256(token.encode()).hexdigest()
