from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.report import clean_text

Kind = Literal["更新", "修正", "維修", "活動"]
Status = Literal["draft", "published"]  # 草稿 / 已發布


class AnnouncementIn(BaseModel):
    """新增和修改都送整則。內文存 Markdown 原文，怎麼顯示（不執行 HTML）由前端負責。"""

    model_config = ConfigDict(extra="forbid")

    subject: str = Field(max_length=60)
    kind: Kind
    body: str = Field(max_length=20_000)
    published_on: date
    status: Status = "draft"
    pinned: bool = False

    @field_validator("subject")
    @classmethod
    def _subject(cls, v: str) -> str:
        v = " ".join(clean_text(v).split())  # 主旨只有一行
        if not v:
            raise ValueError("主旨不能空白")
        return v

    @field_validator("body")
    @classmethod
    def _body(cls, v: str) -> str:
        v = clean_text(v)
        if not v:
            raise ValueError("內文不能空白")
        return v


class AnnouncementOut(BaseModel):
    """玩家看到的公告。"""

    model_config = ConfigDict(from_attributes=True)

    id: int
    subject: str
    kind: Kind
    body: str
    published_on: date
    pinned: bool


class AdminAnnouncementOut(AnnouncementOut):
    status: Status
    created_at: datetime
    updated_at: datetime
