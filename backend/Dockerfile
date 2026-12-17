# syntax=docker/dockerfile:1
# 雲寶寶上學趣 Backend（FastAPI）
#
#   docker build -t yuntech-backend .
#   docker run --rm -p 8000:8000 --env-file .env \
#     -e POSTGRES_HOST=host.docker.internal -e REDIS_HOST=host.docker.internal yuntech-backend
#
# 或跟 PostgreSQL / Redis 一起起：docker compose --profile app up -d --build
# 設定一律走環境變數（.env 不會打包進映像）。

# ---- build：用 uv 照 uv.lock 裝好 .venv ----
FROM python:3.11-slim-bookworm AS build
COPY --from=ghcr.io/astral-sh/uv:0.11.19 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never
WORKDIR /app
# 先只裝相依套件（pyproject / uv.lock 沒變就吃快取）
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=pyproject.toml,target=pyproject.toml \
    --mount=type=bind,source=uv.lock,target=uv.lock \
    uv sync --frozen --no-dev --no-install-project
COPY app ./app

# ---- runtime：只帶 .venv 和程式碼，非 root 執行 ----
FROM python:3.11-slim-bookworm
ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    TZ=Asia/Taipei
RUN useradd --system --uid 10001 --home /app app
WORKDIR /app
COPY --from=build --chown=app:app /app /app
USER app
EXPOSE 8000
# 打 /ping 不打 /health：/health 會連 Postgres，每 30 秒戳一次等於讓資料庫永遠無法休眠
# （Neon 免費方案閒置 5 分鐘就睡，月額度 100 CU-hours，被戳著不睡大約 17 天就用光）。
# 容器健康檢查只需要確認「程式還活著」，資料庫斷線不該讓容器被重啟。
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/ping', timeout=4).status == 200 else 1)"
# 正式環境：信任反向代理的 X-Forwarded-*（訪客限流用 IP）；WEB_CONCURRENCY 可開多個 worker（啟動時會建表，第一次部署建議先用 1）
# 固定聽 0.0.0.0:8000（.env 裡的 APP_HOST=127.0.0.1 是給本機 uv run 用的，容器裡不吃）。
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers \"${WEB_CONCURRENCY:-1}\" --proxy-headers --forwarded-allow-ips='*'"]
