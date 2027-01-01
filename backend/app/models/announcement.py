from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, String, Text, false, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class Announcement(Base):
    """佈告欄的公告。在 dashboard（frontend/admin.html#announcements）編輯，已發布的顯示在主選單的佈告欄。

    dashboard 是全組共用一組帳密，所以不記錄是誰發的。
    """

    __tablename__ = "announcements"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    subject: Mapped[str] = mapped_column(String(60))
    kind: Mapped[str] = mapped_column(String(20))  # 更新 / 修正 / 維修 / 活動
    body: Mapped[str] = mapped_column(Text)  # Markdown 原文
    published_on: Mapped[date] = mapped_column(Date)  # 公告上顯示的日期，由編輯的人決定
    status: Mapped[str] = mapped_column(String(16), default="draft", server_default="draft")  # draft / published
    pinned: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
