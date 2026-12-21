from typing import Literal

from pydantic import BaseModel, Field, field_validator


class ReportIn(BaseModel):
    kind: Literal["畫面", "操作", "任務", "當機／卡頓", "其他"]
    text: str = Field(max_length=500)
    details: str = Field(default="", max_length=1500)  # 遊戲狀態（位置、任務進度、瀏覽器）；玩家可以不附
    reply: bool = False  # 附上登入的 Google 信箱，方便回覆

    @field_validator("text")
    @classmethod
    def _text(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("回報內容不能空白")
        return v
