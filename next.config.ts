import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 展示版輸出成純靜態檔案，放在 GitHub Pages。
  output: "export",
  // GitHub Pages 的網址是 https://<帳號>.github.io/<程式庫名稱>/，所以要和程式庫同名。
  basePath: "/fitness-coach-demo",
  // 每一頁輸出成「資料夾/index.html」，靜態主機才能直接打開內頁網址。
  trailingSlash: true,
  // 靜態輸出沒有伺服器可以做圖片最佳化。
  images: { unoptimized: true },
};

export default nextConfig;
