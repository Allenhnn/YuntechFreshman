from datetime import datetime

from sqlalchemy import DateTime, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class Report(Base):
    """玩家的問題回報。在 dashboard（frontend/admin.html）查看與處理。

    故意不存帳號 ID 和 IP：表單告訴玩家遊戲狀態「不含名字和帳號」。信箱只有玩家自己選擇附上時才有。
    """

    __tablename__ = "reports"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    kind: Mapped[str] = mapped_column(String(20))
    text: Mapped[str] = mapped_column(Text)
    details: Mapped[str] = mapped_column(Text, default="", server_default="")  # 遊戲狀態
    reply_email: Mapped[str | None] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(16), default="open", server_default="open", index=True)  # open / doing / done
    note: Mapped[str] = mapped_column(Text, default="", server_default="")  # 組員的內部備註
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
