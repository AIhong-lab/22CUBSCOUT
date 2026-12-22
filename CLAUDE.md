# CLAUDE.md — 幼童軍進程與技能章查詢系統

> 給接手維護的工程師（含 Claude）看的專案說明。**唯一的需求來源是 `docs/SPEC.md`**；本檔與 SPEC 衝突時以 SPEC 為準，並立即修正本檔。
> 全程用繁體中文溝通，程式碼註解也用繁體中文。
> 助理「22」的每次變更記在 `docs/HANDOVER.md` 的「變更紀錄」（新的在最上面）。Gemini 的入口是根目錄 `GEMINI.md`，指向同一節。

## 目前進度
- 階段 0A 完成：規格、專案結構、種子資料。
- 2026-11-14 改為帳號密碼登入（見 SPEC 附錄第 7 點），已改寫 SPEC 本文。
- 階段 0B 技術驗證通過（2026-11-14 團長實測）：
  - ① GitHub Pages（text/plain POST）呼叫 GAS：電腦與手機瀏覽器皆成功，單次約 0.9～2.3 秒（含冷啟動）。
  - ② 註冊、登入、記住我、憑證過期回登入畫面、錯誤訊息一致：皆通過。HMAC-SHA256 雜湊 1000 次約 380 毫秒 → 正式版 2000 次，附錄第 96 點起 4000 次（`HASH_ITERATIONS`）。
  - ③ LINE webhook 打到 GAS（302 轉址不影響）並以 reply API 回覆：通過。Verify 按鈕結果不作為判斷依據。
  - 0B 驗證程式已於階段 2 刪除；Script Properties 的 `WEBHOOK_KEY`、`LINE_MESSAGING_TOKEN` 沿用。
- 階段 1 完成：`gas/Logic.js`（純邏輯，GAS 以全域 `Logic` 使用、Node 以 require 使用）＋ `tests/logic.test.js`（46 項，`npm test` 全過；另以故意改壞程式確認測試抓得到錯）。
- 點名系統已寫入 SPEC 7.13（排入階段 4A）。出席與進程的連動已寫入 Logic.js：羚羊 `P-羚羊-7` 依出席自動完成（計算而得、不寫入完成紀錄）、狼鹿豹需「晉級所需出席次數」。出席率已寫入 Logic.js（`attendanceRate`、`periodOf`）。
- 階段 2 完成（程式與模擬測試）：`setup()`、帳號註冊／登入／憑證、綁定與告知同意、家長查詢 API。72 項測試全過。待團長部署並執行 `setup()` 確認試算表。
- 階段 3 完成（前端與模擬測試）：`web/index.html` 家長端（登入／註冊三步驟／忘記密碼／重新同意／首頁／進程／技能章／出席／我的資料／列印簽核單），後台為佔位頁。`GAS_URL` 已填入團長的部署網址（2026-11-14），待團長實測。
- 階段 4A 完成（程式與模擬測試）：後台 API（`AdminApi.js`、`Backup.js`、LINE 配對）與後台畫面；網頁改為闖關冒險風格（SPEC 附錄第 19 點）。`npm test` 92 項、`npm run test:web` 全過。
- 里程碑一期間新增：小隊清單（SPEC 7.2、附錄第 20 點）：`Logic.parseList`／`changeSquads`、API `squadList`／`squadSave`、後台「更多 → 🏕️ 小隊設定」；`cubSave` 只接受清單內的小隊。
- 里程碑一期間新增：公開頁面（SPEC 第六節第 11 點、附錄第 21、22 點）：公開 API `catalog`（`PUBLIC_ACTIONS`，只回傳啟用項目與說明，快取 5 分鐘）；前端 `renderHome`（首頁 `#home`）、`renderCatalog('progress'|'badges')`（`#progress`、`#badges`），`setHash` 更新網址方便分享；未登入者預設看首頁。
- 里程碑一期間新增：進程細項（SPEC 附錄第 24、27 點）：團自訂細項掛在官方項目下，只顯示不勾選、不影響達標；`Logic.parseDetails`／`buildDetailSeed`、`loadDetails_`／`detailsView_`（白名單 group/standard/life/subs）；catalog（快取鍵 `CATALOG2`）、`buildCubView_`、`cubAdminDetail` 的項目帶 `details`；前端 `detailsHtml()`。技能章不掛細項；晉級所需技能章枚數先不做。
- 里程碑一期間新增：新的註冊方式（SPEC 附錄第 31 點、7.2-1）：`register` 沒帶 `code` 走 `registerByRequest_`（身分、孩子姓名、同意）→ 寫「註冊申請」；`requestChildren`（已登入加孩子）；後台 `requestList`／`requestApprove`／`requestReject`（權限 `reviewRequests`，團長）；`me.requests`；`adminHome.alerts.pendingRequests`。結案時清空填寫姓名。前端 `renderSignup1~3`、`renderNoCub` 顯示申請狀態、`ADMIN_PAGES.requests`。舊的代碼註冊保留。
- 2026-11-15 團長同意開始階段 4B：`gas/ItemsAdmin.js`（項目管理 API：`itemsTree`、`itemSave`、`itemToggle`、`itemMove`、`sectionRename`、`unitSave`、`detailSave`、`detailToggle`、`itemsExport`、`itemsReload`；新增／停用／啟用先回 `needConfirm` 影響預覽）、設定頁（`settingsGet`／`settingsSave`／`consentSave`，`Logic.validateSettingValue`）、`ensureBackup_()`（setup 自動建立備份資料夾與每週排程）、試算表選單「團長預設帳號（admin）」（`ensureDefaultAdmin_`，隨機密碼只顯示在視窗）。前端 `ADMIN_PAGES.items`、`ADMIN_PAGES.settings`。
- 體驗者（SPEC 附錄第 40 點）：狀態「體驗」、`Logic.trialProgress`（只算一般團集會）、`cubsOnDate_(date, type)`（大活動不列體驗者）、`cubJoin`（轉為入團）、`adminHome.trials`、家長端 `trial`；剛入團出席用 `newbieAfter`（入團日之後）。
- 名單直接編輯（SPEC 附錄第 41 點）：`cubBatchSave`（同一位多筆會合併、有錯整批不寫）、前端 `ADMIN_PAGES.cubs` 的 `edit` 模式。
- 2026-11-15 全面檢查後修正：體驗者的綁定碼可用（`checkBindCode`）、`admin` 為保留帳號（`isReservedUsername_`）且選單重設密碼時清除其登入失敗紀錄、視為通過的剛入團不顯示修改／撤銷頒章、出席總覽列出體驗者。
- 階段 5 完成（模擬測試，SPEC 第八節、附錄第 43 點）：`gas/Notify.js`——`syncNotifications_`（達標推播、去重、清除、再提醒）、`scanCubs_`（首頁與通知共用）、`linePush_`（multicast）、`handleKeyword_`、`dailyJob`／`ensureDailyTrigger_`；`registerAdmin_` 依 `NOTIFY_AFTER` 在動作後呼叫 `notifySafely_`（失敗不影響主要操作）。弱密碼檢查 `Logic.isWeakPassword`。審核可核准為體驗者（`mode: 'trial'`）。前端 `#award=` 連結。
- 小隊輔、正副小隊長、公告欄等（SPEC 附錄第 45 點）：`gas/TeamApi.js`——`squadStaffSave`（`me.mySquads` 讓點名／簽核預設帶自己的小隊，不限制權限）、`cubRoleSave`／`canLeadSquad_`（狼級以上；小隊沒有狼級以上時羚羊也可）／`endRoleInRow_`（換小隊、離團、升團自動卸任）、公開 API `notices`＋`noticeList`／`noticeSave`（只下架不刪除）、`cubImport`、`parentLeave`；狀態「升團」（`Logic.GRADUATED`，`cubLeave` 帶 `reason`）。前端 `mountNotices`、`ADMIN_PAGES.notices`、`downloadCsv`、`mySquad()`。交接手冊 `docs/HANDOVER.md`。
- 最高權限鎖在 admin（SPEC 附錄第 46 點）：`ownerId_()`（帳號名稱 admin 的帳號ID）、`Logic.validateAdminChange(admins, actorId, change, ownerId)`、`guardOwner_`（帳號停用／刪除／臨時碼）；`me.isOwner`、`adminList.ownerExists`。沒有 admin 帳號時照舊規則。
- 後台選單整理（SPEC 附錄第 47 點）：選單顯示「帳號申請」（頁面鍵仍是 `requests`）、「列印紙本」（`print`）；`PAGE_GROUPS`／`mountPageSeg` 把 overview＋attOverview、calendar＋periods、admins＋accounts 各合併成一個選單項目（頁內切換鈕 `#gseg`）。
- 後台首頁與刪除權限（SPEC 附錄第 48 點）：`ADMIN_PAGES.home` 上半部用 `homeIntroHtml`（和 `renderHome` 共用），後台區塊從 `#adminZone` 開始、快捷按鈕 `#adminQuick`；`privacyExecute` 的 `delete` 只有 admin（`me.ownerExists`／`me.isOwner`）。
- LINE 圖文選單與公開頁面（SPEC 附錄第 49 點）：分頁「網站內容」（`SHEET.SITE`，鍵 about／activity／fb）、公開 API `siteInfo`（含本月起的啟用集會，白名單 date/name/type/note）、`siteContentGet`／`siteContentSave`（在 TeamApi.js）；前端 `loadSite`、`drawCalendar`（首頁 `#calCard`）、`renderInfo('notices'|'calendar'|'about')`（`INFO_PAGES`，網址 `#notices`、`#calendar`、`#about`）、首頁 `#homeLinks`、設定頁表單 `#fw`。畫面上稱「公佈欄」。圖文選單圖片 `docs/line-richmenu.jpg`（由 scratch 腳本產生，六格都是「連結」動作）。
- 活動報名、繳費紀錄與章的圖片（SPEC 附錄第 50 點）：`gas/EventApi.js`——`eventAdminList`／`eventSave`／`eventRegs`／`eventPay`／`eventRegRemove`（權限 `manageEvents`，團長）、登入後 `eventList`／`eventRegister`／`eventCancel`、`publicEvents_`（併入 `siteInfo.events`）、`deleteRegsOfAccount_`；`Logic.validateEvent`（擋機敏題目）／`validateEventPeople`／`EVENT_IDENTITIES`；時間用 `'YYYY-MM-DDTHH:mm'` 字串（`nowStamp_`）。章圖：`unitImages`（公開）／`unitImageSave`、`Logic.isUnitImage`。前端 `ADMIN_PAGES.events`、`renderInfo('events')`、`renderEventForm`、`pendingEvent`、`iconOf` 回傳 `.uic` 容器＋`applyUnitImages`（MutationObserver）、`shrinkImage`。
- 活動存檔試算表（SPEC 附錄第 51 點）：`syncEventSheet_`（另開試算表檔案，分頁「報名名單」「活動資訊」，整份重寫）、`afterSync_`（各動作回傳的 `_ev` 觸發，失敗不影響主要操作）、`eventSheetSync`、`eventFolder_`（`EVENT_FOLDER_ID`）、`safeCell_`（防公式）；`eventRegs.sheetUrl` 只給團長。這是系統唯一會寫到主試算表以外檔案的地方。
- 活動報名對象與資料保留（SPEC 附錄第 52 點）：`canRegisterEvents_`（管理員或綁定在團／體驗孩子）、`eventList.eligible`；`purgeEndedEvents_`（`dailyJob` 呼叫；先 `syncEventSheet_` 成功才刪報名並寫「封存時間」），封存後 `eventSave`／`syncEventSheet_` 拒絕。
- 章的內建圖與進程顯示範圍（SPEC 附錄第 53 點）：前端 `BADGES`（四級菱形 SVG）、`triBadge`（技能章三角形，顏色 `BADGE_COLOR` 依分類）、`iconOf`（有內建圖時加 `.art`）、`lvIcon`、`levelWindow(currentLevel)`（家長闖關、家長首頁、已登入家長的公開進程頁）。上傳的章圖仍優先（`applyUnitImages`）。
- 網頁由 GAS 提供（SPEC 附錄第 56 點）：`npm run build` 另產生 `dist/Index.html`（＝`web/index.html`）；`doGet` 用 `HtmlService.createHtmlOutputFromFile('Index')`；前端 `IN_GAS` 時走 `google.script.run.apiFromPage`、`gasHash`／`google.script.url.getLocation`（`?p=` 或 `#`）、`gasBase`（`ping.webUrl`）。**公開函式（非底線結尾）訪客都呼叫得到**：`setup`→`setupCore_`、`dailyJob`→`runDaily_`、`weeklyBackup`→`runWeekly_`（`throttle_`），測試一律呼叫內部函式；`tests/web/gas-mode.js` 是 GAS 模式冒煙測試。
- 鎖在 GAS 與加速（SPEC 附錄第 57 點）：設定「允許外部網頁連線」＝否時 `doPost` API 回 `ERR.MOVED`（前端 `showMoved`）；`doGet` 用 `bootData_()` 把公開資料內嵌進 `<script id="boot"></script>`（前端 `window.__BOOT`）；`cachedPublic_`／`clearPublicCache_`（`registerAdmin_` 每次動作後清）；`webUrl_()` 預設改回 GitHub（附錄第 60 點）。`npm run test:web` 會跑三段：一般、`E2E_GAS=1`、`gas-mode.js`。
- 加速（SPEC 附錄第 58 點）：`ss_()` 快取試算表（`SS_CACHE_`／`SHEET_CACHE_`）；`readAll_` 對項目總表、級別與章說明、進程細項、設定使用 CacheService（`sheetCacheKey_`，`invalidate_` 與 `onEdit`／`clearAllCaches_` 清除；模擬環境預設關閉，`env.flags.sheetCache`）；`startup` API（me＋第一個畫面，前端 `state.prefetch`）。
- 正式網站維持 GitHub Pages（SPEC 附錄第 59 點）：`web/index.html` 有 CSP meta（connect-src 只允許 script.google.com／script.googleusercontent.com；建置 `dist/Index.html` 時拿掉這行）、`referrer` no-referrer、被框住時不顯示內容（`!IN_GAS && window.top !== window.self`）。**之後網頁若要載入任何外部資源，必須同時更新 CSP**，e2e 會把 CSP 阻擋當成錯誤。「允許外部網頁連線」必須維持「是」。
- LINE 圖文選單改版（SPEC 附錄第 60 點）：`docs/line-richmenu.jpg` 是團長提供的設計圖（放大成 2500×1686；換圖時六格位置要對齊三欄兩列）；`tools/richmenu.js` 是程式版備案（需指定輸出路徑）；試算表選單「📱 安裝 LINE 圖文選單」（`gas/RichMenu.js`，建立→上傳圖→設預設→刪舊的同名選單，失敗會清掉半成品）；`webUrl_()` 預設改回 GitHub（WEB_URL → `DEFAULT_WEB_URL`）。
- 點名與請假再整理（SPEC 附錄第 61 點）：`Logic.ATTEND_MARKS`／`isPresent`（遲到算出席；判斷出席一律用 `isPresent`，不要寫 `=== '出席'`）、`attendanceCounts` 多回傳 `late`；集會 `counts`（「計入進程」欄，`counts === false` 的出席不算晉級、自動完成與 `trialProgress`，出席率照算）；`meetingSave` 收 `counts`；前端 `MARK_LABEL`／`MARK_ICON`、行事曆 `[data-ct]`、`.list-row.mrow`。不收請假原因；團部ID 在 ROADMAP。
- 手機 App（PWA，SPEC 附錄第 62、97 點）：`web/manifest.json`、`web/sw.js`（只快取同網域 GET：有舊版網頁就立刻開、同時背景下載新版；圖示先快取；改 sw.js 要把 `VERSION` 加 1）、`web/icons/`（去背團徽米色底，`python3 tools/appicon.py` 產生，附錄第 124 點）；註冊只在 `!IN_GAS && isSecureContext`；CSP 有 `manifest-src 'self'; worker-src 'self'`。`tests/web/pwa.js`（本機伺服器＋離線開啟＋慢網路立刻開舊版）；e2e 用 `serviceWorkers: 'block'`。離線點名在 ROADMAP。
- **打開網站更快（SPEC 附錄第 97 點，2026-12-01，後端 `2026-12-01c`）**：`#bootHome` 在大程式下載完前先畫首頁；最前面小程式送 `siteInfo` 帶 `bundle:true`（`window.__earlyPublic`；舊後端忽略 bundle 仍回行事曆；新後端同一包帶 `notices`／`images`，缺的再平行補）。另有 `publicHome`。快取 `PUB_IMAGES`（一包由 `PUB_SITE`／`PUB_NOTICES`／`PUB_IMAGES` 組成；`cachedPublic_` 超過 30000 字切段存，CacheService 一值最多 100KB，mock 會擋）。GAS 內嵌或 `google.script` 時不送。後端版本提醒仍是 `APP_VERSION` 對 `me.serverVersion`。不拆 `index.html`。Service Worker v3：有舊版立刻開，背景比對到新版時 `postMessage` → 網頁 `#newVer`。**舊後端相容**：頁首讀 `localStorage.pubBundleOk`，不是 1 時 `notices`／`unitImages` 和 `siteInfo` 同時送（`__earlyNotices`／`__earlyImages`），網頁用 `ensureNotices`／`ensureImages`／`publicFlight`／`initialPending` 取用，**不要再加會排在行事曆後面才問公告的寫法**。骨架按鈕 `data-boot` → `window.__bootTap`。測試 `tests/faster.test.js`、`tests/web/fast.js`。
- LINE@ 與 PWA 分工（SPEC 附錄第 63 點）：維持帳號密碼、不用 LIFF；管理員關鍵字「點名」→ `rollReplyText_()`（Notify.js；今天或下一場集會、已請假名單、`web/#roll=集會ID`）；前端 `pendingRoll`（登入後開 `ADMIN_PAGES.roll` 的 `params.meetingId`）。家長推播待團長討論。
- 羚羊自動完成（SPEC 附錄第 64 點）：`computeCubProgress` 的出席自動完成項目只算「該項目所屬級的上一級頒發日之後」的出席（上一級沒頒發→不自動完成；視為通過沒有日期→全部算）；舊生用補登剛入團，不設基準日。
- 上線前檢查（SPEC 附錄第 65 點）：`adminHome.alerts.placeholders`（`placeholderPlaces_()`：最新個資告知、了解幼童軍含「【請填寫」；只給有 `manageSettings` 的人）；不採用寫死的剛入團基準日。
- 公開頁面載入（SPEC 附錄第 66 點）：`renderInfo` 先用 `noticeData`／`siteData` 畫面再背景更新（`infoSeq` 與 `#infoBack[data-seq]` 防止換頁後被舊回應蓋掉）；GitHub 版 `api()` 用 AbortController 45 秒逾時（`window.__apiTimeout` 給測試用）。`tests/web/slow.js`。
- LINE 選單右下角（SPEC 附錄第 67 點）：`RichMenu.js` 的 `TEAM_FB_URL`（22 團 FB 粉絲專頁）是沒填「網站內容 → FB 網址」時的預設；三份手冊都有 LINE 官方帳號章節（完整版「五之二」）。
- **暫停 LINE 官方帳號（SPEC 附錄第 122 點，後端 `2026-12-11b`）**：設定「使用 LINE 官方帳號」預設否；`lineOn_()`／`lineToken_()`（Notify.js）——**任何呼叫 LINE 的程式一律用 `lineToken_()` 取 token，不要直接讀 `LINE_MESSAGING_TOKEN`**；`handleWebhook_` 在關閉時直接結束；`me.lineOn`，前端 `lineOn()`。測試 `tests/linepause.test.js`；要測 LINE 的測試在 setup 後呼叫 `env.lineOn()`。
- **審查後的必修項目（SPEC 附錄第 125 點，後端 `2026-12-18a`）**：①自己申請的註冊（`registerByRequest_`，含羅浮本人）在鎖裡先跑 `checkSignupGuard_`：要有 `signupTicket`（公開動作 `signupTicket` 發的，暫存 `SIGNUP_`＋票，6 小時、一次）、拿票滿 3 秒、隱藏欄 `website` 空白；網頁 `fetchSignupTicket(ctx)`（用 `apiRaw`，失敗不報錯）、`honeypotHtml()`。`tests/gas-mock.js` 預設 `SIGNUP_GUARD=off`，**要測註冊防機器人時 `loadGas({ signupGuard: true })`**；新增自己申請的註冊流程也要經過 `checkSignupGuard_`。②網頁組 CSV 一律用 `downloadCsv`（每格經過 `csvSafe`），**不要再另外手寫 CSV**；`parseTable` 每格經過 `unguardCell`。③**新分頁凡是會寫進使用者輸入的欄都要加進 `TEXT_COLUMNS`**（操作日誌是 2～6 欄）；`updateRows_` 寫入公式字元開頭的文字前會先設純文字。④公開資料經過 `PUBLIC_FILTERS`（`dispatch_` 最後一步，依 `publicTabsFor_(req)`）；**新增會回傳簡介、公告、月曆、進程或技能章的公開動作，要加進 `PUBLIC_FILTERS`**，不要只靠 `publicTabs` 在網頁藏。官網文字：LINE 官方帳號暫停中，註冊教學不寫「連結 LINE」（恢復時再加回 `REG_STEPS`）；**官網任何「聯絡我們」都要有沒填聯絡方式時的退路**（目前寫「團集會時直接找團長」），FB 卡片讀到網址才顯示。
- **AEO／SEO（SPEC 附錄第 128 點，2026-12-21，只改官網與發佈流程）**：`site/sitemap.xml`（`sitemap()`、`SITEMAP_SKIP`）、`SEARCH_VERIFY`（首頁驗證 meta）、`PLACE`／`PLACE_NOTE`（北投樹屋）、`JOIN_FAQ`（加入我們 `#joinFaq` 與 `#ldFaq` 同一份）、首頁 `#ldOrg`。**文字處理函式在 `site/assets/site-text.js`（`window.SiteText`），site.js 與 `tools/site-prerender.js` 共用，不要在 site.js 另外寫一份**。`site-prerender.js` 在發佈流程把後台官網設定寫進網頁（讀不到就不改）；**改官網會由 site.js 填的區塊時，要一起看 site-prerender.js 的寫入位置**（`tests/aeo.test.js` 會抓找不到的位置）。測試 `tests/aeo.test.js`。
- **整站總表「AI 破綻」沒過的項目（SPEC 附錄第 130 點，2026-12-22，只改官網與網頁樣式）**：卡片短說明要控制斷行時用 `tools/site-build.js` 的 `ph()`（照句子包 `.ph`）；分團卡、進程卡用 `phCard()`，**每塊最多 7 個字，改卡片文字時超過的那一句要在 `PH_CUT` 加切點**（測試會數），**不要對中文短句用 `text-wrap: balance`**（會把詞拆開）。`site.css` 開頭的規則——**字級只用 16、18、19、21、24、30（手機大標 28）；圓角只用 `--radius`、`--radius-s`、`--btn-radius`、`50%`、`0`；`margin`／`padding`／`gap` 一律 4 的倍數**（A4 列印版 `.a4`、`@media print` 另外一套），`tests/polish1222.test.js` 會檢查。內文斷行用標籤選擇器的 `text-wrap`（不要加在 class 上，會蓋掉 `white-space: nowrap`）。月曆日期下的分團字 `small.mcal-g`（`ABBR`、`dayMark`；不要用 `span`）。首頁公告、活動報名兩張卡在產生的網頁裡一開始 `hidden data-empty="1"`、`#homeTwo` 一開始 `.solo`，由 site.js 的 `applyConfig`＋`hideEmpty` 打開；`site-prerender.js` 發佈時寫首頁 FB 卡。加入我們「加入的步驟」只有兩顆按鈕，其他用 `.textlinks a.tl`。外觀 A 沒有咖啡色（`--join-bg` 是深綠）。
- **批次核准的同名直接連結（SPEC 附錄第 129 點，2026-12-22，只改網頁）**：`<batchConfirm>` 區段（`BATCH_LINK_WARN`、`BATCH_LINK_ACK`、`batchWho`、`batchConfirmHtml`，**這一段只能用 `esc`**，`tests/linksame.test.js` 會拿出來單獨跑）；有要直接連結的，`#bGo` 先 `disabled`，勾 `#bLinkAck` 才解鎖；`#bGoNew` 一定帶 `linkSame: false`。後端沒改（只擋團長沒看清楚，不擋有心的管理員）；**之後動批次核准的畫面，不要把這個確認拿掉**。
- **同名直接連結後端也擋（SPEC 附錄第 131 點，2026-12-22，後端 `2026-12-22a`）**：`requestApproveBatch` 要直接連結的申請一定要列在 `linkAck`（字串陣列，預覽 `willLink[].requestId`）；沒列的放進沒核准名單（`LINK_ACK_REASON`）。**不要改回「有 `linkSame` 就連」、不要收 `linkAck: true` 這種全部確認的旗標**；預覽不回傳團員編號。測試 `tests/linkack.test.js`。
- **家長註冊還沒開放的提醒（SPEC 附錄第 132 點，2026-12-22）**：官網「加入我們」「家長註冊教學」的 `#signupPrep`（字在 `site-build.js` 的 `SIGNUP_PREP`）由 `site.js` 的 `startSignupPrep()` 照公開 `consentText` 的 `incomplete` 顯示；**只切換 `hidden`，不要把後端的字寫進畫面**。團部系統的短說明也可以用 `<span class="ph">` 照句子斷行。
- **分團點名專用網址（SPEC 附錄第 127 點，2026-12-21，只改網頁）**：`web/?roll=代號` → 頁首小程式換 `manifest-roll-代號.json` 與主畫面名稱、設 `window.__rollApp`；`rollAppSec()`（start() 在 `#roll=` 之後記 `pendingRoll = ',分團'`，**不拿掉 `?roll=`**）；點名頁 `rollTipHtml(sec)`。**新增分團時要一起加 manifest 與頁首小程式的代號表**。測試 `tests/rollapp.test.js`。
- **設計審查後的官網整理（SPEC 附錄第 126 點，2026-12-21，只改官網）**：首頁 `#homeTwo`（公告卡藏起來時 `.solo` 佔滿一列）；首頁沒有公告／報名中活動時整張卡藏起來（`hideEmpty`、`data-empty`）；`site/404.html` 由 `site-build.js` 的 `notfound` 產生（`file`、`root: SITE_URL`、`noindex`，**頁面連結一律完整網址**；`move-site.js` 也收）；標題列**沒有** `.head-join`（只有團名、選單、登入）；大圖區次要入口用 `.hero-link`；`unitCards(root, ages)`（加入我們不寫年齡）；`.unit b` 用 `--brand`，**分團顏色只留色條與行事曆圈圈**。
- **目前狀態**（2026-11-16；全團第 1 期見下方附錄第 74 點、第 2 期見附錄第 77 點）：階段 0A～5 與附錄第 45～51 點的程式都已完成並通過模擬測試（`npm test` 150 項、`npm run test:web` 全過）；GAS 版在團長的實際環境進不去，**正式網站維持 GitHub Pages**（附錄第 59 點）；GAS 版程式保留但不使用。**尚未在真實環境驗證**：LINE 推播（Flex、multicast）與圖文選單、每日／每週排程、活動存檔試算表（DriveApp 建檔與搬移）、章圖上傳的縮圖效果。第二期（ROADMAP）未做。團長回報的問題優先處理。
- 多分團（SPEC 附錄第 68 點，2026-11-19 只定規格、尚未寫程式）：將擴充成 22 團團部網站；第一期骨架為分團欄位（空白＝小狼）、權限範圍（管理員／總團／團長（含副團長）／服務員／家長／小孩）、綁定紀錄「關係」、小狼模組化、恢復邀請碼。升團與離團（附錄第 69 點）、三項登記（附錄第 70 點）已定。
- 多分團骨架（SPEC 附錄第 71 點，2026-11-19 已實作）：`Logic.SECTIONS`／`sectionOf`（空白＝小狼）／`CENTRAL`（總團）／`effectiveAdmins(rows, section)`／`validateStaffChange`；`loadAdminRows_()`（管理員分頁全部列）與 `loadAdmins_()`（**只回在小狼有效的身分**，總團視為團長並標 `scope`，LINE userId 跟著人走）；`requireAccount_` 多回 `staff`、`isCentral`；`me.staff`／`isCentral`／`canManageStaff`。`gas/StaffApi.js`：`staffList`、`staffSave`、`inviteCreate`（`requireStaffManager_`：admin 或總團）。邀請碼帶分團、職稱（`redeemInvite_` 依分團寫入）。前端 `ADMIN_PAGES.staff`、`renderNoCub` 的「分團功能準備中」。總團不能在 `adminUpdate`／`adminRemove` 修改。官方進程資料 `data/sections/`（未匯入）、轉換程式 `tools/sections-convert.py`。測試 `tests/web/sections.js`。**新增任何後台功能都要想清楚屬於哪個分團**；目前 `loadAdmins_()` 等於「小狼」。
- 後端版本檢查（SPEC 附錄第 72 點）：`APP_VERSION` 在 `gas/Config.js` 與 `web/index.html` 各一份，**改任何 gas/ 程式都要把兩邊一起改成新版本號**（格式 `YYYY-MM-DD` 加小寫字母，npm test 檢查一致）；`me.serverVersion`、`ping.version`；不一致時團長後台首頁紅色提醒。網站後端網址 2026-11-19 改連團長維護中的專案（原網址屬另一個舊專案）。
- **全團上線（SPEC 附錄第 73 點，目標 2027-01-01）**：配置 23 項已定，分三期（第 1 期全團共用功能、第 2 期稚齡進程優先、第 3 期本人登入／升團／三項登記）。每期開新對話，先讀附錄第 73 點再動工。
- **第 1 期已實作（SPEC 附錄第 74 點，2026-11-19，模擬測試通過、未在真實環境驗證）**：
  - 目前分團：網頁 `api()` 每個請求帶 `_sec`（`state.section`），`requireAccount_(token, section)` 用 `Logic.staffSections`／`pickSection` 決定 `who.section`、`who.admin`（admin、總團在每個分團都是團長）；`registerAdmin_` 設 `CUR_SEC_`（`dispatch_` 開頭清空）。**後台程式一律用 `secCubs_()`、`findCub_()`（只找目前分團）、`squadListOf_()`、`sectionSettingOf_()`、`loadAdmins_(section)`**，不要直接 `loadCubs_()` 列名單（ID 產生、綁定碼、家長端除外）。`cubsOnDate_(date, type, section)`。新增團員要寫第 12 欄分團（`curSec_()`）。
  - 進程只在 `Logic.PROGRESS_SECTIONS`（小狼）：`PROGRESS_ACTIONS` 在其他分團回 FORBIDDEN；`buildCubView_`／`cubAdminDetail` 回 `hasProgress`；`progressCubs_()`（Notify）只掃小狼。
  - 全團共用功能：`SHARED_ACTIONS`（動作 → 功能）＋`canShared_(who, 功能)`，設定鍵「共用功能權限：系統設定／網站內容／個資告知／帳號管理／備份」（`Logic.SHARED_FUNCS`、`canShared`，預設總團）。設定頁 `settingGroupFor_`：全團／分團／權限；各分團設定鍵 `Logic.sectionSettingKey`（小狼用原鍵，其他加「（分團）」，`optional` 不報錯）。`canManageAll_(who)`：全團集會、公告、活動、年度預設（admin、總團；沒有 admin 時團長）。`adminCandidates`（指定管理員時搜尋帳號，只回帳號與稱呼）。
  - 對象：`Logic.ALL`（全團）、`targetOf`／`targetIncludes`（集會、公告、年度出席）、`parseTargets`／`targetsInclude`（活動可複選）；`meetingVisible_`／`canEditMeeting_`／`findMeeting_`、`canEditNotice_`、`canManageEvent_`／`findManagedEvent_`／`eventTargets_`、`accountSections_`（報名資格）、`sectionPeriod_(section, date)`（分團自己的，沒有就全團預設）。
  - 帳號申請：`Logic.UNASSIGNED`（未指定）、`requestSection_`、`childSections_`（`childSections` 與 `childNames` 對應、`staffSection`）、`requestVisible_`、`requestAssign`；核准時第 12 欄寫實際分團。
  - 前端：`SECTIONS`／`SEC_INFO`（full、slug、icon）、`secFull`、`roleName`（羅浮群長）、`targetSel`／`targetPill`、`switchSection`（`#secSel`）、`adminTabs()`／`secHasProgress()`／`canShared()`／`pageOk()`；公開 `renderHome`（團部入口 `#secCards`）、`renderSectionPage(sec)`（`#cub` 等）、`renderCatalog(view, {sec})`（`#secTabs`、`#scout/progress`）、`mountNotices(max, after, secs)`／`noticesFor`、`drawCalendar(el, site, ym, secs)`、`mountCalendarAndFb`；家長 `viewHomeBasic`（非小狼）、`mySecs()`；註冊 `secSelectHtml`／`childSecsOf`。測試 `tests/sections.test.js`、`tests/web/sections.js`。
- **第 2 期已實作（SPEC 附錄第 77 點，2026-11-23，模擬測試通過、未在真實環境驗證）**：
  - 進程模組：`Logic.PROGRESS_MODULES`（小狼、稚齡；`PROGRESS_SECTIONS` 由它產生）、`progressModule`／`levelsOf`／`isLevelOf`／`idPrefixOf`／`currentLevelOf`／`progressParams(settings, section)`（只取該模組用得到的設定）。`computeCubProgress` 帶 `section`：只算該分團的項目（`item.sec`）與頒章（`award.sec`）；剛入團、出席自動完成只有小狼（`newbie`、`autoItem`）；稚齡有完成期限（`deadlines`，`u.deadline`／`u.deadlineState` soon／over，只看 nextLevel，家長端 `buildCubView_` 拿掉）。⑨ 的專科章枚數／必修章等童軍上線再做。
  - **項目的 `item.section` 是「大項」（舊名），分團是 `item.sec`**；頒章、級別與章說明、章圖的分團也是 `sec`。寫分團欄一律用 `secCell_(sec)`（小狼留空）。`loadUnits_(section)`（一定要給分團，沒給時用目前分團）、`loadAllUnits_()`、`sectionItems_(section)`、`loadUnitImages_(section)`。
  - 稚齡資料由 `tools/build.js` 的 `SEED_SECTIONS` 放進 `SEED.sections`，`ensureSectionSeeds_()`（setup）在沒有稚齡項目時新增。各分團進程設定 `scope: 'progress'`（例如「完成期限月數：地球（稚齡）」），`settingGroupFor_` 只給該分團。
  - 公開 `catalog` 帶 `section`（快取鍵 `CATALOG2_稚齡`，`removeCatalogCache_()`）；章圖公開鍵小狼 `類別|名稱`、其他分團 `分團|類別|名稱`。`scanCubs_` 多回 `due`（期限），通知依分團分開推。
  - 前端：`SEC_LEVELS`、`progSec`／`setProgSec`（家長＝孩子的分團、公開＝選的分團、後台＝目前分團；`iconOf` 的章圖鍵與 `levelWindow` 依此）、`lvs()`、`SEC_TEXT`、`SEC_FINISH`、`GROUP_ICON`、`beaverIntroHtml`、`loadCatalog(sec)`（`catalogData` 依分團）。**新增分團進程時，前後端的級別清單要一起加**。測試 `tests/beaver.test.js`、`tests/web/beaver.js`。

- **權限設定、移交中心、童軍本人帳號、選單精簡（SPEC 附錄第 76 點，2026-11-23 拆回團長交接包，模擬測試通過、未在真實環境驗證）**：
  - 權限：`Logic.PERM_FEATURES`（33 項，`scope` public／parent／admin，`actions` 對應後端動作，`sharedFunc` 對應共用功能，`locked`）、`defaultPermRows`、`parsePermRules(rows, settingsValues)`（讀試算表二維陣列；沒有那一列的共用功能沿用「共用功能權限：○○」）、`validatePermUpdate`、`allowsFeature`（沒有最高管理員時團長照舊可用總團級功能）、`resolvePermissions`。後端 `loadPermRules_()`、`resolveWhoPerms_(who, isParent, isScoutSelf, section)`；`requireRole_` 先看權限表的 `actions`，沒列的動作才用 `Logic.can`；`canShared_` 也走權限表。API `permSettingsGet`／`permSettingsSave`（同步寫回共用功能權限設定）；`me.tabs`／`visibleTabs`／`permissions`／`accountType`／`allowedSections`；公開資料帶 `publicTabs`（只隱藏入口，不是保密）。**「全團系統參數設定」(tab_settings) 不綁 manageSettings**，分團團長仍可改自己分團的設定。
  - 最高管理員：`ownerId_()` 先讀設定分頁原始列「最高管理員帳號ID」（`OWNER_SETTING_KEY`，不在 `Logic.SETTINGS`、設定頁看不到），沒有才是 admin；`loadAdmins_` 合成列用 `ownerId_()` 並標 `_synthetic`（`adminUpdate` 拒絕改合成列）。API `handoverSummary`；網站移交 `handoverTransfer` 已由附錄第 79 點的 `ownerResign`（自己卸任）取代。
  - 童軍本人：`Logic.SCOUT_SELF`／`SELF_ELIGIBLE_SECTIONS`；`bindCub_(accountId, cub, version, relation, skipCodeDecrement)`（有「本人」綁定的帳號不能再綁別人）；`apiParentCreateScoutAccount_`（TeamApi）；`apiCubDetail_` 依 `member_progress`／`member_attendance` 過濾；`parentLeave`、`eventRegister` 依 `parent_leave`／`parent_events`。
  - 前端：`hasTab(id, fallback)`、`state.publicTabs`、`isTopAdmin()`、`myAllowedSecs()`、`PARENT_TABS()`／`PARENT_SEGS()`（函式）、`pageOk(k)`、`firstPageOf`、`PAGE_GROUPS`（6 組：集會、進程、團員、公告活動、帳號權限、團務設定）、`adminMoreItems`／`adminSideTabs`（8 入口）、`ADMIN_PAGES.perms`／`handover`、`ADMIN_PAGES.mine` 含 LINE 連結。後台首頁不再呼叫 `homeIntroHtml`。e2e 用 `openPage(k)` 進頁面。測試 `tests/perms.test.js`。
- **外部檢查修正（SPEC 附錄第 78 點，2026-11-25）**：`imgKey(cat, unit, sec)`（前端章圖鍵）；`assertEditorRun_()`（Setup.js，公開函式只限擁有者在編輯器執行；內部呼叫 `installDailyTrigger_`／`installBackupTrigger_`）；`assertNotScoutSelf_`（Api.js）；`Logic.replaceNameOnly`（個資姓名替換保護較長的姓名）；LINE 連結 `#award=團員ID,章名,分團`、`#roll=集會ID,分團`（前端 `linkSec` 先切分團）；`NOTIFY_AFTER` 不含 backfill；測試 mock 有 `Session`（`env.flags.activeUser`）。測試 `tests/review.test.js`。

- **共同最高管理員（SPEC 附錄第 79 點，2026-11-25）**：`ownerIds_()`（設定列「最高管理員帳號ID」用「、」分隔，最多 `Logic.MAX_OWNERS`＝3，沒有就 admin）、`ownerId_()`（只用來判斷有沒有）、`isOwnerId_(id)`、`writeOwners_`；`Logic.ownerList`，`validateStaffChange`／`validateAdminChange` 的 ownerId 參數可給陣列；`guardOwner_(..., {tempCode:true})` 允許最高管理員互相產生臨時碼；試算表選單 `menuAddOwner`／`menuRemoveOwner`（`addOwnerByUsername_`／`removeOwnerByUsername_`）；網站 `ownerResign`（取代 `handoverTransfer`）。**判斷某人是不是最高管理員一律用 `isOwnerId_`，不要寫 `=== ownerId_()`**。測試 `tests/owners.test.js`。
- **全團其餘功能（SPEC 附錄第 80 點，2026-11-27，模擬測試通過、未在真實環境驗證）**：
  - 進程：`PROGRESS_MODULES` 加「童軍」（`shareWith: ['行義']`、`badgeLabel: '專科章'`、`minMonths` 各級最少月數，第一級從入團日起算）與「羅浮」（`levelRules`：`anyGroup` 大項擇一、`pickOne` 指定大項任選一項；`Logic.levelRuleProgress`）。**`Logic.progressSec(section)`：行義→童軍，讀寫進程資料（項目、說明、頒章、章圖、進程設定、catalog）一律用它**；`PROGRESS_SECTIONS` 含 shareWith。匯入時「專科章」轉成技能章類別（`buildSeed`）。前端 `PROG_GROUP`／`progGroup`、`BL()`（章的稱呼）、`hasBadges()`。
  - 升團 `cubPromote`（TeamApi.js，`manageCubs`，同一筆改分團、`SHEET.PROMOTIONS` 升團紀錄）、`cubHistory_(cub)`（其他分團的章與升團經過，後台團員頁與家長 `history`）；離團 `leaveReason`（小狼名單第 13 欄，`Logic.LEAVE_REASONS`）。
  - `gas/RegisApi.js`：`renewList`／`renewSave`（各分團團長）、`regisList`／`regisSave`／`regisFeesSave`／`regisExport`（`canManageAll_`）；`SHEET.REGIS`（年度登記）、`SHEET.REGIS_FEES`（登記費用）；前端 `ADMIN_PAGES.renew`、`ADMIN_PAGES.regis`。
  - 羅浮本人：`register` 的 `identity: '羅浮本人'` → `registerRoverSelf_`（申請類型「本人」、分團羅浮）；`requestApprove` 本人申請只能在羅浮核准、綁定 `RELATION.SELF`。個資告知分兩份：告知同意內容第 4 欄「對象」（`Logic.ROVER_AUDIENCE`），`latestConsent_(audience)`、`isAdultSelf_`／`isMinorSelf_`／`bindingNeedsConsent_`；**判斷「家長權限」用 `!isMinorSelf_`（成年羅浮本人＝家長），不要直接看 relation**。`me.consentAudience`；前端 `renderSignupRover`、設定頁 `#fcr`。
  - LINE 額度 `lineQuota_()`（Notify.js，快取 1 小時）→ `adminHome.alerts.lineQuota`。
  - 測試 `tests/scouts.test.js`、`promote.test.js`、`regis.test.js`、`rover.test.js`、`tests/web/all.js`。
- **活動報名表設計再加強（SPEC 附錄第 81 點，2026-11-27）**：題目類型 `Logic.EVENT_Q_TYPES`（choice／multi／text）、選項加價 `q.fees`、`Logic.eventAmount`（身分費用 `identityFees` 或每人費用＋選項加價）、`Logic.eventSeats`；「活動」第 16、17 欄「人數上限」「身分費用」；報名狀態「候補」（`REG_WAIT`，`r.wait`；**算人數、應收一律排除候補**，`takenSeats_`）；`eventRegPromote`（團長轉正取）。前端 `feeText`、`optText`／`optEdit`／`parseOpt`、`[data-qm]` 複選、`[data-amt-est]` 預估金額。測試 `tests/eventform.test.js`、`tests/web/eventform.js`。
- **活動報名放上首頁（SPEC 附錄第 82 點，2026-11-28）**：前端 `mountEvents(secs, {before|after}, showEmpty)`（`#evCard`，用 `siteInfo.events`；公開首頁全部、分團頁＝全團＋該分團、家長首頁＝`mySecs()`）；`afterSync_` 有活動ID 時 `clearPublicCache_()`（家長報名不經過 `registerAdmin_`）。
- **大字版、家長回報與三項小功能（SPEC 附錄第 83 點，2026-11-28）**：CSS 字級放大（內文 19px、最小 16px；**新增畫面不要用小於 16px 的字**）、`.seg` 可左右滑、`.list-row` 可換行。`gas/ReportApi.js`：家長 `itemReport`／`itemReportCancel`（完成紀錄「待確認」列，`REPORT_PENDING`；`pendingReportsOf_`、`reportEnabled_`，設定「開放家長回報進程」）、後台 `reportList`／`reportReview`（權限 `signoff`）、`meetingPlanSave`／`meetingPlanItems_`（集會第 11 欄「預排項目」JSON，`signoffData.plan`、家長 `upcoming[].plan`）。EventApi：`eventPayReport`（活動報名第 13、14 欄）、`eventRegNamesOn_`（`attendanceSheet` 的 `registered`／`event`，依姓名比對）。前端 `reportBtnHtml`（`[data-rep]` 全域點擊）、`payBarHtml`／`wirePayBar`／`mountPayReminder`（`#payCard`）、`ADMIN_PAGES.reports`、行事曆 `[data-plan]`、點名 `#onlyReg`、簽核 `st.filter === 'plan'`。**完成紀錄只有「待確認」列可以刪**。測試 `tests/report.test.js`、`tests/web/report.js`。
- **完整檢視與手機操作修正（SPEC 附錄第 84 點，2026-11-29）**：`autoItemIdOf_`（自動完成項目不能回報）、`payReportCount_`（`adminHome.alerts.payReports`）、`EVENT_IDENTITIES` 七種；前端 `askNote()`（**要使用者填一句話時用它，不要用 `prompt()`**，LINE 內建瀏覽器可能不顯示）、`openPlanSheet(m, onSaved)`（行事曆與點名頁共用）、報名表 `#kidChips`、`.seg` 換行。**SOP：`tools/sop-flows.js` 是流程的唯一來源**（`node tools/sop-flows.js` 產生 `docs/SOP.md`；白板「操作流程」區的元素 ID 為 `sop-*`，改流程後兩邊都要更新）。
- **匯入與匯出（SPEC 附錄第 85 點，2026-11-29）**：`gas/IoApi.js`——`awardImport`（權限 `backfill`，逐列 `Logic.planBackfill`）、`attendanceImport`（`manageCalendar`，沒有集會就新增、不覆蓋）、`eventImport`（`manageEvents`）、`cubExport`（`viewOverview`）；都支援 `dryRun`、**全部檢查通過才寫入、只新增不覆蓋**；`ioCubsByName_`（同名擋下）。前端 `ADMIN_PAGES.io`（`parseTable`／`dropHeader`、`#ioKinds`、`#ioCheck` → `#ioGo`）。**不做「從網站下載整套資料」**（含密碼雜湊等）；整套備份用 `backupNow`。測試 `tests/io.test.js`、`tests/web/io.js`。
- **雕琢（SPEC 附錄第 86 點，2026-11-29）**：**家長回報不退回**（`reportReview` 拒絕 `ok:false`；童軍以鼓勵為主）；`requestApproveBatch`／`approveRequest_`（同名跳過）；公開 `usernameCheck`；`squadRoll`／`canSquadRoll_`（TeamApi.js；正副小隊長的「本人」綁定、今天、自己小隊；設定「開放小隊長點名」；`cubDetail.canSquadRoll`）。前端 `reportManyBtnHtml`（`[data-repmany]`）、`#batchOk`、`renderSquadRoll`、行事曆 `details.rowmore`。**離線點名**：`offlineRoll`（localStorage `rollCache`＝me＋集會清單＋名單、`rollQueue`＝待上傳；`sync()` 在 `start()` 與 `online` 事件呼叫；`start()` 連不上且有 `rollCache` 時直接進點名頁，`state.offline`）；登出清 `rollCache`。`mountEvents` 用 `site.today`。測試 `tests/polish.test.js`、`tests/web/polish.js`。
- **第二次外部檢查修正（SPEC 附錄第 87 點，2026-11-29）**：手機 `adminTabs()` 每格的鍵是該組（`groupKeys`）第一個有權限的頁面，`renderAdmin` 在分頁沒權限時改到第一個看得到的；前端 `SEC_BADGE_GROUPS`／`badgeGroupsOf(sec)`（**新增分團進程時和後端 `badgeGroups` 一起加**）；`renderMine` 的 `own`（自己的告知）與 `consent`（加孩子用，一律家長版）；`actor.ownerId` 是陣列，判斷有沒有要看 `.length`。測試 `tests/web/review2.js`。
- **操作速度與高頻畫面（SPEC 附錄第 88 點，2026-11-29）**：前端 `api()` 有 30 秒讀取快取（`CACHE_READS` 會快取、`PURE_READS` 是不清快取的讀取，**其他動作一律清快取；新增「只讀」的動作要加進 `PURE_READS`，否則每次呼叫都會清掉快取**；實際送出在 `apiRaw`）；`NOTIFY_AFTER` 值為 false 的動作只重算 `touchedCubIds_(req)` 的團員（`syncNotifications_({ cubIds })`），時間到才達標的靠每日排程。點名用 `roll3Html`／`wireRoll3`（`.roll3[data-id] .roll-btn[data-m]`，亮著的有 `.on`）；簽核是 `st.step` 1～2（小隊與項目同頁），`signoffData.todayAttended`、`goAdmin('sign', { attended: true })`。團員頁 `[data-tabp]` 前端切換、`#cubQuick`、`[data-repok]`。`switchSection(sec, keepPage)`／`SEC_KEEP_PAGES`；沒有孩子的管理員是 `#toPublic`（沒有 `#toParent`）。字級沒有改（等團長決定）。
- **複檢修正（SPEC 附錄第 89 點）**：`NOTIFY_AFTER` 含 `reportReview`；團員頁 `.more-menu` 只有團長有（取 `#moreBtn` 前先判斷存在）；`renderInfo('events')`／`renderEventForm` 也看 `hasTab('parent_events', true)`；`adminSideTabs()` 用 `groupKeys()`。
- **全團總覽頁（SPEC 附錄第 90 點，2026-11-30）**：API `allOverview`（AdminApi.js，`registerAdmin_` 後再擋非 `isOwner`／`isCentral`；只回數字與名稱）；前端 `ADMIN_PAGES.allview`（`pageOk('allview')`＝`isTopAdmin()`），入口是 `#secSel` 的 `__all` 選項與首頁 `#toAllView`；卡片 `[data-allsec]`、跳轉 `[data-jump="分團|頁面"]`。
- **全團模式與分團模式（SPEC 附錄第 91 點，2026-11-30）**：`state.allMode`／`isAllMode()`（只有 `isTopAdmin()`）、`goAll()`、`GLOBAL_PAGES`（只在全團模式）、`BOTH_PAGES`；`pageOk` 開頭依模式擋頁面，`renderAdmin` 依頁面自動換模式；選單 `ALL_MAIN()`／`adminTabs()`／`adminSideTabs()`／`adminMoreItems()` 都看模式。標題列 `#secBtn`（`.ctx-chip`，`openCtxSheet()`，`.sheet [data-ctx]`；`__all`＝全團）、`CTX_COLOR`、CSS 變數 `--ctx`；手機沒有 `#toParent`／`#toPublic`（在「更多」的 `.more-list`）。`noticeList`／`eventAdminList` 的 `scope: 'all'`（`allScope`）。**新增後台頁面要決定它是全團、分團還是兩者都有**（加進 `GLOBAL_PAGES` 或 `BOTH_PAGES`，否則算分團頁）。頂層頁面的「← 返回」會被移除。
- **伺服器暫存（SPEC 附錄第 93 點）**：`readAll_` 先看 CacheService（`cacheMeta_`／`cacheGet_`／`cacheTagBeforeRead_`／`cachePut_`；鍵 `SC_V_分頁` 版本號、`SC_M_分頁`、`SC_D_分頁_版本_段`），`invalidate_` 換新版本號、`clearAllCaches_` 全部換新、`withLock_` 裡 `IN_LOCK_` 不讀暫存；`dispatch_` 開頭清 `CACHE_META_`。**所有寫入都必須經過 `appendRows_`／`updateRows_`／`deleteRows_`（或寫完呼叫 `invalidate_`），否則暫存不會更新**。模擬環境預設關閉（`env.flags.sheetCache`，鍵 `SC_` 開頭；暫存以 UTF-8 存）。網頁：`STALE_MS`、`onStaleChanged`（使用者沒動過才重畫，`state.keepScroll`）、`prefetchAdmin()`。
- **公開資料存在手機（SPEC 附錄第 94 點）**：`pubStore`（localStorage `pub:site`、`pub:notices`、`pub:catalog:分團`、`pub:images`，6 小時）；`loadSite`／`loadNotices`／`loadCatalog` 拿到就存；開網站時先放進記憶體再背景更新，`markPublicRender()`（renderHome、renderSectionPage、renderCatalog）記下重畫方式，`lastTouchAt < pubRenderAt` 才重畫。**只能放公開資料**。
- **家長連結 LINE（SPEC 附錄第 95 點）**：`gas/ParentLine.js`——`parentLineStart`／`parentLineUnlink`（AUTHED_ACTIONS）、`handleParentPairing_`（`PPAIR_`）、`loadLineLinks_`／`accountOfLine_`（也認管理員的 LINE）／`lineLinkedOf_`／`removeLineLinksOf_`、`parentKeyword_`（`handleKeyword_` 先呼叫；進度、集會、活動、請假、說明；`LV_` 請假清單）、`whoOfAccount_`（Auth.js，從 `requireAccount_` 抽出）；`lineReply_(token, text, quick)`。分頁 `SHEET.LINE_LINKS`「LINE 連結」。`me.parentLine`（`''`／`'parent'`／`'admin'`；**`me.lineLinked` 是管理員通知用的布林，兩個不要混用**）。前端 `#plineCard`、`#plineGo`、`#plineCode`、`#plineDone`、`#plineUn`。**LINE userId 不可回傳給網頁、不可寫進日誌**；只回覆不推播；不用 LINE Login。
- **團長交辦改進清單（SPEC 附錄第 96 點，2026-12-01，已合併 PR #25／025671c，後端 2026-12-01b）**：`Logic.consentPlaceholders`（個資說明有「【請填寫】」時 `requireConsentVersion_` 一律擋、`consentSave` 拒存；`consentText.incomplete`；前端 `blockIncompleteConsent(c, form)`／`#consentTodo`）；**測試的 `loadGas()` 會把種子告知內容的範本填掉，要測未填狀態用 `loadGas({ keepPlaceholders: true })`**。`HASH_ITERATIONS`＝4000（Config.js），舊雜湊登入成功時重新雜湊。選單函式開頭 `assertEditorRun_()`（除了「目前使用者＝執行身分」，還要是 `ownerEmails_()`：指令碼屬性 `OWNER_EMAILS` 或試算表檔案擁有者；mock 有 `flags.effectiveUser`／`flags.fileOwner`，CacheService 超過 21600 秒會丟錯）；`dailyJob(e)`／`weeklyBackup(e)` 用 `isOwnTrigger_(e)`（`e.triggerUid` 是本專案觸發器才放行，否則要擁有者）。`usernameCheck` 限速（`UCHK_`／`UCHKD_`，超過回 `available: null`；**前端只有 `available === false` 才擋**）。前端記住我預設不勾；`offlineRoll.off()`（localStorage `rollCacheOff`）、`onExpired` 清 `rollCache`、我的帳號 `#offRollCard`／`#offRollTog`；`versionWarnText()`（首頁與 `#verWarn`）。設定「晉級所需技能章枚數：級別」（`progressParams` 的 `badgeNeed`；`computeCubProgress` 回 `badgeRequired`／`badgeHave`）。模組 `needsVerify`（童軍、羅浮）＋設定「進程內容已核對（分團）」、API `progressVerify`（`manageItems`）、`catalog.verified`、`itemsTree.verifyNeeded/verified`、前端 `srcText()`、`#verifyCard`。`.github/workflows/pages.yml` 只發佈 `web/`、根 `index.html`、`docs/line-richmenu.jpg`（**網站要用到 repo 其他檔案時要加進這個 workflow**）。`web/sw.js` v2（網頁超過 3.5 秒用快取）。測試 `tests/brief.test.js`、`tests/web/brief.js`。
- **報名表網址（SPEC 附錄第 92 點）**：`eventUrl(id)`＝`web/#event=活動ID`；`start()` 解析 `#event=`，`renderInfo('events', { only })`、`renderEventForm` 的網址列；後台 `#evLinkBox`／`#evLink`。

- **介面「正式簿冊」風格（SPEC 附錄第 98 點，2026-12-02）**：只改外觀。CSS「2026-12 改版」區塊（接在「2026-11 改版」後面，**調整外觀改這一區**）：標題列藍底白字（`body.admin` 用 `--ctx` 加深當底色，下緣黃線）、`.card > h2:first-child` 是淺藍標題橫條（**新卡片把標題放第一個子元素就會有橫條；不要橫條就不要讓 h2 當第一個**）、`.hero` 白底＋`.stats3` 數字格、`table.tbl` 表頭底色與隔行底色（`--zebra`）、`.quick button:has(> .ic)` 圖示在左、邊角 6px。`#bootHome` 與 `renderHome` 的標記要保持一樣（`tests/web/fast.js`）。字級不變。
- **更專業的外觀（SPEC 附錄第 99 點，2026-12-02）**：`LINE_ICON(emoji)`（選單、`.quick`、`.more-list`、`.menu-grid` 的 `.ic` 換成內嵌線條 SVG；**新增選單圖示時在 `LINE_ICON` 的 `E`／`P` 加對應，沒有對應的會維持表情符號**）；`tidyChrome()`＋MutationObserver 把 `TIDY_TEXT_SEL`（`#title`、`.card > h2`、`.sheet h2`、`.seg button`、`.btn`、`.chip`、`.pill` 等）最前面的表情符號拿掉——程式字串照寫，畫面上不會出現；章與級別的圖（`.uic`）不受影響。**測試不要用標題或按鈕前面的表情符號找元素**。標題列固定 `--navy`，`--ctx` 只用在下緣線、切換鈕、側欄。字重：標題 700、按鈕與標籤 600，不要再用 900。`#bootHome` 的標題與圖示是手寫成整理後的樣子，改首頁要一起改。

- **傳統管理系統的樣子（SPEC 附錄第 100 點，2026-12-02，取代附錄第 19、98、99 點的外觀）**：團長要「傳統 ERP／進銷存」。CSS「2026-12 改版之三」區塊（**調整外觀改這一區**）：全部方角、白底、`.card` 沒有外框（`.card > h2:first-child` 是灰色標題橫條）、表格完整格線、`.pill` 是文字＋細框、`.msg`／`.alert` 白底左色線、`.seg` 是頁籤、後台左側樹狀選單；顏色只有灰階＋`--blue`，分團顏色（`--ctx`、`CTX_COLOR`）只在標題列下緣、選單左邊線、`secMark(分團, class)`（顏色方塊＋一個字，`SEC_INFO[].icon` 現在是那個字）。**程式字串裡不可以再放表情符號**（唯一例外：選單／`.ic` 的圖示鍵，由 `LINE_ICON` 換成線條圖；`tidyChrome` 仍在但只是保險）；`LEVEL_ICON`／`BADGE_ICON`／`GROUP_ICON`／`SEC_FINISH` 已刪除，級別與章的圖一律用 `iconOf()`／`lvIcon()`（沒有內建圖或上傳圖時是 `.uic.mono` 方框一個字）；`MARK_ICON` 是「到／遲／假」；`confetti()` 不做事。**用語用平實的系統用語**：進程（不說闖關）、項目（不說任務）、待完成項目、進行中、已取得、章（不說徽章），不用驚嘆號。後端回傳的句子沒改。`#bootHome` 的分團方塊是手寫的，改首頁要一起改。

- **榮譽章與童趣（SPEC 附錄第 101 點，2026-12-03，後端 `2026-12-03a`，模擬測試通過、照片上傳未在真實環境驗證）**：`gas/HonorApi.js`——家長 `honorApply`（成績：只收達標科數；特殊表現：文字＋選填一張 JPEG）／`honorCancel`，後台 `honorList`／`honorCub`／`honorPhoto`／`honorReview`／`honorGrant`（權限 `signoff`）、`honorAttendGet`／`honorAttendSave`（`attendance`）、`honorRevoke`／`honorCert`（`award`）；`honorEnabled_(section)`（小狼預設啟用、其他分團預設否）、`honorView_`（`cubDetail.honor`）、`honorGradeState_`、`honorFolder_`（`HONOR_FOLDER_ID`）、`purgeHonorPhotos_`（`runDaily_`）、`honorPrivacy_`（`privacyExecute`）、`ensureHonorSheet_`。`Logic.honorPeriod`（5～10 月第一期、11～隔年 4 月第二期）／`honorTotals`（紅 5→綠 1、綠 5→金 1、金 3→榮譽狀；枚數是算出來的，不另外存）／`honorGradeGrant`／`honorAttended`／`isHonorPhoto`。`me.honorSecs`、`adminHome.alerts.honorPending`。前端 `honorOn()`、`honorCardHtml`／`wireHonor`（`#honorCard`、`#hGrade`、`#hSpecial`）、`shrinkPhoto`、`ADMIN_PAGES.honor`（`params.tab` pending／grant／list）、`openHonorCub`、`mountHonorRoll`（點名頁 `#honorRoll`）。**照片只有這一個例外**：只存雲端硬碟系統資料夾、不進試算表、不回傳檔案ID、審核後依「榮譽章照片保留天數」刪除。**總團版辦法還沒拿到**，其他分團啟用前要先核對。童趣：`KID_SECS`／`isKid()`／`K(平實, 活潑)`，`body.kid` 只在 `renderParent` 的孩子畫面加上（`setTabs` 每次先拿掉）；**家長畫面的用語要分兩種時用 `K()`**；CSS「2026-12 改版之四」；`BADGES['剛入團']`、`BADGES_SEC`（稚齡四級）。程式字串仍不放表情符號。

- **小波實測回報的修正（SPEC 附錄第 102 點，2026-12-03，後端 `2026-12-03b`）**：`navEpoch`（`setTabs` 每次加 1）＋`api()`：換畫面前送出的「讀取」（`PURE_READS`／`CACHE_READS`，`NAV_FREE` 除外）回來時不再往下執行——**頁面函式照常 `await api()` 就好，不用自己防；但不要在送出讀取之後、拿到結果之前自己呼叫會換畫面的函式**。`apiRaw` 的 `sentToken`：只有目前這張憑證過期才 `onExpired()`。`logout()` 先本機登出再背景送。`busyOn`／`busyOff`（按鈕 `aria-busy`，CSS 顯示「（處理中…）」）、`errText(e)`（後端舊版時的「不支援的操作」）；**送出一律用 `bindForm` 或 `act`**。`pubDirty`（自己改過資料後公開資料重新讀）、`signedIn()`（有登入憑證就算；公開頁面用它，不要只看 `state.me`）、`idName()`（活動身分別顯示）、`lvName`／`Logic.levelLabel`（**不要自己接「級」字**）、`secSelectHtml` 沒有預設值（`SEC_PICK_MSG`）、`renderMine` 的 `selfOnly`。簽核 `ensureCubs` 預設不勾（`#allCubs`、`#noCubs`、`#onlyAtt`）。測試 `tests/fieldfix.test.js`、`tests/web/fieldfix.js`。

- **22 團官網（SPEC 附錄第 103 點，2026-12-06，後端 `2026-12-06a`，模擬測試通過、未在真實環境驗證）**：官網原始檔在 `site/`，**每頁的 `index.html` 由 `tools/site-build.js` 產生，不要直接改**（改頁面內容改產生程式，`npm run build` 重新產生，`npm test` 檢查一致）；共用 `site/assets/site.css`（三種外觀 `html[data-theme=A|B|C]`）與 `site.js`（**`GAS_URL` 要和 `web/index.html` 一樣**；只讀公開資料；`[data-p]` 頁面、`[data-block]` 首頁區塊、`[data-unit]` 分團依設定藏起來）。發佈時 `site/` 放在網站根目錄、`web/` 照舊（`pages.yml`）。設定存在「網站內容」分頁的 `official` 鍵：`Logic.normalizeOfficial`／`defaultOfficial`／`OFFICIAL_PAGES`／`OFFICIAL_BLOCKS`／`OFFICIAL_THEMES`、`officialOf_()`、API `officialGet`／`officialSave`（`SHARED_ACTIONS` 的「網站內容」），`siteInfo.official`。後台 `ADMIN_PAGES.website`（「團務設定」組，`GLOBAL_PAGES`，`pageOk` 用 `tab_site`）。**官網每頁有自己的 CSP，不能用內嵌 `style=""` 或 `<script>`；要載入外部資源時兩邊的 CSP 都要改**。測試 `tests/official.test.js`、`tests/web/official.js`。

- **搬家給總團（SPEC 附錄第 104 點，2026-12-06）**：repo 預定移到團用的 GitHub 組織（名稱待團長決定），網址才不會跟著人走。**換網站網址、後端網址、repo 位置一律用 `node tools/move-site.js`**（先看清單再加 `--write`）；新增會寫網站網址的檔案要加進它的 `FILES`（`tests/move.test.js` 檢查）；測試裡不要寫死網址，用 `env.ctx.DEFAULT_WEB_URL`。搬家步驟、檢查清單與演練在交接手冊第四之二節。

- **團的正式名稱（SPEC 附錄第 105 點，2026-12-06）**：「臺北市22團崇善文教基金會童軍團」。官網用 `tools/site-build.js` 的 `TEAM_NAME`（左上角是手寫的兩行 `<i>`，改名時一起改）；系統的 `<title>`、首頁第一張卡（`#bootHome` 與 `renderHome` 兩處）、`manifest.json` 的 `name`、簽核單標題用全名。標題列 `#title`、`short_name`、按鈕維持「22團」。

- **實測修正第二批（SPEC 附錄第 106 點，2026-12-07，後端 `2026-12-07a`）**：手機返回鍵 `navWrap`（**新增「畫面」函式要用 `navWrap` 包起來**；要登入才看得到的加進 `NAV_AUTH`、登入前的加進 `NAV_GUEST`）；`infoChrome(cur)`（公開資訊頁在家長登入時沿用家長導覽）；`renderAdmin` 開頭 `pageOk` 檢查（**新增後台頁面要在 `pageOk` 加 case**）；`adminCandidates` 由 `candidateFilter_(who)` 依分團過濾；`honorApply` 擋出席 0 次；活動第 18 欄「繳費方式」（`payInfo`，只給登入後，`#payHow`）；官網 `SITE_URL`、og 標籤、`site/favicon.ico`（建置產生）。**用詞規則**：平實畫面「進程／章」，稚齡、幼童軍家長「闖關／徽章」（`K()`），分頁與切換列一致；公開頁「進程查詢／章查詢」。測試 `tests/fieldfix2.test.js`、`tests/web/fieldfix2.js`、`tests/web/fieldfix3.js`（附錄第 107 點：返回鍵進階路徑等補充測試；`popstate` 選停留時往回補一筆、往前改回目前這筆）。

- **進程與章搬到官網（SPEC 附錄第 108 點，2026-12-07，後端不變）**：官網 `progress/<代號>/`（`tools/site-build.js` 的 `UNITS[].prog`；`site.js` 的 `startCatalog`／`drawCatalog` 讀公開 `catalog`，存 `site:cat:分團`）。系統 GitHub 版的 `renderCatalog` 只是轉到官網（`officialProgressUrl`；hash 進來用 `replace`），不經過 `navWrap`；公開導覽列合成一個「進程與章」；附錄第 117 點起 GAS 版也只顯示「請到官網查看」。**家長看孩子進度的畫面（viewMap 等）不受影響**。測試走到官網時用 `tests/web/site-route.js`。

- **年齡、官網行事曆試算表、首頁活動只能看（SPEC 附錄第 109 點，後端 `2026-12-07b`）**：年齡依總會網站（`UNITS[].ages`、`SEC_INFO[].ages`、`#bootHome`）。官網行事曆讀團長的雲端硬碟試算表：`official.calendarFile`（只存檔案ID，`publicOfficial_()` 公開時拿掉）、`readOfficialCalendar_`／`officialCalendar_`（`PUB_CAL` 30 分鐘）、`Logic.parseCalendar`／`xlsxRows` 等；**只回日期、團群、地點，試算表其他欄位有人名，不可以加進回傳**。官網 `drawSheetCal`（先問團群 `#calAsk`、`site:calSec`）、`sheetRows`。官網首頁活動 `eventRows(list, true)` 沒按鈕。測試 `tests/calendar.test.js`、mock `drive.calFiles`。

- **22 團介紹、關於我們、下載專區要登入（SPEC 附錄第 110 點，後端 `2026-12-07c`）**：`DEFAULT_ABOUT` 是整理好的團介紹（待總團審核），`siteValues_` 遇到舊範本（「【這是範本」）用預設；`Logic.OFFICIAL_DEFAULT_TEXT`、`normalizeOfficial` 沒給的文字沿用預設。官網 `units/` 頁叫「關於我們」（含 `#aboutText`），導覽列沒有 `about/`。**下載專區的檔案不在公開資料**：`publicOfficial_()` 拿掉 `downloads`，登入後 `downloadList`（`accountSections_`）；前端 `renderDownloads`（`#downloads`、`pendingDl`、我的頁 `#dlGo`）。**網站內容不可以放個人姓名**。

- **外部審查修正（SPEC 附錄第 111 點）**：`adminAdd` 先過 `candidateFilter_(who)`（和 `adminCandidates` 一致，**任何「指定帳號」的動作都要在後端套同一套篩選**）；`eventList` 的 `payInfo` 只給 `eligible`；前端 `unbindHint(me, staffApplicant)`。
- **上線準備（SPEC 附錄第 113 點，只改網頁）**：官網 `join/register/`、`join/register/print/`（id `register`，不受頁面開關影響；`REG_STEPS`）；截圖 `tools/register-shots.js`（模擬後端＋虛構資料，**畫面改了要重跑**）；QR `tools/qr-web.js` → `site/assets/qr-web.svg`（`<desc>` 網址由 `site-build.js` 的 `qrProblem()` 檢查，**換網址後要重新產生**）；`web/#signup`、登入頁 `#regHelp`。後台：官網設定 `#otSuggest`（`OFFICIAL_SUGGEST`＝`defaultOfficial().text`，npm test 檢查）、行事曆 `#nameFix`／`meetingNameFix(m)`（只給建議，團長按儲存才改）、團員名單 `#nobind`（`bindCount`）。文件 `docs/LAUNCH-CHECKLIST.md`、`docs/announce/`（在 move-site 的 `FILES`）。
- **上線前試用修正（SPEC 附錄第 114 點，後端 `2026-12-07e`）**：表單錯誤用 `bad(out, 訊息, 欄位…)`（標紅 `aria-invalid`），`bindForm` 送出前清掉舊訊息與標紅、處理完 `showErr` 捲到錯誤；帳號密碼檢查用 `badAccountFields`，常見密碼 `isWeakPw`／`WEAK_PW`（**和 `Logic.isWeakPassword` 要一起改**，e2e 比對）。註冊填到一半的內容 `signupDraft`（只在記憶體）。`IN_LINE`／`lineTipHtml()`、`homeTipHtml()`（`#a2hs`）。`hashchange` 只處理 `#signup`、`#event=`（`history.state.nav === navSid` 是返回鍵，不處理）；`EV_ENDED`。個資說明：`signupConsent(audience)`、`consentShown(c)`（**給家長看的個資說明一律經過它**）、`adminHome.alerts.consentTodo`。`WAIT_NOTE`（待團長確認）、`otherKidsHint()`（`#otherKids`）。批次核准 `planApproveBatch_`（服務員一律跳過、`linkSame`、`preview` 不寫入）。官網文字新鍵 `accountHelp`（帳號問題的聯絡方式，`accountHelpText()`，忘記密碼與等待審核用，沒有建議文字）。官網：`about/` 只是轉到 `units/`（`p.redirect`）、行事曆預設全部團群、`AGE_GUIDE`、`GLOSSARY`（`join/glossary/`；2026-12-10 團長已確認）。測試 `tests/trialfix.test.js`、`tests/web/trialfix.js`。
- **上線前試用第二批（SPEC 附錄第 115 點，後端 `2026-12-07f`）**：帳號清單與臨時碼 `ACCOUNT_SCOPED`（AdminApi.js）：有「帳號管理」看全部（`scope: 'all'`），沒有時要有權限項目 `tab_tempcode`（動作 `sectionTempCode`，預設團長），只看 `sectionAccountFilter_()`（自己分團的家長與服務員；不含任何團長、總團、最高管理員、未成年本人）；停用、刪除仍只有「帳號管理」。**權限設定分頁沒有那一列時用預設，新增權限項目不用重跑 setup()**。官網資訊四欄 `Logic.OFFICIAL_INFO`／`official.info.{contact,fee,time,place} = {text, show}`（**有勾而且有內容才顯示，官網不寫「準備中」**；`publicOfficial_` 只公開有勾的；`text.contact` 已停用，讀舊設定時自動搬過去；建議文字 `OFFICIAL_SUGGEST_INFO`）；官網 `shownInfo(o, keys)`、`#infoCard`、`#footInfo`、`#regContact`。`WAIT_NOTE`＝「團長會在一週內審核，核准後登入就會看到孩子。」（教學、A4、公告草稿同一句）。`cubImport` 同名（在團／體驗）一律略過不新增、支援 `dryRun`、回 `skipped`／`pending`（前端 `importSkipText`）。官網行事曆 `parseCalendar` 合併同一天同地點的列、`dateTbd`／`placeTbd`（`.tag.tbd`）。家長 `#cubSelLabel`「切換孩子」；`.secmark` 置中（CSS「上線前試用第二批」區塊）。測試 `tests/prelaunch.test.js`、`tests/web/prelaunch.js`。
- **PR #41 合併前審查修正（SPEC 附錄第 116 點，後端 `2026-12-07g`）**：分團模式 `accountList` 的 `cubs`／`role` 只列目前分團（**給分團團長的清單不可帶出其他分團的孩子或職務**）；`defaultOfficial().info.*.show` 一律 false（舊設定搬過來也不勾）；`otherKidsHint` 放在 `.hero` 裡；批次預覽 `nickname`；`.kidsw .kw-l／.kw-s`（≤379px 顯示「切換」）；`dropDraftPw(screen)`（`navWrap`、`navRestore` 呼叫，離開 `SIGNUP_SCREENS` 就清密碼）。測試在 `tests/prelaunch.test.js`、`tests/web/prelaunch.js`。
- **官網行事曆團群以 ▲ 為準（SPEC 附錄第 112 點，後端 `2026-12-07d`）**：`parseCalendar` 的團群欄文字（`calGroupsFromText_`）和分團欄記號對不上時，用記號寫團群；分團欄空格＝沒參加。

- **進程與技能章只放官網、分團只在「加入我們」（SPEC 附錄第 117 點，後端 `2026-12-07h`）**：官網 `NAV` 有「進程與技能章」、關於我們＝`about/`（真的頁面）；`NAV_OF`（units／register／glossary 亮「加入我們」）、`crumb`、`backJoin`；加入我們 `#units`（`#subtitle` 在這裡）；分團頁 `#unitProg`；`progress/` 的 `.pickunit`；`UNITS[].prog.ready`（稚齡、小狼），其他分團 `data-wip="1"`＋`#catWip`，`catalog.verified === true` 才顯示。site.js：`triBadge`／`iconHtml`（`unitImages`，鍵同系統）、`#catGroups` 分類篩選、`data-pg`（行義→童軍）。`Logic.OFFICIAL_BLOCKS` 沒有 units。系統：`renderCatalog`／`renderSectionPage` 只轉址（`goOfficial(path, title, opt)`、`officialUrl`、`officialProgressPath`；GAS 版顯示「請到官網查看」），**系統裡不要再做公開的進程、章、分團頁**；首頁 `#homeQuick.big2` 兩個大按鈕（`data-go=join`、骨架 `data-boot=join` 直接到官網）；家長 `viewBadges` 只列開始做的章＋`allBadgesLinkHtml`（`#allBadgesGo`），GAS 版照舊。測試 `tests/sitejoin.test.js`、`tests/web/sitejoin.js`（驗收截圖）。

- **親切版改版（SPEC 附錄第 118 點，2026-12-08，後端 `2026-12-07i`，取代附錄第 98～100 點的外觀與第 101 點的童趣配色）**：全站一套樣式，CSS「2026-12 親切版」區塊（**調整外觀改這一區，不要再疊覆寫**；舊的三層與 `body.kid` 樣式已刪，`body.kid` 只剩 `K()` 用語）。森林綠 `--pri`（`--blue` 是歷史名稱、值相同）、米色 `--bg`、黃 `--accent`；卡片圓角 16px 無邊框、按鈕膠囊形（`.btn` 高 52px、`.btn.small` 44px、危險操作 `.btn.danger` 紅框）、輸入框圓角 12px；`.card h2` 前面有黃色圓點（h2 是 flex 不換行，不要靠它排版）。**任何文字不小於 16px、可點的東西至少 44×44px、對比至少 4.5:1；分團顏色只用在 `.ctx-chip`、`.secmark`**。標題列：`header.top h1::before` 的「22」圓章、`helloHtml()`（`#hello` 稱呼／`#toSite` 回官網，`setHeader` 自動加）；標題文字是「22 團」（有空格）。登入頁 `#loginCard`（`#signup` 在登入正下方）、`rememberHtml()`、`LOGIN_PHOTO`。訪客首頁 `#homeHello`、`details.calfold#calFold`（`mountCalendarAndFb(secs, fold)`）。家長首頁 `hiHtml()`（`#hi`）、`nextMeetHtml`／`wireNextMeet`（`#nextMeet`、`#nmLeave`、`#toAtt`）、`#homeAnchor`（活動放它前面、公佈欄放它後面）、`mdw()`。家長分頁「孩子的進度」（`selfOnlyAccount()` 時「我的進度」）。等待審核 `#waitSteps`、`NO_NOTICE`／`NO_EVENT`。官網：`#heroSub`、`#welcome`（`WELCOME_CARDS`、`#wFee`）、`rich()`（長文字小標變 h2）、照片版位 `PHOTO_SLOTS`／`photo()`／`photoFile()`／`photoProblem()`（`site/assets/photos/`，沒有檔案就不產生；放圖後 `npm run build`；孩子正臉要家長同意）。紅章集點卡 `redCardHtml(h, id)`（`#redCard` 在榮譽章卡裡、`#redCardAtt` 在出席頁；畫的是 `totals.hold.red`，不另外存點數）。測試 `tests/friendly.test.js`。**畫面改了要重跑 `node tools/register-shots.js`**。

- **親切版上線前修正（SPEC 附錄第 119 點，2026-12-08，後端 `2026-12-07j`）**：標題列 `header.top h1` 是 block＋ellipsis（圓章 `::before` 是 inline-grid），`#headerRight` 裡只有 `.hello`、`.kidsw` 會縮；官網文字鍵 `heroSub`（`Logic.OFFICIAL_TEXT`，官網 `#heroSub`，沒填用頁面裡寫好的那句）；官網文字裡的連結用 `padding: 12px 4px` 墊到 44px；輸入框樣式含 `input:not([type])`、`type=url`（**新增輸入框型別時要加進那兩條規則**）；`:focus-visible` 淺色底深綠、深色底用文字色。**`LOGIN_PHOTO` 是「前端只有 `GAS_URL`」的明定例外**（公開檔名，不是金鑰或環境設定；`npm test` 檢查和實際檔案一致）。全面檢查腳本的做法（三種寬度掃字級、可點範圍、對比、截斷）記在附錄第 119 點。**PR #43 審查後追加**：標題列文字一律用 `setTitle(後面的名稱)`（`.tsub` 放不下時整段藏起來，「22 團」一定留著；手機 `.hello` 上限 12.5em）；官網有底色的區塊焦點框用該區文字色（`--head-ink` 等），系統手機底部頁籤焦點框深綠；官網表格或清單裡的連結用 `a.tl`（外面包 `.agel`），**不要靠上下墊高**（會和鄰居重疊；`main a:not([class])` 的墊高不可蓋到 `.chips a`）；外觀 C `--accent-ink` 是深色；`#heroSub` 沒填時寫回 `data-d`；A4 列印版一張印完、最小字不小於 11pt。**外觀與無障礙的回歸測試寫在 `tests/web/review119.js`，一律在網頁上實際量（焦點框對比、可點範圍大小與重疊、按鈕對比、列印頁數），不要只比對字串**；`R119_ALL=1` 每段跑完一起回報。

- **官網首頁再整理（SPEC 附錄第 120 點，2026-12-08，只改官網、後端不變）**：首頁沒有「歡迎新家長」（`#welcome` 搬到 `join/`，標題「第一次來體驗」；`#wFee` 已拿掉）；大圖區縮小（樣式在 site.css 最後「附錄第 120 點」區塊）。行事曆是月曆：`site.js` 的 `mountMonth(el, entries, today, opt)`（`sheetEntries`／`meetEntries` 轉成 `{start, end, groups, row}`，groups 空的＝全團）——**今天＝灰色虛線空心圈、分團＝該分團顏色的空心圈（類別 `r1-代號`～`r3-代號`）、全團＝實心圈（`.on.all`）**，下面 `.mcal-legend`、`.mcal-list`；行事曆頁 `#calMonth`、`#calTbd`（日期未定）、`#calAll`（「用清單看全部」，裡面才是原本的 `#calList table.cal`，**測試要先點開**）。首頁「下載專區」連到 `web/#downloads`。**童軍、行義、羅浮的官網進程頁直接顯示依童軍總會原文匯入的內容**：`data-wip` 只在 `catalog.units` 是空的時才顯示 `#catWip`（「內容準備中」＋`SCOUT_STD_URL` 連結），`#catVerify` 的文字是「以下是中華民國童軍總會公布的內容。」；不要再寫「整理中」。測試 `tests/web/sitehome.js`。

- **外部審查後的官網修正（SPEC 附錄第 121 點，2026-12-10，只改官網）**：`mountMonth` 一打開是這個月，這個月沒活動時有 `.mcal-next button[data-ym]`；`forFamily`（名稱或團群含「服務員」的列官網不顯示）；進程頁 `#catSlow`／`#catRetry`，`loadCatalog` 暫存過期也先顯示；加入頁 `#joinHow`（有聯絡資訊才指到 `#infoCard`）；`UNITS[].prog.card`（進程總頁每張卡的一句說明，**不寫數量**）。**外部審查文件引用的文字要先和程式、正式站對過再改**，那份有不少是網站上沒有的字。

- 2026-12-21 網誌（SPEC 附錄第 123 點，12/17 寫好、12/21 上線，後端 `2026-12-21a`）：官網新增「網誌」頁（`site/blog/`，單篇 `?id=`），系統後台「公告活動」多一頁「網誌」，家長「我的」可看團員家長限定的文章（`web/#blog`）。內文是純文字，`blogHtml`（site.js 和 web/index.html 一字不差）先跳脫再排版。合併後要重新部署 Apps Script；不用跑 setup。
## 架構
- 前端：`web/index.html`，原生 HTML/CSS/JS，無框架、無建置工具，可部署到 GitHub Pages（repo 為 Public），也可以直接由 GAS 提供（`dist/Index.html`，附錄第 56 點）。查詢端與後台同一頁，依身分切換。
- 官網：`site/`（附錄第 103 點），發佈在網站根目錄，每頁是獨立的網頁；系統在 `/web/`。
- 後端：Google Apps Script Web App（`gas/`，用 clasp 管理），資料庫是 Google 試算表。
- 登入：家長、服務員、團長都用帳號密碼。註冊改為自己選身分送出申請、團長審核（SPEC 附錄第 31 點）；綁定碼仍可直接註冊；邀請碼已恢復（附錄第 68、71 點，帶分團與職稱，由 admin 或總團產生）。密碼加鹽多次雜湊；登入後發隨機憑證，前端存瀏覽器，後端只存雜湊。忘記密碼由團長產生臨時碼。
- LINE：只用 Messaging API channel（官方帳號），僅通知「已連結 LINE」的管理員與管理員關鍵字查詢。沒有 LINE Login、沒有 LIFF、不推播給家長。圖文選單是給所有人的六個網頁連結（附錄第 49 點），按鈕不經過後端；由試算表選單一鍵安裝（附錄第 60 點）。
- 前端呼叫 GAS：`fetch` POST，`Content-Type: text/plain`，body 放 JSON（避免 CORS 預檢）。
- `doPost` 同時接前端 API 與 LINE webhook：網址帶 `key=` 參數且符合 Script Properties 的 webhook 密鑰 → 當 webhook；否則當前端 API（body 帶登入憑證）。
- 憑證過期或無效時後端回明確錯誤代碼（預定 `SESSION_EXPIRED`），前端清除憑證回登入畫面，登入後回到原畫面。

## 目錄結構
| 路徑 | 用途 |
|---|---|
| `docs/SPEC.md` | 規格，唯一需求來源；末尾「附錄」記錄與團長的澄清決議 |
| `docs/MANUAL.md`、`MANUAL-parent.md`、`MANUAL-staff.md` | 操作手冊：完整版（團長）、家長版、服務員版；**改到使用者看得到的功能時三份都要同步更新** |
| `docs/SOP.md` | 標準作業流程（14 個流程，每步標出誰來做）；由 `tools/sop-flows.js` 產生，不要直接改 |
| `docs/HANDOVER.md` | 交接手冊：給下一任團長（帳號與服務清單、移交步驟、每年要做的事）。助理 22 的變更記在「變更紀錄」（新的在最上面） |
| `GEMINI.md` | Gemini 的入口，指向本檔、`docs/SPEC.md` 與交接手冊「變更紀錄」 |
| `docs/SETUP.md` | 從零設定步驟（團長本人操作） |
| `docs/TESTING.md` | 手動測試清單 |
| `docs/PRIVACY.md` | 個資告知同意草稿與資料處理說明 |
| `docs/ROADMAP.md` | 第二期功能（現在不做） |
| `docs/CHANGELOG.md` | 每次變更一行 |
| `gas/` | GAS 後端、`appsscript.json`、`.clasp.json`（scriptId 由團長填） |
| `web/index.html` | 前端（團部系統，網址 `/web/`） |
| `site/` | 22 團官網（網站根目錄；頁面由 `tools/site-build.js` 產生） |
| `web/manifest.json`、`web/sw.js`、`web/icons/` | 手機 App（PWA，附錄第 62 點） |
| `data/items.csv` | 種子資料，只供 `setup()` 第一次匯入 |
| `data/details.csv` | 團自訂進程細項種子（掛在官方項目ID下），只供 `setup()` 在「進程細項」分頁為空時匯入 |
| `tests/` | 純邏輯 Node 測試，`npm test` |

純邏輯寫在 `gas/Logic.js`，不依賴 `SpreadsheetApp`，GAS 與 Node 測試共用：
- 日期一律 `'YYYY-MM-DD'` 字串；亂數（`randInt`）與雜湊（`hmacHex`）由呼叫端注入（GAS 用 `Utilities`，Node 用 `crypto`）。
- 只計算、不寫入；例如 `planPrivacy`、`planBackfill`、`planBatchSignoff` 回傳「要寫哪些列」，由 GAS 層批次執行。
- 主要函式：`parseSettings`／`parseItems`（容錯並回報列號）、`nextItemId`、`buildSeed`、`computeCubProgress`（四種狀態＋達標）、`nextChallenge`、`validateAwardDate`、`generateCode`、`checkBindCode`／`checkInvite`、`hashPassword`／`verifyPassword`（雜湊字串前綴記錄次數，格式 `次數$雜湊`）、`isLocked`、`needsReconsent`、`can`（權限矩陣 `PERMISSIONS`）、`validateAdminChange`、`planPrivacy`、`diffNotifications`。
- 對使用者的代碼錯誤訊息一律用 `Logic.CODE_ERROR_MESSAGE`，不透露原因或代碼種類。

## 試算表結構（欄位順序固定，只能往右加欄）
| 分頁 | 欄位 |
|---|---|
| 小狼名單 | 小狼ID、姓名、小隊、入團日、目前級別、綁定碼、綁定碼剩餘次數、狀態（在團/體驗/升團/離團/已匿名）、離團日、體驗開始日、職務（小隊長/副小隊長/空白）、分團、離開原因（不續團/退團/其他） |
| 帳號 | 帳號ID、帳號名稱、稱呼、密碼雜湊、密碼鹽、狀態（啟用/停用）、建立時間、最後登入時間、臨時碼雜湊、臨時碼到期時間 |
| 登入工作階段 | 憑證雜湊、帳號ID、建立時間、到期時間 |
| 綁定紀錄 | 帳號ID、小狼ID、綁定時間、同意時間、同意版本、關係（家長/本人，空白＝家長） |
| 管理員 | 帳號ID、姓名、角色（總團/團長/服務員）、加入時間、指定人、LINE userId、LINE 連結時間、分團（空白＝小狼；總團留空）、職稱。一人可多列（每分團一列） |
| 管理員邀請 | 邀請碼、角色、姓名、建立人、建立時間、到期時間、狀態（未使用/已使用/已作廢）、使用者帳號ID、使用時間、分團、職稱 |
| 項目總表 | 項目ID、類別（進程/技能章）、級別或章名、大項、項目內容、排序、啟用（是/否）、分團（空白＝小狼） |
| 級別與章說明 | 名稱、類別、分類（服務類/健身類/技巧類；稚齡為服務類/運動類/技巧類；進程留空）、說明、晉級條件、排序、分團（空白＝小狼） |
| 進程細項 | 項目ID、分組、細項內容、通過標準、生活應用、排序、啟用（是/否） |
| 完成紀錄 | 小狼ID、項目ID、完成日期、簽核人、備註、回報人（家長帳號ID）、回報狀態（空白／待確認／已確認） |
| 頒章紀錄 | 小狼ID、級別或章名、頒發日期、頒發場合、備註、簽核人、登錄時間、分團（空白＝小狼；章名要和分團一起對應） |
| 通知紀錄 | 小狼ID、級別或章名、通知類型、通知時間 |
| 集會行事曆 | 集會ID、日期、名稱、備註、啟用（是/否）、建立人、建立時間、類型（一般/大活動）、計入進程（是/否，空白＝是）、分團（分團名稱或「全團」；空白＝小狼）、預排項目（項目ID 的 JSON 陣列） |
| 出席紀錄 | 集會ID、小狼ID、狀態（出席/遲到/請假；空白＝無此列）、點名人、點名時間 |
| 年度出席設定 | 年度名稱、開始日、結束日、應出席總數、備註、分團（全團／分團；空白＝小狼） |
| 額外出席 | 年度名稱、小狼ID、額外出席次數、備註、設定人、設定時間 |
| 失敗紀錄 | 類型（登入/綁定）、對象（帳號名稱、帳號ID 或「未登入」）、時間 |
| 告知同意內容 | 版本、內容、生效日、對象（空白＝家長版；羅浮本人＝成年人版） |
| 註冊申請 | 申請ID、帳號ID、類型（孩子/服務員）、填寫姓名、申請時間、狀態（待審核/已核准/已退回）、處理人、處理時間、小狼ID、同意版本、備註、分團（空白＝小狼；「未指定」＝家長不確定） |
| 小隊輔 | 小隊、帳號ID、設定人、設定時間、分團（空白＝小狼） |
| 職務紀錄 | 小狼ID、小隊、職務、開始日、結束日（空白＝現任）、設定人、設定時間 |
| 公告 | 公告ID、標題、內容、置頂（是/否）、集會ID、發布人、發布時間、狀態（顯示/下架）、分團（分團名稱或「全團」） |
| 網站內容 | 鍵（about/activity/fb）、內容、更新人、更新時間 |
| 活動 | 活動ID、標題、說明、活動日期、結束日期、報名開始、報名結束、每人費用、題目（JSON）、狀態（開放/關閉）、建立人、建立時間、存檔試算表ID、封存時間、分團（「全團」或「童軍、行義」可複選；空白＝小狼）、人數上限（空白＝不限）、身分費用（JSON）、繳費方式 |
| 活動報名 | 報名ID、活動ID、帳號ID、姓名、身分別、答案（JSON）、應繳金額、已繳（是/否）、報名時間、狀態（有效/候補/取消）、更新人、更新時間、家長回報繳費（時間）、回報備註 |
| 章圖 | 名稱、類別、圖片（data URL）、更新人、更新時間、分團（空白＝小狼） |
| 設定 | 鍵、值、說明（另有「最高管理員帳號ID」一列，只能由移交中心寫入） |
| 權限設定 | 功能代碼、功能名稱、分類、最低權限、停用分團、更新人、更新時間（系統分頁，由後台權限設定頁維護） |
| 升團紀錄 | 小狼ID、原分團、新分團、升團日、原入團日、原小隊、原職務、設定人、設定時間 |
| 年度登記 | 年度、類型（童軍/服務員/團）、對象ID（團員ID/帳號ID/分團名稱）、分團、續團、已登記、應繳金額、已繳、備註、更新人、更新時間 |
| 登記費用 | 年度、童軍登記費、服務員登記費、團登記費、備註、更新人、更新時間 |
| LINE 連結 | 帳號ID、LINE userId、連結時間（家長自己連結的；隱藏分頁） |
| 榮譽章紀錄 | 紀錄ID、小狼ID、類別（出席/成績/特殊表現/特殊活動/其他/榮譽狀）、章別（紅/綠）、枚數、日期、期別、說明、狀態（待審核/已核發/不核發/已撤銷）、申請人、申請數、照片檔案ID、處理人、處理時間、分團、集會ID、處理備註 |
| 網誌 | 文章ID、標題、內容、分類、狀態（草稿/發布）、誰可以看（公開/登入）、署名、附件連結（JSON [{title,url}]）、作者帳號ID、建立時間、發布時間、更新人、更新時間（第一次存檔時才建立；附錄第 123 點） |
| 網誌圖片 | 文章ID、順序、圖片（data URL，一格最多 45000 字）、更新時間 |
| 操作日誌 | 時間、操作人、動作、對象、修改前、修改後 |

- 試算表只顯示 `EDITABLE_SHEETS`（Config.js）的 5 個分頁，其他系統分頁由 setup() 隱藏（SPEC 附錄第 30 點）；新增分頁時要決定它屬於哪一種。
- 完成紀錄的「回報人、回報狀態」是第二期預留欄，第一期留空；判定邏輯只把「回報狀態為空或『已確認』」視為完成。
- 進程級別順序：剛入團 → 羚羊 → 狼 → 鹿 → 豹（`Logic.LEVELS`；剛入團為本團自訂，頒黃領巾，SPEC 附錄第 37 點）。豹級頒發後進程全部完成，沒有下一級。已有羚羊以上頒章者，剛入團在計算時視為已通過（`implicit`，不寫入頒章紀錄）。晉級間隔只套用 `INTERVAL_LEVELS`（狼鹿豹）；出席：剛入團用「剛入團所需出席次數」、其餘用「晉級所需出席次數」。前端級別名稱一律用 `lvName()`（剛入團不加「級」）。

## 種子資料 `data/items.csv`
- 依中華民國童軍總會官方原文（進程 110.02.21、技能章 106.11.11）轉出，與 SPEC.md 第十二節一致；欄位：`類別,級別或章名,大項或分類,項目內容`。進程 97 項、技能章 26 章 66 項。
- 第三欄：進程列是「大項」（羚羊為「－」）；技能章列是章的「分類」（服務類/健身類/技巧類）。`setup()` 匯入時：技能章項目的「大項」寫「－」，分類寫入「級別與章說明」的「分類」欄。
- 只在 `setup()` 第一次（項目總表為空）時匯入；匯入後試算表是唯一來源。

## 項目ID 規則
- 進程：`P-{級別}-{大項}-{序號}`，例如 `P-狼-國旗-1`；羚羊大項為「－」時為 `P-羚羊-1`；豹級官方大項名稱含頓號，ID 為 `P-豹-認識動、植物-1`。
- 技能章：`B-{章名}-{序號}`，例如 `B-嚮導-1`。進程大項「勞作」與技能章「勞作」靠前綴 P/B 區分（`P-狼-勞作-1` vs `B-勞作-1`），兩者是不同的東西。
- 序號取「同前綴目前用過的最大序號 + 1」，含已停用項目，永不重用。
- 章名或大項改名時，項目ID **不變**（ID 只是代號，不跟著名稱走）。
- 小狼以外的分團在前面加分團名（`Logic.idPrefixOf`）：`稚齡-P-地球-1`、`稚齡-B-種植-1`；序號依分團分開算（附錄第 77 點）。

## 後端檔案（gas/）與建置
| 檔案 | 內容 |
|---|---|
| `Logic.js` | 純邏輯（GAS 與 Node 共用） |
| `Config.js` | 分頁名稱、標題列、純文字欄、錯誤代碼、`ApiError` |
| `SeedData.js` | **自動產生**：種子項目、晉級條件、預設告知文字（來源 data/items.csv、SPEC 第十二節、PRIVACY.md 標記區塊） |
| `Db.js` | 試算表批次讀寫、`withLock_`、型別轉換（日期一律轉 'YYYY-MM-DD'）、各分頁讀成物件 |
| `Auth.js` | 亂數（取自 UUID）、HMAC 雜湊、失敗紀錄與鎖定、登入憑證 |
| `Api.js` | `doGet`／`doPost`、動作分派（`PUBLIC_ACTIONS`、`AUTHED_ACTIONS`）、家長端 API、`buildCubView_` |
| `Webhook.js` | LINE webhook（密鑰與格式檢查）、管理員 LINE 配對碼、`lineReply_` |
| `RichMenu.js` | LINE 圖文選單一鍵安裝（附錄第 60 點）：`richMenuAreas_`、`installRichMenu_`、試算表選單 `menuInstallRichMenu`；圖片 `docs/line-richmenu.jpg`（團長的設計圖） |
| `AdminApi.js` | 後台 API（`registerAdmin_(名稱, 權限, 函式)` 統一做權限檢查）：首頁、小狼與綁定碼、簽核與撤銷、頒章／修改／撤銷／補登、管理員（邀請碼列出與作廢；產生在 StaffApi.js）、帳號管理、行事曆與點名、年度出席、個資處理、LINE 配對 |
| `TeamApi.js` | 小隊輔、正副小隊長與職務紀錄、公告欄（含公開 API `notices`）、批次匯入名單、家長線上請假（SPEC 附錄第 45 點） |
| `EventApi.js` | 活動報名與繳費紀錄、章的圖片（SPEC 附錄第 50 點） |
| `StaffApi.js` | 分團身分與邀請碼（SPEC 附錄第 68、71 點）：`staffList`、`staffSave`、`inviteCreate`，只有 admin 或總團 |
| `ItemsAdmin.js` | 項目管理 API（SPEC 7.7，4B）：樹狀資料、改文字、新增（自動ID、影響預覽）、停用／啟用、排序、大項改名、技能章新增／改名、說明、本團細項、匯出、重新載入；改完清公開查詢快取 |
| `HonorApi.js` | 榮譽章：紅章、綠章、金章（附錄第 101 點） |
| `BlogApi.js` | 網誌（附錄第 123 點）：公開 `blog`、`blogPost`，登入後 `blogMember`，後台 `blogList`／`blogSave`／`blogDelete`（只有 `canManageAll_`）；分頁第一次存檔時建立 |
| `ParentLine.js` | 家長連結 LINE、家長關鍵字（進度、集會、活動、請假；附錄第 95 點） |
| `Notify.js` | LINE 主動通知（階段 5）：達標推播與去重、再提醒、關鍵字回覆、每日排程 |
| `Backup.js` | 備份與輪替、權限檢查、`weeklyBackup`／`installBackupTrigger`、`ensureBackup_`（setup 自動建立資料夾與排程） |
| `Menu.js` | 試算表選單「🐺 幼童軍系統」（`onOpen`）：團長預設帳號 admin（`ensureDefaultAdmin_`）、把帳號設為團長（`setLeaderByUsername_`）、安裝 LINE 圖文選單、顯示全部分頁／只顯示需要編輯的分頁；選單呼叫的函式名稱不可底線結尾 |
| `Setup.js` | `setup()`、`ensureNewbieLevel_()`（補上剛入團，只做一次）、`organizeSheets_(hide)`（依 `EDITABLE_SHEETS` 排序並隱藏系統分頁，只改顯示狀態）、`cleanup0B()` |

- `npm run build`：產生 `gas/SeedData.js` 與合併檔 `dist/Code.gs`（團長可整份貼到 Apps Script，不需 clasp）。`npm test` 會先自動 build。
- 測試：`tests/logic.test.js`（純邏輯）、`tests/backend.test.js`（用 `tests/gas-mock.js` 模擬試算表跑完整 API 流程，也測合併檔）。
- 新增 API：家長端加在 `AUTHED_ACTIONS`／`PUBLIC_ACTIONS`；後台 API（4A）必須先用 `Logic.can(role, 動作)` 檢查。回傳欄位一律白名單組裝，不可直接回傳試算表列。
- 會改動「完成紀錄」「頒章紀錄」「管理員」既有列的，只有規格明定的操作：撤銷簽核（7.4）、修改／撤銷頒章（7.5）、管理員異動（7.9）、個資處理（7.10），且都要寫操作日誌（含修改前的值）。
- 簽核人、建立人等欄位存「帳號ID」，顯示時再換成管理員姓名；帳號ID 不可送到家長端。

## 前端（web/index.html）
- 單一檔案、原生 JS，**唯一設定值是最上方的 `GAS_URL`**（repo 公開，不可放其他任何設定或金鑰）；下一行的 `APP_VERSION` 是版本號，不是設定（附錄第 72 點）。
- 版面（SPEC 附錄第 44 點）：`#tabs` 在 `header.top` 內，<760px 用 CSS 固定在螢幕下方；`setTabs()` 清單可含分組標題 `['#','',標題]`（只在電腦版後台側欄顯示）；寬螢幕（`isWide()`，≥1000px）後台用 `adminSideTabs()` 左側分組選單，手機用 `ADMIN_TABS`＋分組的「更多」。家長 `PARENT_TABS` 四個分頁（首頁、公佈欄、進度、我的；公開 `PUBLIC_TABS` 也有公佈欄，附錄第 55 點），「進度」內用 `state.seg`（map/badges/attendance）切換。簽核是 `st.step` 1～3 的精靈。小狼頁 `params.tab`（prog/badges/bind）。樣式集中在 CSS 的「2026-11 改版」區塊。未登入預設 `renderHome()`。e2e 另有一段 1280px 寬螢幕檢查。
- 外觀：親切版（附錄第 118 點），樣式集中在 CSS 的「2026-12 親切版」區塊。
- 結構：工具函式 → 登入／註冊 → 家長畫面（`viewHome` 首頁、`viewMap` 闖關、`viewBadges` 徽章、`viewStamps` 出席、`renderMine`）→ `printSheets` → 後台（`ADMIN_PAGES` 物件，每個鍵是一頁；`goAdmin(頁名, 參數)` 切換）。
- 後台需要確認的操作（頒章、修改頒章）用 `withConfirm()`：後端回 `needConfirm` 時跳確認視窗再帶 `confirm:true` 重送。
- 登入憑證：勾「記住我」存 localStorage，否則存 sessionStorage（關閉瀏覽器即登出）。
- 任何 API 回 `SESSION_EXPIRED` → `onExpired()` 清憑證、記住目前畫面、顯示登入頁，登入後回原畫面。切換分頁沿用已載入資料，不重新呼叫後端。
- 所有顯示文字一律經 `esc()` 跳脫（姓名等資料來自試算表）。
- 列印：`printSheet()` 把簽核單寫入 `#print`，`@media print` 只印該區塊（A4）。
- 測試：`npm run test:web`（Playwright，後端接 `tests/gas-mock.js`；設 `SHOT_DIR` 可存截圖；最後跑 `tests/web/pwa.js`、`tests/web/slow.js`）。不在 `npm test` 內。

## 常見維護工作
- **總會更新進程／技能章內容**（SPEC 附錄第 14 點）：從 https://www.scout.org.tw/autopage/70/466 取得新版原文 → 與試算表「項目總表」逐條比對 → 列出修改／新增／停用清單給團長確認 → 經後台或試算表執行（ID 不變、只停用不刪除）→ 同步更新 data/items.csv 與 SPEC 第十二節 → `npm run build`。
- **改告知同意文字**：試算表「告知同意內容」新增一列（版本 +1）；家長下次登入會被要求重新同意。PRIVACY.md 只影響新架設的系統。

## 部署指令（細節見 docs/SETUP.md）
```bash
cd gas
clasp login            # 第一次
clasp push             # 上傳程式碼
clasp deploy -i <deploymentId> -d "說明"   # 更新既有部署，網址不變
npm test               # 在 repo 根目錄跑純邏輯測試（node --test tests/*.test.js）
```

## Script Properties（只存在 GAS，不進 repo）
`SPREADSHEET_ID`、`WEBHOOK_KEY`（setup 自動產生）、`LINE_MESSAGING_TOKEN`（團長手動填）、`BACKUP_FOLDER_ID`（setup 自動建立）、`EVENT_FOLDER_ID`（第一次建立活動時自動建立）、`HONOR_FOLDER_ID`（第一次有人上傳獎狀照片時自動建立）；選用：`WEB_URL`（GitHub Pages **根目錄**網址，不含 `web/`，給通知按鈕用）、`OWNER_EMAILS`（可執行管理功能的 Google 帳號，沒填＝試算表檔案擁有者；附錄第 96 點）。

## 維護守則（SPEC 第十四節，必須遵守）
- **開發紀錄白板**（2026-11-15 團長要求）：每次完成新的修改或決議後，除了更新 SPEC／CHANGELOG，也要把重點加到團長的白板 https://claude.ai/artifact/L3KxAvGf868X5VzEnUfcVm （Whiteboard 類型，用 ArtifactData 寫入 `elements/<id>`，先讀 `board/meta` 與現有元素再新增，不重建）：在「這次對話做了什麼」接著加一個方塊（編號續編），並同步更新「接下來要你做」「還沒在真實環境驗證」兩區。不放任何真實姓名。
- **雲端硬碟備份**（2026-11-20、21 團長要求）：四份手冊（交接、完整版、家長版、服務員版）、`dist/Code.gs`、`dist/Index.html` 有新版時，**直接用 Google Drive 連接器放進團長指定的資料夾「新版程式與手冊（權限隔離與移交版）」**（網址記在白板「所有會用到的網址」表，不寫進這個公開 repo）。手冊轉成 Google 文件、檔名用中文（交接手冊、操作手冊（完整版・團長）、操作手冊（家長版）、操作手冊（服務員版））；程式檔不轉換、保留原檔名。連接器不能改已上傳檔案的內容，所以每次是新增一份，回覆裡列出新檔連結，並請團長自己刪掉舊版（不要自己丟進垃圾桶）。
- 改任何功能前先讀 CLAUDE.md、docs/SPEC.md 與相關檔案；改完同步更新 SPEC.md、CLAUDE.md 與 CHANGELOG.md。
- 項目ID 一經產生永不更改、永不重用。
- 不得刪除或重排試算表既有欄位；要加欄位只能加在最右邊，並更新 setup()。
- 除了 SPEC 7.10 的個資處理功能之外，不得寫任何會覆蓋或刪除「小狼名單」「項目總表」「級別與章說明」「設定」「管理員」「頒章紀錄」「完成紀錄」既有內容的程式。
- 任何會動到正式試算表資料的操作（搬移、清除、批次改寫），先說明影響並等團長同意。
- 不得把金鑰、token、任何小狼或家長的真實資料寫進程式碼、測試、文件或 commit。測試資料一律用虛構姓名。若團長不小心貼了真實名單，要提醒他。
- 修 bug 時先補一個會失敗的測試再修。
- 沒有實際驗證過的東西不要說「已完成」；需要在 LINE 或 Google 後台手動操作才能驗證的，明確列出來。
- 規格沒寫到的地方，先問，不要自行擴充功能。第二期功能（ROADMAP.md）在團長說要做之前不要實作。

## 絕對不能做的事
- 前端（repo 是公開的）出現 GAS 網址以外的任何設定值或金鑰。
- 相信前端傳來的帳號ID 或身分；一律以後端用登入憑證查出的帳號為準。
- 存明碼密碼，或讓密碼、臨時碼、登入憑證出現在日誌、錯誤訊息、API 回應中。
- 登入錯誤訊息透露帳號是否存在。
- 後台 API 只靠前端隱藏按鈕做權限控制。
- API 回傳其他人的帳號ID、LINE userId，或回傳白名單以外的欄位。
- 錯誤訊息透露某位小狼是否存在、或輸入的是綁定碼還是邀請碼。
- 逐格讀寫試算表（一律 getValues/setValues 批次），或寫入時不加 LockService。
- 收集生日、身分證字號、電話、地址、照片（唯一例外：特殊表現紅章的獎狀照片，SPEC 附錄第 101 點；不可擴大到其他用途）。
- `setup()` 覆蓋任何已有資料的分頁。
- 團長說要做之前，動第二期（ROADMAP）的功能。
