from fastapi import APIRouter, Depends, Response, status
from redis.asyncio import Redis

from app.api.deps import get_client_info, get_optional_user
from app.db.redis import get_redis
from app.models import User
from app.schemas.report import ReportIn, ReportStatus
from app.services.auth import ClientInfo
from app.services.report import report_status, send_report

router = APIRouter(prefix="/report", tags=["report"])


@router.get("", response_model=ReportStatus, summary="現在能不能直接送出（額度用完或沒設定時不行）")
async def get_report_status(redis: Redis = Depends(get_redis)):
    return await report_status(redis)


@router.post("", status_code=status.HTTP_204_NO_CONTENT, summary="問題回報：寄到團隊信箱（不登入也可以）")
async def post_report(
    body: ReportIn,
    redis: Redis = Depends(get_redis),
    client: ClientInfo = Depends(get_client_info),
    user: User | None = Depends(get_optional_user),
):
    reply_to = user.email if body.reply and user and user.has_google else None
    await send_report(redis, body, client.ip, reply_to)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
