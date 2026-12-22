# 健身教練訓練紀錄系統（展示版）

給客戶確認畫面與流程的展示網站。**所有資料都是程式產生的假資料**，請不要放入真實學員的紀錄或照片。

- 完整規格：[CLAUDE.md](CLAUDE.md)
- 版面參考：[docs/reference/](docs/reference/)
- 給客戶的操作步驟：[docs/客戶驗收清單.md](docs/客戶驗收清單.md)

## 在自己的電腦上執行

需要 Node.js 22 以上。

| 指令 | 用途 |
| --- | --- |
| `npm ci` | 安裝套件 |
| `npm run dev` | 開發用網站：<http://localhost:3000/fitness-coach-demo> |
| `npm run lint`、`npm run typecheck`、`npm test` | 程式檢查與測試 |
| `npm run build` | 輸出靜態網站到 `out/` |
| `npm run preview` | 用和 GitHub Pages 相同的路徑預覽 `out/` |
| `npm run test:e2e` | 用 Chrome 測試操作流程，要先 build |
| `SITE_URL=<網址> npm run test:e2e -- pages` | 檢查已發布的網站，發布後會自動執行 |

## 程式放在哪裡

| 位置 | 內容 |
| --- | --- |
| `src/app/` | 各頁面 |
| `src/components/` | 共用版面、切換身分、學員搜尋、分頁清單、載入中／沒有資料／錯誤畫面 |
| `src/lib/domain/` | 資料型別、驗證、權限，以及搜尋、排序、篩選規則 |
| `src/lib/data/` | 資料存取介面；`mock/` 是展示版的假資料實作 |
| `src/lib/export/` | 產生 Excel、CSV 和 ZIP 檔 |

頁面只能從 `@/lib/data` 讀寫資料。新增或修改的內容存在瀏覽器的 localStorage，按「重設展示資料」就會清除。
