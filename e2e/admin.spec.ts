import { expect, test, type Page } from "@playwright/test";

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const row = (page: Page, list: string, text: string) =>
  page.getByRole("list", { name: list }).getByRole("listitem").filter({ hasText: text });
const setRole = (page: Page, role: string) => page.getByLabel("切換身分").selectOption(role);

async function openAdmin(page: Page, tab?: string) {
  await page.goto("admin/");
  await setRole(page, "admin");
  await expect(page.getByText("共 1,000 位學員")).toBeVisible();
  if (tab) await page.getByRole("button", { name: tab, exact: true }).click();
}

async function confirm(page: Page, button: string) {
  await page.getByRole("dialog").getByRole("button", { name: button, exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

async function expectUsable(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  const problems = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main button, main select, main input, main textarea")]
      .filter((element) => element.getClientRects().length > 0)
      .filter(
        (element) =>
          element.offsetHeight < 44 ||
          element.offsetWidth < 44 ||
          (element.matches("input, select, textarea") && parseFloat(getComputedStyle(element).fontSize) < 16),
      )
      .map((element) => element.outerHTML.slice(0, 120)),
  );
  expect(problems).toEqual([]);
}

test("只有管理者能進入", async ({ page }) => {
  await page.goto("admin/");
  await expect(page.getByText("此身分無法使用")).toBeVisible();
  await setRole(page, "viewer");
  await expect(page.getByText("此身分無法使用")).toBeVisible();
  await setRole(page, "admin");
  await expect(page.getByRole("button", { name: "學員編號" })).toBeVisible();
});

test("批次新增：先預覽並標示問題，確認後才新增", async ({ page }) => {
  await openAdmin(page);
  const preview = region(page, "預覽");
  await page.getByLabel("貼上多個編號").fill("1001, 1002, 1003, 291, 1002, A12, 0, 1004");
  await page.getByRole("button", { name: "預覽", exact: true }).click();
  await expect(preview).toContainText("可以新增 4 個");
  await expect(preview).toContainText("291：已經存在");
  await expect(preview).toContainText("1002：這次出現 2 次，只新增一次");
  await expect(preview).toContainText("A12：只能是正整數");
  await expect(preview).toContainText("0：必須大於 0");
  await expectUsable(page);
  await expect(page.getByText("共 1,000 位學員")).toBeVisible();

  // 內容改變後，舊的預覽不能再送出
  await page.getByLabel("貼上多個編號").fill("1001 1002");
  await expect(preview).toBeHidden();
  await page.getByRole("button", { name: "預覽", exact: true }).click();
  await preview.getByRole("button", { name: "新增 2 個編號" }).click();
  await expect(page.getByText("已新增 2 個編號")).toBeVisible();
  await expect(page.getByText("共 1,002 位學員")).toBeVisible();
});

test("用 CSV 批次新增，Excel 檔會提示另存", async ({ page }) => {
  await openAdmin(page);
  const file = page.getByLabel("CSV 檔", { exact: true });
  await file.setInputFiles({ name: "a.xlsx", mimeType: "text/csv", buffer: Buffer.from("PK\u0003\u0004") });
  await expect(page.getByText("這是 Excel 檔")).toBeVisible();

  const csv = "\uFEFF姓名,學員編號\n甲,2001\n乙,7\n丙,\n丁,2001\n戊,x\n";
  await file.setInputFiles({ name: "名單.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const preview = region(page, "預覽");
  await expect(preview).toContainText("檔案：名單.csv");
  await expect(preview).toContainText("可以新增 1 個");
  await expect(preview).not.toContainText("甲");
  await preview.getByRole("button", { name: "新增 1 個編號" }).click();
  await expect(page.getByText("共 1,001 位學員")).toBeVisible();
});

test("學員編號：新增、停用後不能新增課表、恢復", async ({ page }) => {
  await openAdmin(page);
  await page.getByLabel("新增一個編號").fill("291");
  await page.getByRole("button", { name: "新增", exact: true }).first().click();
  await expect(page.getByText("學員 291 已經存在")).toBeVisible();
  await page.getByLabel("新增一個編號").fill("1001");
  await page.keyboard.press("Enter");
  await expect(page.getByText("已新增學員 1001")).toBeVisible();

  await page.getByLabel("搜尋編號").fill("291");
  await page.getByRole("button", { name: "停用學員 291" }).click();
  await confirm(page, "停用");
  await expect(row(page, "學員編號", "學員 291")).toContainText("已停用");
  await page.getByLabel("搜尋編號").fill("");
  await page.getByLabel("狀態").selectOption("已停用");
  await expect(page.getByText("共 1 位學員")).toBeVisible();

  await page.goto("trainee/?no=291");
  await expect(page.getByText("這個學員編號已停用，不能新增課表。")).toBeVisible();
  await expect(page.getByText("共 36 次")).toBeVisible();

  await page.goto("admin/");
  await page.getByLabel("狀態").selectOption("已停用");
  await page.getByRole("button", { name: "恢復學員 291" }).click();
  await confirm(page, "恢復");
  await expect(page.getByText("沒有符合的學員")).toBeVisible();
});

test("動作：改名後舊紀錄顯示新名稱，停用後不在選單但舊紀錄仍顯示", async ({ page }) => {
  await openAdmin(page, "動作清單");
  await page.getByRole("textbox", { name: "新增動作" }).fill("腿 推");
  await page.keyboard.press("Enter");
  await expect(page.getByText("「腿推」已經在動作清單裡")).toBeVisible();

  await page.getByLabel("搜尋動作").fill("腿推");
  await page.getByRole("button", { name: "改名腿推" }).click();
  await page.getByLabel("新名稱").fill("腿推機");
  await confirm(page, "儲存");
  await page.getByRole("button", { name: "停用腿推機" }).click();
  await confirm(page, "停用");
  await expect(row(page, "動作清單", "腿推機")).toContainText("已停用");
  await expectUsable(page);

  await page.goto("trainee/?no=291");
  await expect(page.getByRole("list", { name: "訓練紀錄" }).locator(":scope > li").first()).toContainText("腿推機");
  await page.getByRole("button", { name: /選擇動作/ }).first().click();
  await page.getByLabel("搜尋動作").fill("腿推");
  await expect(page.getByText("清單沒有這個動作")).toBeVisible();
});

test("帳號：新增、改角色、停用，最後一位管理者鎖定", async ({ page }) => {
  await openAdmin(page, "帳號");
  await expect(page.getByText("這是最後一位管理者，不能停用或改角色。")).toBeVisible();
  await expect(page.getByRole("button", { name: "停用管理者", exact: true })).toBeDisabled();
  await expect(page.getByLabel("管理者的角色")).toBeDisabled();
  await expectUsable(page);

  await page.getByLabel("新增帳號").first().fill("教練 31");
  await page.getByRole("button", { name: "新增帳號" }).click();
  await expect(row(page, "帳號", "教練 31")).toBeInViewport();
  await page.getByLabel("教練 31的角色").selectOption("admin");
  await page.getByRole("dialog").getByRole("button", { name: "取消" }).click();
  await expect(page.getByLabel("教練 31的角色")).toHaveValue("coach");
  await page.getByLabel("教練 31的角色").selectOption("admin");
  await confirm(page, "更改角色");
  await expect(page.getByText("不能停用自己或改自己的角色")).toBeVisible();

  await page.getByRole("button", { name: "停用唯讀人員" }).click();
  await confirm(page, "停用");
  await setRole(page, "viewer");
  await expect(page.getByText("這個身分目前沒有啟用中的帳號")).toBeVisible();
  await page.goto("trainee/?no=291");
  await expect(page.getByText("這個身分目前沒有啟用中的帳號")).toBeVisible();
});

test("教練在搜尋頁新增不存在的編號，確認後打開學員頁", async ({ page }) => {
  await page.goto("");
  await page.getByLabel("學員編號").fill("1001");
  const add = page.getByRole("button", { name: "新增學員 1001" });
  await add.click();
  await page.getByRole("dialog").getByRole("button", { name: "取消" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await add.click();
  await page.getByRole("dialog").getByRole("button", { name: "新增", exact: true }).click();
  await expect(page.getByRole("heading", { name: "學員 1001" })).toBeVisible();
  await expect(page).toHaveURL(/no=1001$/);

  await page.goto("");
  await page.getByLabel("學員編號").fill("1001");
  await expect(page.getByText("找到 1 位學員")).toBeVisible();
  await expect(add).toBeHidden();
  await setRole(page, "viewer");
  await page.getByLabel("學員編號").fill("5000");
  await expect(page.getByText("沒有編號以「5000」開頭的學員")).toBeVisible();
  await expect(page.getByRole("button", { name: "新增學員 5000" })).toBeHidden();
});

test("學員頁和四人比較的切換視窗也能新增", async ({ page }) => {
  // 正停在找不到的編號時，新增後要重新讀取
  await page.goto("trainee/?no=1001");
  await expect(page.getByText("找不到學員 1001")).toBeVisible();
  await page.getByRole("button", { name: "切換", exact: true }).click();
  await page.getByLabel("學員編號").fill("1001");
  await page.getByRole("button", { name: "新增學員 1001" }).click();
  await page.getByRole("dialog", { name: "新增學員 1001？" }).getByRole("button", { name: "新增", exact: true }).click();
  await expect(page.getByText("找不到學員 1001")).toBeHidden();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.goto("compare/?no=291,7");
  await page.getByRole("button", { name: "切換學員 291" }).click();
  await page.getByLabel("學員編號").fill("1002");
  await page.getByRole("button", { name: "新增學員 1002" }).click();
  await page.getByRole("dialog", { name: "新增學員 1002？" }).getByRole("button", { name: "新增", exact: true }).click();
  await expect(page).toHaveURL(/no=1002,7/);
  await expect(page.getByRole("region", { name: "學員 1002", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
});
