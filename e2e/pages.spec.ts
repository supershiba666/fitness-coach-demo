import { expect, test, type Page } from "@playwright/test";

// 這個檔案也會在發布後對線上網站執行，所以只看頁面，不依賴今天的日期。

const PAGES = [
  { path: "", text: "學員搜尋" },
  { path: "trainee/?no=291", text: "學員 291" },
  { path: "trainee?no=291", text: "學員 291" },
  { path: "compare/?no=291,7,,128", text: "學員 291" },
  { path: "export/", text: "報表匯出" },
  { path: "admin/", text: "學員編號" },
];

/** 記錄讀取失敗的檔案和程式錯誤 */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });
  page.on("pageerror", (error) => problems.push(error.message));
  return problems;
}

test("每一頁直接打開和重新整理都正常，圖片和樣式讀得到", async ({ page }) => {
  const problems = watch(page);
  await page.goto("");
  await page.getByLabel("切換身分").selectOption("admin");

  for (const { path, text } of PAGES) {
    await test.step(path || "首頁", async () => {
      for (const visit of [() => page.goto(path), () => page.reload()]) {
        expect((await visit())!.status()).toBe(200);
        await expect(page.getByText(text, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      }
      await expect(page.locator("body")).toHaveCSS("background-color", "rgb(238, 241, 240)");
      const icon = await page.locator('link[rel="icon"]').first().getAttribute("href");
      expect((await page.request.get(new URL(icon!, page.url()).href)).status()).toBe(200);
    });
  }
  expect(problems).toEqual([]);
});

test("評估表的示意照片讀得到", async ({ page }) => {
  await page.goto("trainee/?no=291");
  await page.locator("summary").filter({ hasText: /張照片/ }).first().click();
  const image = page.getByRole("img", { name: "評估表照片 1" }).first();
  await expect(image).toBeVisible();
  expect(await image.evaluate((element: HTMLImageElement) => element.decode().then(() => element.naturalWidth))).toBeGreaterThan(0);
});

test("所有頁面都標示不讓搜尋引擎收錄，網址打錯時可以回到首頁", async ({ page }) => {
  for (const { path } of PAGES) {
    const html = await (await page.request.get(path)).text();
    expect(html, path).toMatch(/<meta name="robots" content="noindex, nofollow"/);
  }

  expect((await page.goto("nothing/"))!.status()).toBe(404);
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  await page.getByRole("link", { name: "回到學員搜尋" }).click();
  await expect(page.getByRole("heading", { name: "學員搜尋" })).toBeVisible();
});
