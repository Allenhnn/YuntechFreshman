# agents.md — 雲寶寶上學趣 Backend 開發紀錄

> 給 AI agent（Claude 等）與組員看的專案脈絡與變更紀錄。
> **規則：每完成一個新需求，都要同步更新本檔**，不用等人提醒：
> 1. 在「變更紀錄」最上方新增一筆（日期、做了什麼、為什麼）
> 2. 更新受影響的段落：目錄結構、資料表、Redis keys、API、環境變數、疑難排解
> 3. 完成的待辦打勾，新發現的待辦加進去

## 專案概要
- 專案：《雲寶寶上學趣》— 雲林科技大學 3D 第三人稱校園導覽網頁遊戲（軟體工程課，組別「良田」）
- 本資料夾：後端 API（`YuntechFreshman/backend`）
- Git：repo 根目錄是 `YuntechFreshman`，後端在 `back-end` 分支；commit message 格式 `feat:簡短說明`

## 技術棧
| 項目 | 選擇 |
|---|---|
| 語言 / 套件管理 | Python 3.11 / uv |
| Web 框架 | FastAPI |
| 資料庫 | PostgreSQL 17（Docker）＋ SQLAlchemy 2.0 async ＋ asyncpg |
| 快取 | Redis 7（Docker，AOF 持久化）＋ redis-py asyncio |
| 設定 | pydantic-settings，固定讀取 `backend/.env`（與啟動時所在資料夾無關） |
| 認證 | Google Identity Services ＋ google-auth、JWT（PyJWT）、argon2id（pwdlib） |

## 目錄結構
```
backend/
├── .claude/agents.md          # 本檔：開發紀錄
├── docker-compose.yml         # postgres + redis
├── .env / .env.example        # 環境變數（皆被 .gitignore 忽略）
├── pyproject.toml / uv.lock
└── app/
    ├── main.py                # 入口：app = create_app()，`python -m app.main` 用 uvicorn 啟動
    ├── factory.py             # create_app()：lifespan、掛載路由
    ├── core/
    │   ├── config.py          # Settings（伺服器 / DB / Redis / Auth 設定）
    │   └── security.py        # 密碼雜湊（argon2）、JWT、refresh token
    ├── db/
    │   ├── database.py        # engine、SessionLocal、Base、get_db、init_db
    │   └── redis.py           # redis_client、get_redis、cache_get/set/delete
    ├── models/user.py         # User、OAuthAccount、LoginLog
    ├── models/save.py         # GameSave（每個帳號一份遊戲進度）
    ├── schemas/auth.py        # 請求 / 回應格式與驗證規則
    ├── schemas/save.py        # 存檔的請求 / 回應格式
    ├── services/
    │   ├── google.py          # 驗證 Google ID token
    │   └── auth.py            # 註冊 / 登入 / 訪客 / refresh 的商業邏輯與 DB、Redis 寫入
    ├── routers/
    │   └── system.py          # 系統路由：/health、/auth-test
    ├── api/
    │   ├── auth.py            # /auth/* 路由
    │   ├── save.py            # /save 路由（雲端存檔）
    │   └── deps.py            # get_current_user、get_optional_user、get_client_info
    └── static/auth_test.html  # 開發用測試頁 → http://localhost:8000/auth-test
```

## 常用指令
```bash
docker compose up -d            # 啟動 PostgreSQL + Redis
docker compose ps               # 查看健康狀態
uv sync                         # 安裝相依套件
uv run python -m app.main       # 開發伺服器（uvicorn，在 backend/ 執行）
uv run app/main.py              # 同上，直接執行檔案也可以
uv run fastapi dev app/main.py  # FastAPI CLI 也仍可使用
                                # → /health、/docs、/auth-test
docker compose exec postgres psql -U yuntech -d yuntech_freshman
docker compose exec redis redis-cli -a yuntech_redis_pw
docker compose down             # 停止（加 -v 會連資料一起刪除）
```

## 伺服器設定（`.env`）
| 變數 | 預設 | 說明 |
|---|---|---|
| `APP_HOST` | `127.0.0.1` | 要讓同網路的手機/組員連線時改 `0.0.0.0` |
| `APP_PORT` | `8000` | |
| `APP_RELOAD` | `true` | 改 `.py` 自動重啟；正式環境設 `false` |

## 連線資訊（開發環境預設值）
- PostgreSQL：`postgresql+asyncpg://yuntech:yuntech_dev_pw@localhost:5432/yuntech_freshman`
- Redis：`redis://:yuntech_redis_pw@localhost:6379/0`，預設 TTL 300 秒

## 帳號系統

### 資料表（PostgreSQL）
**users** — 註冊玩家與訪客共用
| 欄位 | 型別 | 說明 |
|---|---|---|
| id | UUID PK | 訪客升級後 id 不變（遊戲進度可直接掛在 user_id 上） |
| username | varchar(32) UNIQUE | 登入用，一律小寫；訪客為 `guest_xxxxxxxx` |
| email | varchar(255) UNIQUE NULL | 來自 Google；訪客為 NULL |
| password_hash | varchar(255) NULL | argon2id；訪客為 NULL（無法帳密登入） |
| display_name | varchar(64) | 遊戲內顯示名稱 |
| avatar_url | varchar(512) NULL | Google 頭像 |
| is_guest / is_active | bool | 訪客旗標 / 停權用 |
| created_at / updated_at / last_login_at | timestamptz | |

**oauth_accounts** — 第三方登入綁定，`UNIQUE(provider, provider_user_id)`
| 欄位 | 說明 |
|---|---|
| user_id | FK → users.id（ON DELETE CASCADE） |
| provider | `google` |
| provider_user_id | Google 的 `sub`（永久不變，比 email 可靠） |
| email | 綁定當下的 Google email |

**game_saves** — 每個帳號一份遊戲進度
| 欄位 | 說明 |
|---|---|
| user_id | PK、FK → users.id（ON DELETE CASCADE）；訪客升級後 id 不變，存檔自動跟著 |
| data | JSON，內容由前端定義（`frontend/src/net/cloudSave.ts`）：`{v, savedAt, progress, raceBest, customSpawn}`；上限 64 KB |
| version | 每次寫入 +1 |
| updated_at | timestamptz |

**login_logs** — 每次登入 / 註冊（含失敗）一筆：user_id、method（register / password / google / guest）、success、username_attempted、ip_address、user_agent、created_at

### Redis keys
| Key | 值 | TTL | 用途 |
|---|---|---|---|
| `auth:refresh:<sha256(token)>` | user_id | 30 天 | refresh token；只存雜湊，用過即刪（rotation） |
| `auth:login_fail:<username>` | 失敗次數 | 15 分 | 連續錯 5 次鎖定 |
| `auth:guest_rate:<ip>` | 建立次數 | 1 小時 | 同 IP 每小時最多 10 個訪客 |

### API（`/docs` 可直接測試）
| 方法 | 路徑 | 說明 |
|---|---|---|
| POST | `/auth/register` | `{username, password, display_name?}` → 201。不用 Google 直接註冊；帶訪客的 `Authorization: Bearer` 時把該訪客升級 |
| POST | `/auth/register/google` | `{id_token, username, password, display_name?}` → 201（舊流程，前端已不用，保留給測試頁） |
| POST | `/auth/login` | `{username, password}` → 200；錯誤一律回「帳號或密碼錯誤」 |
| POST | `/auth/login/google` | `{id_token}` → 200；**第一次使用的 Google 帳號會自動註冊並登入**（使用者名稱取 email @ 前段，撞名加數字；沒有密碼）。帶訪客 token 時把訪客升級 |
| PATCH | `/auth/me` | `{display_name?, username?}` → 修改帳戶名稱；訪客只能改顯示名稱，重名回 409 |
| GET | `/save` | 目前帳號的存檔 `{data, version, updated_at}`；沒有回 404 |
| PUT | `/save` | `{data}` 覆寫存檔 |
| DELETE | `/save` | 刪除存檔 → 204 |
| POST | `/auth/guest` | 建立訪客 → 201 |
| POST | `/auth/refresh` | `{refresh_token}` → 新的 access + refresh |
| POST | `/auth/logout` | `{refresh_token}` → 204 |
| GET | `/auth/me` | 目前使用者 |
| GET | `/auth/config` | 公開設定（`google_client_id`），給前端初始化 Google 按鈕 |
| GET | `/auth-test` | 開發用測試頁，三種登入與 token 操作都能點 |

所有登入類 API 都回傳 `{access_token, refresh_token, token_type, user}`。access token 是 JWT（30 分鐘），內含 `sub`（user id）與 `guest` 旗標。

### 前端串 Google 的方式
1. Google Cloud Console 建立「OAuth 2.0 用戶端 ID（網頁應用程式）」。已授權的 JavaScript 來源要加上：
   - `http://localhost` 與 `http://localhost:8000`（後端測試頁）
   - 前端開發網址（如 `http://localhost:5173`）
   - 用 `127.0.0.1` 開頁面時，`http://127.0.0.1:8000` 要另外加
   - 改完要等幾分鐘才生效；OAuth 在「測試中」時，只有測試使用者名單裡的帳號能登入
2. 把 Client ID 填到 backend 的 `.env` → `GOOGLE_CLIENT_ID`（已填），前端可呼叫 `GET /auth/config` 取得同一個 ID。Client ID 可公開，不需要 Client Secret。
3. 前端用 Google Identity Services（`https://accounts.google.com/gsi/client`）取得 `credential`，當作 `id_token` 送到後端。後端用 `google-auth` 驗證簽章、aud、exp。

## 開發約定
- 新增路由模組：建立 router 檔案（系統類放 `app/routers/`，業務 API 目前在 `app/api/`），然後到 `app/factory.py` 的 `_include_routers()` 加一行 `include_router`。
- ORM model 一律繼承 `app.db.database.Base`；路由用 `Depends(get_db)` 取得 session。
- 快取 key 命名：`<資源>:<id>`，例如 `player:42`、`leaderboard:weekly`。
- 目前用 `init_db()` 自動建表；model 穩定後改用 Alembic migration。
- 密碼只放 `.env`，不要寫進程式碼或 commit。

## 疑難排解
| 症狀 | 原因 / 解法 |
|---|---|
| `fastapi dev` 啟動就報 `ConnectionRefusedError`、`5432` 或 `6379` | PostgreSQL / Redis 沒開 → 開 Docker Desktop，`docker compose up -d` |
| 改了 `.env` 沒效果 | `fastapi dev` 只在 `.py` 變動時重新載入 → 手動重啟伺服器 |
| 測試頁顯示「讀不到 GOOGLE_CLIENT_ID」 | `.env` 沒填或沒重啟；`/auth/config` 可確認後端實際讀到的值 |
| Google 按鈕跳 `origin_mismatch` | 目前網址來源沒加進 Google Console 已授權的 JavaScript 來源 |
| `.env.example` 沒被 commit | 根目錄 `.gitignore` 有 `.env*`；需要時用 `git add -f backend/.env.example` |

## 變更紀錄
### 2026-12-07（前端：管理二館 1F 穿堂北側兩面牆改實牆）— 分支 `businese-a-to-b`
- 使用者（穿堂往北看的截圖）：右邊紅框變成單純的牆壁；左邊紅框對照那面牆教室的長度改純牆壁。
- 那兩面是 MB106（plan x 40.5–48.7）、MB105（x 52.1–63.9）南牆跟東西向走廊之間的牆；教室止於 y 42.1、走廊從 42.2 起，中間 0.1 m 被當成室外，所以兩條線都畫成外牆整排深色窗。
- `mb.json` 1F：y 42.1 與 42.2 兩條線在 MB106、MB105 範圍加進 `blankWalls`＋`highWindows`，走廊側變成漆面＋馬賽克腰牆的實牆。MB106 以西（面中庭那段，x < 40.5）的窗不動。
- 使用者（再截圖）：藍框牆壁露出來、紅框柱子少一面。
  - 改法調整：MB106、MB105 南緣從 y 42.1 延到 42.2，消掉教室跟走廊之間 0.1 m 的室外縫（原本兩條外牆、柱角露空）；`blankWalls` 只留 y 42.2 兩段、`highWindows` 移除；`buildingMesh.ts` 讓 `blankWalls` 也關掉室內 room/corridor 牆的高窗（clerestory）。
  - 藍框：1F 低天花板走廊跟挑高穿堂的交界在 x 51.8，2F 馬賽克欄杆在 x 52.1，差 0.3 m 露出一條淺色牆。`lobby-high` 補 [51.8,45.4,52.1,49.9]，交界開口從 x 51.8 移到 52.1，另補 [51.8,45.4]–[52.1,45.4] 開口。
  - 紅框：穿堂跟走廊交界（plan 52.1, 44.5）是一段 0.3 m 的牆頭，牆端沒有封邊。`buildingMesh.ts`：寬開口（open）旁接著牆的那一端，從地面到開口上緣補封邊（`endKind` 表查同一條線上相鄰的是牆），短牆段就成了實心柱。所有建築的 open 開口共用。
- 使用者（截圖）：樓上的曲面牆壁突下來了。`mbLobby.ts` 2F 挑空邊的馬賽克波浪欄杆下緣從 3.1 m（FH − 0.5）提到 3.28 m（FH − 0.32），貼齊 1F 走廊天花板 3.3 m；欄杆加底板封口，從下面看不再空心、也蓋住天花板階梯狀的邊。
- 使用者（截圖）：先移除這根柱子。`mb.json` 1F 穿堂北緣開口 [41.5,44.5]–[51.8,44.5] 延到 52.1，原本 51.8–52.1 那段 0.3 m 牆頭（剛補成實心柱的那根）不再生成。
- 使用者（截圖）：曲面欄杆上會透出白色柱子。那是 1F 穿堂高低天花板交界（breezeway 3.3 m ↔ lobby-high 6.9 m，同 group 的 open 邊）自動產生的 3.3–3.58 m 牆頭，沿 0.3 m 格子一階一階走，從平滑的馬賽克面戳出來。新增 Space 旗標 `customHeader`（`buildingTypes.ts`），`buildingMesh.ts` 對旗標空間的 open 邊不產生牆頭；`mb.json` 1F `lobby-high` 設 `customHeader: true`，由 `mbLobby.ts` 的波浪欄杆負責那一圈。

### 2026-12-07（前端：教室門跟牆對齊）— 分支 `businese-a-to-b`
- 使用者（管理二館 1F 走廊截圖）：牆壁跟門不太契合，把牆壁增厚、讓門跟牆對齊。
- 原因：牆是兩片沒有封邊的面（厚 0.2 m），教室門板只有 5 cm 厚吊在中間，門洞兩側和上方看得到牆裡的空心縫，門看起來凹進一個槽。
- `buildingMesh.ts`：每個 door/exit 門洞的兩側門樘和上方門楣都補上跨整個牆厚的面，門口的牆看起來是實心厚牆。
- `buildingWorld.ts`：教室推門門板加厚到 WALL_T − 0.04（0.16 m），關上時兩面各只內縮 2 cm，跟牆面齊；把手加長穿出兩面。
- 這是共用的門／牆產生器，所有建築的門都會一起變。
- 使用者（再截圖）：門上方還有縫、走廊高窗玻璃跟牆分離。門板高度改成 DOOR_H − 0.02（原本 2.3 m，門洞 2.4 m，上面空 10 cm）；高窗玻璃帶（clerestory，2.3–2.9 m）在牆段兩端補上跨牆厚的封邊（新增 `jamb()`，門樘也改用它）。
- 使用者（對面教室截圖）：玻璃還是分開的。原因：玻璃帶上緣封邊是朝上的面，從走廊往上看不到，像一條縫；玻璃又是兩片貼在牆的兩個表面。改成走廊高窗只畫一片在牆中線上（`midPane()`，兩面），下緣窗台朝上、上緣窗楣改成朝下的面，兩端封邊照舊，看起來是嵌在厚牆裡的窗。外牆窗（pane）不變。
- 使用者（截圖圈兩間教室交界）：教室跟教室中間直接用牆壁連起來。高窗玻璃帶在每段牆的兩端各留 `PIER` = 0.25 m 實牆（不足時取段長 1/3），隔間牆碰到走廊牆的地方變成約 0.5 m 的實牆把玻璃斷開；窗台、窗楣、兩端封邊跟著縮到玻璃範圍。

### 2026-12-07（前端：管理二館 2F/3F 空橋口跟著 1F 往後退）— 分支 `businese-a-to-b`
- 使用者（遊戲截圖）：二樓跟著一樓往後移動；接著說 3F 也退。
- `mb.json` 2F：北側入口那段走廊（plan x 48.7–52.3）北牆從 y 5.5 退到 7.3，跟 1F 大門對齊；空橋感應門也移到 y 7.3。3F 同一段走廊北牆也退到 y 7.3，4F 外殼 shell 同步，入口段四層同一平面。
- `main.ts`：空橋管理二館端 `at` 改 [50.45, 7.3]（橋延長 1.8 m），磚紅馬賽克 `mosaicSetback` 5.37→7.17 維持貼在樓梯塔面上。
- `mgmtPathSteps.ts`：北側入口門廊的常駐底板（y 5.5–7.3）拿掉，上面已不是 2F。
- 使用者（截圖圈 2F 跟 1F 之間破一條縫）：把它往裡面縮。`mb.json` 2F MB204 北牆從 y 10.1 退到 10.6，跟 1F MB102 外牆齊平（原本 2F 外挑 0.5 m，底下沒有外部底板，從外面看得穿）；角落 [48.7,10.1]–[49.35,10.6] 補進走廊。
- 使用者（截圖圈大門左邊、空橋柱子後那面）：這面是純牆壁。`mb.json` 1F 樓梯塔西面（plan x 52.3、y 0–7.3）加進 `blankWalls`＋`highWindows`（實牆只在 highWindows 段裡生效），變成灰色實牆、沒有窗。

### 2026-12-06（前端：管理二館 1F 東側出口前的花圃開口）— 分支 `businese-a-to-b`
- 使用者（遊戲截圖）：雙開門出口出去被花圃擋住。
- `streetscape.ts`：管理二館前那條高花台（世界 x −173.5 … −210）拆成兩段，出口退縮正前方（x −182.0 … −187.8；使用者說花台端頭凸進出口，又各放寬約 1 m）留空，中間鋪一條淺灰鋪面從退縮接到人行道。

### 2026-12-06（前端：管理二館 1F 步道側外牆改成跟管理一館一樣的實牆）— 分支 `businese-a-to-b`
- 使用者（遊戲截圖，站在空橋北邊往南看）：走道一樓左邊（管理二館）的牆要跟右邊（管理一館東端側牆）一樣。
- `mb.json` 1F：步道側 plan y 0、x 52.3–63.9（樓梯＋男女廁）加 `blankWalls` 與 `highWindows`，跟 `ma.json` 1F x 80 側牆同設定：灰色實牆，不再是一整排玻璃窗＋紅磚。

### 2026-12-06（前端：管理二館 1F 入口旁照平面圖比例加深）— 分支 `businese-a-to-b`
- 使用者（平面圖含教室尺寸，看過預覽圖）：大門進來到教室的走道大概一扇門大；男廁、女廁加長，門往後移；樓梯「也是加深」（只加深 1F 樓梯間，2F／3F 樓梯不動）。
- `mb.json` 1F：大門 北側入口 y 5.5→7.3；樓梯間 stair-N 加深到 y 7.3（往走廊的開口跟著到 y 7.3，梯段不動）；走廊主段 y 7.3–10.6；男廁 MB100-1 深到 y 5.8、門 y 5.8（x 57.6–58.6）；男廁門口前那塊 y 5.8–7.3；女廁 MB100-2 深到 y 7.3、門 x 59.5 y 6.1–7.1；東側出口 y 7.8–9.95；飲水機保留位跟著移。
- `mgmtPathSteps.ts`：飲水機移到 y 5.8 牆角；門廊石牆到 y 7.25、磁磚到 y 7.3；門廊加深那段（y 5.5–7.3，頂上是 2F 走廊）補常駐底板；東側出口外退縮改 y 7.35–10.55。

### 2026-12-06（前端：管理二館 1F 北側入口旁廁所、飲水機、東側出口照平面圖重做）— 分支 `businese-a-to-b`
- 使用者（平面圖＋兩次在預覽圖上畫線）：100-1 男廁、100-2 女廁、男廁旁打叉的方塊是飲水機；紅框那個雙開門直接通到管院外面。
- `mb.json` 1F：男廁 MB100-1 縮成 y 0–4.3，門改到 y 4.3（x 57.3–58.3）；男廁門前 x 55.7–59.5、y 4.3–5.5 留作走廊；女廁 MB100-2 只到 y 5.5，門在 x 59.5 牆上 y 4.4–5.4（男廁門口旁）；原本女廁下半＋「走廊盡頭」（x 59.5–63.9、y 5.5–10.6）拿掉變室外退縮，x 59.5 牆上 y 7.1–9.25 加 exit「東側出口」；主走廊 x 端 59.4→59.5。
- `buildingTypes.ts`／`furniture.ts`：Fixture 新增 `reserve`（不畫東西，只讓自動擺的回收桶等讓開）；`mb.json` 1F 在飲水機位置放一個。
- `mgmtPathSteps.ts`：飲水機（不鏽鋼機身、接水台、深色面板、按鍵，有碰撞）放男廁門前那塊的西北角；東側出口外退縮地鋪跟北側入口同款磁磚，頂上加一片常駐的混凝土底板（人在室外時室內天花板會隱藏，不然會看穿到 2F）。

### 2026-12-06（前端：空橋底下加支撐柱）— 分支 `businese-a-to-b`
- 使用者（街景照片圈柱子，看過預覽圖後同意）：空橋底下新增支撐柱。
- `skyBridge.ts`：屋頂柱 7 排中間 5 排的位置，兩側各一根落地柱（共 10 根），0.45 m 見方、灰色小馬賽克貼面（`greyMosaic` 貼圖），地面到橋面底，有碰撞；兩端貼著建築那兩排不加。

### 2026-12-06（前端：管理一館往空橋步道旁三棵樹與路燈拿掉）— 分支 `businese-a-to-b`
- 使用者（遊戲截圖圈起來）：空橋北側、管理一館入口前那三棵樹和一支三球路燈拿掉。
- `mgmtPathSteps.ts`：刪掉 `TREES`、`LAMP` 與路燈的建造程式（連同只給路燈用的 globe 材質、`box`／合併 mesh 輔助）；管理一館側牆花台、管理二館花台的樹保留。

### 2026-12-05（前端：管理一館東端 1F 騎樓外牆與 2F 切齊）— 分支 `businese-a-to-b`
- 使用者（街景照片紅框＋遊戲截圖，看過預覽圖後同意）：1F 要跟 2F 同一平面。
- `ma.json`／`ma.py` 1F：騎樓 x 72–76.5 原本對中庭開放、牆凹在 y 11.4；改成在 y 14（2F 走廊玻璃正下方）的玻璃牆，中間一個「騎樓入口」（x 73.5–75）。空橋底下 x 76.5–80 仍是開放騎樓。
- 使用者再看遊戲截圖（站在騎樓裡往西看）：這面多出來的牆拿掉 → `ma.json`／`ma.py` 還原，x 72.12–80 對中庭整段開放騎樓不變。
- 使用者再圈（以騎樓雙開門 x 72 為基準往東）：2F 那段 y 14 外牆也拿掉 → 2F 開口 `rail` [72,14]–[76.5,14]，往空橋那段走廊變成對中庭開放、只留欄杆（管理系建築的 rail 只畫扶手、碰撞到頂防摔）。
- 使用者：2F 也要有跟 1F 一樣的門 → `mgmtFeatures.ts` 的 `ma-arcade-double-door`（x 72、橫跨 y 11–14 的雙開門＋短牆＋門楣）改成 1F、2F 各蓋一座。
- 使用者（圈 2F 那段開放走廊）：要變成空橋延伸過去 → 2F 走廊拿掉 [72,11,76.5,14]（連同欄杆 `rail` 與 x 76.5 的空橋開口），x 72 改 `open`；`main.ts` 空橋東端由 [76.5,12.75] 改到 x 72 雙開門 [72,12.5]；`skyBridge.ts` 的 `BridgeEnd` 加 `sideDoors`（側邊開門的 plan 點，欄杆在那裡留 1.2 m 缺口），給 MA200 在 y 11 的門用。
- 使用者：這扇門（x 72 迴廊雙開門）沒有開關、直接穿過去，1、2 樓都要 → `mgmtFeatures.ts` 拿掉靜態門扇（留門框、氣窗、短牆、門楣）；`main.ts` 把 1F／2F 兩組門扇送進 `autoDoors`（黑框感應門，靠近才開、關著有碰撞）；`autoDoors.ts` 的 `DoorSpec` 加 `slideTo`：兩扇往同一邊滑（北側是騎樓外的空地，門扇不能滑出去），遠的那扇走兩倍距離、藏在近的那扇後面。
- 使用者：1、2 樓那扇門不是拉門（滑門），是直接拉開的 → `autoDoors.ts` 的 `slideTo` 換成 `swing`：兩扇門扇各以外側為鉸鏈轉 90° 拉開（往東、騎樓／空橋那側），靠近才開、關著有碰撞；`main.ts` 兩組門改用 `swing: 1`。
- 使用者：右門打開時跑進牆裡（南側門框旁加厚的牆比門框凸出）→ `autoDoors.ts` swing 的鉸鏈隨開門往內退 0.1 m，打開的門扇貼在牆面前。
- 使用者（截圖圈）：空橋底下那兩根柱子拿掉 → `skyBridge.ts` 刪掉落地的兩根石材橋墩。
- 使用者（Google 街景兩張）：管理二館和走道中間是花圃、上面種樹 → `mgmtPathSteps.ts` 拿掉牆腳那排矮灌木，改成貼著管理二館牆（plan y 0 面、x 52.6–63.6）的墊高混凝土花圃（0.45 m 高、2.25 m 寬、樹皮覆蓋）種五棵細樹，花圃靠步道那側一條鐵製排水溝蓋；用管理二館 plan 座標（`MB_FRAME`）擺。
- 使用者（遊戲截圖畫線）：管理一館東端騎樓這裡擺一道石牆 → `mgmtFeatures.ts` 新增 `ma-arcade-stone-wall`：沿騎樓朝中庭的邊（plan y 14–14.3）、從雙開門 x 72.15 到 x 77，0.9 m 高洗石子矮牆加淺色壓頂、有碰撞；x 77 以東留空讓人進騎樓。
- 使用者：管理二館北側入口門前（石牆和樓梯塔之間）地板換成磁磚 → `mgmtPathSteps.ts` 在 plan x 49.0–52.3、y 0.7–5.5 鋪一塊 6 cm 厚的灰色 60 cm 方磁磚（canvas 貼圖、polygonOffset 壓過校園鋪面）。
- 使用者：管理一館那道石牆延伸到牆壁的尾端 → `ma-arcade-stone-wall` 東端由 x 77 延伸到 x 80（東端外牆面），騎樓改從東側那面進出。
- 使用者：管理二館那邊也要加石牆（截圖畫框）→ `mgmtPathSteps.ts` 在管理二館北側入口門（plan y 5.5）西邊、沿空橋底下那條邊（plan x 48.7–49.0）從 y 5.45 往外到 y 0.7，同樣 0.9 m 洗石子矮牆＋壓頂、有碰撞。（中間誤把北側入口門改成對開門，已還原。）

### 2026-12-05（前端：移除管理一館／二館之間空橋底下的步道）— 分支 `businese-a-to-b`
- 使用者（遊戲截圖圈選）：移除這條步道。
- `mgmtPathSteps.ts`：拿掉中間那條灰方磚步道、兩側排水溝蓋與緣石（連同沒用到的方磚／溝蓋材質與 `tex`）；樹籬、轉角花圃、路燈、樹保留。
- `streetscape.ts`：步道兩側那兩道長緣石也拿掉，只留步道口的「管理學院」立牌。
- `campusFixes.ts`：`MGMT_PATH` 隱藏路線保留（只給地圖和導航），註解更新。地面露出底下原本的鋪面。
### 2026-12-05（前端：管理二館 2F 空橋門對齊 1F 北側入口）— 分支 `businese-a-to-b`
- 使用者：2 樓的門位置跟 1 樓對齊。
- `mb.json` 2F `往管理一館空橋` 從 x 49.8–52.1 移到 49.3–51.6（跟 1F `北側入口` 同一段）。
- `main.ts`：空橋管理二館端改接 `[50.45, 5.5]`（門中心）；`skyBridge.ts` 的 `mosaicSide` 改成 `mosaicOffset`（馬賽克中心離橋軸的側向距離），傳 2.95，馬賽克仍整片貼在樓梯塔北面（plan x 52.4–54.4）。
### 2026-12-05（前端：管理二館 2F 空橋口多出來的牆與不見的門）— 分支 `businese-a-to-b`
- 使用者：2 樓門口莫名其妙跑出一面牆，門也不見了。
- 原因：那面「牆」是空橋在管理二館端貼的紅磚馬賽克板（`skyBridge.ts`，放在門旁 2.7 m）；空橋接點退到內凹的 y 5.5 後，它落在入口西邊沒有牆的地方（plan x 48.2），變成懸空一片。門口本來就是 `open`（沒有門扇）。
- `skyBridge.ts`：`BridgeEnd` 加 `mosaicSetback`（門牆到旁邊外牆的距離）與 `mosaicSide`（貼門的哪一側）。`main.ts` 管理二館端傳 `mosaicSetback: 5.37, mosaicSide: 1`，馬賽克改貼在樓梯塔北面（plan x ≈ 53.6、y 0 外皮）。
- `mb.json` 2F `往管理一館空橋` 改 `exit`＋`automatic: true`，空橋口有一扇感應玻璃門（跟 1F 北側入口同一套）。
### 2026-12-05（前端：管理二館北端 2F 凸牆、3F 凹牆拉平）— 分支 `businese-a-to-b`
- 使用者：2 樓門那邊有一塊牆凸出來；3 樓後面那段牆往內凹，要跟旁邊一樣平。
- `mb.json`：2F MB205／MB205a／MB206／MB207 西牆從 x 38.8 退到 40.5（跟 MB204、1F 西側教室齊）；3F MB302～MB318 西牆從 x 50.5 外推到 48.7（跟入口那格、1F 走廊外緣齊）。
### 2026-12-05（前端：管理二館北端轉角凸出處修正）— 分支 `businese-a-to-b`
- 使用者（遊戲截圖＋街景照片）：北端轉角牆壁有些地方凸出來；看過平面預覽後選「照預覽做」。
- `mb.json`：4F 外殼原本 `[50.5,0.3,63.9,41.3]` 懸在入口內凹上方、北緣又比樓梯／廁所那塊退 0.3 m，改成 `[52.3,0,63.9,41.3]`＋`[48.7,5.5,52.3,41.3]`（樓梯／廁所那塊成為一整根塔、入口內凹上方不再有懸出）；2F MB204 西端 x 38.8 退到 40.5，跟 1F MB102 齊。
### 2026-12-05（前端：管理二館北側入口退到樓梯口旁、2F/3F 跟著退）— 分支 `businese-a-to-b`
- 使用者（遊戲截圖＋1F 平面圖框選＋街景照片）：北側入口那扇門往後移到樓梯口旁邊（照平面圖），2F、3F 牆壁跟著退，像照片那樣上下同一面。
- `mb.json`：入口那一格（plan x 48.7–52.3）三層都退到 y 5.5（樓梯 N 開口那條線）。1F 走廊改 `[48.7,5.5,59.4,10.6]`＋`[55.7,3.8,59.4,5.5]`（MB100-1 門照舊），`北側入口` 移到 y 5.5（x 49.3–51.6）；2F 走廊改 `[48.7,5.5,52.3,10.1]`＋`[52.3,0,55.8,10.1]`，空橋開口移到 y 5.5；3F 走廊改 `[48.7,5.5,52.3,10.2]`＋`[52.3,5.2,58,10.2]`。樓梯 N、廁所那塊仍在 y 0。
- `main.ts`：空橋管理二館端改接 `[50.95, 5.5]`（伸進內凹處）。
### 2026-12-05（前端：管理二館正面（馬路那側）三層拉平）— 分支 `businese-a-to-b`
- 使用者（遊戲截圖）：正面也炸開了。看了平面預覽後選「全部補齊」（1F 教室前的退縮也補）。
- 原因：正面 x 63.9 各層缺口不同：1F 走廊盡頭 y 7.3–10.6 只到 x 59.4、101/103/105 教室只到 x 60.7；2F 走廊盡頭 y 41.6–44.7 只到 58.7；3F 走廊 y 5.2–10.2 只到 58（還有 x 58–59.6、y 5.2–7 一個洞）、y 41.3–44.3 只到 56.2、MB319 只到 62.1。
- `mb.json`：1F 走廊補 `[59.4,7.3,63.9,10.6]`、MB101/103/105 延伸到 x 63.9；2F 走廊補 `[58.7,41.6,63.9,44.7]`；3F 走廊補 `[58,5.2,59.6,7]`、`[58,7,63.9,10.2]`、`[56.2,41.3,63.9,44.3]`，MB319 改 `[56.2,44.3,63.9,54.7]`。三層正面現在都是 x 63.9 一個平面。
### 2026-12-05（前端：管理二館面向步道的北端外牆拉平）— 分支 `businese-a-to-b`
- 使用者（街景照片＋遊戲截圖＋1F 平面圖框選步道方向）：步道旁的管理二館凹凸不平，要跟照片一樣一面平的牆。
- 原因：北端（樓梯 N、100/200/300 廁所那塊，plan x 48.7–63.9）每層外牆線不同：1F 北側入口內凹到 y 3.8、樓梯 y 0.5；2F 走廊凸到 y −2.3、廁所 y −0.5、東角 x 64.2；3F 廁所 y 0.3、x 48.7–50.5 缺一塊。
- `mb.json`（管理二館一直是直接改 json，`mb.py` 早已不同步）：三層北面都拉到 y 0、東角 x 63.9。1F 走廊補 `[48.7,0,52.3,3.8]`、北側入口移到 y 0；三層 stair-N 改 `[52.3,0,55.7,5.5]`（梯段不動）；2F 走廊 `[48.7,0,55.8,10.1]`、空橋開口移到 y 0、廁所 y 0／x 63.9；3F 走廊補 `[48.7,0,52.3,5.2]`、`[48.7,5.2,58,10.2]`，MB300-1 y 0。
- `main.ts`：空橋管理二館端改接 `[50.95, 0]`（橋長多 2.3 m）。
### 2026-12-05（前端：管理一館轉角 x 80／y 11 的 1F、2F 縫補起來）— 分支 `businese-a-to-b`
- 使用者（街景截圖圈選）：轉角那邊 1、2 樓都有縫。
- 原因：轉角側外牆在 y 11 就停了，加厚那塊從 y 11.11 開始，x 80 那角留一條透光的縫，一路到 2F。
- `mgmtFeatures.ts`（`ma-corner-thick-wall`）：1F 加厚塊改到 x 79.88 為止；轉角補一根灰混凝土柱（x 79.875–80.11、y 10.985–11.405，地面到 2F 頂，顏色同外牆 0xb9b8b2），有碰撞。
### 2026-12-05（前端：管理一館轉角塊面向迴廊那道牆加厚）— 分支 `businese-a-to-b`
- 使用者（街景截圖框選）：1、2 樓這面牆加厚一點。
- `mgmtFeatures.ts`（`ma-corner-thick-wall`）：plan y 11 那道牆往迴廊那側貼 0.3 m（y 11.11–11.4，整道約 0.5 m），室內牆材、有碰撞；1F x 72.13–80.1（雙開門東側到轉角外皮），2F 只到走廊盡頭 x 76.5，MA200 門口 73.75–74.75 留門洞、上方門楣。
### 2026-12-05（前端：管理一館轉角塊靠穿廊那側 1F／2F 牆線對齊）— 分支 `businese-a-to-b`
- 使用者（街景截圖）：轉角塊靠穿廊那側的牆壁沒對齊。
- 原因：1F 東側門廳北牆在 Y 11，2F MA200 卻到 Y 11.5，2F 凸出穿廊 0.5 m。
- `ma.json`／`ma.py` 2F：MA200 改 `[72,0,80,11]`，走廊那塊改 `[72,11,76.5,14]`，MA200 門從 Y 11.5 移到 Y 11（73.75–74.75），和 1F、樓梯 C 同一條牆線。
### 2026-12-05（前端：管理一館東端轉角側牆前小花圃＋小樹）— 分支 `businese-a-to-b`
- 使用者：轉角塊面向入口步道那面實牆前有一個小花圃，上面種了幾棵樹。
- `mgmtPathSteps.ts`：拿掉原本管理一館那段樹籬；在平面 X 80.1–81.4、Y 0.6–10.4 沿牆蓋高 0.55 m 的混凝土矮花台（填土面），上面種三棵小校園樹（Y 2.4／5.4／8.4），花台與樹都有碰撞。
### 2026-12-05（前端：管理一館東端轉角面向步道那面 1F 全實牆）— 分支 `businese-a-to-b`
- 使用者（街景框選）：轉角塊面向入口步道那一面，一樓整面是牆、沒有窗。
- `buildingMesh.ts`：`highWindows` 段若同時在 `blankWalls` 內，就蓋成整面淺灰混凝土、不開小高窗。
- `ma.json`／`ma.py` 1F：`blankWalls` 只留 `[80,0]–[80,11]`（側面全實牆）；`[72,0]–[80,0]` 移出 blank，正面照舊是灰牆＋小高窗。

### 2026-12-05（前端：管理一館 1F 穿堂電動門以西也改灰牆＋教室窗）— 分支 `businese-a-to-b`
- 使用者：電動門（穿堂 x 51–54）往右（往西）也都是灰牆＋教室窗。
- `ma.json`／`ma.py` 1F：`darkWindows` 改成整段 `[7,0]–[72,0]`；`highWindows`（灰牆＋小高窗）只留東端轉角塊 `[72,0]–[80,0]`、`[80,0]–[80,11]`。

### 2026-12-05（前端：管理一館 1F 教室段改灰牆＋教室窗）— 分支 `businese-a-to-b`
- 使用者：教室那邊是「灰牆＋教室窗戶」，不是紅磚腰牆。
- `buildingMesh.ts`：`darkWindows` 段的外側實牆（窗下、窗上、窗柱）改用 `concrete` 淺灰，不畫紅磚 facade；工具室（solidWalls）在這段也照樣開教室窗，整段一致。

### 2026-12-05（前端：管理一館 1F 紅框教室那段改回教室窗）— 分支 `businese-a-to-b`
- 使用者對照街景：上一版把整面 1F 都做成灰牆＋小高窗是錯的；紅框（轉角塊右邊、MA126 教室一帶）是教室，要一般教室窗、從外面看不到裡面。使用者選「只改紅框那段」。
- 新平面選項 `darkWindows?: {a,b}[]`：一般窗帶的玻璃外側改用 `darkGlass`（不透明深色），內側仍是透明玻璃。
- `ma.json`／`ma.py` 1F：`highWindows` 改 `[7,0]–[54,0]`、`[72,0]–[80,0]`、`[80,0]–[80,11]`；`darkWindows` `[54,0]–[72,0]`（MA126＋工具室那段，教室窗＋紅磚腰牆）。

### 2026-12-05（前端：管理一館 1F 小高窗看不到教室裡面）— 分支 `businese-a-to-b`
- 需求（Google 街景框選）：那排是教室的窗，從外面不要看到教室裡面。
- 原本小高窗的玻璃走外部 part，用 ma／mb 的淡色玻璃（opacity 0.86），看得進去。`buildingMesh.ts` 新增 `darkGlass` 部件：小高窗的外側面改成不透明深色反光面（`buildingWorld.ts` 新材質 0x252b31、metalness 0.6、單面），內側仍是透明玻璃，從教室裡看得到外面；`interiorWorker.ts` 一併傳遞。

### 2026-12-05（前端：管理一館 1F 外牆改成灰色混凝土＋一排小高窗）— 分支 `businese-a-to-b`
- 需求（實景照片＋遊戲截圖）：ma 一樓外牆照照片改：不是整片落地窗＋紅磚腰牆，而是灰色混凝土牆、靠上方一排小方窗。
- 新平面選項 `highWindows?: {a,b}[]`（`buildingTypes.ts`）：`buildingMesh.ts` 對這些外牆段（不論房間種類、也蓋過 blankWalls）蓋成實心混凝土，離地 2.15–2.8 m 一排小窗（約每 0.85 m 一格、0.16 m 窗柱），外面用新的 `concrete` 部件（淺灰 0xb9b8b2，`buildingWorld.ts` 新材質，interiorWorker 一併傳遞），室內面仍是室內漆。
- `ma.json` 1F：`highWindows` `[7,0]–[80,0]`（整面南側長立面）、`[80,0]–[80,11]`（東端轉角塊）；`ma.py` HAND 1F 同步並在套用迴圈加上 `highWindows`。東側門廳原本 blank 的兩面也改成這款（照片轉角也有那排小窗）。

### 2026-12-05（前端：管理一館東端立面 1F／2F 齊平、3F 內縮）— 分支 `businese-a-to-b`
- 需求（實景照片＋遊戲截圖，使用者選「照預覽做」）：靠入口步道那端，原本 1F 到 x 80、2F 縮到 76.5、3F 又凸到 80；照片是 1F、2F 同一面、只有 3F 內縮。
- `ma.json`：2F `MA200` 改 `[72,0,80,11.5]`（與 1F 同面；空橋那段走廊 x 72–76.5、y 11.5–14 不動，空橋位置不變）。3F 外牆退到 x 76.5：`MA343` 縮成 `[74.5,0,76.5,3.5]`、門移到 x 75.05–75.95；`MA342` 與其門拿掉；`corridor` 改 `[23,3.5,76.5,6.5]`、`[72,0,74.5,3.5]`、`[74.5,6.5,76.5,12]`。
- `scripts/floorplan/handbuilt/ma.py` HAND 2F／3F 同步（MA200／MA343／corridor 覆寫、dropSpaces 加 MA342、門的增刪），重建不會跑回來（腳本只做語法檢查，ROOT 指向別人的路徑沒實跑）。

### 2026-12-05（前端：管理一館 1F 東端牆角凸出一塊）— 分支 `businese-a-to-b`
- 症狀（使用者截圖）：迴廊東端開口處，左手邊牆的盡頭凸出一片薄牆（米色＋磚邊）。
- 原因：`east-hall` 還是舊的 y 0–11.5，迴廊已改從 y 11 起，兩區重疊 0.5 m；門廳東側外牆（x 80）畫到 y 11.5，多出 0.5 m 伸進迴廊開口。
- 修正：`ma.json` 1F `east-hall` 改 `[72,0,80,11]`、blankWall x 80 改到 y 11、東端 `open` 改 `[80,11]–[80,14]`；`scripts/floorplan/handbuilt/ma.py` 的 HAND 1F 同步，重建不會跑回來。

### 2026-12-05（前端：宿舍躺床時人物＆視角跑掉）— main
- 症狀（使用者截圖）：pull 進 c0f36d8（相機 pivot 遇低天花板會壓低、躺床太擠就把人藏起來）之後，上 C 棟上舖床時鏡頭跑到床墊底下、人物不見。
- 原因：躺床時 `readFocus` 把 focus 壓低 0.6 m（12-03 的 `lyingDrop`），c0f36d8 新的往上探天花板射線從 focus+0.2 出發＝床墊裡面，一出發就撞到 → pivot 被壓到 0.2 m，鏡頭在床墊下。就算修掉，上舖床墊到天花板樓板只剩約 0.65 m，彈簧臂的 0.32 m 球塞不進去，臂長卡在 0.3 → 人物被藏。
- 修正：`CameraFocus.bodyLift`（躺床＝0.6），天花板射線從身體出發；躺床時 pivot 放在身體與樓板正中、彈簧臂改用 0.15 m 小球、仰角壓到 ≤0.06（貼著樓板下水平伸出去）；`sitOn` 躺床時鏡頭轉到爬上來那一側（梯子／床邊空位），從房間那邊看過去。實測：臂長 3.25 m、看得到躺著的人物。

### 2026-12-05（前端：管理一館 1F 迴廊北牆、東端牆打掉）— 分支 `businese-a-to-b`
- 需求（從東側出口往回看的截圖）：雙開門到東側出口之間，迴廊左手邊（北側）那面牆整個打掉。
- `ma.json` 1F：新增 `open` 開口 `[72.12,14]–[80,14]`（從雙開門東側到東端），迴廊北側直接通到外面草地；天花板上方的樑帶保留。
- 使用者再要：迴廊東端那面牆（玻璃門＋馬賽克短牆）也不要。原本的 `exit`（東側入口，y 11.8–13.7）改成 `open` `[80,11.5]–[80,14]`，東端整面打開。

### 2026-12-05（前端：管理一館 1F 迴廊雙開門）— 分支 `businese-a-to-b`
- 需求（遊戲截圖＋實景照片）：以 C 樓梯間後牆為基準，在右邊迴廊做照片那種門。使用者選「橫跨迴廊」。
- `mgmtFeatures.ts` 新增 `ma-arcade-double-door`：plan x 72、橫跨迴廊 y 11–14（1F）。兩側 0.3 m 短牆＋上方門楣（室內牆材、有碰撞），中間黑框開口 2.4 m：兩扇深色玻璃門（高 2.25 m、銀色長把手兩面都有）、門頂橫料、上方三格深色氣窗。門扇沒碰撞，人走得過去，往東側出口的路不斷。

### 2026-12-05（前端：管理一館 1F 東側門廳封起來、窗戶改實牆）— 分支 `businese-a-to-b`
- 需求（遊戲截圖）：從 C 樓梯間往前走、迴廊盡頭那塊空間（1F `east-hall` 東側門廳，plan x 72–80、y 0–11.5）用一面牆擋起來；窗戶全部刪掉變實牆。
- `ma.json` 1F：`east-hall` 拿掉 `group: 'circ'`（原本跟 `arcade` 同組所以中間不生牆），現在與迴廊交界自動生一道牆；新增 1F `blankWalls` `[72,0]–[80,0]`、`[80,0]–[80,11.5]`，門廳兩面外牆不再畫窗、改素牆。2F 以上不動。

### 2026-12-05（前端：管理一館 C 樓梯間南牆齊平、樓梯縮窄）— 分支 `businese-a-to-b`
- 需求（遊戲截圖圈選）：從入口步道進管理一館 1F 迴廊，C 樓梯間面向迴廊那道牆比旁邊 MA126 的牆凸出 1 m，改成同一平面；樓梯間距縮小。
- `ma.json`（1F、2F）：`stair-C` 由 y 7.7–12 改 7.7–11、迴廊／走廊 `[67.5,12,72,14]` 改從 y 11 起，牆與 MA126 前牆（y 11）齊平；樓梯口 `open` 改 y 7.75–11（貼到牆角，不留 5 cm 的細牆柱）。3F 不動。
- 使用者再要：那道牆做厚一點。平面生成的牆一律 0.2 m（`WALL_T`），所以在 `mgmtFeatures.ts` 對 1F、2F 各貼一塊（plan x 67.39–72、y 10.6–11.09，整道約 0.5 m），往樓梯間那側加厚、迴廊面仍與 MA126 齊平，材質用建築自己的室內牆材（`HandBuiltBuilding.interiorMaterials` 新開放，UV 照 `wallFace` 每 2 m、從該層地板量），有碰撞。C 樓梯兩跑（C0、C3）跟著縮：a y 7.8–9.15、b 9.25–10.55（各 1.3–1.35 m 寬、間隙 0.1 m），平台 `[70.6,7.8,72,10.55]`。
### 2026-12-05（前端：管理二館／管理一館之間的入口步道照街景重做）— 分支 `businese-a-to-b`
- 需求（街景照片＋遊戲截圖＋俯視提案圖）：空橋底下那條入口重新建模。原本墊高 1 m 的高台（兩座台階上去、兩側欄杆、北端大台階下中庭）使用者說很奇怪、刪掉；空橋保留。
- `mgmtPathSteps.ts` 整個重寫（函式名不變，多收 `env.materials` 給樹用）：平的 2.4 m 灰色混凝土方磚步道（x −168.85，z −130.3 → −153.8 接中庭），兩側各 0.32 m 鐵製排水溝蓋、外側 0.16 m 寬 12 cm 高矮緣石（有碰撞）；兩棟牆腳前各一排 75 cm 矮灌木；空橋北邊兩側各一棵樹、右邊再一棵小的（校園同款樹、有碰撞）；左邊一支三顆白燈罩路燈。
- `campusFixes.ts`：`MGMT_PATH` 改 `hidden`（鋪面由上面那支畫，這條只給地圖／導航）。
### 2026-12-04（前端：管院外面小路兩側植草磚停車格）— 分支 `parking-lot-business`
- 需求（實景照片＋植草磚參考圖＋俯視圖）：那兩段東西向小路（A＝33、B＝32）兩側草地做停車格，地面以草為主、上面鋪有洞的植草磚。
- 新檔 `grassParking.ts`：垂直於路、2.5 × 5 m 一格；A 北側一排、A／B 中間 6 m 草地一排（貼 B 北側）。使用者後來：B 南側那排不要；靠 C（35）那頭直接接到 C 的柏油邊（最靠 C 那格內緣順著 C 路緣，不壓到柏油），往外排到路的盡頭前（東端 x ≤ −191 留給步道 200，西端離柏油盡頭 0.3 m）。B 在 C 旁有 1.3 m 的小折點，C 到西端當一段直線排。
- 使用者再改：停車格分線全部刪掉（整排一片植草磚，UV 改成世界座標投影，磚紋在格界不錯開）；停上車子、稀疏一點——每格中心雜湊 < 0.3 才停（目前 7 台），車頭朝路，跟 `scooterLots.ts` 同一款方塊車，有碰撞（`createGrassParking` 多收 `physics`）。植草磚貼圖＝淺灰混凝土斜格、菱形洞裡長草（UV 以公尺計、重複）；`grassParkingClearings` 讓樹不長在格子上。
- `main.ts`：建立／dispose，clearings 加進 `keepClear`。
### 2026-12-04（前端：管院外面那三段小路標線全部刪掉）— 分支 `parking-lot-business`
- 需求（截圖＋地圖圈選）：原汽車停車場西邊那三段小路（35 從管理二館前那條路往南、33、32 兩段東西向）上的標線全部刪除。先試過改單行道（拿掉中線、畫箭頭），使用者改成整個不要標線，單行道那版沒留。
- `campusFixes.ts`：三段的 OSM 起點加進 `PLAIN`——中線、邊線、紅線、斑馬線都不畫，只剩柏油。
### 2026-12-04（前端：管院外面的汽車停車場整座拿掉）— 分支 `dorm-area`
- 需求（截圖＋地圖圈選）：管院外面「汽車停車場（管理學院）」整座移除，停車格、柏油、車子都不要，只留穿過去的石頭步道。
- `scooterLots.ts`：`SCOOTER_LOTS` 拿掉這一筆（原本環 −243,−90／−76,−124／−70,−94／−238,−62）；地圖上的停車場標籤一併消失，那塊變回草地、可以長樹。西邊那幾段小路（路面＋斑馬線）照使用者意思保留。
### 2026-12-03（前端：雲夢湖西支流上的橋照街景重做）— 分支 `dorm-area`
- 需求（街景＋預覽確認）：重新設計 C 東側路口往北那座橋。
- `ponds.ts`：`BRIDGES` 寬 7 → 14 m；舊的白色石欄杆拿掉，改成 8 m 柏油（兩側黃色邊線、無中線）＋兩側各 3 m 突起 15 cm 人行道（褪色紅磚貼圖＝`brickTexture` 蓋一層灰、白色緣石側面，有碰撞）、外緣灰色金屬欄杆（立柱約 2 m 一根、扶手＋三條橫桿，碰撞到腰）、四角 2.4 m 混凝土橋頭塊、橋面兩側混凝土邊梁。實測站人行道 y 0.174、柏油 0.02。
- `dormCJunction.ts`：路口兩側弧形人行道加寬到 3 m，往北順著 78 一路接到橋南端（s 39.35、軸線偏 o −0.58）。
### 2026-12-03（前端：通往 G 棟正門的步道、拿掉橋旁腳踏車站）— 分支 `dorm-area`
- 需求（街景兩張＋預覽確認）：從 C 東側路口往 G 棟正門的路，地板用宿服鋪面；旁邊的腳踏車站拿掉。
- `dormPaving.ts`：新增 `G_PATH`——G 正門台階腳（-2.2, 265.6）沿 G 軸向往東 21 m、寬 7 m（跟台階同寬），3.5 m 正方格 2 × 6，接進宿服鋪面同一個 mesh；尾端塞在路口西側突起的紅磚人行道底下。樹木避開。
- `main.ts`：`placeBikeStations` 結果濾掉橋南端（13.9, 251.9）那座。
### 2026-12-03（前端：C 東側路口人行道突起）— 分支 `dorm-area`
- 需求：左右人行道有稍微突起。
- `dormCJunction.ts`：兩條弧形紅磚人行道改成 15 cm 高的板（`slabGeo`，ExtrudeGeometry，頂面紅磚、側面灰色緣石），加 trimesh 碰撞；角色自動跨上（autostep 0.35 m）。實測站在人行道上 y 0.19、柏油上 0.02。
### 2026-12-03（前端：C 東側路口照衛星圖重做——弧形喇叭口、無標線）— 分支 `dorm-area`
- 需求（衛星圖）：馬路和人行道有弧度；柏油上沒有任何標線；左右鏡像，往 G 棟那邊的柏油盡頭直接接草地；兩邊人行道都紅磚。
- 新增 `campus/dormCJunction.ts`：以 79／19 交點為原點、沿 79 的座標系，柏油片從橋南端（s 33）下來，兩邊 R 10 m 弧形張開，右接往東的 19、左邊鏡像一段 8 m 寬往西 15 m 就到草地；南緣貼紅磚帶。柏油用道路同一張材質（offset 加強，蓋住底下原本的路面標線和路緣線）。兩邊 2.5 m 寬弧形紅磚人行道（`brickTexture` 從 `dormPaving.ts` 匯出共用）。`dormCJunctionClearings` 讓散樹、路邊設施避開。
- `campusFixes.ts`：78、79 加進 `PLAIN`；G 往東那條步道最後一點從路口中間改到西側人行道尾端（原本斜穿柏油，還在路中間生出一排車阻）。
- `roadMarkings.ts`：`plain` 的路連斑馬線也不畫。
### 2026-12-03（前端：C 往 G 的路口照街景重做）— 分支 `dorm-area`
- 需求：照使用者給的街景（站在兩座腳踏車棚中間鋪面路北端往北看，遊戲位置約 31.1, 297.4）重新建模；使用者修正：紅磚帶要跟宿服步道垂直、東西向路不延伸、橋那條路要跟橋上的馬路接好（角度照路本身）、矮灌木先不做。照片右邊的紫色斜柱就是遊戲裡腳踏車棚的斜柱，不另做雕塑。
- `campusFixes.ts`：`PAVED` 拿掉 79（22.8,258.0）——橋那條路（78）往南到 C 東側路口那段從灰色鋪面車道改回柏油，跟橋上的路接成一條（南段本來就被宿服鋪面蓋掉）。
- `dormPaving.ts`：80 北段最北一排（v −71～−67）改成紅磚帶 `RED_BAND`（u 26.2～50.2、v −72.3～−67.06，沿格網 a 方向、跟步道垂直，北緣貼齊路口柏油），新增人字紅磚貼圖 `brickTexture`；樹木避開。
- 黃線停車格（④）位置還沒跟使用者確認，先沒做。
### 2026-12-03（前端：C 中庭種樹與花）— 分支 `dorm-area`
- 需求：俯視圖上藍圈種樹（小圈約 1～2 層樓高），紅圈種花。
- 新增 `campus/dormCPlants.ts`：8 棵樹（校園同款 `campusTreeGeometry`，小圈縮 0.8～0.9 倍約 5 m 高、C1 北側大圈 1.35 倍），樹幹有圓柱碰撞；2 個花圃（C3 門前右邊草地圓形 1.4 m、東翼轉角燈柱旁橢圓 1.1×0.7 m）：深色土墩、綠葉叢、紅黃粉白橘小花（instanced）。`dormCPlantsClearings` 讓校園散樹避開。`main.ts` 建立／dispose，並加進 `keepClear`。
### 2026-12-03（前端：宿舍區鋪面紅框更接近灰色）— 分支 `dorm-area`
- 需求：整個宿舍區的紅色地磚再更接近灰色一點。
- `dormPaving.ts` `cellTexture`：紅框磚色 `rgb(106,68,64)` → `rgb(104,84,81)`（＋亂數），彩度再降，變成偏灰的暗紅褐；中間灰磚不變。整個宿舍區（含 C 中庭）共用同一張貼圖，一起變。
### 2026-12-03（前端：C 區中庭回到原本範圍，小格併大格）— 分支 `dorm-area`
- 需求：不要動原本的比例，從確認過的那版（C3 前置中左右各 2.5 格、側門通道下段加寬 0.6 m）改；四小格併一格，併不成的兩格併一格。前兩次「改 4 m 格／接道加寬」作廢。
- `dormPaving.ts`：`C_COURT` 範圍全部還原；`CBlock` 加 `gu`／`gv`（每一大格吃幾個 2 m 小格），預設兩兩併、剩一個放最後。接後門 4×2＋2×2；C3 前置中三格改成三個 2×4（上下兩小格併）；C1 入口接道兩個 4×2；C1 入口區最上一排 4×2、下面 4×4；側門通道下段 4.6×4.67。
### 2026-12-03（前端：C 區中庭 2 m 接道也改大格）— 分支 `dorm-area`
- 需求：剩下兩段 2 m 寬的接道也改成大格。
- `dormPaving.ts`：接後門那段加寬到 4 m（`u -31..-23`、`v 17..21`，兩格對齊主步道格線）；C1 入口接道改成一大格 `u -15..-11`、`v 17..21`，對齊 C1 入口中間那格，C1 入口區改從 `v 21` 開始。中庭全部約 4 m 一格。
### 2026-12-03（前端：C 區中庭鋪面格子放大成約 4 m）— 分支 `dorm-area`
- 需求：中庭的四個小方框（2×2 的 2 m 格）併成一格。
- `dormPaving.ts`：`cCourtCells` 改成約 4 m 一格（跟外面宿服鋪面一樣）；只有 2 m 寬的接道（接後門、C1 入口上方）維持 2 m 正方格。C3 門前置中那塊改 `u -5..3` 兩大格，剛好對齊 C3 門前的格線（左右各 1 格）；側門通道下段拿掉固定格數，自動算成約 4.6 m 的格。
### 2026-12-03（前端：C 區宿舍中庭鋪宿服鋪面）— 分支 `dorm-area`
- 需求：依使用者畫的平面圖，把 C 棟中庭的走道鋪成跟外面一樣的宿服鋪面（灰磚紅框、約 2 m 一格），其他地方是草地。
- `dormPaving.ts`：新增 `C_COURT`（以 C3 大廳門為原點、沿 C3 正面 u／往中庭 v 的約 10° 座標系）：前門到後門的東西向步道、接後門段、C3 門前、門前置中三格（左右各 2.5 格）、C1 入口、側門通道（下段加寬 0.6 m）、宿服中心入口前。整格落在學生宿舍C 建築內的不鋪；`dormPavingClearings` 也把這些區塊加 1.5 m 邊界讓樹木灌木讓開。
- `dormYard.ts`：C 前門斜走道與紅磚廣場拿掉（D 保留）；`dormCFacade.ts`：C3 門前灰色平台鋪面與磚帶只留給 D。
- 實測：俯視圖與平面圖一致、地面平整無閃爍，走道接到前門、後門與側門。
### 2026-12-03（前端：C 後門也刷卡、D 棟門永遠關著）— 分支 `dorm-area`
- 需求：D 棟的門都不用能開；C 棟另一邊的大門（後門）也要刷卡開門。
- `dormYard.ts`：`學生宿舍C 後門` 加 `card: true`（讀卡機在門樓外側、門扇那半邊，`dormYard:card:0`）。新增 `GateMark.shut`：D 的鏡射門（前門、後門）`shut: true`，同一個淡藍色門但 `update` 永遠不開、一直擋著（D 側門本來就 `locked`）。
- 實測：C 後門沒刷擋住、刷了進得去、從中庭出去自動開；D 前門、後門兩側都走不過去；C 前門照舊。

### 2026-12-03（前端：C 棟大門刷學生證）— 分支 `dorm-area`
- 需求：學生宿舍C 前門要刷學生證才進得去，而且要是自己的學生證。
- `dormYard.ts`：`GateMark.card`（只有 C 前門；D 的鏡射 `card: false`）。卡片門從外面走近不會自己開，要 `unlock(i)` 之後才開；離開（> CLOSE_R）就重新上鎖；從中庭那側（gate 法向量往中庭 > 0.3 m）走近照樣自動開，出去不用刷。新增 `interactables`（讀卡機：門扇那半邊、門樓外側 1.0 m，半徑 2.4，`dormYard:card:<index>`，「按 E 刷學生證」）。
- `main.ts`：`nearestInteractable` 加上 `dormYard.interactables`；按 E 刷的是快捷欄選著的那張卡：`studentCard` → 解鎖＋「嗶！學生證感應成功」；`lostCard`（別人的）→「這不是你的學生證，刷不開」；其他 → 有學生證就提示先選學生證，沒有就「需要你的學生證才能進宿舍」。
- 實測：沒刷擋住、刷了走得進去、走遠再回來又鎖上、從中庭出去自動開、拿別人的學生證刷不開。

### 2026-12-03（前端：戶廳大門上方縫隙）— 分支 `dorm-area`
- 需求：宿舍戶廳大門的地方沒有銜接好（門扇上方一條深色縫）。
- 原因：`'closed'`／`'elevator'` 門扇只有 2.3 m 高，但牆洞（`DOOR_H`）是 2.4 m，上面空 10 cm 看得到外面。
- `buildingMesh.ts` 匯出 `DOOR_H`；`buildingWorld.ts` 關著的門／電梯門門扇改成 `DOOR_H` 高、置中在 `DOOR_H / 2`。所有手工建築的關門、電梯門都一起補好。
- 使用者回報「還是有縫」：門扇旁邊看得到牆的空心（牆是兩片面、沒有端面封口，門扇只有 0.08 m 厚）。門扇厚度改成 `WALL_T`，跟牆面齊平，門框兩側不再露縫。

### 2026-12-03（前端：躺上 C3 上鋪鏡頭穿模）— 分支 `dorm-area`
- 需求：上床的地方鏡頭會穿模（跑到寢室外面）。
- 原因：上鋪躺的高度是地板 + 2.06 m，鏡頭樞紐再 + 1.1 m = 3.16 m，高過 3 m 天花板，彈簧臂的碰撞射線從房間外開始打，擋不到。
- `main.ts`：新增 `lyingDrop`（躺床時 0.6，`sitOn` / `standUp` 設定），`readFocus` 減掉它，樞紐落在床上 0.5 m（地板 + 2.56 m）。宣告在 `readFocus` 前面，因為 `readFocus` 會在 `let seat` 之前就被呼叫（TDZ）。實測各方向鏡頭高度 2.65 m，都在房間內。

### 2026-12-03（前端：C3 黑幕擋鏡頭）— 分支 `dorm-area`
- 需求：從戶廳出來時鏡頭會卡進黑幕裡（在大廳裡面看到黑幕背面），要擋在外面。
- 原因：黑幕原本沒有碰撞，鏡頭彈簧臂的射線直接穿過去。`dormCFacade.ts` 開著的門那段黑幕加 `b.solid`（厚 0.1 m），鏡頭被擋在門外。
- 因為人也走不進去了，`main.ts` `inLobbyCurtain` 改成碰到黑幕就傳送：`depth < -curtain + 0.35（膠囊半徑）+ 0.15`。離開宿舍落點仍在門外 2.2 m，不會誤觸。

### 2026-12-03（前端：C3 門上的紙拿掉）— 分支 `dorm-area`
- 需求：C3 關著的雙開門上那兩張白紙移除。`dormCFacade.ts` 的 `notice` 兩片只在 `site !== 'C'`（D）時放。

### 2026-12-03（前端：C3 門口閃爍、黑幕整面擋住大廳）— 分支 `dorm-area`
- 需求：C3 門口跟階梯銜接處材質一直交叉閃爍；不要看到大廳，用黑幕整個擋起來且要自然。
- 閃爍原因：大廳地板（頂 0.56）從室內一路鋪到玻璃線 z=0.6，跟門前平台最上一階（頂也是 0.56，從牆線 z=0.02 開始）重疊。`lobbyRoom` 地板改成只到 z=0.02，之後由平台接手。
- 黑幕：原本只掛在開著的雙開門裡（皺褶黑布＋橫桿），改成玻璃門線往內 0.15 m（`CURTAIN_INSET`）一整片不受光黑面（`MeshBasicMaterial` 0x050506），從兩側壁柱、地板到門楣，固定玻璃、關著的門、上方氣窗後面全是黑的，看不到大廳。觸發範圍改成 `depth < -(curtain - 0.1)`（往門裡走 5 cm 就傳送）。

### 2026-12-03（前端：C3 大門黑幕傳送）— 分支 `dorm-area`
- 需求：C3 大門用一片黑幕擋著，人物走進黑幕直接傳送到 2 樓戶廳，取代原本「按 E 進入宿舍」。
- `dormCFacade.ts`：C 區（`site === 'C'`）開著的雙開門內 0.3 m（`CURTAIN_INSET`）掛一片黑布（12 片交錯皺褶＋上方橫桿，無碰撞）；`dormCLobbyDoor` 多回傳 `halfWidth`、`curtain`。注意這個函式裡 `D` 是立面深度數字，不是 D 棟旗標，要用 `site` 判斷。
- `main.ts`：拿掉 `dormC-unit:enter` / `enter:lobby` 兩個 E 互動；新增 `dormUnitTravel(entering)`（淡出→傳送→快照相機→存檔點→提示）與 `inLobbyCurtain`，每幀檢查玩家走進黑幕範圍就傳送到 `unit.arrive`；「按 E 離開宿舍」仍在，回到大門外 2.2 m（在觸發範圍外）。

### 2026-12-02（後端：Dockerfile）— 分支 `feat/dorm-ef-construction`
- 需求：寫後端的 Dockerfile。
- 新增 `backend/Dockerfile`：兩段式，build 用 `ghcr.io/astral-sh/uv:0.11.19` 照 `uv.lock` `uv sync --frozen --no-dev`，runtime `python:3.11-slim-bookworm` 只帶 `.venv` 和 `app/`；非 root（uid 10001）、TZ Asia/Taipei、`/health` HEALTHCHECK；`uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers ${WEB_CONCURRENCY:-1} --proxy-headers`（不吃 .env 的 APP_HOST）。
- 新增 `backend/.dockerignore`（.venv、.env、__pycache__、.claude…）。
- `docker-compose.yml` 加 `api` service（profile `app`，預設不啟動）：讀 .env（可沒有），POSTGRES_HOST/REDIS_HOST 指到容器，等兩個 healthy 才起。`README.md` 加 Docker 一節。
- 驗證：`docker compose --profile app up -d` → `/health` {"postgres":true,"redis":true}、`/docs` 200、容器 healthy、映像 439 MB、映像裡沒有 .env。
### 2026-12-02（前端：宿服鋪面紅色再灰一點）— 分支 `feat/dorm-ef-construction`
- 需求：紅色再灰一點。
- `frontend/src/campus/dormPaving.ts` `cellTexture`：紅磚帶從 rgb(112,48,44) 起改成 rgb(106,68,64) 起（亮度差不多、彩度降低）。
### 2026-12-02（前端：各棟門口都有步道相連）— 分支 `feat/dorm-ef-construction`
- 需求：各棟的每個門口都要有步道接過去。
- `frontend/src/campus/dormPaving.ts`：`U_ANCHORS` 加上門的位置（B A 門 58.0、B C 門 120.7、A C 門 169.3、A A 門 231.7 的門牆，B B 門 104.2–108.2、A B 門 181.9–185.9 兩條直欄），每格仍在正方形 8% 內；`BLOCKS` 加一格寬步道：B A 門→80、B C 門→142、B B 門→32、A C 門→142、A A 門→116、A B 門→32、D 前門→80（v 40.1–44.2，接門外原本那段步道）。各區中庭那條走廊（v −41.6…−34.7）剛好容得下 v −39.5…−35.5 那一列。
- 沒動：C／D 後門門外本來就有水泥步道接校園步道；C／D 側門（鎖著）開在 C、D 之間的紅磚巷；E.F 兩道門在施工圍籬裡。
### 2026-12-02（前端：宿服鋪面接到 C 前門、宿服中心前不留草皮）— 分支 `feat/dorm-ef-construction`
- 需求：80 旁那條步道要接到宿舍（學生宿舍C 前門）門口；宿服中心前的廣場跟 80 之間不要有草皮隔開。
- `frontend/src/campus/dormPaving.ts` `BLOCKS` 加兩塊：u 14.2–34.2、v −39.5…−35.5（一格寬，門在 u 14.6、v −37.2 剛好在格上）鋪到 C 前門；u 14.2–34.2、v −23.7…−4（clip）宿服中心前整塊用同一套格網鋪到建築，蓋過原本 dormFeatures.ts 那塊廣場，不再兩套格網。
### 2026-12-02（前端：宿服鋪面改單一格網、紅邊、A/B/D 入口花圃前加鋪）— 分支 `feat/dorm-ef-construction`
- 需求：A、B、D 棟花圃前面也要鋪；格子不管大小都要正方形、邊界都紅色、不能有框框斷掉（路口兩套格網疊在一起）；紅色再暗一點。
- `frontend/src/campus/dormPaving.ts` 重寫：整區一套格網，a 沿拉直的 32（西端 2.5,362.8 → 東端 245.5,315.5，約 11°）、c 往南；格線在 `U_ANCHORS`（80、142、116 三條南北帶的邊、32 西端）與 `V_ANCHORS`（−71 路 20 路緣、±4 32 兩邊、32 觀雲閣北面、80.65–84.65 E/F 南邊步道）之間平均分（約 4 m，差不到 3%）。每塊鋪面 `BLOCKS` 都是整格；每格自己一圈深紅邊（rgb 112,48,44 起），相鄰格之間是一整條紅帶、外緣也紅。B1、A1、D1 入口花圃前各一塊，整格落在建築裡的不鋪。
- E/F 東邊步道改成垂直 32（u 123.9–127.9），觀雲閣廣場 u 123.9–171.9、v 4–32；`EF_LOOP`（導航用）跟著改。
- `campusFixes.ts` `hideUnderPlaza`：32、142 整條，80（C 東側路口以南）、116（A2 東邊那段）切出來那段標 `hidden`；`chunkBuilder.ts` 不畫 hidden 的路面（地圖、導航照舊）。EF_LOOP 步道也 hidden。
### 2026-12-02（前端：宿舍區步道換成宿服鋪面、E/F 外圍步道、觀雲閣廣場）— 分支 `feat/dorm-ef-construction`
- 需求：地圖上畫的步道改成跟宿舍服務中心前一樣的鋪面；圍著 E、F 多一條步道；觀雲閣前方一大片步道。A2 東邊那段柏油車道使用者選「整段改成宿服鋪面」。
- 新檔 `frontend/src/campus/dormPaving.ts`：用 `plazaPaving`（dormFeatures.ts 改成 export）貼在路面上面（y 0.07+、polygonOffset −6，蓋過柏油、標線、灰磚），格網順著每條路：80 從 C 東側路口以南、32 整條、142、116 的 230.3,242.4→245.5,315.5 那段；接柏油路口那端退 4.4 m 留柏油。觀雲閣北面到紅磚路一塊四邊形廣場。
- `campusFixes.ts`：32 不再是紅磚（RED_BRICK 清空）；新增 `EF_LOOP` 步道（寬 4 m）：80 南端往南延伸，沿 E/F 施工圍籬南、東兩邊（離圍籬 4–6 m）接回紅磚路，地圖、導航也看得到。
- `main.ts`：`createDormPaving`、`dormPavingClearings`（新步道與廣場不長樹）。
### 2026-12-02（前端：A3 東端加腳踏車棚）— 分支 `feat/dorm-ef-construction`
- 需求：地圖紅框（學生宿舍A3 東端、東邊馬路旁）再加一個腳踏車棚。
- `frontend/src/campus/dormYard.ts`：SHEDS 加一組（x 218.7–231.3、z 257.5–278.5），順著 A 區斜角、入口在南端。A3 東牆到馬路只剩約 12 m，寬從 13.1 m 縮成 9 m，屋簷兩邊都不碰 A3 和馬路。
- `shedRows`：寬度不到 11 m 的車棚每邊只排一排車，放在走道到邊緣的中間。
### 2026-11-30（前端：B3 旁車棚讓開腳踏車站）— 分支 `feat/dorm-ef-construction`
- 需求：B 區另一邊（B3 東端）那個車棚要改，截圖裡它壓在「學生宿舍B1腳踏車站」(126.9, 283.1) 上。
- `frontend/src/campus/dormYard.ts`：B3 旁車棚往西 7 m、往北 2 m（x 107.7–124.3、z 276.9–298.5）：東邊讓開腳踏車站約 2 m，西邊離 B3 約 3 m，南邊不再壓 B3 圍牆尾端，北邊沒碰到人行道。

### 2026-11-30（前端：D、B3、A 三處加車棚）— 分支 `feat/dorm-ef-construction`
- 需求：地圖上藍框三處（學生宿舍D 東側、B3 東端／B1 北邊、A1／A3 西邊）都加一樣的腳踏車棚。
- `frontend/src/campus/dormYard.ts`：`SHEDS` 第三個（D 東側原本那個）換成 C 旁車棚用 `dormCToD` 鏡射過去再往東 1.8 m（x 27.8–45.8、z 402–424），入口朝 D 門口那頭；新增 B3 東端（x 114.7–131.3、z 279–301）和 A1／A3 西邊（x 143.2–159.6、z 268–289）兩個，順著 B／A 區約 10.6° 的斜角，入口在南端，夾在 A、B 之間那條人行道兩側不壓路。腳踏車、碰撞、樹木避讓照 `SHEDS` 自動帶出。

### 2026-11-30（前端：車棚入口換到靠宿舍C 門口那頭）— 分支 `feat/dorm-ef-construction`
- 需求：禁止停車斜線框移到車棚的另一邊（靠宿舍C 門口那邊），B 棟的也一樣。
- `frontend/src/campus/dormYard.ts`：`SHEDS` 前兩個（C 旁、B 前）四角從南側短邊開始排，入口那一套（禁止停車框、花崗石台階、洗石子路緣、招牌、前段不停車）整個換到南端；屋頂高低改成照世界方向決定（西半邊高），換頭後外觀不變。E.F 那邊的車棚不動。

### 2026-11-30（前端：C 旁車棚花叢也拿掉）— 分支 `feat/dorm-ef-construction`
- 需求：C 棟旁那個車棚入口的花叢也拿掉。
- `frontend/src/campus/dormYard.ts`：兩個車棚入口兩側的草皮＋紅綠花叢都拿掉（刪掉 `SHED_NO_SHRUBS` 和用不到的 shrub／grass 材質）；入口的禁止停車斜線框、花崗石台階、洗石子路緣照舊。

### 2026-11-30（前端：車棚旁的樹與 B 側花叢移除）— 分支 `feat/dorm-ef-construction`
- 需求：B 棟那個車棚切到樹，把樹移除；還有一些花也拿掉。
- `frontend/src/campus/dormYard.ts`：`dormYardClearings()` 改成車棚外擴 3 m 的範圍（步道旁的行道樹、散佈的樹、街道小物都避開），兩個車棚都不再有樹冠穿過屋頂；B 側那個（`SHED_NO_SHRUBS`）入口兩側的紅綠花叢拿掉，C 旁的保留。

### 2026-11-30（前端：車棚腳踏車再轉 180°、B 側車棚貼藍線）— 分支 `feat/dorm-ef-construction`
- 需求：腳踏車都再轉 180°；B 棟那個車棚西邊壓到中間人行道，往後、往左移到使用者畫的藍色邊界（東貼 B 西翼、南邊對齊藍線）。
- `frontend/src/campus/dormYard.ts`：車棚腳踏車車頭改朝外、車尾朝中間走道；`SHEDS[1]` 改成 x 35.0–50.4、z 290.1–311.2（東移 2.4 m、北移 2 m），西邊離開人行道，屋簷不碰 B 外牆。

### 2026-11-30（前端：B 側車棚西移、車棚腳踏車轉 90°）— 分支 `feat/dorm-ef-construction`
- 需求：B 棟前面那個車棚稍微往左平移（有點切到圍牆）；兩邊車棚的腳踏車轉 90°，車頭面對走道。
- `frontend/src/campus/dormYard.ts`：`SHEDS[1]` 再往西 1.5 m（x 32.6–48.0）；`dormRideables()` 車棚裡的腳踏車從順著車棚長向改成橫跨寬度，兩側車頭都朝中間走道（yaw = 車棚方向角，另一側再加 π）。

### 2026-11-30（前端：學生宿舍C 旁車棚平移＋B 側複製）— 分支 `feat/dorm-ef-construction`
- 需求：C 棟旁邊的腳踏車停車棚平移到使用者標線的位置，並在對面 B 棟複製一個一樣的停車棚（使用者在俯視圖上畫框，比例自己調）。
- `frontend/src/campus/dormYard.ts`：`SHEDS[0]` 整個往南平移 5.5 m（z 297.8–318.9），尺寸方向不變；新增 `SHEDS[1]`，同一個車棚平移到步道東側、學生宿舍B 西翼前（x 34.1–49.5、z 292.1–313.2）。腳踏車、碰撞、樹木避讓都由 `SHEDS` 帶出，不用另外改。

### 2026-11-30（前端：學生宿舍G 陽台鏤空開口同花磚大小）— 分支 `feat/dorm-ef-construction`
- 需求：鏤空窗口的大小跟紅色網格一樣大。
- `frontend/src/campus/dormG.ts`：`halfBalcony()` 拿掉鏤空那半的 1 m 矮牆，鏤空開口跟花磚那半同寬同高（主棟東北角、北翼東面兩處一起變）。

### 2026-11-30（前端：學生宿舍G 北翼東面陽台改花磚）— 分支 `feat/dorm-ef-construction`
- 需求：北翼東面（平面圖 x 632）靠北角那欄綠網陽台，也改成跟主棟東北角陽台一樣。
- `frontend/src/campus/dormG.ts`：陽台抽成 `halfBalcony()`（一半紅色花磚、一半鏤空＋1 m 矮牆），主棟東北角跟北翼東面共用；北翼東面靠北角那欄 2F 以上改用它，花磚在靠北翼末端那半；拿掉綠網材質。

### 2026-11-30（前端：學生宿舍G 北面東北角陽台）— 分支 `feat/dorm-ef-construction`
- 需求：街景「最右邊那一格是陽台，開口一半是曬衣間的紅色網格，另一半直接鏤空」。
- `frontend/src/campus/dormG.ts`：主棟北面東段（平面圖 y 722、x 345–632）靠東北角那一格 2F 以上改成陽台：深色內牆、靠角一半紅色花磚（抽出 `screen()` 跟洗衣間共用）、中間一根小柱、另一半鏤空加 1 m 矮牆、外圈混凝土框。一樓照舊是窗。

### 2026-11-30（前端：學生宿舍G 北翼末端一樓）— 分支 `feat/dorm-ef-construction`
- 需求：使用者說的「右側」其實是北翼末端（平面圖 y 1080）那面，一樓沒有建模。
- `frontend/src/campus/dormG.ts`：北翼末端一樓補上跟樓上同大小的紅色花磚牆，小窗正下方兩扇鐵網門；鐵網門抽成 `meshDoor()`，西端一樓也共用。

### 2026-11-30（前端：學生宿舍G 西端一樓花磚牆改回跟樓上同大小）— 分支 `feat/dorm-ef-construction`
- 需求：一樓那欄越來越大，改成跟上面一樣的大小。
- `frontend/src/campus/dormG.ts`：西端一樓花磚牆改成跟樓上洗衣間同一個尺寸（距北角 1.3–3.2 m、樓板上 0.7–2.5 m）；`laundry()` 拿掉上下高度參數。鐵網門不變。

### 2026-11-30（前端：學生宿舍G 西端一樓花磚牆放大）— 分支 `feat/dorm-ef-construction`
- 需求：一樓的陽台（紅色花磚那欄）比樓上大。
- `frontend/src/campus/dormG.ts`：西端一樓花磚牆從距北角 0.7–3.4 m、高 0.5–3.1 m 放大成 0.3–3.65 m、高 0.15 m 到樓板下 0.3 m（幾乎整層）。

### 2026-11-30（前端：學生宿舍G 西端一樓）— 分支 `feat/dorm-ef-construction`
- 需求：使用者給 G 棟右側（西端，平面圖 x 1252）街景。
- `frontend/src/campus/dormG.ts`：西端 2F 以上照舊（洗衣間＋兩扇小窗）；一樓改成靠北角一大片紅色花磚牆（0.7–3.4 m、高 0.5–3.1 m），小窗正下方兩扇鐵網門（深色門洞＋細網格＋上方氣窗與雨遮）。`laundry()` 多了可選的上下高度參數。

### 2026-11-30（前端：學生宿舍G 西端照正面）— 分支 `feat/dorm-ef-construction`
- 需求：正門對面那一面（西端，平面圖 x 1252）跟正面一樣，但沒有門口。
- `frontend/src/campus/dormG.ts`：西端走正面同一套（靠北角 1.3–3.2 m 紅色洗衣間、3.9–4.7 / 5.1–5.9 m 兩扇小窗，其餘實牆），沒有門廳所以一樓也照排。

### 2026-11-30（前端：學生宿舍G 北翼後面）— 分支 `feat/dorm-ef-construction`
- 需求：使用者給 G 棟後面（北翼末端）的街景，照著做。
- `frontend/src/campus/dormG.ts`：外牆迴圈抽出 `smallWin` / `laundry` / `roomWin` 共用；北翼末端（平面圖 y 1080）東角一欄紅色洗衣間＋兩扇小窗，其餘實牆；北翼東面（x 632）走廊端、105、106 各一扇 2.4 m 寬窗，靠北角一段凹陽台（深色內牆、樓板、中柱、矮牆、半透明綠色防墜網）；北翼西面（x 957）固定排四間（101–104，每間 3.4 m）。

### 2026-11-30（前端：學生宿舍G 南面凹段收窄）— 分支 `feat/dorm-ef-construction`
- 需求：調整中間（凹段）的比例，讓左右兩面各塞下四間房間。
- `frontend/src/campus/dormG.ts`：`RECESS` 改成平面圖 x 714–883（6.7 m、置中於主棟），左右兩段各 14.5 m；一般窗格的邊距 1.0 → 0.6 m，左右各排四扇窗（每間 3.4 m）。其他各面的窗數不變。

### 2026-11-30（前端：學生宿舍G 南面樓梯間凹段）— 分支 `feat/dorm-ef-construction`
- 需求：側面（南面，車道那側）中間框起來那段稍微凹進去，左右兩側各有小窗。
- `frontend/src/campus/dormG.ts`：外環在平面圖 x 695–893（樓梯電梯間）那段往內凹 0.6 m（`RECESS`，外環 8 → 12 個頂點）；凹段整片洗石子實牆，2F 以上每層左右兩端各一扇 0.6 × 1.2 m 樓梯間小窗；凹進去的地面補鋪面。
- `frontend/src/campus/customFacades.ts`：G 的自訂立面邊改成 0–11。

### 2026-11-30（前端：學生宿舍G 正面照街景修正）— 分支 `feat/dorm-ef-construction`
- 需求：正面（東端、正門那面）紅色的是洗衣間，洗衣間左邊兩扇小窗，再旁邊就沒有東西。
- `frontend/src/campus/dormG.ts`：正面不再用一般窗格；2F–9F 每層在北側（面對正門的右邊）離角 1.3–3.2 m 一個洗衣間（深色開口＋C 棟同款紅色花磚鏤空 `latticeRings`＋深混凝土框），南邊 3.9–4.7、5.1–5.9 m 兩扇窄長小窗（灰框、遮簷、窗台），其餘整片洗石子實牆；一樓是門廳。
- `frontend/src/buildings/dormCFacade.ts`：沿用已 export 的 `latticeRings`。

### 2026-11-30（前端：學生宿舍G 材質改成跟 C 棟一樣）— 分支 `feat/dorm-ef-construction`
- 需求：G 棟的材質跟 C 棟一樣。
- `frontend/src/campus/dormG.ts`：T 字 8 面都包一層跟 `dormCFacade.ts` 同一張洗石子貼圖的外皮（離牆 2 cm、高到女兒牆 1 m，頂上壓頂與屋頂線腳），底部較深的勒腳；每層一排 1.8 × 1.5 m 窗（灰框、中梃與橫料、深色玻璃，跟 C 一樣），窗上混凝土遮簷、窗台，約三成窗台掛分離式冷氣；正門那面一樓不開窗。入口雨遮、花台、擋土牆、車道牆、採光井矮牆也改用洗石子。`createDormG` 多收 `campus`。
- `frontend/src/buildings/dormCFacade.ts`：`aggregate` 改成 export。
- `frontend/src/campus/customFacades.ts`：`CUSTOM_FACADE_EDGES` 加 G（234786937）8 面，程序立面細節不再穿出外皮。

### 2026-11-30（前端：學生宿舍G 照平面圖重建）— 分支 `feat/dorm-ef-construction`
- 需求：舊的 G 棟打掉，照一樓平面圖（3910 × 2890 cm）的比例重新建模；平面圖左側框起來的是室外結構（正門），街景：正面、大門右側、正門與左側夾角（小車道）、左側。這一步只做量體與室外結構，立面照片細節之後再做。
- 對位：平面圖左＝世界東（正門朝東邊的路）、平面圖下＝北（T 字直條朝池塘），比例 0.0394 m/px，整條（含入口）對齊 OSM 主棟中心。
- `frontend/src/campus/dormG.ts`（新）：`reshapeDormG` 把 234786937 的外環換成平面圖的 T 字（主棟 35.7 × 12 m、北翼 12.8 × 14.1 m），sealed＋doorless；`createDormG` 做正門（0.9 m 平台、6 階台階、帶「G」字的雨遮與兩根柱、玻璃門面、南側花台）、繞花台的無障礙坡道（藍色扶手）、南側往西下坡 3 m 的小車道（下沉、地下室捲門、外側整條花台擋土牆）、北側兩排採光井與矮牆；`dormGPit` 是車道的地面開洞，`dormGTreeFree` 讓樹避開。
- `frontend/src/main.ts`：reshape、建立／dispose、groundHoles／inPit／兩處地面碰撞過濾加上車道、navObstacles 加車道、keepClear 加 dormGTreeFree。

### 2026-11-30（前端：觀雲閣外觀重做）— 分支 `feat/dorm-ef-construction`
- 需求：照街景照片與塔身平面圖（外寬 865 cm、中段 625 cm、四角各退 120 cm）重做觀雲閣外觀，四面一樣，不做內部。使用者選總高約 45 m、底座 20 × 20 m 正方形。
- `frontend/src/campus/guanyunTower.ts`（新）：`reshapeGuanyun` 把 OSM 外框（234786948，20 × 22.8 m）改成同中心同方向的 20 × 20 m 正方形並設 `replacedBy = 'guanyun'`（不再自動擠出）；`createGuanyunTower` 手工模型——底座每面兩角柱＋兩中柱、3 個開口（一樓挑空、中間開口有鐵門、二樓實牆帶＋一排開口）、兩階簷口，頂高 10.3 m；塔身照平面圖的三階退角外形（ExtrudeGeometry），每面中間 1.8 m 窗框帶、匾額＋6 扇小窗；上段百葉帶、簷口、鐘樓層每面 3 開口、第二道簷口、女兒牆、頂上小塔屋與避雷針。同材質合併成一個 mesh，底座與塔身有碰撞盒。
- `frontend/src/main.ts`：`reshapeGuanyun` 接在 `reshapeDormEF` 後，建立／dispose 模型。

### 2026-11-26（前端：學生宿舍E.F 施工圍籬）— 分支 `feat/dorm-ef-construction`
- 需求：把 E、F 棟外圍圍起來、寫「施工中」。
- `frontend/src/campus/constructionFence.ts`（新）：E、F 兩棟合起來的凸包往外 3 m 一圈 2.4 m 鐵皮施工圍籬（白色浪板、底部藍帶、上緣黃黑警示帶、內側每 2.5 m 灰色立柱），外側每約 16 m 一塊黃底「施工中／閒人勿進・注意安全」告示牌；每段一個碰撞盒。`constructionSite` 給導航當沒有門的障礙、`constructionTreeFree` 讓路樹避開圍籬線。
- `frontend/src/main.ts`：建立／dispose 圍籬，加進 keepClear 與 navObstacles。
- `frontend/src/campus/dormYard.ts`：圍籬內的兩排腳踏車（E 西翼外側、E–F 西側）拿掉。

### 2026-11-26（前端：學生宿舍E.F 照一樓平面圖調整結構）— 分支 `feat/dorm-c-yard-walls`
- 需求：照 E、F 一樓平面圖的比例與位置調整兩棟結構；平面圖上連接 E、F 的兩條線是圍牆，門在那裡。
- `frontend/src/campus/campusFixes.ts`：`reshapeDormEF`（`DORM_EF_RINGS`）——平面圖 0.049 m/px，北朝下（轉 180° 再轉 −11.1°）。F 的 OSM 外形跟平面圖四角差 1 m 內，用 F 定位；E 照平面圖跟 F 的相對位置放（比 OSM 往西約 5 m）。F：北側長條 71.4 × 12.9 m、兩翼、中間入口凸出 2 m；E：兩翼、南側長條、中間入口凸出 2 m。封起來、沒有門（見下）。`main.ts` 在 `reshapeDormB` 後呼叫。
- `frontend/src/campus/dormYard.ts`：E.F 前門（西）、後門（東）改用固定 `ends`（F 翼角 → E 翼角，平面圖那兩條線），門開在牆和中間步道交叉處（`shift` 1.8 m 往 E）；E 西翼外側那排腳踏車往西移，不壓到新外形。
- 平面圖兩棟之間的 T 形步道／入口台階先沒做。
- 使用者：只有那兩道圍牆的門是門，其他地方沒有門——E、F 封起來、加 `doorless`（`campusTypes.ts` 新欄位：`chunkBuilder.ts` 不畫關著的門、`facadeDetails.ts` 不加入口雨遮），兩棟沒有室內、進不去。

### 2026-11-25（前端：學生宿舍A 整區照 B 區做）— 分支 `feat/dorm-c-yard-walls`
- 需求：A 棟跟 B 棟只有方向不一樣（A 區平面圖是 B 區左右翻過來），先調整 A 區整體架構，再把整個 B 區的模型複製過去，A1 外面的花圃那一區也跟 B 一樣
- `frontend/src/campus/customFacades.ts`：`DORM_A`、`dormBToA`（B → A 鏡射，旋轉＋平移擬合三棟中心到 OSM 的 A1／A2／A3，差 1 m 內）；`DORM_B_RINGS` 加 A 三棟（B 的外環轉過去、反轉頂點順序）；`DORM_B_SPECS` = B 那幾筆＋轉到 A 的（`specToA`：招牌 B → A、入口點、A1 入口轉角的雨遮／平台／花台／門／台階／坡道都轉過去）
- `frontend/src/campus/dormYard.ts`：`DORM_GATES` 加 B 區三道圍牆的門轉到 A（A、C 門樓款、B 那道藍色鐵柵雙開門），`LATTICE_STUBS` 加 A 的三段；拿掉 A 原本的前門、後門與 A1–A2 素面牆
- 三棟 sealed、不做室內（`reshapeDormB` 也處理 A）；外觀由 dormCFacade.ts site 'B' 一起做
### 2026-11-25（前端：學生宿舍D1 入口整區換成跟 B1 一樣）— 分支 `feat/dorm-c-yard-walls`
- 需求：D1 外面的花圃改得跟 B1 一樣；再調整：花圃那一整區都換成跟 B 棟一樣
- `frontend/src/campus/customFacades.ts` `DORM_B_SPECS`：新增 D1（D 東棟）那筆 `cornerOnly` 入口——照 B1 的規則從 D1 自己的內凹轉角重算：斜牆兩端 `at`、雨遮（沿牆約 9.4／8.0 m、直段 4.45／4.24 m、斜的正面「D」）、六角花台、兩樘門（離斜牆端 4.35／4.2 m）、平台兩塊、台階、坡道（東翼那面牆、從門旁降到牆端、寬 1.2 m）
- `frontend/src/buildings/dormCFacade.ts` site B：`cornerOnly` 只做轉角那幾面牆的一樓（方墩、鐵柵門、格柵、暗牆）和雨遮花台平台台階坡道，牆面與樓上照舊由 D 的外觀做；暗牆往外挪一點避免跟牆皮打架
- `frontend/src/buildings/dormFeatures.ts`：拿掉舊的 D 入口（雨遮、門、綠籬花台、平台台階坡道、入口廣場）與只給它用的常數／貼圖（`D_WING`、`D_CANOPY`、`D_DOORS`、`dBand`、`noticeBoard`、`addDormDCanopy`）；`D_CORNER` 留給不長樹的範圍
### 2026-11-25（前端：學生宿舍B 三道圍牆與門照平面圖紅線＋照片）— 分支 `feat/dorm-c-yard-walls`
- 需求：一樓平面圖紅線是圍牆位置；照片 A、B、C 三道圍牆（C 照片糊，推算）
- `frontend/src/campus/dormYard.ts`：三道 L 形圍牆，平面圖紅線換算到校園、端點貼到建築轉角——門在較長那段（`DORM_GATES` 用 `ends`），短段放 `WALL_STUBS`。A（西，B2–B3，腳踏車停車場旁）：同款門樓、藍色門會開；C（東北，B1–B3）：跟 A 同款（推算）；B（東南，B1–B2）：新 `GateMark.barred`——沒有門樓，兩根奶油色墩（灰色帽）夾一樘 3 m 藍色鐵柵雙開門（固定），兩側同款花磚牆
- 使用者再調整：圍牆不要全白——三道的短段改成 `LATTICE_STUBS`，跟門那段同一款（奶油色牆、灰色牆基與壓頂），短的 1 片、長的 2 片紅花磚
### 2026-11-25（前端：學生宿舍B1 雨遮在花圃正上方開口）— 分支 `feat/dorm-c-yard-walls`
- 需求：花圃的正上方是空的
- `frontend/src/buildings/dormCFacade.ts` site B：雨遮板改成繞過花台——外框沿花台不貼牆的那幾個邊走，花圃露天；開口一圈混凝土邊梁
### 2026-11-25（前端：學生宿舍B1 花圃、門、無障礙坡道照平面圖比例重建）— 分支 `feat/dorm-c-yard-walls`
- 需求：重新看平面圖建花圃；紅色標記是門、藍框是無障礙坡道，照平面圖比例；使用者答：門只做外觀（不會開）、花台牆矮的約 0.4 m、坡道門邊高往外端降到地面
- `frontend/src/campus/customFacades.ts` `DORM_B_SPECS.corner`：照平面圖（1 px ≈ 4.4 cm）量出 `doors`（兩樘門中心）、`platform`（雨遮下平台繞開坡道切兩塊凸多邊形）、`steps`（三段外緣，第三段到坡道外緣為止）、`ramp`（wallHigh／wallLow／outerLow：沿東邊那面牆、門旁邊到牆外端、寬約 1.2 m、長約 3.7 m）；雨遮外形照平面圖（左側直段到坡道外緣）
- `frontend/src/buildings/dormCFacade.ts` site B：雨遮下牆面改成照門的位置排——門那格 2.5 m 藍白鐵柵雙開門（只做外觀）＋墩上白色公告板，其他段平均分成鐵網格柵格；花台緣石 0.4 m、灌木鋪滿約 1 m 高；台階只沿 `steps`；無障礙坡道照 `ramp` 做斜坡（凸包碰撞體）、外緣緣石＋藍色扶手；拿掉原本沿東面牆往北的坡道
### 2026-11-25（前端：學生宿舍B1 花圃照照片重做）— 分支 `feat/dorm-c-yard-walls`
- 需求：對照前面的照片重新建模花圃
- `frontend/src/buildings/dormCFacade.ts` site B：花台緣石降到 0.25 m；深綠灌木改成鋪滿整個六角花台（0.42 m 格點、點在多邊形內才放），貼著後面的斜牆，一大團約 1.3 m 高、頂面參差不齊、稍微蓋過緣石，三種深綠
### 2026-11-25（前端：學生宿舍B1 內轉角改成斜切）— 分支 `feat/dorm-c-yard-walls`
- 需求：平面圖紅框右下角（入口內轉角）是斜的
- `frontend/src/campus/customFacades.ts`：B1 外環 14 點（內轉角換成一道約 2.9 m 的斜牆，六角花台貼著它）；`corner.at` 改成斜牆兩端、`canopy` 貼牆那側跟著斜（前三個邊是外緣）
- `frontend/src/buildings/dormCFacade.ts` site B：斜牆一樓退縮暗牆＋鐵網格柵、兩側墩、上面一道梁，樓上每層一扇窗；`atCorner`／雨遮外緣／坡道方向改用斜牆中點
### 2026-11-25（前端：學生宿舍B1 門、花圃、無障礙坡道照近照修）— 分支 `feat/dorm-c-yard-walls`
- 需求：門、花圃、無障礙坡道的地方怪怪的（兩張近照）
- `frontend/src/buildings/dormCFacade.ts` site B：鐵柵門改成真的雙開門——兩扇各自外框＋直欄＋上下橫檔、中間白色門閂盒，退進門洞、後面暗的門廳（碰撞體擋住）；花圃改成一團低矮濃密不規則的深綠灌木（低多邊形小團，不是圓球）；無障礙坡道改成從雨遮東端沿東面牆往北下降（先一段跟平台同高的平台、再斜坡），外緣緣石＋藍色扶手（兩道扶手、立柱，平台段水平、坡道段斜），那一端的簷口外不做台階；原本從台階往外伸的扶手拿掉
- `frontend/src/campus/customFacades.ts`：`DORM_B_SPECS.corner.ramp`（沿哪面牆、長、寬）
- 使用者再調整：門跟左邊一格牆交換（從外面看）——雨遮下兩面牆的鐵柵門各往左移一格
### 2026-11-25（前端：學生宿舍B1 入口細節照街景照修）— 分支 `feat/dorm-c-yard-walls`
- 需求：B1 入口再修細節（兩張近照）
- `frontend/src/buildings/dormCFacade.ts` site B：B1 一樓的窗全換成橘咖啡色鐵網格柵（`screen`，混凝土框）；雨遮下兩面牆改成每 ~2.5 m 一根方形混凝土墩、墩間退縮的暗牆，每面一格藍白鐵柵雙開門（旁邊墩上白色公告板）、其他格鐵網格柵，墩上一道梁；雨遮簷口加厚到約 1.35 m、「B」放大；花台改成矮緣石＋一叢深綠灌木；藍色扶手改成從平台沿台階右端往下斜的扶手；`dormCFacadeTreeFree` 加 B1 入口（雨遮外 4 m 不長樹）
### 2026-11-25（前端：學生宿舍B1 照街景照與一樓平面圖紅框重新建模入口轉角）— 分支 `feat/dorm-c-yard-walls`
- 需求：B1 外側照街景照修正對應平面圖；再補一樓平面圖紅框（街景照拍的就是這塊），照平面圖數字比例重新建模
- `frontend/src/campus/customFacades.ts`：B1 外環照一樓平面圖（2720 × 2720，340／680／510 分格）重描成 13 點——兩翼之間 12.4 × 11.9 m 的內凹轉角（平面圖左上，實際東南）、對角的斜切牆、左下樓梯間；同一個平面圖→校園轉換，B2、B3 不動；`DORM_B_SPECS.corner`：`at` 轉角、`canopy` 雨遮（平面圖雙線：直段＋斜的正面＋直段，空出外角三角）、`planter` 轉角裡的六角形花台；B1 不做紅花磚陽台、招牌「B」
- `frontend/src/buildings/dormCFacade.ts` site B：`corner` 入口——雨遮板、雨遮下平台（凸包碰撞體）、六角花台＋綠叢、雨遮外緣三段簷口、斜的正面大「B」、外緣兩階台階、右端藍色扶手；轉角兩面牆一樓整段暗的入口＋藍色鐵柵門＋咖啡色格柵
### 2026-11-25（前端：學生宿舍B 照一樓平面圖調整三棟外形與分布、外觀用 D 區那一套）— 分支 `feat/dorm-c-yard-walls`
- 需求：照 B 區平面圖調整整體宿舍，再把 D 區的宿舍模型（風格）套過去；使用者選「外形照平面圖＋D 的風格」；再補一樓平面圖：各棟相對位置就是實際分布；B 區圍牆、大門先不要做
- `frontend/src/campus/customFacades.ts`：`DORM_B`、`DORM_B_RINGS`（一樓平面圖描三棟外框，北朝下、1 px ≈ 8.5 cm，三棟一起用同一個旋轉 −10.7°＋平移，擬合三棟中心跟 OSM 差 0.5 m 內；B1 八角形＋斜角入口、B2、B3）、`DORM_B_SPECS`（招牌、朝中庭入口的牆）、B 的 `CUSTOM_FACADE_EDGES`
- `frontend/src/campus/campusFixes.ts` `reshapeDormB`（main.ts 在 copyDormCToD 之後）：換外環、三棟 sealed（不做室內）
- `frontend/src/buildings/dormCFacade.ts` `createDormCFacade(..., 'B')`：每面洗石子＋牆基＋簷口；長牆每 3.4 m 一根壁柱、樓上每層兩排棕框窗帶＋冷氣、一樓深色窗；短牆（樓梯間）一列深框窄窗；朝中庭的入口：紅花磚陽台、玻璃門廳、B1／B2／B3 招牌、台階
- `frontend/src/campus/dormYard.ts`：B 區前門、後門、B1–B2 之間的牆都拿掉（使用者：圍牆大門之後再說）
### 2026-11-24（前端：整個 C 區的配置複製到 D 區）— 分支 `feat/dorm-c-yard-walls`
- 需求：C 區配置複製到 D 區；D 入口雨遮那塊不要動；不複製室內，只要外觀，門進不去
- `frontend/src/campus/customFacades.ts`：`DORM_D`（D 三棟＋南棟兩翼新 id）、`dormCToD`／`DORM_C_TO_D_MATRIX`（C → D 鏡射：旋轉取三棟一起擬合，平移讓 C1 宿服中心斜牆中點落在 D 入口斜牆中點）、`dormDEdge`；D 的 `CUSTOM_FACADE_EDGES`、`STYLE_ALIAS`、南棟中段陽台／門廳開口（`FacadeOpening.fromEnd`，`chunkBuilder.ts` 支援）
- `frontend/src/campus/campusFixes.ts` `copyDormCToD`（main.ts 在 splitDormC 之後）：D 三棟外環換成 C 對應那棟鏡射過來的外環（反轉頂點順序），C3 三塊 → D 南棟三塊；層數照 C、全部 sealed
- `frontend/src/buildings/dormCFacade.ts` `createDormCFacade(..., 'D')`：同一套外觀整組套鏡射矩陣、碰撞體一起鏡射（`site2`／`siteYaw`），招牌改 D1、D2、D3（鏡像畫）；`dormCFacadeTreeFree` 加 D
- `frontend/src/campus/dormYard.ts`：`DORM_GATES` = C 的三道門＋鏡射到 D 的同款（`site: 'D'`，前門廣場用 `D_FRONT`）；拿掉 D 原本兩道感應門與 D1–D2 素面牆；`WALL_STUBS`、清樹範圍加 D
- 使用者再調整：D 棟外面色調改成一樣的風格——D 入口那三面也貼 C1 宿服中心上方那套（洗石子、樓上窗帶／深凹開口），雨遮、門、台階照舊在前面（拿掉 `DORM_D_KEEP_C1_EDGES`，D 東棟 `CUSTOM_FACADE_EDGES` 全部邊）
- `frontend/src/buildings/dormFeatures.ts`：D 入口雨遮錨點改到新外環（斜牆 edge 2、北翼 edge 1，`D_CORNER` 牆線重算）
### 2026-11-24（前端：學生宿舍C C2 背面照照片重做、C1–C2 側門位置調整）— 分支 `feat/dorm-c-yard-walls`
- 需求：C2 背面照照片重新建模，並調整 C1–C2 之間門的位置
- `frontend/src/buildings/dormCFacade.ts` `C2.back`（edge 6）：洗石子（色調跟 C2 正面一樣，使用者；照片是淺綠磁磚但不用）、壁柱每 `bay` 一格；每層每格凸出的陽台矮牆（外掛冷氣）、後面一扇窗、橫楣、一排小窗；一樓牆腳紅色花磚帶＋咖啡框窗；東端洗石子樓梯間（`tower` 寬 4.2、凸出 1.6 m），正面偏左一列窄窗、一樓暗的出入口
- `frontend/src/campus/dormYard.ts` `GateMark.shift`（門樓中心往 `ends[1]` 移幾 m）；C1–C2 側門的牆改從 C2 樓梯間正面東角接到 C1 西面（ends [[-4.24, 354.6], [2.69, 354.5]]），`shift: 0.9`——門樓靠 C1
### 2026-11-24（前端：學生宿舍C 宿服中心兩側對稱）— 分支 `feat/dorm-c-yard-walls`
- 需求：以宿服中心為中心，另一邊也一樣、對稱
- `frontend/src/buildings/dormCFacade.ts` `C1.svcMirror`（edge 9，南翼朝東那面）跟 `svcBack` 共用同一套、左右鏡射（窄窗列在靠斜角那端）；edge 9 從 `southLike` 移除（現在 [10, 6]）
### 2026-11-24（前端：學生宿舍C 宿服中心上方照照片重做）— 分支 `feat/dorm-c-yard-walls`
- 需求：宿服中心上方的房間照照片重新建模
- `frontend/src/buildings/dormCFacade.ts` `C1.svcBack`（edge 7，北棟朝南那面）：靠斜角一條窄窗列，其餘 `svcBays` 三格，每層寬窗帶＋上下深混凝土橫帶、格間壁柱、窗下冷氣；`C1.svcDiag`（edge 8，小斜牆）：每層一個深凹開口（暗內牆、窗、冷氣）疊成一列；一樓被服務中心擋住不做
### 2026-11-24（前端：學生宿舍C C1 東側填平成一個平面）— 分支 `feat/dorm-c-yard-walls`
- 需求：C1 東側北段沒有凹進去，是一個平面（跟南面一樣）
- `frontend/src/campus/campusFixes.ts` `sealBuildings`：C1 外環東北角凹口（OSM vertex 6、7）拿掉——北面（5 → 6）延伸到東面（8 → 9）那條線上，交點取代 vertex 6、7、8；外環從 14 點變 12 點，對不上 OSM 形狀就不動
- `frontend/src/buildings/dormCFacade.ts` `C1.ring` 改成新外環；edge 編號往前移：`blank` [0, 2, 4]、`southLike` [10, 9, 6]（東面整面 edge 6）
- `frontend/src/campus/customFacades.ts` C1 edges 0–11；`frontend/src/buildings/dormFeatures.ts` 宿舍服務中心錨點 C1 edge 9 → 7
### 2026-11-24（前端：學生宿舍C C1 東側改成跟南面一模一樣）— 分支 `feat/dorm-c-yard-walls`
- 需求：C1 右面那一側（東側）跟靠 C2 那一側（南面）完全一樣
- `frontend/src/buildings/dormCFacade.ts` `C1.southLike`（edge 12、11、8）：同一套——大部分素面、中間偏左一列窄長窗（`southColumn` 以牆長比例定位）、一樓偏右一扇上下兩排寬窗（`southGround` 比例）；取代 `sideS`、`sideE`／`eastColumn`
### 2026-11-24（前端：學生宿舍C C1 南面照照片重做）— 分支 `feat/dorm-c-yard-walls`
- 需求：C1 南面（朝 C2 側門那面）照照片修
- `frontend/src/buildings/dormCFacade.ts` `C1.sideS`（edge 12）：大部分素面；偏西一列窄長窗（2F 以上每層一扇，`southColumn`）、一樓偏東一扇寬的上下兩排窗（`southGround`）
### 2026-11-24（前端：學生宿舍C C1 東側照照片重做）— 分支 `feat/dorm-c-yard-walls`
- 需求：使用者給 C1 東側的遊戲截圖與街景照片
- `frontend/src/buildings/dormCFacade.ts` `C1.sideE`（edge 8）：大部分素面，靠南端一列窗（`eastColumn`，每層一扇深框窗，一樓上下兩排）；北邊退縮的 edge 6 改素面（`blank`）。正面不變
### 2026-11-24（前端：學生宿舍C C1 北側照側面照重做）— 分支 `feat/dorm-c-yard-walls`
- 需求：C1 另一邊的側面照片（朝 C3／前門那面），不要動到正面
- `frontend/src/buildings/dormCFacade.ts` `C1.sideN`（edge 5）：從東端起樓梯間每層一扇窄高窗（`stairW`）、壁柱分格每層一排深框窗＋冷氣（到 `rowsEnd`）、靠塔那段每層一條深的內凹橫窗帶；一樓上下兩排窗；牆基 1.8 m（`tallPlinthEdges` 加 5）。正面（edge 2、3、4）不變
### 2026-11-24（前端：學生宿舍C C1–C2 之間改成打不開的門樓、C2 東側素面）— 分支 `feat/dorm-c-yard-walls`
- 需求：C1 與 C2 中間圍牆的照片——同款門樓＋花磚牆，門打不開；C2 靠近 C1 的側面是純牆面
- `frontend/src/campus/dormYard.ts`：`CLOSED_GAPS` 拿掉 C2–C1 那道素面牆，改成 `DORM_GATES` 的「學生宿舍C C1–C2 側門」（`portal`＋新的 `locked`）：奶油色門樓、黃銅圓燈、花磚牆，開口裡固定一扇白色方格鐵門、碰撞體一直擋著，沒有感應開門
- `frontend/src/buildings/dormCFacade.ts` `C2.plain`：加 edge 5（靠 C1 的東側）——素面
### 2026-11-24（前端：學生宿舍C C2 照照片重新建模）— 分支 `feat/dorm-c-yard-walls`
- 需求：C2 照片，重新建模
- `frontend/src/buildings/dormCFacade.ts`：C2 外皮（`C2` 常數，OSM 296668592，5 層）：面向中庭的中間凸出塊（edge 2）壁柱分三格——中間內凹陽台（背牆深色、紅色花磚、白柱與管柱、細欄杆、每層樓板帶），左右每層上下兩排棕框窗＋冷氣；一樓三格玻璃＋綠色踢腳板、上方「C2」（`letterSign` 取代 `letterC1`）；門前平台＋兩階台階（含平台三階高）、左右矮牆、左邊盆栽、右邊藍色扶手。兩翼與其他長牆：壁柱、每層兩排棕框橫窗、一樓深色窗＋牆基；短的轉折牆素面
- `frontend/src/campus/campusFixes.ts` `sealBuildings`：C2 也封起來（外觀整個交給手工外皮，舊的自動入口沒地方放；故事不用它的室內）
- `frontend/src/campus/customFacades.ts`：`DORM_C.c2`；`CUSTOM_FACADE_EDGES` 列入 C2 全部 10 邊
### 2026-11-24（前端：學生宿舍C C1 西北側照側面照重做、正面兩塊量體素面）— 分支 `feat/dorm-c-yard-walls`
- 需求：C1 側面（陽台塔右手邊）照照片改；使用者回報正面跑掉（正面照：塔兩邊量體面向廣場都是素面）
- `frontend/src/buildings/dormCFacade.ts` `C1`：edge 2、4（塔兩邊量體的正面）素面＋牆基；`side`（edge 1）一轉過角就是內凹直條每層一扇深框窗（使用者：側面跑掉，直條要貼著轉角），後面每層一排深框窗、部分冷氣；整面一樓上下兩排窗（`twoBands`）；edge 1、2 牆基 1.8 m（`tallPlinth`）；edge 0（凸出那塊的側面）一般牆面（使用者紅框）
- `frontend/src/campus/dormYard.ts` `cFrontApproach`：拿掉門旁那面（edge 4）的玻璃門（正面照沒有）
### 2026-11-24（前端：學生宿舍C C1 照照片重新建模、移除內部）— 分支 `feat/dorm-c-yard-walls`
- 需求：C1 照片重新建模，並移除 C1 的內部建模
- `frontend/src/campus/campusFixes.ts` `sealBuildings`：C1（OSM 296668595）設 `sealed`、4 層 14.4 m（照片；OSM 是 5 層 18 m）——不產生室內、沒有門
- `frontend/src/campus/customFacades.ts`：`DORM_C.c1`／`c1Levels`；`CUSTOM_FACADE_EDGES` 列入 C1 全部 14 邊（程序立面細節略過、不放關著的門）
- `frontend/src/buildings/dormCFacade.ts`：C1 外皮（`C1` 常數）：面向前門廣場的斜面（edge 3）中間凸出的多邊形陽台塔——2F 以上每層樓板＋兩側矮牆、正面整片紅色花磚、白柱，塔頂高出屋頂；一樓縮進去兩根柱子、2F 樓板上藍綠色「C1」；兩塊量體面向廣場的短牆（edge 0、2、4、7）素面；其他各面每層一排混凝土框的窗、牆腳深灰牆基
- `frontend/src/campus/dormYard.ts` `C_FRONT`：入口平台延長到整個斜面（`end` 7.0，台階在陽台塔正前方）；大廳玻璃改照 `shop` 範圍放在塔下，加綠色踢腳板
### 2026-11-24（前端：學生宿舍C 後門（C2–C3 圍牆）照照片重做、門跟前門同款）— 分支 `feat/dorm-c-yard-walls`
- 需求：C3 與 C2 中間圍牆的照片，重新建模；門的樣式跟前門一樣
- `frontend/src/campus/dormYard.ts`：`學生宿舍C 後門` 改用 `portal`（奶油色門樓、黃銅圓燈、淡藍色雙開門、花磚牆、灰色牆基與壓頂）；`a`／`b` 對調讓 `a` 在中庭側（門往中庭開）。`GateMark` 新增 `approach`（只有前門：中庭的步道、廣場、平台，原本綁在 `portal` 上）與 `firePipe`（後門：牆腳外側紅色消防水管＋小托座、門外水泥步道）
- 使用者：前門跟後門只有門那一扇會開闔，藍色柵欄那一半不會動——`portal` 門只有左邊平板門會轉開；右邊欄杆固定、有自己的碰撞體一直擋著；感應範圍與開門時解除的擋板都只算門那一半
### 2026-11-24（前端：學生宿舍C 西翼西面北端改純牆面）— 分支 `feat/dorm-c-yard-walls`
- 需求：西翼西面靠北的那一段（1 樓紅花磚、樓上一列窄窗）是純牆面
- `frontend/src/buildings/dormCFacade.ts`：`side` 版型（只用在西翼西面）北端一格改 `blank`（素面牆＋牆基），其餘窗戶不變
### 2026-11-24（前端：學生宿舍C C3 背面照照片重新建模）— 分支 `feat/dorm-c-yard-walls`
- 需求：使用者給 C3 背面（北面）照片，重新建模背面
- `frontend/src/buildings/dormCFacade.ts`：新增背面外皮（`BACK` 尺寸、`EDGES.back*` 九段牆）：淺灰素面牆基、約 3.4 m 一根壁柱；1 樓棕色菱形鐵窗花（不透明貼圖 `diamondMesh`）＋一排棕框窗；樓上每層窗台、上下兩排棕框橫窗（`stripWindow`）、混凝土遮陽、部分窗台冷氣、白色落水管；兩端短牆當樓梯間（每層一扇高窗）
- `frontend/src/campus/customFacades.ts` `CUSTOM_FACADE_EDGES`：三塊的北面各邊都列入（中段 0、1、9；東翼 0–2；西翼 3–5）——程序立面細節略過，封閉建築的自動「關著的門」也不會再落在北面（照片背面沒有門）
### 2026-11-24（前端：學生宿舍C 戶廳窗改單純一片玻璃、移到凹口開口正中）— 分支 `feat/dorm-c-yard-walls`
- 需求：戶廳窗戶造型怪怪的；單純窗戶就好，不要紗窗、不要看起來能開的
- 原因：2 樓交誼廳窗在東側凹口牆的正中，東半邊正對東翼的牆，從室內看出去左邊一大塊是洗石子牆
- `customFacades.ts` `DORM_C_HALL_2F` a0/a1 改 2.53–4.93（往西 1.1 m）；`dormCUnit.ts` `DORM_C_LIVING_WINDOW` 改 [17.5, 19.9]；`dormCFacade.ts` 東側戶廳各層窗改照 `DORM_C_HALL_2F` 置中（上下層對齊），`windowAt` 加 `plain`：2 樓這扇只有外框；`dormCUnitDecor.ts` 室內窗框拿掉直櫺與橫檔
### 2026-11-24（前端：學生宿舍C C2–C3 後門圍牆照平面圖移位）— 分支 `feat/dorm-c-yard-walls`
- 需求：依 C 區平面圖調整宿舍圍牆，特別是平面圖右側 C2 與 C3 相連的那道牆
- 平面圖與遊戲方向相差 180°（圖右＝遊戲西）。前門牆（C1–C3）與南側 C1–C2 封牆原本就對；後門牆原本從兩棟中間（x≈-33）穿過，改沿外側邊線
- `frontend/src/campus/dormYard.ts`：`學生宿舍C 後門` 的 `ends` 改成 C3 西翼西南角外 (-44.47, 323.98) → C2 西北角 (-41.0, 347.1)，門在中間；新增 `WALL_STUBS` 補 C3 西翼牆角到圍牆起點的短牆；`CLOSED_GAPS` 迴圈改為先收集 `plainWalls` 再一起產生
- C3 西翼與中段的分界原本從北面頂點 2 斜拉到南面頂點 16，中段比西翼高一層，4 樓西牆看起來斜斜的（使用者：平面圖中沒有斜斜的）。`campusFixes.ts` `splitDormC` 新增點 `B`（西翼內側牆面 16→17 的延長線與北面 1→2 的交點），`customFacades.ts` `DORM_C_PIECES`：中段 `[…, 16, 'B']`、西翼 `[16, 17, 18, 19, 0, 1, 'B']`——分界變成直的；邊號不變（中段多一條 B→2 的北面短牆，在最後）
### 2026-11-24（前端：學生宿舍C 寢室上下床改在樓梯旁）— 分支 `fix/dorm-c-front-gate`
- 需求：上床下床改為靠近樓梯
- `frontend/src/buildings/dormCUnit.ts` `dormCRoomBeds`：每張上鋪多一個 `ladder`——該側樓梯櫃前走道上的梯腳（靠窗那張在樓梯靠窗側、靠門那張在靠門側）
- `frontend/src/main.ts`：`dormBedLadder`；寢室上鋪的「躺上床」提示改在梯腳 0.9 m 內出現（不再看床的位置），下床（E 或移動鍵）站回梯腳
- 測試：`tsc --noEmit`、`vite build` 通過；新遊戲在寢室 4 床上醒來，下床站在東側樓梯腳；走回梯腳出現「E 躺上床」，按 E 躺回去（暫時除錯碼已移除）

### 2026-11-24（前端：遊戲出生點改在學生宿舍C 寢室 4）— 分支 `fix/dorm-c-front-gate`
- 需求（附截圖）：最右邊那間寢室（寢室 4）設為遊戲出生點
- `frontend/src/main.ts`：`startPoint()`——寢室 4 門內 1.7 m、面向窗（地底寢室那棟）；新遊戲、「回到起點」、沒設自訂重生點時的重生都用它（沒有寢室資料時退回 C 棟中庭）；`teleport` 先對所有手工建築呼叫 `update`，讓目的地的室內（寢室在 90 m 外會卸載）先載入再落地；開場也先載入出生點附近的室內
- 再修（使用者：開新遊戲還是從原本的地方開始）：新遊戲的劇情一開始會把人放到「學生宿舍C」的床上，原本只找得到南棟（舊故事寢室）的生成家具床，而且偏好下鋪——`dormCUnit.ts` 新增 `dormCRoomBeds`／`DORM_C_LOFT_TOP`（四間寢室各四張上鋪的位置與床頭方向），`main.ts` 把它們做成床位（`dormBeds`）：靠近時可按 E 躺上去，`putInBed` 先找 15 m 內的寢室床，所以新遊戲直接在寢室 4 的床上醒來
- 測試：`tsc --noEmit`、`vite build` 通過；從 200 m 外用「回到起點」傳回寢室 4，站在地板上（y −20）、面向窗；清除進度開新遊戲，躺在寢室 4 靠門那座上鋪（y −17.94）

### 2026-11-24（前端：學生宿舍C 交誼廳窗戶看得到外面）— 分支 `fix/dorm-c-front-gate`
- 需求：戶廳（交誼廳）的窗戶要看得到外面
- `frontend/src/campus/customFacades.ts`：`DORM_C_HALL_2F`——中段東側退縮戶廳那面（edge 3）2 樓窗的位置把外殼牆挖開
- `frontend/src/buildings/dormCFacade.ts`：東側戶廳 2 樓那扇窗的外皮挖洞、玻璃改透明（`windowAt` 多一個玻璃材質參數）；其他樓層照舊暗玻璃
- `frontend/src/buildings/dormCUnit.ts`：`DORM_C_LIVING_WINDOW` x 18.6–21.0，交誼廳前牆在那段開口
- `frontend/src/buildings/dormCUnitDecor.ts`：交誼廳原本兩排貼圖窗拿掉，改成真的窗：開口上下補牆與碰撞、室內側深色窗框（四格直框＋一道橫框，看起來像照片的上下兩排）
- 測試：`tsc --noEmit`、`vite build` 通過；從交誼廳看得到中庭與對面大樓，從外面看得到交誼廳裡面（暫時除錯碼已移除）

### 2026-11-24（前端：學生宿舍C 交誼廳照照片重新布置）— 分支 `fix/dorm-c-front-gate`
- 需求（附交誼廳照片）：移除戶廳所有家具，改成照片的樣子
- `frontend/src/buildings/dormCUnitDecor.ts` 交誼廳：拿掉電視、茶几、布沙發、餐桌凳子、公告欄、鞋櫃、飲水機；改成照片——窗牆上下兩排深框窗、一套厚實松木沙發（三人座背靠窗、西側兩人座、東側單人座，扶手粗木塊、背板有直條）圍著木座玻璃面茶几，窗角一張邊桌放電話、旁邊白色暖氣機，天花吊扇＋日光燈，東牆一張牛皮紙、開關面板；地板改米色磨石子
- 也在這一輪（尚未 commit 的前幾項）：曬衣間天花縫加梁、兩端牆角補牆、鏡頭擋在天花下、2 樓花磚旁衣架拿掉、門改靠端牆開、洗手台整段加深、牆面材質統一
- 測試：`tsc --noEmit`、`vite build` 通過；從兩個角度看過交誼廳（暫時除錯碼已移除）；沒有實際走路測試

### 2026-11-23（前端：學生宿舍C 曬衣間天花／牆破圖、拿掉窗邊衣架）— 分支 `fix/dorm-c-front-gate`
- 需求（附截圖）：曬衣間靠陽台那邊破圖
- 原因：曬衣間天花（3.0 m）與陽台天花（3.35 m）在陽台後牆線（y 13.4–13.58）之間有一條縫，中段大樓是空殼，從縫看上去是天空
- `frontend/src/buildings/dormCUnitDecor.ts`：沿那條線加一根橫梁（從曬衣間天花到 3.52 m、y 13.25–13.64），把縫封起來（照片上那裡本來就有梁）
- 再修（使用者：左右兩邊的牆壁也破掉了）：第三人稱鏡頭會升到曬衣間／陽台天花上方，天花只有朝下的一面，從上面看房間像沒有屋頂、牆頂露出來——加實心擋板把鏡頭擋在兩個天花下面（曬衣間天花上 0.65 m、陽台天花處），曬衣間天花上再蓋一層不透明的板；陽台的天花本身就是實心板
- 再修（使用者：這裡還是破圖，另一邊也是）：曬衣間兩側牆與陽台兩端牆在舊後牆線（y 13.4–13.58）沒接上，留一條直縫看到外面——兩端各補一段實心牆（全高、含碰撞）
- 再調整（使用者：門換到另一邊開、洗手台延伸到兩邊並加深、牆壁材質一樣，另一邊也是）：後牆兩扇門都開著、靠端牆那側為鉸鏈（西門後面是深色門洞），門往內移讓出洗手台；兩端洗手台從後牆一路到前面矮牆、深 0.8 m、五個水龍頭；兩端牆整段同樣材質（1.3 m 以下白磁磚、以上白粉刷，陽台段到陽台天花），後牆也貼白粉刷（避開通工作室的門與窗）；工作室門移到 x 9.8–11.2 讓開東端洗手台
- 再調整（使用者：窗戶旁邊的衣架也移除）：`dormCFacade.ts` `laundryRoom` 2 樓不畫花磚旁的不鏽鋼曬衣架（3、4 樓照舊）
- 測試：`tsc --noEmit`、`vite build` 通過；從截圖的角度看過，看不到天空；從天花上方看是實心板；3 樓陽台地板沒有被蓋到（暫時除錯碼已移除）

### 2026-11-23（前端：學生宿舍C 曬衣間寬度對齊陽台窗、拿掉中間曬衣架）— 分支 `fix/dorm-c-front-gate`
- 需求：曬衣間的範圍跟窗戶（陽台花磚開口）一樣，不要延伸；拿掉曬衣間中間的衣架
- `frontend/src/buildings/dormCUnit.ts`：`cloth` 改成 [4.24, 9.6, 12.24, 13.4]，內牆面剛好在陽台兩端牆（x 4.34–12.14），深度不變；分兩塊矩形避免消防栓
- `frontend/src/buildings/dormCUnitDecor.ts`：拿掉室內中間兩座不鏽鋼曬衣架；西下窗改放在工作室窗西邊；天花鋼架與燈照新寬度排（陽台前面的曬衣架照舊）
- 測試：`tsc --noEmit`、`vite build` 通過；從陽台往後牆看過（暫時除錯碼已移除）；沒有實際走路測試

### 2026-11-23（前端：學生宿舍C 曬衣間照照片布置，維持上一版比例）— 分支 `fix/dorm-c-front-gate`
- 需求（附 4 張曬衣間照片）：曬衣間的架構長這樣，重新建模；中途試過縮回陽台寬，使用者要維持上一版的比例、不要調整範圍
- 範圍維持上一版：曬衣間 [0.2, 9.6, 12.2, 13.4]（12 × 3.8 m＋陽台）、工作室 [7.8, 6.5, 12.2, 9.6]＋北段、工作室窗 x 8.0–9.2、曬衣間↔工作室門 `clothDoor` x 9.95–11.35
- `frontend/src/buildings/dormCFacade.ts` `laundryRoom`：2 樓不畫水槽、隔間、洗衣機、天花曬衣桿（後牆、門、窗原本就不畫），改由室內裝飾畫
- `frontend/src/buildings/dormCUnitDecor.ts`：曬衣間照照片布置——兩端牆白磁磚＋整條磁磚洗手台四個水龍頭（東端一路接到陽台端牆）；後牆兩端棕色門（東門開著通工作室、西門關著）＋深色門框、門內側白色矮隔間、各兩台洗衣機（靠隔間那台墊高）、下窗（東＝工作室的透明窗、西對稱暗玻璃）與上排暗窗；深藍曬衣鋼架、兩座不鏽鋼曬衣架
- 測試：`tsc --noEmit`、`vite build` 通過；看過後牆與側面（暫時除錯碼已移除）；沒有實際走路測試

### 2026-11-23（前端：學生宿舍C 2 樓照平面圖放大、交誼廳對齊紅框）— 分支 `fix/dorm-c-front-gate`
- 需求：寢室已經拿掉了（改傳送），把戶廳照平面圖放大；不要自己延伸戶廳——紅框（退縮的戶廳那一格）就是戶廳的範圍，對齊、不要伸到旁邊
- `frontend/src/buildings/dormCUnit.ts`：橫向讓交誼廳剛好填滿退縮戶廳那一格（x = 16.55 + 0.02875·(px − 397)，寢室 1 因此落在陽台右邊那扇窗後面），縱向每像素 0.045 m、交誼廳前緣在戶廳窗（y = 11.2 − 0.045·(522 − py)）；只蓋走廊（3.65 × 2.9 m）、雜物間（比草圖寬，往西到陽台門）、交誼廳（5.75 × 10.1 m，從戶廳窗一路到後牆）；寢室 1–4 與浴室的門／黑幕照草圖的 1/4 圓；大門在交誼廳東牆
- `frontend/src/buildings/dormCUnitDecor.ts`：交誼廳照新大小重排（電視、茶几、沙發、北側餐桌四凳、北牆公告欄、鞋櫃、飲水機、大窗、四盞燈）
- 再調整（附截圖與工作室照片）：交誼廳西牆縮到紅線（只留 y 6.5–11.2，走廊往南加深到 6.5，跟交誼廳的開口變寬）；雜物間（工作室）的門改到走廊南牆西端（紅框，x 13.0–13.9），雜物間改成 [10.3, 6.5, 14.2, 13.45]；裡面照照片：門口深色門框、淺木門開著靠在牆邊、上方深色百葉、門旁灰色電箱；室內深色地磚、白牆、西牆整排白磁磚檯面＋三個水龍頭＋磁磚擋水牆、南牆一扇深框窗、通往陽台的門洞也加深色框與百葉；雜物間分成兩個長度 < 6 m 的矩形，避免生成器在裡面掛消防栓
- 再調整（使用者：整個戶廳範圍太寬，縮小一點，包含走廊）：交誼廳與走廊的北牆一起從後牆（y 1.1）拉到 y 3.6——交誼廳 5.75 × 7.6 m、走廊 3.65 × 2.9 m；寢室 2–4 的門、浴室黑幕跟著北牆移；餐桌往南移、燈重排；交誼廳與走廊的開口只在兩者重疊的那段
- 再調整（附 cloth／work／bath 草圖，藍線是門；使用者：廁所的黑幕太小，連曬衣間的位置重新建模）：工作室改成 L 形——陽台正後方一大塊（南牆門洞通陽台），西側再往北一塊（放鐵架）；走廊往西延伸 1.2 m 成為草圖上的小通道，通道南側是工作室的門、北側是浴室黑幕（黑幕加大到 1.05 × 2.45 m）；浴室在它們後面（仍是傳送）；電箱移到通道旁；工作室的窗移到陽台門西邊
- 再調整（使用者：曬衣間還是只有陽台那樣，工作間也不是平面圖的比例）：照 cloth／work／bath 草圖的比例重做（草圖轉 180°：上＝正面、左＝東；橫向約 0.0125 m／像素、縱向 0.0141）——曬衣間是整片寬的室內洗曬間 [0.2, 9.6, 12.2, 13.4]（12 × 3.8 m），南牆沿陽台整段打開，`dormCFacade.ts` 2 樓陽台不畫後牆、木門、後牆窗，陽台就是曬衣間的前段；曬衣間裡洗衣機一排、西牆磁磚洗手檯三水龍頭、深藍曬衣鋼架、兩座不鏽鋼曬衣架、白磁磚腰牆；工作室 L 形 [7.8, 6.5, 12.2, 9.6]＋[7.8, 3.6, 10.8, 6.5]，往曬衣間的門洞（寬 1.4 m，深色框＋百葉）在東段、旁邊一扇鐵窗；走廊西端通道 x 10.8–12.2；曬衣間分三塊矩形避免消防栓
- 再調整（附工作室室內照片：黃色的是插座，左邊的窗看得到曬衣間）：工作室西牆的檯面改成照片——白磁磚平台（下面空的）、三排磁磚擋水牆、三個米色插座（拿掉水龍頭），一路接到窗那面牆；窗改成真的看得穿：工作室與曬衣間之間的牆在 x 8.0–9.2 開口（`DORM_C_WORK_WINDOW`，`open`），裝飾補上窗台下、窗上的牆與碰撞，深色框兩片透明玻璃；曬衣間那側的腰牆磁磚在窗下讓開
- 再調整（使用者：檯面延伸到牆壁、移除儲物架、檯面深一點）：工作室檯面沿整面西牆從北端牆一路到窗那面牆，深 0.8 m；拿掉北段的鐵架、紙箱、水桶拖把
- 中途試過讓交誼廳穿過共用牆進東翼（挖開中段 edge 2／東翼 edge 8 的 2 樓），使用者不要，已還原
- 測試：`tsc --noEmit`、`vite build` 通過；外面看退縮戶廳沒有東西穿出來；走廊西端看得到雜物間門與浴室黑幕；各門／黑幕的 E 提示位置對（暫時除錯碼已移除）

### 2026-11-23（前端：學生宿舍C 2 樓照平面圖重排、浴室也改傳送（黑幕））— 分支 `fix/dorm-c-front-gate`
- 需求（附標註圖）：格局跟平面圖還是不一樣；廁所也跟寢室一樣挪到別處用傳送，入口是黑幕對黑幕按 E；藍框（陽台右邊那扇窗）＝寢室 1，紅框（退縮的戶廳窗）＝交誼廳，盡量符合建築
- `frontend/src/buildings/dormCUnit.ts`：2 樓只剩走廊（沿寢室 1 與交誼廳北側）、雜物間（在走廊西端外側、往南一路到陽台）、交誼廳（紅框那格，北側一條接走廊，寢室 3、4 的門開在這裡，東牆大門）；寢室 1 那格（藍框）只有走廊南牆上的門；浴室搬到地底那棟（`DORM_C_BATH`，邊線要在 0.1 m 格上）。再調整（使用者：廁所門、雜物間門的位置跟平面圖不一樣；灰色 1/4 圓是門的位置）：照草圖每個 1/4 圓重排（橫向每像素約 0.032 m、縱向約 0.029 m）——走廊 x 11.8–15.9；浴室在雜物間北邊、伸到走廊西端上方，門（黑幕）在它南牆東端、開向走廊；雜物間門在東牆開向走廊西端、南牆開到陽台；寢室 2–4 的門在房間中間偏左，寢室 1 的門在右側；大門在交誼廳東牆（`roomDoors` 加 `curtain`）；雜物間變窄，拖把槽移到西牆（原本擋到陽台門）
- `frontend/src/buildings/dormCUnitDecor.ts`：`curtain`（黑幕：深色框、直條褶、橫桿）畫在走廊西端與浴室門口；浴室用地底樓高的框；交誼廳照新格局重排（電視、茶几、沙發、鞋櫃、北牆飲水機、大窗；餐桌會擋門，拿掉）；走廊變短、拿掉鞋櫃
- 測試：`tsc --noEmit`、`vite build` 通過；C3 門口按 E 到 2 樓交誼廳；走廊黑幕按 E 進浴室、浴室黑幕按 E 回走廊；從走廊穿過雜物間的門走到 2 樓陽台；看過浴室、走廊、交誼廳（暫時除錯碼已移除）

### 2026-11-23（前端：學生宿舍C 一戶搬到中段 2 樓、曬衣間＝正面 2 樓陽台、寢室改用傳送）— 分支 `fix/dorm-c-front-gate`
- 需求（附標註圖、平面圖）：整戶挪到 C3 正上方 2 樓紅框（花磚陽台＋右邊兩扇窗），走進曬衣間就是 2 樓陽台；空間不夠、寢室與戶廳都被壓小 → 寢室可以放到 C3 任何一處，靠近房門按 E 直接傳送進寢室；戶廳加大、照平面圖比例重排
- `frontend/src/buildings/dormCUnit.ts` 重寫：2 樓這戶（`source`，中段 296668596、`DORM_C_UNIT_FLOOR = 3.6`）平面座標＝正面（edge 5）立面座標（原點 vertex 6、`FRONT_Y = 14` 是正面牆線）；只有浴室、走廊（北牆三扇、南牆一扇寢室門，畫在牆上）、雜物間（南牆門洞 `balconyDoor` 通到真的 2 樓陽台 `balcony`）、交誼廳（加大：陽台右邊那扇窗後面＋退縮戶廳窗後面兩塊，整面跟走廊打通，東牆關著的大門）；四間寢室另成一棟 `rooms`（同一個平面轉換，4.2 × 8.0 m 並排，在地底 `DORM_C_ROOMS_FLOOR = -20`），`roomDoors` 記走廊上的門與寢室內的門
- `frontend/src/buildings/dormCUnitDecor.ts`：參數改吃 `DormCUnit`；`Frame.dy` 讓寢室在另一個樓高；寢室家具照舊（樓梯櫃在房深中間）；走廊牆上畫粉紅寢室門＋門牌；浴室（3 間廁所、東牆 2 洗手台＋鏡、2 小便斗＋百葉通風）、雜物間、走廊鞋櫃、交誼廳（電視、茶几、沙發、餐桌四凳、鞋櫃、飲水機、兩面大窗）照新尺寸；陽台補地板、矮牆、端牆、後牆碰撞；拿掉自己畫的曬衣間
- `frontend/src/buildings/dormCFacade.ts` `laundryRoom`：2 樓陽台東側木門改成真的門洞
- `frontend/src/main.ts`：多建一棟寢室（`unit.rooms`）；寢室門互動改成走廊 ↔ 地底寢室傳送（進去站在門內 1.7 m、面向窗）
- 測試：`tsc --noEmit`、`vite build` 通過；外觀沒有東西穿出中段外牆；C3 門口按 E 到 2 樓交誼廳；走到陽台（看得到花磚與中庭）；走廊按 E 進寢室 4、再按 E 回走廊；看過浴室、交誼廳、走廊（暫時除錯碼已移除）

### 2026-11-23（前端：學生宿舍C 寢室門改成畫在牆上的門＋按 E 進出）— 分支 `fix/dorm-c-front-gate`
- 需求（附照片）：門的樣子照照片、要跟牆壁貼齊；門片還是有縫 → 門不要做開關，人物靠近門時一樣按 E 進入房間
- `frontend/src/buildings/dormCUnit.ts`：寢室 1–4 的門洞拿掉（實心牆）；新增 `roomDoors`（門中心與朝走廊的法向）；雜物間改成 `corridor` 類型，門口只是門洞、沒有門片
- `frontend/src/buildings/dormCUnitDecor.ts`：寢室門畫在牆的兩面——粉紅色平板門、深色細邊、圓把手，完全貼平；門上黑色百葉通風口＋白色排風扇，門旁壁燈與開關
- `frontend/src/main.ts`：每扇寢室門兩側各一個互動點（「按 E 進入寢室 N」／「按 E 離開寢室 N」，半徑 0.9 m），淡出後站到門的另一側 1.7 m、面向前進方向
- 測試：`tsc --noEmit`、`vite build` 通過；遊戲裡從走廊按 E 進入寢室 4、再按 E 離開回走廊；看過門的兩面（暫時除錯碼已移除）

### 2026-11-23（前端：學生宿舍C 寢室窗戶改成上下兩排）— 分支 `fix/dorm-c-front-gate`
- 需求（附照片）：窗戶分兩部分——書桌上方一整面延伸到對面書桌；床頭上方一樣延伸到另一邊
- `frontend/src/buildings/dormCUnitDecor.ts` `room`：窗牆改成兩排橫向長窗（下排 0.82–1.6 m、兩側書桌之間；上排 2.02–2.52 m、牆到牆、在床頭上方），都有百葉；下排窗下一條窗台；冷氣移到上排窗上方
- 同一輪也在 `loft` 床靠樓梯端加凸起擋板（使用者：床連接到樓梯的地方有擋板）
- 測試：`tsc --noEmit`、`vite build` 通過；遊戲裡看過（暫時除錯碼已移除）

### 2026-11-23（前端：學生宿舍C 寢室床靠樓梯端加擋板）— 分支 `fix/dorm-c-front-gate`
- 需求：床連接到樓梯的地方一樣有凸起來的擋板
- `frontend/src/buildings/dormCUnitDecor.ts` `loft`：靠樓梯那一端加一塊整個床深的木擋板（從床板下緣到床面上 0.32 m）
- 測試：`tsc --noEmit`、`vite build` 通過；遊戲裡看過（暫時除錯碼已移除）

### 2026-11-23（前端：學生宿舍C 寢室書架相連、窗下櫃改成貼牆材質）— 分支 `fix/dorm-c-front-gate`
- 需求：兩個座位上方的書櫃連在一起；窗下共 4 個櫃子，左右同樣的木頭延伸到書桌下方；櫃子不要凸出牆面——再調整：只做材質、全部跟牆壁貼平
- `frontend/src/buildings/dormCUnitDecor.ts`：`desks` 上方改成一整座 6 欄 × 2 層（每人 3 × 2）；窗下矮櫃拿掉（原本的 `WIN_CAB` 箱體與加厚牆都不用），改成窗牆面上一層木紋貼面（0–0.7 m、整面牆寬、延伸到兩側書桌下），窗下畫出 4 扇櫃門的分縫，完全平貼牆面、沒有碰撞
- 測試：`tsc --noEmit`、`vite build` 通過；遊戲裡看過寢室（暫時除錯碼已移除）

### 2026-11-23（前端：學生宿舍C 寢室書桌與窗下櫃）— 分支 `fix/dorm-c-front-gate`
- 需求：一個人的書桌上方書櫃只有六格、桌下抽屜只有兩個；窗下的櫃子內嵌在牆邊、左右延伸到書桌下方
- `frontend/src/buildings/dormCUnitDecor.ts`：`desks` 改成兩人一組——每人上方 3 × 2 格子書架、桌下兩個抽屜、中間隔板；窗下矮櫃改成貼窗牆、整面牆寬（`WIN_CAB` 0.3 m 深、0.68 m 高），一路伸到兩側書桌下方，靠窗那段不放抽屜
- 測試：`tsc --noEmit`、`vite build` 通過；遊戲裡看過寢室（暫時除錯碼已移除）

### 2026-11-23（前端：學生宿舍C 寢室照片手工建模、平面等比例放大）— 分支 `fix/dorm-c-front-gate`
- 需求：不要現在的寢室模型；一樣在門口跳出進入選項；平面圖等比例放大，照照片建模、越像越好
- `frontend/src/buildings/dormCUnit.ts`：平面以每像素 0.042 m 等比例放大（一間寢室 4.2 × 8.0、浴室 3.5 × 8.0、走廊 2.7、交誼廳 8.4 × 6.7、曬衣間 9.8 × 6.5、雜物間）；寢室 1 是同一間轉 180°；不再用生成家具（拿掉 `furnish`）、`windows: false`；曬衣間西端與南側改成開口（`open`）；`DORM_C_ROOM_DOOR`
- `frontend/src/buildings/dormCUnitDecor.ts` 重寫：全部照照片手工建模——寢室：柚木色上床下桌，兩側對稱（使用者再調整：衣櫃對衣櫃、書桌對書桌、書桌旁一面長鏡）——再對調：靠窗書桌＋格子書架＋抽屜＋長鏡、靠門衣櫃＋開放書櫃，中間一座層架櫃＋前面斜靠的木梯（使用者照片：中間有櫃子也有梯子；梯子一邊用斜木板直接接書桌、一邊直接靠衣櫃，衣櫃加深到梯腳；門邊一側開放書櫃、一側磁磚牆加鏡子）、床板直接接牆不另加支撐柱（使用者）、金屬圓弧護欄、床墊枕頭、折疊椅、窗＋百葉＋矮櫃＋冷氣、方形日光燈、線槽；浴室：白方磁磚牆、灰色輕鋼架天花、四間磁磚隔間廁所（米色門、蹲式馬桶）、小便斗＋米色隔板＋橘色沖水器、兩個洗手台＋大鏡、高窗與百葉通風窗；曬衣間：花磚牆＋磁磚矮牆、西端矮牆＋長條磁磚洗手台、鐵窗＋高窗、三台洗衣機、深藍曬衣鋼架、不鏽鋼曬衣架、窗外景；雜物間、走廊鞋櫃、交誼廳（電視、茶几、沙發、餐桌、鞋櫃、飲水機）。地板／天花板貼面蓋在生成的上面（生成地板高 0.08 m）
- `frontend/src/main.ts`：只改註解（進入到交誼廳）
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 按 E 進入到交誼廳，逐間看過寢室（含轉向的寢室 1）、浴室、曬衣間、交誼廳（暫時除錯碼已移除）

### 2026-11-23（前端：學生宿舍C 寢室改照平面比例、進入後到交誼廳）— 分支 `fix/dorm-c-front-gate`
- 需求：進入宿舍是進入戶廳（交誼廳）；房間與廁所太小——移除舊版，照手繪平面的比例與照片重做（可稍微調整），四間房間一樣
- `frontend/src/buildings/dormCUnit.ts` 重寫：一間寢室 3.3 × 6.3 m 為基準換算（浴室 2.8 × 6.3、寢室 ×4 同尺寸且門在同位置、走廊 2.1、交誼廳 6.6 × 5.2、雜物間、曬衣間 7.8 × 5.1），邊線在家具 0.1 m 格上
- 位置：這個大小放不進東翼外殼，整戶放在東翼正下方地底 `DORM_C_UNIT_FLOOR = -20`（高於 −40 的掉出世界重生線；地圖與故事判斷仍在 C 棟；讀檔會回到戶內）
- 新增 `frontend/src/buildings/dormCUnitDecor.ts`：曬衣間紅色花磚牆、磁磚洗手台與水龍頭、三台洗衣機、曬衣架、天花板曬衣桿；浴室兩個小便斗與隔板（有碰撞）
- `frontend/src/main.ts`：進入後站在交誼廳出入口旁、面向室內；離開提示半徑 1 m（跟到達點分開）；建立／釋放裝飾
- `frontend/src/buildings/dormCFacade.ts`：匯出 `latticeRings`
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 實際按 E 進入（到交誼廳）、按 E 離開（回門廳前）、讀檔回到戶內；看過寢室、曬衣間、浴室（暫時除錯碼已移除）

### 2026-11-23（前端：學生宿舍C 東翼一戶寢室，C3 門口「進入宿舍」）— 分支 `fix/dorm-c-front-gate`
- 需求：依使用者手繪平面與照片設計東翼裡的一戶寢室；靠近 C 棟大門跳出「進入宿舍」直接進房間；選項沿用之前的做法，由我先決定
- 新增 `frontend/src/buildings/dormCUnit.ts`：一戶的平面（BuildingSource），位置由東翼外形算出（西南角、沿南端牆）
  - 北排：浴室（2.2 m 寬）＋寢室 2、3、4（約 2.7 × 5.4 m）；走廊 1.8 m
  - 南排：雜物間在走廊西端下方，曬衣間在東翼西南角（比北排往西凸出），寢室 1，交誼廳（與走廊打通，東牆一樘關著的門）
  - 寢室用 `dormLoft`（四張上床下桌、衣櫃、書桌椅；可躺床、坐椅子），浴室 `restroom`，交誼廳 `discussion`
  - 平面邊線都在家具規劃器的 0.1 m 格上（邊線落在格子中間會被當成牆，廁所隔間擺不進去）
- `frontend/src/buildings/dormCFacade.ts`：`dormCLobbyDoor`、`STOREFRONT` 共用店面分割
- `frontend/src/main.ts`：建立這一戶（手工建築）；「按 E 進入宿舍」在 C3 開著的那樘門前，淡出後站在寢室 1 兩排上床之間、面向房門；「按 E 離開宿舍」在交誼廳出入口，回到門廳前
- `frontend/src/buildings/furniture.ts`：`restroom` 允許 2–2.8 m 寬（隔間 1.15 m、洗手台 0.45 m 深），2.8 m 以上不變
- 決定：一戶放在東翼一樓（東翼外牆不開口，從外面看不到）；從外面走不進去，只能用 E 進出；曬衣間與雜物間先空著（陽台本身在北棟中段有做）
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 實際按 E 進入、看過寢室、浴室、交誼廳與東翼外觀（暫時除錯碼已移除）；「離開宿舍」沒有實際走到那個位置測試

### 2026-11-23（前端：學生宿舍C 北棟門口依正面照重建）— 分支 `fix/dorm-c-front-gate`
- 需求：依使用者的門口照片重新建模 C 棟門口
- `frontend/src/campus/customFacades.ts`：新增 `DORM_C_LOBBY`（陽台正下方那一段、高 3.2 m、往內 4.2 m、地板 0.56 m 與門前平台同高），外牆一樓開口
- `frontend/src/buildings/dormCFacade.ts`：
  - 拿掉出挑雨遮梁，改成內凹楣梁；房間列一樓上方補楣帶
  - 「C3」藍綠色立體字掛在 2F 腰帶上；兩根粗柱底部粗石座
  - 深咖啡色鋁框店面：固定玻璃｜關著的雙開門（把手、告示）｜往外開的雙開門｜固定玻璃，上排氣窗、石材踢腳；透明玻璃
  - `lobbyRoom`：深色地板、白牆綠腰牆、後牆兩扇木門與布告欄、販賣機（亮面朝外）、兩支吊扇、燈；牆與地板有碰撞，可從開著的門走進門廳
  - 外皮在門廳處挖空
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 暫時除錯相機從照片視角看過（已移除）

### 2026-11-23（前端：學生宿舍C 北棟門廳大門置中）— 分支 `fix/dorm-c-front-gate`
- 需求：使用者說的「大門沒有置中」是北棟一樓門廳的棕框雙開門（截圖紅線，「C」字正下方），不是中庭的前門
- `frontend/src/buildings/dormCFacade.ts`：雙開門改在門廳正中，對齊「C」字與地上紅磚帶
- 中庭前門（dormYard）：前兩輪因誤會而移到東翼轉角與旁棟缺口正中，使用者要求改回原本的位置——`ends` 改回東翼東移前的原端點（10.92, 327.66）–（8.57, 319.27）
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 暫時除錯相機從使用者截圖視角看過（已移除）

### 2026-11-23（前端：學生宿舍C 前門位置固定、東翼凹口牆改實心）— 分支 `fix/dorm-c-front-gate`
- 需求：C 棟大門位置飄掉；地圖上紅框處（東翼面向戶廳的凹口牆）的戶廳窗不要、換成牆
- 原因：前門的圍牆端點是執行時找兩翼最近點；東翼東移 1.6 m 後，門的中心往東 1.4 m 並轉了角度，跟固定位置的步道、廣場錯開
- `frontend/src/campus/dormYard.ts`：`GateMark.ends`，C 前門固定牆端點；先固定回原端點，使用者說沒有置中，改成從東翼轉角（10.15, 318.99）沿原圍牆角度到旁棟南牆（12.52, 327.43），門在缺口正中、步道跟著門
- `frontend/src/buildings/dormCFacade.ts`：東翼凹口的西向牆改實心
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 暫時除錯相機看過前門與凹口（已移除）

### 2026-11-23（前端：學生宿舍C 右側戶廳改 4 層、整棟往東加長 1.6 m）— 分支 `fix/dorm-c-front-gate`
- 需求：右側戶廳要 4 層，露出比例跟左側差不多；可以增加整體長度、不必完全照平面，但不要超出太多
- `frontend/src/campus/customFacades.ts`：`DORM_C.eastShift = 1.6`；`DORM_C_PIECES` 東翼改用移動後的點（4s…11s、Q）；分界牆、手工立面邊號、陽台邊號（edge 5）更新
- `frontend/src/campus/campusFixes.ts`：`splitDormC` 東翼頂點沿正面往東移 1.6 m；原凹口北面併入中段（4 層戶廳，約 5.9 m，左側約 5.75 m）
- `frontend/src/buildings/dormCFacade.ts`：錨點更新；右側戶廳用中段 4 層高度
- 檢查：東翼東牆離腳踏車棚至少約 1.7 m、C 前門圍牆仍接在東翼東南角
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 暫時除錯相機看過正面與空拍（已移除）

### 2026-11-23（前端：學生宿舍C 北棟正面右側加房間、縮小戶廳與曬衣間）— 分支 `fix/dorm-c-front-gate`
- 需求：截圖紅框（左側戶廳＋房間）複製到右邊藍框；戶廳和洗衣間縮小，房間窗戶比例不動
- `frontend/src/campus/customFacades.ts`：`DORM_C_BALCONY.a0 = roomWidth + 1`，陽台東端讓出一間房
- `frontend/src/buildings/dormCFacade.ts`：凸出段右端加房間列（同左側）；陽台開口端 1.3 m；戶廳窗 `HALL_WINDOW` 2.4 m 置中、兩旁實牆；東側凹口朝中庭那面改回戶廳；曬衣架縮短配合較短的陽台
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 暫時除錯相機從使用者截圖視角看過（已移除）

### 2026-11-23（前端：學生宿舍C 北棟室內移除、東翼破圖修正）— 分支 `fix/dorm-c-front-gate`
- 需求：把 C 棟的室內建模先刪除；修正截圖中 C 棟東翼的破圖
- `frontend/src/campus/campusFixes.ts`：`splitDormC` 產生的三塊（中段、西翼、東翼）都設 `sealed`——沒有生成的室內、門畫成關著
- 決定：只封北棟（使用者一直稱為 C 棟的這棟）；故事的寢室（起床、睡覺、衣櫃）在南邊那棟 C（296668592），保留它的室內，否則 Day 1 起床會壞
- `frontend/src/buildings/dormCFacade.ts`：破圖原因是東翼南端牆花磚旁的柱子在平的素牆前凸出 0.5 m；`blank` 實心牆段改成與外框同深（含牆基與碰撞）
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 暫時除錯相機從使用者截圖視角看過、確認北棟沒有室內（已移除）

### 2026-11-23（前端：學生宿舍C 東翼依使用者手繪平面調整立面）— 分支 `fix/dorm-c-front-gate`
- 需求：使用者畫了東翼平面（房間、曬衣間、浴室、戶廳），紅色斜線為實心牆無窗，window 處為戶廳
- `frontend/src/buildings/dormCFacade.ts`：新增牆格 `blank`（只有外皮）與版型 `eastEast`；東翼南端牆＝轉角曬衣間大花磚＋其餘實心；東牆＝南角浴室實心＋三間房窗；戶廳高窗改在凹口的西向牆，凹口北面與南向短牆改實心
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 暫時除錯相機看過中庭側、東側與凹口（已移除）

### 2026-11-23（前端：學生宿舍C 東翼回到原本格局）— 分支 `fix/dorm-c-front-gate`
- 需求：使用者給地圖截圖，東翼格局要長那樣（原寬、內側有凹口）
- `frontend/src/campus/campusFixes.ts`：`splitDormC` 取消東半鏡像，東翼回到 OSM 外形（分界點 S 在北面）；西側的房間外移保留
- `frontend/src/campus/customFacades.ts`：`DORM_C_PIECES`、分界牆、手工立面邊號回到對應的編號；陽台在中段 edge 4、從 OSM vertex 13 量起
- `frontend/src/buildings/dormCFacade.ts`：凸出段右側不再有房間列；東側凹口北面＝一間戶廳（3 層）、凹口另兩面加樓層帶；東翼南端牆變長，素牆段依長度放數扇小窗
- 決定：凸出段只有西側一間房（東側凹口只有約 4.2 m，放不下房間＋戶廳）
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 暫時除錯相機空拍看過（已移除）

### 2026-11-23（前端：學生宿舍C 東翼依轉角照重建、西翼內側牆改素牆）— 分支 `fix/dorm-c-front-gate`
- 需求：使用者截圖藍框（東翼）依實拍轉角照重建、紅框（中段）不動；另一張截圖斜線處（西翼面向中庭的內側牆）改成一般牆面、什麼都不放
- `frontend/src/buildings/dormCFacade.ts`：兩翼六面牆改用版型 `Layout`（`clothLeft`、`eastSouth`、`eastWest`、`side`、`plain`）；東翼長內側面＝窗戶＋冷氣、靠轉角深框白柱開口＋窄花磚；東翼南端牆＝轉角一大格花磚（`screen`）＋每層一扇小窗（`single`）；西翼內側牆 `plain`；移除先前按比例壓縮的東翼端牆
- 追加（使用者：側面三個太多）：東翼長內側面改成只有一間房＋一間曬衣間，兩格各佔一半（新牆格 `room`）
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 暫時除錯相機從使用者兩張截圖的視角看過（已移除）

### 2026-11-23（前端：學生宿舍C 北棟右半比照左半）— 分支 `fix/dorm-c-front-gate`
- 需求：使用者截圖分紅（左半，已完成）藍（右半）兩邊，右半要跟左半一樣
- `frontend/src/campus/campusFixes.ts`：`splitDormC` 改寫——凸出段西端照舊外移一間房寬，東半整個用陽台中線鏡像西半（房間、轉角、戶廳、分界）；東翼內側牆往東退到鏡像戶廳的端點（平行原內側牆，接到南端牆）
- `frontend/src/campus/customFacades.ts`：`DORM_C_PIECES` 改成命名點；`DORM_C_BALCONY_SPAN`；陽台改在中段 edge 5、從頂點 i 量起多一間房寬；分界牆、手工立面邊號更新
- `frontend/src/buildings/dormCFacade.ts`：凸出段兩側各一列房間、兩側戶廳都是一間高窗；東翼端牆較短時四格（戶廳、兩間房、曬衣間）按比例縮小、不掛冷氣；陽台端柱改用 `DORM_C_BALCONY_SPAN[0]`（修正端柱被算成 4.4 m 的錯誤）
- 決定：OSM 的東翼比西翼偏內，鏡像後東翼變窄（約 8.3 m 寬）；中庭東側多出的空地維持草地
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 暫時除錯相機正面與東翼看過（已移除）

### 2026-11-23（前端：學生宿舍C 北棟依使用者標註調整房間配置）— 分支 `fix/dorm-c-front-gate`
- 需求：依遊戲截圖標註，凸出段每層是一間房間＋曬衣間；退縮處是戶廳；兩翼端牆每層只有一間曬衣間、兩間房間，另一端是戶廳
- `frontend/src/campus/customFacades.ts`：`DORM_C.roomWidth = 3.4`
- `frontend/src/campus/campusFixes.ts`：`splitDormC` 把中段西轉角（原 vertex 14、15）沿正面往西移一間房寬
- `frontend/src/buildings/dormCFacade.ts`：凸出段左邊加房間列；兩翼端牆改成「外側曬衣間花磚＋兩間房＋內側戶廳大窗」（西翼曬衣間在左、東翼在右）
- 追加：凸出段西側的退縮處（藍框）只有一間戶廳：整面一格、每層一扇高窗、不掛冷氣
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 暫時除錯相機從使用者截圖視角與兩翼正面看過（已移除）

### 2026-11-23（前端：學生宿舍C 北棟改成中段 4 層、兩翼 3 層，依照片重建兩翼與洗衣陽台正面）— 分支 `fix/dorm-c-front-gate`
- 需求：使用者說中段 4 層、左右兩邊 3 層，依下方三張照片重建；中間曬衣間依上方兩張正面照再重建
- `frontend/src/campus/campusFixes.ts`：`splitDormC` 把 OSM 296668596（原 5 層 18 m）載入時切成中段（原 id，4 層）與西翼 2966685961、東翼 2966685962（3 層）；`remapSplitTraced` 在描圖室內開啟時把殼體門洞搬到新分塊
- `frontend/src/campus/customFacades.ts`：`DORM_C`、`DORM_C_PIECES`、`PARTY_WALLS`、`STYLE_ALIAS`；洗衣陽台改 2F–4F、整個凸出段寬（兩端各留 1 m 柱）、只挖外牆厚度 0.4 m
- `frontend/src/campus/chunkBuilder.ts`：分界牆（只在描圖室內時拆）、分塊沿用原本的立面樣式與色調
- `frontend/src/campus/entrances.ts`：備援入口跳過 `CUSTOM_FACADE_EDGES` 的牆，門不會被手工立面蓋住
- 新增 `frontend/src/interiors/clipToShells.ts`（interiorWorker 用）：描圖室內超出較矮殼體的樓層剪掉、電梯落點移到最近走廊
- `frontend/src/main.ts`：呼叫上面兩個 fix；在描圖索引中列出（即使沒有門）的建築不再補備援自動門
- `frontend/src/buildings/dormCFacade.ts` 重寫：中段一整片格柵＋兩端開口（白水管、橫桿）、外框深 1.5 m、一樓整面玻璃門廳；兩翼六面牆（灰色牆基、深框花磚格柵列、窗戶遮陽板、冷氣）
- 決定：目前 `FLOORPLAN_INTERIORS` 關閉，三塊各自有生成的室內與入口，分界牆保留；中段 4F 以上、兩翼 3F 以上都沒有室內
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 用暫時的除錯相機從中庭、空中與陽台內檢查（除錯碼已移除）

### 2026-11-22（前端：學生宿舍C 北棟中段洗衣陽台室內）— 分支 `fix/dorm-c-front-gate`
- 需求：依使用者四張陽台室內照，重新建模建築中間的陽台
- 發現：立面上的紅色是赤陶鏤空圓環花磚，不是磁磚；後面是長條洗衣陽台
- `frontend/src/campus/customFacades.ts`：新增 `DORM_C_BALCONY`、`CUSTOM_FACADE_OPENINGS`（OSM 296668596 edge 13，2F–5F 每層開洞）
- `frontend/src/campus/chunkBuilder.ts`：`WindowCut.open`，開洞只做牆厚收邊、不放玻璃與窗框
- `frontend/src/buildings/dormCFacade.ts`：格柵改成 alpha 鏤空貼圖（`latticePanel`）、前緣改薄矮牆；新增 `laundryRoom`（地磚、白磁磚洗手台、木門、隔牆、洗衣機、鐵窗花窗、曬衣桿、日光燈、曬衣架）；一樓雨遮梁降低避免穿出 2F 地板
- 決定：陽台往室內深 1.3 m（描圖平面在約 1.5 m 後就是寢室），只能從外面看、走不進去；兩扇門是裝飾
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 用暫時的除錯相機進陽台內對照四張照片（除錯碼已移除）

### 2026-11-22（前端：學生宿舍C 前門格柵與推開式鐵門、C 北棟中段南面重建）— 分支 `fix/dorm-c-front-gate`
- 需求：依使用者遊戲截圖（紅框）在門樓兩側短牆補紅色格柵、鐵門改成像木門一樣推開；依實拍與小地圖紅色箭頭重建從 C 中庭往北看到的立面（被樹擋住的部分與另一半對稱）
- `frontend/src/campus/dormYard.ts`：格柵依牆長能放幾片就放幾片（牆墩最窄 0.3 m），門樓兩側各兩片；`portal` 門改成兩扇以門框為軸往中庭內開的門（`SWING`，`SensorGate.swing`），其他宿舍門仍是橫拉
- 新增 `frontend/src/buildings/dormCFacade.ts`：OSM 296668596（學生宿舍C 北棟，U 形）中段面向中庭的 edge 11–15；洗石子外框、窗列、紅磚凹陽台、雨遮梁與「C」、玻璃門廳、台階平台、花台盆栽、地磚紅磚帶；有碰撞
- 新增 `frontend/src/campus/customFacades.ts`，`chunkBuilder.ts` 在列出的牆略過程序立面細節（遮陽板會穿出外皮）
- 決定：箭頭指向的是 296668596（小地圖 +z 朝南），不是 296668592；中段門廳的門是裝飾，遊戲可進入的門依描圖資料仍在北面
- 測試：`tsc --noEmit`、`vite build` 通過；dev server 實際走到門口與中庭看過

### 2026-11-22（前端：學生宿舍C 前門依近照重建門樓與圍牆）— 分支 `fix/dorm-c-front-gate`
- 需求：依使用者的大門近照再重新建模
- `frontend/src/campus/dormYard.ts`（只影響 `portal` 門＝學生宿舍C 前門）：
  - 門樓改成一整塊米白色量體（新增 `PORTAL`：寬 3.9、高 3.15、深 0.8 m，門洞 2.7 × 2.25 m），頂上灰色壓頂
  - 門洞兩側牆面各一盞黃銅半球燈（兩面都有），門洞上方右側灰色燈箱、門邊小讀卡機，門下石材門檻
  - 圍牆：米白色、灰色牆基與厚壓頂；從門樓往外「0.8 m 紅褐菱格花磚格柵（後面暗色帶青綠）→ 0.95 m 實牆墩」交替，格柵幾乎整片牆高
  - 感應門：改成淡藍色門框，左半鐵板、右半直條，寬度跟門洞一致；放在牆厚中央，滑行距離每扇門各自計算（`SensorGate.travel`）
  - 步道往外延伸穿過大門（t −7–30），這座門不再鋪共用的門口磚
- 測試：`tsc --noEmit`、`vite build` 通過；headless Chrome 在步道上朝門口看確認

### 2026-11-22（前端：學生宿舍C 前門依實拍修細節）— 分支 `fix/dorm-c-front-gate`（從 feat/login af24168 開出）
- 需求：依使用者照片（紅色箭頭為視角，從 C 中庭往東看前門）修 C 棟門口細節
- 先比對現況：門口由 `campus/dormYard.ts` 的 `DORM_GATES` 產生，全部宿舍門共用紅瓦門樓＋鐵色感應門；中庭全是草地
- `frontend/src/campus/dormYard.ts`：
  - `GateMark.portal`：只有「學生宿舍C 前門」用，其他門不變
    - 門樓：紅瓦屋頂改成白色深門楣，柱頂兩側各一盞圓球燈（兩面都有）
    - 圍牆：每跨嵌紅色花磚格柵，感應門改淡藍色
  - 新增 `C_FRONT`，在中庭側鋪設：
    - 從前門往西 6.9–30 m、寬 4 m 的灰色連鎖磚步道，每 3 m 一道紅色雙排磚帶，UV 沿步道方向
    - 步道南側到 C 東翼（296668595）一片深紅褐色磚鋪廣場
    - 東翼靠門的兩面牆前做入口平台（0.45 m），自由的三邊各三階，玻璃雙門＋玻璃店面（直框）
    - 步道北側草地上一支黑色方頭路燈、一叢灌木
  - `dormYardClearings` 加入步道與廣場範圍，避免撒樹
- 測試：`tsc --noEmit`、`vite build` 通過；headless Chrome 從照片同一位置朝東看確認（截圖時把故事關掉，避免一開始躺在宿舍床上）
- 備註：`fix/dorm-d-entry-terrace`（D 入口平台補到牆面）尚未合併進 feat/login

### 2026-11-20（前端：迴旋坡道往 D 側平移、與走廊欄杆相接、中間鏤空）— 分支 `feat/dorm-c-d-exterior`
- 需求：把迴旋坡道平移到截圖紅線位置；坡道跟旁邊的圍欄（D 側走廊花磚欄杆）連在一起，中間連接處直接鏤空
- `frontend/src/buildings/dormCourtyard.ts`：`RAMP` 全部往 D 側移 0.8 m，外牆外緣在 w −8.6（紅線）
  - 東側台階起點跟著隔牆移，變寬 0.8 m；石桌跟著坡道中線
  - 坡道與 D 側欄杆之間原本填實到地面的一塊拿掉，鏤空直通中庭地坪／D 騎樓
  - 路尾端加一段同樣花磚的短欄杆，把坡道外牆和走廊欄杆接起來
- 測試：`tsc --noEmit`、`vite build` 通過；headless Chrome 從路尾同一視角確認

### 2026-11-20（前端：迴旋坡道下方開洞、D 側柱廊改成與 C 側相同的騎樓）— 分支 `feat/dorm-c-d-exterior`
- 需求：依 Street View 照片在迴旋坡道下方開一個洞；坡道另一側（D 側）也照 C 側騎樓照片的做法
- `frontend/src/buildings/dormCourtyard.ts`：
  - 新增 `TUNNEL`（s ≈ FLOOR_S0+0.1 – +1.7，第一根柱子旁）：上層坡道、外牆、隔牆在這段改成只有 0.25 m 的板，下方淨高約 2 m；`sloped()` 加上可選的底面函式
  - 洞口從中庭穿過坡道，通到 D 側騎樓
  - 騎樓改用 `for side of [1, -1]` 兩側共用：地面開洞擴到 |w| ≤ `ARCADE_BACK`（12.9），兩側走廊都改由樓板承托
  - 鐵捲門 C 在西端、D 在東端；冷氣與紅色水管放在另一端；移除舊的 D 側平面門片柱廊
- 測試：`tsc --noEmit`、`vite build` 通過；headless Chrome 從中庭朝 D 側看，確認坡道下洞口可看穿到 D 騎樓

### 2026-11-20（前端：C、D 下沉中庭——花台對齊、石桌移到坡道前、C 側騎樓依實拍重做）— 分支 `feat/dorm-c-d-exterior`
- 需求：坡道那側的花台（樹）跟對面一排水平對齊；石桌放到迴旋坡道前方；依 Street View 照片修正坡道對面（C 側）的建模
- `frontend/src/buildings/dormCourtyard.ts`：
  - 南排花台改到與北排相同的 s（FLOOR_S0 + 3 / 8.5 / 14），左右成對
  - 石桌＋石頭移到坡道半圓平台正前方（坡道中線上）
  - C 側改成有深度的騎樓：地面開洞延伸到 `ARCADE_BACK`（w 12.9），走廊改由 0.35 m 樓板（含碰撞）承托，原本的北側擋牆拿掉
  - 騎樓內容：池邊 6 根方柱＋深梁；後牆是玻璃店面（直框）配木門，最西一跨白色鐵捲門，東端冷氣與紅色水管
  - 兩端台階段在樓板下填實
- 測試：`tsc --noEmit`、`vite build` 通過；headless Chrome 從中庭朝北、朝東兩個視角確認

### 2026-11-20（前端：C、D 下沉中庭的迴旋無障礙坡道與東側台階修正）— 分支 `feat/dorm-c-d-exterior`
- 需求（使用者手繪）：紅框為迴旋無障礙坡道，長度加到第一根柱子旁；石桌放在斜前方；藍線處為台階；只改坡道與台階
- `frontend/src/buildings/dormCourtyard.ts`：新增 `RAMP`——D 側一座 U 形迴旋坡道
  - 外道從路尾地面往西下到 s 21.5 的半圓平台（弧形矮牆就是平台外緣）
  - 內道折返往東，下到第一根柱子旁（s ≈ 10）的中庭地坪；內側牆在東端留 1.5 m 開口
  - 坡度約 1:10；坡道與牆用斜頂實體＋convexHull 碰撞
  - 東側台階改為從坡道隔牆一路到 C 側牆，取消原本置中的 8 m 台階與兩側擋牆、東端矮牆
  - 原本的弧形矮牆併入坡道平台；石桌與石頭移到平台斜前方
- 測試：`tsc --noEmit`、`vite build` 通過；headless Chrome 從路尾往西、中庭往東看確認

### 2026-11-20（前端：學生宿舍C、D 之間的下沉中庭）— 分支 `feat/dorm-c-d-exterior`
- 需求：依兩個視角的 Street View 照片（以紅色箭頭為方向：從宿舍服務路路尾往西、從中庭往東）重新建模 C 棟（296668592）與 D 棟（296668593）之間
- 新增 `frontend/src/buildings/dormCourtyard.ts`（沿用 `mgmtCourtyard.ts` 的下沉庭園做法）：沿兩棟牆面的局部座標（s 往西、w 往北），地坪下沉 3 m（s 3.5–35、w −10–9.9）
  - 路尾紅磚鋪面＋三支混凝土車阻；正中 8 m 寬、20 階往西下的台階，兩側擋牆
  - 中庭深灰方磚、兩排米色磚砌花台（草＋小棕櫚叢）錯開排列；東南角弧形混凝土矮牆；D 側石頭與石桌
  - 南北各留 3 m 地面層走廊（C、D 的門都在這面牆上，維持 y = 0 可進入），走廊邊紅色鏤空花磚欄杆；欄杆下是中庭層柱廊：C 側白色鐵捲門、D 側深色門洞
  - 西端整面 20 階寬台階往上回到草地
- `main.ts`：`dormCourtPit()` 的洞加入 `groundHoles`、地面碰撞體在洞內忽略（兩處 filter）、`treeFree` 加入 keepClear；`createDormCourtyard` 建立與 dispose
- `mgmtCourtyard.ts`：匯出 `Soup`、`canvasTex`、`speckle` 供共用
- 測試：`tsc --noEmit` 通過、`vite build` 成功；headless Chrome 從路尾往西、中庭往東、中庭往西三個視角確認與照片對應，角色在洞內正確落到中庭地坪

### 2026-11-20（前端：學生宿舍D 入口改成與服務中心相同的雨遮＋台階＋坡道）— 分支 `feat/dorm-c-d-exterior`
- 需求：D 棟上方屋簷與下方階梯、無障礙坡道的範圍與角度都跟宿舍服務中心一樣
- `frontend/src/buildings/dormFeatures.ts`：重構為「角落座標系」——每處入口只描述兩面牆（`C_CORNER`：北棟南面＋南翼東面；`D_CORNER`：北翼東面＋東翼北面），原點為兩牆延長線交點；共用尺寸 `ENTRY`（前緣 x + z = 8.76、短段 1 m、台階東段 x = 10.65、坡道頂 z = 10.8、內緣短段 0.81 m）與 `RAMP`；共用 `addEntryGround`（平台、三階台階、坡道與矮牆）、`addEntryPlaza`（鋪面、樹穴、花盆、燈柱）；C 的服務中心量體不變（數值換算後與上一版相同），D 改為同輪廓的雨遮（頂板、前緣 D 字混凝土帶、短段混凝土帶、三根方柱）、兩樘門、綠籬花台、告示牌；移除舊 D 門廊 / 平台 / 台階 / 北翼花台
- 測試：`tsc --noEmit` 通過、`vite build` 成功；用實際校園資料檢查 D 的台階、坡道、樹穴、花盆、燈柱不壓道路與建築（坡道低端離路緣約 3 m）；headless Chrome 截圖確認 C 不變、D 正確
- 注意：檔案同步工具曾把舊版 dormFeatures.ts 寫回本機一次，已用新檔名重寫並以 md5 確認

### 2026-11-20（前端：宿舍服務中心依使用者平面圖重新生成）— 分支 `feat/dorm-c-d-exterior`
- 需求：依手繪平面圖重新生成（藍＝服務中心、紅＝台階）；使用者外出，由我自行判斷、不用開網頁
- 判讀：圖的方向同使用者先前的俯視截圖（上方橫線＝南翼、右側直線＝北棟、黑色斜線＝OSM 小斜牆）；以北棟長度定比例後，紅線寬正好 1.05 m（三階），外緣東端剛好到北棟東南角
- `frontend/src/buildings/dormFeatures.ts`：服務中心改為 45° 正面（x + z = 5.3）＋兩端 1 m 短牆垂直接牆；前方 0.6 m 平台；三階台階沿平台外緣（西段 z = 10.8 接坡道外側矮牆、45° 段 x + z = 9.19、東段 x = 7.19 接北棟南面）；坡道從平台西南角沿南翼下降 4 m（沿南翼那段紅線視為無障礙坡道，與上一輪約定一致）；廣場花盆、樹穴、燈柱改放在台階外；新增模組層級 `prism()`、`wingLine()`、`svcFront()`、`stepsLine()`
- 新增未 commit 的 `start-dev.command`（專案根目錄）：雙擊啟動 docker、後端、前端並打開網頁
- 測試：`tsc --noEmit` 通過、`vite build` 成功；用實際校園資料檢查不壓道路與建築；headless Chrome 截圖確認

### 2026-11-20（前端：宿舍服務中心本體移回「往前幅度減半」的位置）— 分支 `feat/dorm-c-d-exterior`
- 需求：宿舍服務中心整體位置不該動，只移坡道與台階；本體移回去（使用者選「往前幅度減半」：店面牆比最初往前約 0.4 m）
- `frontend/src/buildings/dormFeatures.ts`：店面牆回到 x + z = 6.725（先前誤把它退到前廊後面的 4.46）；取消內凹前廊，招牌與白色簷口改回從牆面往外出挑 1 m；台階直接從店面牆腳開始，第一階為 0.6 m 門檻平台（共四階）；坡道、台階、花盆、燈柱、樹穴在世界座標中的位置不變（正面座標換算 x + 1.8、z − 1.6）
- 測試：`tsc --noEmit` 通過、`vite build` 成功；headless Chrome 截圖確認（未提供給使用者）

### 2026-11-19（前端：宿舍服務中心坡道與台階依使用者標線調整）— 分支 `feat/dorm-c-d-exterior`
- 需求：依截圖上的紅線調整無障礙坡道與台階位置；結果直接以網頁開啟（不要截圖）
- `frontend/src/buildings/dormFeatures.ts`：坡道改為從前廊外緣西端（南翼牆角）沿南翼牆面往外下降（長 4 m、寬 1.4 m、離牆 0.1 m，斜面為自訂 BufferGeometry＋凸包碰撞），外側矮牆、扶手、藍色指標牌跟著坡道；台階改為沿整個正面（從坡道外側矮牆到北棟牆面），西端貼著坡道矮牆斜下、東端沿北棟牆面；移除原本與立面平行的坡道、三角平台與斜牆；燈柱移到坡道低端
- 呈現：重新打包發佈到 claude.ai 網頁（artifact「雲寶寶上學趣」）
- 測試：`tsc --noEmit` 通過、`vite build` 成功；坡道低端離路緣約 1.0 m

### 2026-11-19（前端：宿舍服務中心只讓台階突出、往前幅度減半）— 分支 `feat/dorm-c-d-exterior`
- 需求：宿舍服務中心只要台階部分突出，整體往前移動的幅度縮減一半
- `frontend/src/buildings/dormFeatures.ts`：前廊改為內凹（在建築輪廓內），店面牆退到前廊後面（`WALL_K = outerK − 前廊深 × √2`），前廊上方以牆色楣樑、白色簷底、屋頂延伸到外緣、牆到牆；招牌移到前廊外緣；只有台階（與旁邊的坡道）突出到廣場。前廊外緣 `CORNER.outerK` = 6.725（上一版往前的 0.8 m 減半）；店面、招牌、台階、坡道、花盆、燈柱、樹穴位置配合新正面調整
- 測試：`tsc --noEmit` 通過、`vite build` 成功；用實際校園資料檢查不壓道路與建築；headless Chrome 在使用者截圖位置 (32.3, 337.7) 截圖確認

### 2026-11-19（前端：宿舍服務中心與學生宿舍D 入口範圍擴大）— 分支 `feat/dorm-c-d-exterior`
- 需求：D 棟入口與宿舍服務中心的範圍再擴大一點，並以網頁呈現結果
- `frontend/src/buildings/dormFeatures.ts`：服務中心正面往外移約 0.8 m（`CORNER.frontK` 6.15 → 7.3，正面長 14.4 → 16.1 m、量體加深），店面、招牌、台階、坡道、花盆、燈柱、樹穴同步右移；D 棟門廊加深到 3.6 m（寬約 12.4 m）、台階加寬、廣場往外延伸，樹穴、花盆、燈柱往外移，北翼牆外花台改到 6.2–8.2 m
- 呈現：打包後發佈為 claude.ai 網頁（artifact「雲寶寶上學趣」，mascot.glb 內嵌，因發佈服務不收 .glb）
- 測試：`tsc --noEmit` 通過、`vite build` 成功；用實際校園資料檢查不壓道路與建築（最近離路緣 0.6 m）；headless Chrome 截圖確認

### 2026-11-19（前端：學生宿舍D 入口依正面照重修）— 分支 `feat/dorm-c-d-exterior`
- 需求：使用者提供 D 棟入口正面照，要求修正 D 棟前面
- `frontend/src/buildings/dormFeatures.ts`：原本的小雨遮改為整個凹角的門廊（左右切到兩面翼牆，約 11 m 寬）：頂板、前緣混凝土帶（藍色 D）、三根方柱；斜牆與北翼東面各一樘深色玻璃門（裝飾），中間綠籬花台；全寬平台與四階台階、左端藍色雙管扶手、白色告示牌；前方廣場鋪面、三個方形樹穴（樹縮窄拉高，樹冠在二樓以上）、紅色花盆、兩側黑色雙燈頭燈柱；北翼牆外的花台移到門廊外
- 重構：`addTreePits()`、`addPaving()` 抽成共用（C、D 兩處都用），樹穴可指定 `lift`（垂直拉高）
- 測試：`tsc --noEmit` 通過、`vite build` 成功；用實際校園資料檢查不壓道路與建築；headless Chrome 從廣場東北側對著入口截圖，與正面照比對
- 待確認：D 棟遊戲中可進入的門（描圖資料）仍在東面，凹角的兩樘門目前是裝飾

### 2026-11-19（前端：宿舍服務中心正面改為斜向）— 分支 `feat/dorm-c-d-exterior`
- 需求：使用者指出正面照中服務中心是斜的
- `frontend/src/buildings/dormFeatures.ts`：正面改為斜切學生宿舍C L 形內角的 45° 立面（x + z = 6.15，從南翼牆面切到北棟南面，全長 14.4 m），朝東南面向路口；量體是被正面切下的那塊轉角（ExtrudeGeometry＋凸包碰撞）；招牌、店面、前廊、台階、坡道、花盆、燈柱、樹穴改在「正面座標系」配置；廣場鋪面延伸到南北向路邊（離路緣約 0.4 m）
- 重構：`frameAt()`（任意原點與方向的局部座標系），`wallFrame()` 改用它；`serviceFrontFrame()` 由 C 棟牆面座標系推出正面座標系
- 測試：`tsc --noEmit` 通過、`vite build` 成功；用實際校園資料檢查各部件不壓道路與建築；headless Chrome 從廣場東南側對著正面截圖

### 2026-11-19（前端：宿舍服務中心依正面照重新建模）— 分支 `feat/dorm-c-d-exterior`
- 需求：使用者提供宿舍服務中心正面照，要求仔細觀察後重新建模
- `frontend/src/buildings/dormFeatures.ts`：服務中心量體改為填滿學生宿舍C L 形轉角（ExtrudeGeometry 沿北棟、斜牆、南翼）；正面三段（♿ 實牆段、玻璃店面含下排「宿舍服…務中心」字貼、深色窗段）、深灰招牌（藍色 C、金字校名、LED 板）與白色簷口；全寬前廊與台階；坡道改為與立面平行、往東上升，外側混凝土矮牆與藍色指標牌；新增廣場鋪面（灰色連鎖磚夾紅磚帶）與兩個方形樹穴（種校園樹）
- `frontend/src/campus/campusWorld.ts`：匯出 `campusTreeGeometry()`（原本內部的樹幹 / 樹冠幾何），讓其他模組種出一樣的樹
- `frontend/src/main.ts`：`createDormFeatures` 多傳 `env.materials`（樹的材質）
- 文件：`frontend/docs/streetscape-remodel.md` 該列更新
- 測試：`tsc --noEmit` 通過、`vite build` 成功；headless Chrome 在廣場上對著店面截圖，與正面照比對

### 2026-11-19（前端：學生宿舍C 宿舍服務中心、學生宿舍D 入口小物件）— 分支 `feat/dorm-c-d-exterior`
- 需求：依使用者在遊戲截圖標記的兩處與實拍照片，在學生宿舍C 外加「宿舍服務中心」、學生宿舍D 外加入口周邊小物件（先前誤做成腳踏車，已撤回、未保留）
- 新增 `frontend/src/buildings/dormFeatures.ts`（比照 `mgmtFeatures.ts` / `yuntayExterior.ts` 的結構）：C 棟 L 形轉角內的單層玻璃店面（招牌帶、前廊、台階、坡道與扶手、花盆、雙燈頭燈柱）；D 棟東北向入口凹處的雨遮、門、平台與台階、藍色扶手、花台綠籬、燈柱、花盆；全部含碰撞
- `frontend/src/main.ts`：建立 / 釋放 `createDormFeatures`，`dormTreeFree()` 加入 `keepClear`（樹不會長在設施上）
- 文件：`frontend/docs/streetscape-remodel.md`「使用者實拍對照」新增一列
- 測試：`tsc --noEmit` 通過、`vite build` 成功；headless Chrome 在截圖位置與 C、D 前方實際截圖確認
- 待確認：遊戲中 D 棟真正可進入的門（描圖資料）在東面，入口裝飾依照片放在斜牆凹處

### 2026-11-19（帳密註冊、Google 自動註冊、改名、雲端存檔）
- 新增 `POST /auth/register`：沒有或不想用 Google 帳號時，直接用使用者名稱 + 密碼註冊（可升級訪客）
- `POST /auth/login/google` 改為第一次使用就自動註冊並登入（不再回 404 要求另填帳密）；自動產生使用者名稱，之後可在設定修改
- 新增 `PATCH /auth/me`：修改顯示名稱 / 使用者名稱
- 新增資料表 `game_saves` 與 `GET/PUT/DELETE /save`：登入後遊戲進度存到帳號，前端在自動存檔、暫停、離開、最佳紀錄、重生點變動時上傳，登入時下載
- `UserOut` 新增 `has_password`、`has_google`
- Google 公鑰抓取失敗時重試一次，仍失敗回 503（原本是未處理的 500）
- 修正：Google 自動註冊時先查可用的使用者名稱再建立 User（查詢會 autoflush 半成品 User，造成 username NOT NULL 錯誤）
- 測試：curl 測帳密註冊 / 重名 / guest_ 開頭 / 格式錯誤、改名（含重名、訪客限制）、存檔讀寫刪、訪客升級後存檔保留；前端實測註冊、進度上傳、清空本機後重新登入取回進度、換帳號不繼承進度、設定改名

### 2026-11-18（routers 資料夾）
- 新增 `app/routers/system.py`：`/health`、`/auth-test` 從 `factory.py` 搬到這裡，`factory.py` 只負責 lifespan 與掛載路由
- 測試：路由完整、`/auth-test` 200、uvicorn 可正常啟動、帳號系統測試全數通過

### 2026-11-18（App factory 與 uvicorn 啟動）
- 新增 `app/factory.py`：`create_app()` 負責建立 FastAPI、lifespan、掛載路由；`/health`、`/auth-test` 移到 `system_router`
- `app/main.py` 改為 `app = create_app()`，並可用 `python -m app.main` / `app/main.py` 直接以 uvicorn 啟動（`app_dir` 固定為 backend，從任何資料夾執行都可以）
- `config.py` 新增 `APP_HOST`、`APP_PORT`、`APP_RELOAD`，`.env` / `.env.example` 同步新增
- `pyproject.toml` 明確加入 `uvicorn[standard]`
- 測試：兩種啟動方式皆成功啟動 uvicorn；所有路由仍正確掛載；帳號系統測試全數通過

### 2026-11-18（測試頁）— `0277bde`
- 新增 `/auth-test` 測試頁與 `GET /auth/config`
- 修正：`config.py` 原本用相對路徑找 `.env`，不在 `backend/` 啟動就讀不到（`GOOGLE_CLIENT_ID` 變空字串）→ 改為固定讀 `backend/.env`
- 測試頁 Google 區塊加上錯誤提示與 OAuth 來源設定檢查清單
- 已填入 `GOOGLE_CLIENT_ID`，Google 按鈕可正常顯示

### 2026-11-18（帳號系統）— `1219725`
- 新增資料表 users、oauth_accounts、login_logs，以及上方的 Redis keys
- 新增 API：Google 註冊、帳密登入、Google 一鍵登入、訪客登入、refresh、logout、/me
- 訪客可透過 Google 註冊升級，保留同一個 user id
- 安全機制：argon2id 密碼雜湊、連錯 5 次鎖 15 分鐘、refresh token rotation、訪客建立頻率限制
- `pyproject.toml` 加入 pwdlib[argon2]、pyjwt、google-auth、requests；`.env` 新增 JWT_SECRET_KEY（已產生隨機值）與 GOOGLE_CLIENT_ID
- 測試：用 SQLite + fakeredis 跑 24 個情境（含重複註冊、鎖定、升級、token 失效），全數通過

### 2026-11-18（資料庫與快取）— `2c3c20e`
- 新增 `docker-compose.yml`：PostgreSQL 17 + Redis 7（含 healthcheck、volume 持久化）
- 新增 `app/core/config.py`、`app/db/database.py`、`app/db/redis.py`
- `app/main.py` 改為 FastAPI app，啟動時連線 DB/Redis，新增 `GET /health`
- `pyproject.toml` 加入 sqlalchemy[asyncio]、asyncpg、redis、pydantic-settings
- 新增 `.env.example`、`.env`、`.gitignore`、`.claude/agents.md`

## 待辦
- [x] 填入 `GOOGLE_CLIENT_ID`
- [x] 用真的 Google 帳號在 `/auth-test` 測一次完整註冊 → 帳密登入 → 訪客升級
- [ ] 定期清除長期未登入的訪客帳號（例如 30 天未登入且 is_guest）
- [ ] 若部署在反向代理後面，client IP 要改讀 `X-Forwarded-For`
- [ ] 依需求文件 F01–F14 設計遊戲資料表（任務、成就、地點…），外鍵一律指向 users.id
- [ ] 導入 Alembic
- [ ] Google 自動註冊的帳號目前沒有密碼，之後可在設定加「設定密碼」讓它也能帳密登入
- [ ] 相簿照片（前端 IndexedDB）尚未上傳到帳號
