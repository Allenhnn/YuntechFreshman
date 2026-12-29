# 雲寶寶上學趣（YuntechFreshMan）

以國立雲林科技大學校園為場景的 **Web 3D 開放世界遊戲**。玩家扮演剛入學的新鮮人「雲寶寶」，在依真實地圖與官方平面圖重建的校園裡上課、騎車、運動、參加社團，度過第一週。直接在瀏覽器遊玩，不用安裝；桌機與手機都能玩。

> 校園建築、道路與場地由 OpenStreetMap 資料產生；建築室內依總務處校舍平面圖半自動描繪；外觀細節對照街景與實拍照片逐棟調整。

## 特色

- **真實校園**：全校建築、道路、步道、湖與運動場，依 OSM 重建，分區塊串流載入，校外不可進入。
- **建築都能進去**：圖書館、行政大樓、管理學院、學生餐廳、宿舍等依平面圖建模；有房號、門牌、樓梯與電梯。其餘建築依外形自動產生室內。
- **五天故事**：遲到點名、聯誼跑腿、校園路跑、社團博覽會、期中小考；另有支線任務、成就與隱藏角色。
- **小遊戲**：課堂保持清醒、學餐猜拳、籃球／排球／足球／網球、跑道計時賽、跳遠／鉛球／棒球打擊，以及六個社團攤位遊戲。
- **校園生活**：行人、腳踏車、機車與汽車；可以騎車、搶腳踏車、買東西、拍照打卡。
- **手機**：遊戲內的手機有聊天、任務、背包、地圖與相機。
- **帳號與雲端存檔**：帳密、Google、訪客登入；進度自動同步，連不上伺服器時可離線遊玩。

## 專案結構

```
.
├── frontend/   遊戲本體（TypeScript + Three.js），含資料產生腳本與開發工具
├── backend/    帳號與存檔服務（FastAPI + PostgreSQL + Redis）
├── docs/       期末報告與功能說明書（spec/ 含架構圖與 UML）
└── .github/    排程工作流程（報告當天保溫後端）
```

## 快速開始

只玩遊戲、不需要登入服務時，**只要前端**：

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173
```

遊戲用的校園與建築資料已經放在 `frontend/public/data/`，不必另外產生。沒有後端時，登入畫面選「離線遊玩」即可，進度存在瀏覽器裡。

### 啟動後端（登入與雲端存檔）

需要 [Docker](https://www.docker.com/) 與 [uv](https://docs.astral.sh/uv/)：

```bash
cd backend
docker compose up -d            # PostgreSQL :5432、Redis :6379
uv run python -m app.main       # API → http://127.0.0.1:8000（文件 /docs）
```

前端會把 `/api/*` 代理到 `http://127.0.0.1:8000`；後端在別的位址時，用 `API_TARGET=http://host:port npm run dev`。後端設定放在 `backend/.env`（不進版控），可用的項目有 `JWT_SECRET_KEY`、`GOOGLE_CLIENT_ID`、`POSTGRES_*`、`REDIS_*`、`RESEND_API_KEY`。細節見 [backend/README.md](backend/README.md)。

### 環境需求

- Node.js 20.19 以上（或 22.12 以上）、npm
- 後端：Python 3.11 以上、uv、Docker

## 操作

| 按鍵 | 功能 |
|---|---|
| `W` `A` `S` `D` | 移動（依相機方向） |
| 滑鼠 | 旋轉視角 |
| `Space` | 跳躍（按越久跳越高）；小遊戲中蓄力、揮棒 |
| `Shift` | 衝刺 |
| `Ctrl` | 蹲下（走得慢、比較不會被發現） |
| `E` | 互動：搭電梯、騎／下腳踏車、開始小遊戲、和人說話 |
| `Tab` | 背包 |
| `P` | 手機 |
| `M` | 小地圖／全螢幕地圖（可縮放、傳送、設定傳送點與重生點） |
| `1`–`5`、滾輪 | 選擇快捷欄 |
| `F` | 出拳（取得稱號「強者」後） |
| `Enter` | 對話框，輸入 `/help` 查看指令 |
| `Esc` | 暫停／關閉視窗 |

手機、平板：左下搖桿移動（拖超過虛線圈就會跑）、滑動畫面轉視角，右下有跳、蹲、互動與使用按鈕，大小與間距可在設定調整；背包、地圖、任務、對話與暫停都在遊戲內的手機裡。

**開發者模式**：開發版（`npm run dev`）按 `` ` `` 開啟測試員模式（`F` 飛行、`N` 穿牆、`+`／`-` 調速）；對話框輸入 `/tester` 切換管理員模式。正式版沒有這些模式，相關指令也不能用。

## 技術架構

| 層面 | 技術 |
|---|---|
| 語言與建置 | TypeScript（strict）、Vite、vite-plugin-glsl |
| 3D 渲染 | Three.js、自寫 GLSL 著色器（立面窗戶、地面、天空、描邊） |
| 遊戲架構 | bitecs（ECS）、60 Hz 固定步長加內插 |
| 物理 | Rapier（WASM）：角色控制器、碰撞體、攝影機彈簧臂 |
| 多執行緒 | Web Worker + Comlink：校園區塊與室內網格在 worker 產生，以 Transferable 零複製傳回 |
| 介面 | React + Zustand（介面層與遊戲核心只透過狀態庫和指令佇列溝通） |
| 資產 | glTF + Draco 幾何、KTX2 貼圖壓縮 |
| 後端 | FastAPI、SQLAlchemy（asyncpg）、PostgreSQL、Redis、JWT |

大致分層：

```
UI（React/Zustand） ─指令佇列→ 遊戲主迴圈（ECS、物理、攝影機、故事、小遊戲）
                                   │
                  區塊／室內串流 ──┴──▶ Web Workers（幾何產生）
                                   ▲
                 離線資料管線 → public/data/*.json（校園、建築、外觀）
```

### 資料管線

遊戲載入的是預先產生的 JSON；下列腳本用來重新產生它們（在 `frontend/` 執行）：

| 指令 | 說明 |
|---|---|
| `npm run campus:fetch` | 從 OpenStreetMap 下載並轉換校園資料 → `public/data/campus.json`（加 `-- --offline` 用本機快取） |
| `npm run buildings:build` | 驗證建築原始資料，輸出 `public/data/buildings/*.json` |
| `npm run facades:build` | 依 `assets-src/campus/facades.json` 產生外觀樣式與照片貼圖 |
| `npm run photos:ingest` | 讀取實拍照片的 GPS 與方位，配對到建築牆面 |
| `npm run assets:optimize` | 把模型壓成遊戲用格式（Draco + KTX2），規格見 [frontend/docs/asset-pipeline.md](frontend/docs/asset-pipeline.md) |

**平面圖室內**（`frontend/scripts/floorplan/`，Python）：`download_plans.py` 下載總務處平面圖 → `ocr_all.py`（macOS 內建 Vision OCR，需先編譯 `ocr.swift`）讀取房號與面積 → `trace.py` 抽出牆線、房間、門並對位到 OSM 外形；`overlay.py` 輸出檢查圖。各建築的對位提示寫在 `assets-src/floorplans/plan-buildings.json`。

**外觀工具**：開發伺服器上開 `http://localhost:5173/tools/facade.html`，可校正照片、參考街景、設定每棟建築的窗型與陽台等參數。街景分頁需要在 `frontend/.env.local` 放 `VITE_GOOGLE_MAPS_KEY`（Maps JavaScript API 的瀏覽器金鑰，限制 `localhost`）；街景只即時顯示，不下載也不存檔。

### 常用指令

```bash
cd frontend
npm run dev          # 開發伺服器
npm run typecheck    # 型別檢查
npm run build        # 型別檢查 + 正式建置（輸出 dist/）
npm run preview      # 預覽正式建置
```

## 部署

- **前端**：Vercel。`frontend/vercel.json` 把 `/api/*` 轉到後端，靜態資源長期快取。
- **後端**：Render。`backend/Dockerfile` 可建出容器映像，用法見 [backend/README.md](backend/README.md)。免費方案閒置會休眠，`.github/workflows/keep-warm.yml` 只在設定的時段（檔案內的 `WINDOW_START`／`WINDOW_END`）定時喚醒，報告前記得確認時段。

## 不在版本庫裡的東西

這些檔案只留在本機，請不要加進版控（`.gitignore` 已排除）：

- 總務處平面圖掃描檔（`assets-src/floorplans/**` 的 JPG／PNG）與 OCR 快取
- 實拍照片原檔與參考資料（`assets-src/photos/`、`assets-src/reference/`）
- 路人臉部照片（`frontend/public/textures/faces/`）
- 各種 `.env*`（API 金鑰、資料庫與 JWT 密碼）

## 資料來源

- 地圖資料 © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL）；遊戲畫面與地圖上都有標示。
- 室內格局依國立雲林科技大學總務處「校舍配置與面積手冊」平面圖，僅用於本專案的描繪，不隨專案散布。
- Google 街景只作為調整外觀時的即時參考，沒有下載、儲存或轉成貼圖。

## 文件

- [功能說明書](docs/spec/雲寶寶上學趣_功能說明書.pdf)（使用案例、架構圖、類別圖、循序圖）
- [期末專題報告](docs/report/雲寶寶上學趣_期末專題報告.docx)

## 團隊

[Allenhnn](https://github.com/Allenhnn)、[Dhung-2006](https://github.com/Dhung-2006)、[rickyhung1227](https://github.com/rickyhung1227)、[HenryXiang-1112](https://github.com/HenryXiang-1112)
