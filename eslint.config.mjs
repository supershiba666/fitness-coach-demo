import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "next-env.d.ts", "docs/**", "test-results/**", "playwright-report/**"]),
  {
    // 架構規則：頁面與元件只能透過 @/lib/data 讀寫資料。
    files: ["src/app/**", "src/components/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["**/lib/data/*"], message: "請改從 @/lib/data 匯入，不要直接使用某一種實作。" }] },
      ],
    },
  },
]);
