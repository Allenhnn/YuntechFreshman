"""系統路由：健康檢查、開發用頁面。"""
from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import FileResponse
from sqlalchemy import text

from app.db.database import engine
from app.db.redis import redis_client

STATIC_DIR = Path(__file__).resolve().parents[1] / "static"

router = APIRouter(tags=["system"])


@router.get("/ping", summary="保溫用：只確認程式還活著，不碰 Postgres / Redis")
async def ping():
    """給 cron / uptime 監控定時打，避免免費方案的服務閒置休眠。

    故意不查資料庫：Neon 免費方案閒置 5 分鐘就會自動休眠省額度（100 CU-hours/月），
    若保溫打的是會跑 SELECT 的 /health，資料庫就永遠睡不著，月額度大約 17 天就會用光。
    要檢查資料庫和 Redis 連線請打 /health。
    """
    return {"ok": True}


@router.get("/health", summary="檢查 Postgres / Redis 連線（會實際連線，不要拿來定時保溫）")
async def health():
    async with engine.connect() as conn:
        db_ok = (await conn.execute(text("SELECT 1"))).scalar() == 1
    redis_ok = await redis_client.ping()
    return {"postgres": db_ok, "redis": redis_ok}


@router.get("/auth-test", include_in_schema=False)
async def auth_test_page():
    """開發用：帳號系統測試頁 → http://localhost:8000/auth-test"""
    return FileResponse(STATIC_DIR / "auth_test.html")
