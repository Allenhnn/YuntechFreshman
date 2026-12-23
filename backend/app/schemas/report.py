import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

# 換行和 tab 以外的控制字元（含 NUL），以及能讓文字顯示順序顛倒的 Unicode 方向字元：正常打字不會出現
_CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]")


def clean_text(v: str) -> str:
    return _CONTROL.sub("", v.replace("\r\n", "\n").replace("\r", "\n")).strip()


Kind = Literal["畫面", "操作", "任務", "當機／卡頓", "其他"]


class ReportIn(BaseModel):
    """玩家寫的內容一律當純文字：存進資料庫、放進信件內文，dashboard 也只當文字顯示。

    所以不用（也不應該）過濾引號或 SELECT 這類字——玩家可能正好要回報這些。真正防 SQL injection 的是
    「查詢都用 SQLAlchemy 的參數，不拼字串」。
    """

    model_config = ConfigDict(extra="forbid")

    kind: Kind  # 會進信件主旨，只收這幾種
    text: str = Field(max_length=500)
    details: str = Field(default="", max_length=1500)  # 遊戲狀態（位置、任務進度、瀏覽器）；玩家可以不附
    reply: bool = False  # 附上登入的 Google 信箱，方便回覆（信箱由伺服器從帳號讀，不收前端給的）

    @field_validator("text")
    @classmethod
    def _text(cls, v: str) -> str:
        v = clean_text(v)
        if not v:
            raise ValueError("回報內容不能空白")
        return v

    @field_validator("details")
    @classmethod
    def _details(cls, v: str) -> str:
        return clean_text(v)


class ReportStatus(BaseModel):
    available: bool
    message: str  # 不能送時給玩家看的原因
