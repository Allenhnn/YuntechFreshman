"""後台 dashboard 的 API（前端：frontend/admin.html）。"""
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BeforeValidator
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_client_info
from app.db.database import get_db
from app.db.redis import get_redis
from app.schemas.admin import (
    AdminLoginRequest, AdminToken, PlayerPage, PlayerStats, ReportOut, ReportPage, ReportUpdate,
)
from app.schemas.report import Kind
from app.services import admin as admin_service
from app.services.auth import ClientInfo

_bearer = HTTPBearer(auto_error=False)


async def require_admin(cred: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> None:
    admin_service.check_token(cred.credentials if cred else None)


router = APIRouter(prefix="/admin", tags=["admin"])
reports = APIRouter(prefix="/reports", dependencies=[Depends(require_admin)])
ReportId = Annotated[int, Path(ge=1, le=2**31 - 1)]
Days = Annotated[Literal[7, 30, 90], BeforeValidator(int)]  # 網址參數是字串，要先轉數字才比對得到


@router.post("/login", response_model=AdminToken, summary="dashboard 登入（全組共用帳密）")
async def login(body: AdminLoginRequest, redis: Redis = Depends(get_redis),
                client: ClientInfo = Depends(get_client_info)):
    return {"token": await admin_service.login(redis, body.username, body.password, client.ip)}


@reports.get("", response_model=ReportPage, summary="回報列表（新的在前）；active = 未處理＋處理中")
async def list_reports(
    show: Literal["active", "open", "doing", "done", "all"] = "active",
    kind: Kind | None = None,
    q: Annotated[str, Query(max_length=100)] = "",
    page: Annotated[int, Query(ge=1, le=100_000)] = 1,
    db: AsyncSession = Depends(get_db),
):
    return await admin_service.list_reports(db, show, kind, q.replace("\0", "").strip(), page)


@reports.patch("/{report_id}", response_model=ReportOut, summary="改狀態或內部備註")
async def update_report(report_id: ReportId, body: ReportUpdate, db: AsyncSession = Depends(get_db)):
    return await admin_service.update_report(db, report_id, body)


@reports.delete("/{report_id}", status_code=status.HTTP_204_NO_CONTENT, summary="永久刪除一則回報")
async def delete_report(report_id: ReportId, db: AsyncSession = Depends(get_db)):
    await admin_service.delete_report(db, report_id)


router.include_router(reports)


@router.get("/players", response_model=PlayerStats, dependencies=[Depends(require_admin)],
            summary="玩家總覽：帳號類型、現在在玩、近 7 天有玩、每日新增與登入（台灣時間）")
async def player_stats(days: Days = 30, db: AsyncSession = Depends(get_db)):
    return await admin_service.player_stats(db, days)


@router.get("/players/list", response_model=PlayerPage, dependencies=[Depends(require_admin)],
            summary="已註冊玩家名單（不含訪客）；可用帳號或暱稱搜尋")
async def list_players(
    q: Annotated[str, Query(max_length=100)] = "",
    sort: Literal["new", "played"] = "new",
    page: Annotated[int, Query(ge=1, le=100_000)] = 1,
    db: AsyncSession = Depends(get_db),
):
    return await admin_service.list_players(db, q.replace("\0", "").strip(), sort, page)
