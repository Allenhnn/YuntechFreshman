import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.report import clean_text

Status = Literal["open", "doing", "done"]  # 未處理 / 處理中 / 已解決


class AdminLoginRequest(BaseModel):
    username: str = Field(max_length=200)
    password: str = Field(max_length=200)


class AdminToken(BaseModel):
    token: str


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: str
    text: str
    details: str
    reply_email: str | None
    status: Status
    note: str
    created_at: datetime
    updated_at: datetime


class ReportCounts(BaseModel):
    open: int = 0
    doing: int = 0
    done: int = 0


class ReportPage(BaseModel):
    items: list[ReportOut]
    total: int  # 符合篩選的總數
    page: int
    page_size: int
    counts: ReportCounts  # 全部回報的各狀態數量，不受篩選影響


class ReportUpdate(BaseModel):
    """只改有給的欄位。"""

    model_config = ConfigDict(extra="forbid")

    status: Status | None = None
    note: str | None = Field(default=None, max_length=2000)

    @field_validator("note")
    @classmethod
    def _note(cls, v: str | None) -> str | None:
        return None if v is None else clean_text(v)


class PlayerDay(BaseModel):
    day: date  # 台灣日期
    new: int  # 這天建立的帳號
    logins: int  # 這天登入過的人數（同一人只算一次）


class PlayerOut(BaseModel):
    id: uuid.UUID
    username: str
    display_name: str
    kind: Literal["password", "google"]
    is_active: bool
    created_at: datetime
    last_login_at: datetime | None
    last_played_at: datetime | None  # 最後一次上傳存檔；沒有存檔就是 None
    playing_now: bool


class PlayerPage(BaseModel):
    items: list[PlayerOut]
    total: int  # 符合搜尋的總數
    page: int
    page_size: int


class PlayerStats(BaseModel):
    """每個玩家只算在 password / google / guest 其中一種；綁了 Google 的一律算 google。"""

    password: int
    google: int
    guest: int
    playing_now: int  # 最近 1 分鐘內上傳過存檔的人數
    played_7d: int  # 近 7 天上傳過存檔的人數
    days: list[PlayerDay]  # 舊到新，最後一天是今天，沒有資料的日子補 0
