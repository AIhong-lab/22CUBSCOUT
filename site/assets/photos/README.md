# 照片版位（SPEC 附錄第 118 點）

把照片放在這個資料夾，檔名固定（副檔名 `.webp`、`.jpg` 或 `.jpeg`），放好後執行 `npm run build`，官網才會出現。
沒有檔案的版位整塊不顯示。

| 檔名 | 用在哪裡 | 尺寸 | 上限 |
|---|---|---|---|
| `home-hero` | 官網首頁大圖 | 1600×900 | 300KB |
| `unit-beaver`、`unit-cub`、`unit-scout`、`unit-venture`、`unit-rover` | 五個分團頁各一張 | 1200×800 | 300KB |
| `join` | 「加入我們」 | 1200×800 | 300KB |
| `login-banner` | 系統登入頁小橫幅（還要把檔名填進 `web/index.html` 的 `LOGIN_PHOTO`） | 800×300 | 80KB |

- 看得到孩子正臉的照片，要先有家長同意；不要放看得到姓名牌的照片。
- 替代文字（alt）寫在 `tools/site-build.js` 的 `PHOTO_SLOTS`。
