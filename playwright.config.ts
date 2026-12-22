import { defineConfig } from "@playwright/test";

const PORT = 4173;
/** 有設定時改測已發布的網站，例如 https://supershiba666.github.io/fitness-coach-demo/ */
const siteUrl = process.env.SITE_URL;

// 沒有設定 SITE_URL 時，測試對象是 out/ 的靜態檔案，執行前要先 npm run build。
export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: siteUrl ?? `http://localhost:${PORT}/fitness-coach-demo/`,
    // 使用電腦上已安裝的 Chrome，不另外下載瀏覽器。
    channel: "chrome",
  },
  projects: [
    { name: "手機", use: { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true } },
    { name: "電腦", use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: siteUrl ? undefined : { command: "npm run preview", port: PORT, reuseExistingServer: !process.env.CI },
});
