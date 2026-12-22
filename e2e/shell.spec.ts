import { expect, test, type Page } from "@playwright/test";

const nav = (page: Page) => page.getByRole("navigation", { name: "主要導覽" });
const roleSelect = (page: Page) => page.getByLabel("切換身分");

test("展示標示固定在上方，導覽位置符合裝置，沒有橫向捲動", async ({ page }, testInfo) => {
  for (const path of ["", "trainee/?no=291", "compare/", "export/", "admin/"]) {
    await page.goto(path);
    await expect(page.getByText("展示版，資料皆為虛構")).toBeInViewport();
    const width = page.viewportSize()!.width;
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const box = (await nav(page).boundingBox())!;
  if (testInfo.project.name === "手機") {
    expect(box.width).toBe(375);
    expect(Math.round(box.y + box.height)).toBe(812);
  } else {
    expect(box.x).toBe(0);
    expect(box.width).toBeLessThan(250);
  }
});

test("可點擊區域至少 44px", async ({ page }) => {
  await page.goto("");
  await expect(roleSelect(page)).toBeEnabled();
  for (const target of await page.locator("a:visible, button:visible, select:visible").all()) {
    const box = (await target.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
});

test("切換身分會改變導覽，重新整理後仍記得", async ({ page }) => {
  await page.goto("");
  const links = nav(page).getByRole("link");
  await expect(roleSelect(page)).toHaveValue("coach");
  await expect(links).toHaveText(["搜尋", "比較", "匯出"]);

  await roleSelect(page).selectOption("viewer");
  await expect(links).toHaveText(["搜尋", "比較"]);
  await page.reload();
  await expect(roleSelect(page)).toHaveValue("viewer");
  await expect(links).toHaveText(["搜尋", "比較"]);

  await page.goto("export/");
  await expect(page.getByText("此身分無法使用")).toBeVisible();
  await roleSelect(page).selectOption("admin");
  await expect(page.getByRole("button", { name: "下載 Excel" })).toBeVisible();
  await expect(links).toHaveCount(4);
});

test("從搜尋頁進入學員頁", async ({ page }) => {
  await page.goto("");
  await page.getByLabel("學員編號").fill("291");
  await page.getByRole("link", { name: "學員 291" }).click();
  await expect(page.getByRole("heading", { name: "學員 291" })).toBeVisible();
  await expect(page).toHaveURL(/\/trainee\/\?no=291$/);

  await page.goto("trainee/?no=5000");
  await expect(page.getByText("找不到學員 5000")).toBeVisible();
  await page.goto("trainee/?no=abc");
  await expect(page.getByText("沒有指定學員")).toBeVisible();
});

test("重設前先確認，取消不清除，確定後清除", async ({ page }) => {
  await page.goto("");
  await roleSelect(page).selectOption("admin");
  const key = "fitness-coach-demo:changes:v1";
  const empty = { profiles: {}, trainees: {}, exercises: {}, sessions: {} };
  await page.evaluate(([k, v]) => localStorage.setItem(k!, v!), [key, JSON.stringify(empty)]);
  const stored = () => page.evaluate((k) => localStorage.getItem(k), key);

  await page.getByRole("button", { name: "重設展示資料" }).click();
  await page.getByRole("button", { name: "取消" }).click();
  expect(await stored()).not.toBeNull();

  await page.getByRole("button", { name: "重設展示資料" }).click();
  await page.getByRole("button", { name: "確定重設" }).click();
  await expect(page.getByText("已重設展示資料")).toBeVisible();
  expect(await stored()).toBeNull();
  await expect(roleSelect(page)).toHaveValue("admin");
});

test("展示資料損壞時顯示錯誤，重設後恢復", async ({ page }) => {
  await page.goto("");
  await page.evaluate(() => localStorage.setItem("fitness-coach-demo:changes:v1", "壞掉"));
  await page.goto("trainee/?no=291");
  await expect(page.getByText("發生錯誤")).toBeVisible();
  await page.getByRole("button", { name: "重設展示資料" }).click();
  await page.getByRole("button", { name: "確定重設" }).click();
  await expect(page.getByText("共 36 次")).toBeVisible();
});
