# 雲寶寶上學趣 Backend

FastAPI + PostgreSQL + Redis 帳號服務（Google 註冊、帳密登入、訪客登入、refresh token）。

## 本機開發

```bash
cd backend
docker compose up -d            # PostgreSQL :5432、Redis :6379
uv run python -m app.main       # API → http://127.0.0.1:8000（文件 /docs、測試頁 /auth-test）
```

設定放在 `backend/.env`（不進版控），例如 `GOOGLE_CLIENT_ID=...`、`JWT_SECRET_KEY=...`、`POSTGRES_PORT=5433`。
沒設 `GOOGLE_CLIENT_ID` 時，前端只會顯示帳密登入和訪客登入。

## 問題回報與 dashboard

遊戲暫停選單的「問題回報 → 直接送出」會呼叫 `POST /report`：先存進 PostgreSQL 的 `reports` 表（啟動時自動建立），再寄信通知團隊。
存進資料庫就算送出成功，寄信失敗不影響玩家。每個 IP 每小時 20 則、全部一天 500 則；資料庫連不上或達到一天上限時回 503，遊戲會請玩家改用 Gmail（那些不會進 dashboard）。

### Dashboard

網址是前端的 `/admin.html`（本機 <http://localhost:5173/admin.html>）。分成三個分頁：

- **問題回報**：篩選、搜尋、改狀態、寫內部備註、刪除、用 Gmail 回覆。
- **玩家總覽**（`#players`）：已註冊玩家名單（暱稱、帳號、登入方式、註冊／最後登入／最後遊玩時間，可搜尋和排序，不含訪客、不顯示 email）、玩家總數、現在在玩的人數（最近 1 分鐘內有存檔）、帳號類型比例、近 7 天有玩的人數、每日新增與登入人數（近 7／30／90 天，台灣時間）。保持登入直接回來玩的人不會留下登入紀錄，所以每日登入人數會偏低；離線遊玩的人不會算進來。
- **公告**（`#announcements`）：新增、編輯、刪除佈告欄的公告，可存成草稿、置頂，也能匯入和下載 `.md`。

設定方式：

1. 設定環境變數 `ADMIN_USERNAME`、`ADMIN_PASSWORD`（本機寫在 `backend/.env`，正式環境在 Render → 服務 → Environment）。全組共用，不要放進版控；網頁是公開的，密碼請用夠長的隨機字串。
2. 重啟後端。任一個沒設定時 dashboard 關閉。

登入維持 12 小時，改帳密後舊的登入立刻失效；同一 IP 連續輸錯 5 次鎖 15 分鐘。

### 公告

存在 `announcements` 表（啟動時自動建立），內文是 Markdown 原文。遊戲的佈告欄讀 `GET /announcements`，不用登入，只回傳已發布的；管理用 `/admin/announcements`。
不寫成檔案，因為 Render 免費方案的硬碟在重新部署或休眠後會清空。上線時先部署後端、再部署前端。

### 寄信通知

用 [Resend](https://resend.com) 寄到 `REPORT_TO`（預設 yuntechfreshman@gmail.com）。Render 免費方案擋 SMTP 連接埠，所以走 HTTPS API。設定一次即可：

1. 用 **yuntechfreshman@gmail.com** 註冊 Resend（沒有自己的網域時，只能寄到註冊的信箱）。
2. 建立一把 API key（權限選 Sending access）。
3. Render → 服務 → Environment 加上 `RESEND_API_KEY`；本機測試則寫在 `backend/.env`。不要放進版控。

沒設定 key、Resend 額度用完或一天超過 90 封時，回報只存不寄。

## Docker

```bash
cd backend
docker compose --profile app up -d --build   # PostgreSQL + Redis + API（http://localhost:8000）
docker compose --profile app down            # 停掉（資料 volume 保留）
```

- 不加 `--profile app` 時只起 PostgreSQL、Redis，跟本機開發一樣。
- 映像（`Dockerfile`）：uv 照 `uv.lock` 裝套件、非 root 執行、`/health` 健康檢查、固定聽 `0.0.0.0:8000`。
- 設定全走環境變數，`.env` 不會打包進映像；compose 會讀 `.env`，並把 `POSTGRES_HOST` / `REDIS_HOST` 指到容器。
- 正式環境記得設 `JWT_SECRET_KEY`、資料庫／Redis 密碼；`WEB_CONCURRENCY` 可開多個 worker（預設 1）。
- 單獨跑映像：`docker build -t yuntech-backend .`，`docker run -p 8000:8000 --env-file .env -e POSTGRES_HOST=… -e REDIS_HOST=… yuntech-backend`。

## 和前端串接

前端（`frontend/`，`npm run dev`）把 `/api/*` 代理到 `http://127.0.0.1:8000`（`frontend/vite.config.ts`），
所以後端不需要 CORS。後端在別的位址時，用 `API_TARGET=http://host:port npm run dev`；正式建置可設 `VITE_API_BASE`。

登入流程（`frontend/src/net/authApi.ts`、`frontend/src/state/auth.ts`、`frontend/src/ui/login.tsx`）：

- 載入時讀 `GET /auth/config`，有存 refresh token 就呼叫 `GET /auth/me`（access token 過期會自動 `POST /auth/refresh`）。
- 登入分頁：帳密 `POST /auth/login`；同一列是 Google 按鈕（`POST /auth/login/google`，第一次使用自動註冊並登入）和訪客（`POST /auth/guest`）。
- 註冊分頁：使用者名稱 + 密碼 `POST /auth/register`，不需要 Google。電子郵件選填（未驗證）；一個電子郵件只能有一個帳號，和 Google 登入或其他帳號重複時回 409，反過來用 Google 登入已被帳密帳號填過的信箱也會被拒絕。
- 訪客在主選單按「註冊帳號」，會帶訪客 token 註冊，把同一個帳號升級並保留進度。
- 設定 → 顯示名稱 / 使用者名稱：`PATCH /auth/me`。
- 進度同步（`frontend/src/net/cloudSave.ts`）：登入時 `GET /save` 下載；之後每次本機存檔幾秒內 `PUT /save` 上傳，關頁時再送一次。
- 登出：`POST /auth/logout`。連不上伺服器時可選「離線遊玩」，下次登入時再同步。
