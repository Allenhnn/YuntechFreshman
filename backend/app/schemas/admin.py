from datetime import datetime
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
