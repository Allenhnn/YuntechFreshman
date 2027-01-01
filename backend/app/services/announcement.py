"""佈告欄的公告：玩家讀已發布的，dashboard 管理全部。"""
from collections.abc import Sequence

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Announcement
from app.schemas.announcement import AnnouncementIn


async def list_announcements(db: AsyncSession, drafts: bool = False) -> Sequence[Announcement]:
    """置頂的在最前面，其餘依公告日期新到舊，同一天則較晚建立的在前。"""
    query = select(Announcement).order_by(
        Announcement.pinned.desc(), Announcement.published_on.desc(),
        Announcement.created_at.desc(), Announcement.id.desc())
    if not drafts:
        query = query.where(Announcement.status == "published")
    return (await db.scalars(query)).all()


async def _get(db: AsyncSession, announcement_id: int) -> Announcement:
    found = await db.get(Announcement, announcement_id)
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "找不到這則公告，可能已經被刪除")
    return found


async def _save(db: AsyncSession, announcement: Announcement) -> Announcement:
    await db.commit()
    await db.refresh(announcement)  # 時間由資料庫填
    return announcement


async def create_announcement(db: AsyncSession, body: AnnouncementIn) -> Announcement:
    announcement = Announcement(**body.model_dump())
    db.add(announcement)
    return await _save(db, announcement)


async def update_announcement(db: AsyncSession, announcement_id: int, body: AnnouncementIn) -> Announcement:
    announcement = await _get(db, announcement_id)
    for name, value in body.model_dump().items():
        setattr(announcement, name, value)
    return await _save(db, announcement)


async def delete_announcement(db: AsyncSession, announcement_id: int) -> None:
    await db.delete(await _get(db, announcement_id))
    await db.commit()
