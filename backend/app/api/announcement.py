from typing import Annotated

from fastapi import APIRouter, Depends, Path, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.admin import require_admin
from app.db.database import get_db
from app.schemas.announcement import AdminAnnouncementOut, AnnouncementIn, AnnouncementOut
from app.services import announcement as service

router = APIRouter(tags=["announcement"])
manage = APIRouter(prefix="/admin/announcements", dependencies=[Depends(require_admin)])
AnnouncementId = Annotated[int, Path(ge=1, le=2**31 - 1)]


@router.get("/announcements", response_model=list[AnnouncementOut], summary="佈告欄：全部已發布的公告（不用登入）")
async def list_published(db: AsyncSession = Depends(get_db)):
    return await service.list_announcements(db)


@manage.get("", response_model=list[AdminAnnouncementOut], summary="全部公告，包含草稿")
async def list_all(db: AsyncSession = Depends(get_db)):
    return await service.list_announcements(db, drafts=True)


@manage.post("", response_model=AdminAnnouncementOut, status_code=status.HTTP_201_CREATED, summary="新增公告")
async def create(body: AnnouncementIn, db: AsyncSession = Depends(get_db)):
    return await service.create_announcement(db, body)


@manage.put("/{announcement_id}", response_model=AdminAnnouncementOut, summary="修改公告（送整則）")
async def update(announcement_id: AnnouncementId, body: AnnouncementIn, db: AsyncSession = Depends(get_db)):
    return await service.update_announcement(db, announcement_id, body)


@manage.delete("/{announcement_id}", status_code=status.HTTP_204_NO_CONTENT, summary="永久刪除一則公告")
async def delete(announcement_id: AnnouncementId, db: AsyncSession = Depends(get_db)):
    await service.delete_announcement(db, announcement_id)


router.include_router(manage)
