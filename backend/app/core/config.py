from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


# 固定讀 backend/.env，不管從哪個資料夾啟動伺服器
ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    # 伺服器（python -m app.main 時使用）
    app_host: str = "127.0.0.1"
    app_port: int = 8000
    app_reload: bool = True  # 開發時程式改動自動重啟；正式環境設 false

    # PostgreSQL
    postgres_user: str = "yuntech"
    postgres_password: str = "yuntech_dev_pw"
    postgres_db: str = "yuntech_freshman"
    postgres_host: str = "localhost"
    postgres_port: int = 5432

    # Redis
    redis_host: str = "localhost"
    redis_port: int = 6379
    redis_password: str | None = "yuntech_redis_pw"
    redis_db: int = 0
    cache_default_ttl: int = 300  # 秒

    # Auth
    jwt_secret_key: str = "change-me-in-env"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 30
    google_client_id: str = ""
    login_max_failures: int = 5  # 連續失敗幾次後鎖定
    login_lock_minutes: int = 15
    guest_create_limit_per_hour: int = 10  # 同一 IP 每小時可建立的訪客數

    # 問題回報（見 services/report.py）：一律存進資料庫；有 key 才會另外寄信通知團隊
    resend_api_key: str = ""
    resend_api_url: str = "https://api.resend.com/emails"
    report_to: str = "yuntechfreshman@gmail.com"
    report_from: str = "雲寶寶上學趣 <onboarding@resend.dev>"
    report_limit_per_hour: int = 20  # 同一 IP（校園網路很多人共用一個，不能太低）
    report_limit_per_day: int = 500  # 全部加起來，一天最多存幾則
    report_mail_limit_per_day: int = 90  # 一天最多寄幾封，超過只存不寄；Resend 免費方案一天 100 封

    # 問題回報 dashboard（frontend/admin.html）的共用帳密；任一個沒設定就關閉。故意不給預設值
    admin_username: str = ""
    admin_password: str = ""
    admin_session_hours: int = 12

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+asyncpg://{self.postgres_user}:{self.postgres_password}"
            f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
        )

    @property
    def redis_url(self) -> str:
        auth = f":{self.redis_password}@" if self.redis_password else ""
        return f"redis://{auth}{self.redis_host}:{self.redis_port}/{self.redis_db}"


@lru_cache
def get_settings() -> Settings:
    return Settings()
