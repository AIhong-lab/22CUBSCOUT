# 22 團團部網站

22 團（稚齡、幼童軍、童軍、行義、羅浮）的團部網站：公佈欄、行事曆、活動報名、進程與技能章（專科章）查詢；家長看得到孩子的進度、出席與報名；團長與服務員從同一個入口進後台點名、簽核、頒章、管理名單。

- 前端：GitHub Pages 上的單一網頁 `web/index.html`（原生 HTML/CSS/JS，可「加入主畫面」當 App 用）
- 後端：Google Apps Script（`gas/`），資料存在團長 Google 帳號裡的 Google 試算表
- 登入：帳號密碼（家長、服務員、團長都一樣）；沒有用 LINE Login、也沒有用 LIFF
- LINE：只用 **Messaging API（LINE 官方帳號）**
  - 圖文選單：六格網頁連結，給所有人用（試算表選單一鍵安裝）
  - 管理員：在網站產生**配對碼**，傳給官方帳號完成連結，之後收達標通知、打「點名」等關鍵字
  - 家長：同樣用配對碼連結，之後可打關鍵字查進度、集會、活動、請假（只回覆，不主動推播）
- repo 裡沒有任何孩子、家長的資料或金鑰；GitHub Pages 只發佈 `web/`、根目錄轉址頁與圖文選單圖片（`.github/workflows/pages.yml`）

## 文件
- **操作手冊**：[家長版](docs/MANUAL-parent.md)｜[服務員版](docs/MANUAL-staff.md)｜[完整版（團長）](docs/MANUAL.md)｜[交接手冊](docs/HANDOVER.md)｜[標準作業流程](docs/SOP.md)
- 需求規格：[docs/SPEC.md](docs/SPEC.md)
- 設定與部署步驟（含 clasp）：[docs/SETUP.md](docs/SETUP.md)
- 手動測試：[docs/TESTING.md](docs/TESTING.md)
- 個資說明：[docs/PRIVACY.md](docs/PRIVACY.md)
- 第二期規劃：[docs/ROADMAP.md](docs/ROADMAP.md)
- 變更紀錄：[docs/CHANGELOG.md](docs/CHANGELOG.md)

## 網址
- 網站：https://aihong-lab.github.io/22CUBSCOUT/web/
- 進程查詢（不用登入）：https://aihong-lab.github.io/22CUBSCOUT/web/#progress
- 技能章查詢（不用登入）：https://aihong-lab.github.io/22CUBSCOUT/web/#badges

## 開發
```bash
npm test          # 純邏輯與後端模擬測試
npm run test:web  # 網頁測試（Playwright）
npm run build     # 產生 dist/Code.gs（整份貼到 Apps Script）與 dist/Index.html
```
