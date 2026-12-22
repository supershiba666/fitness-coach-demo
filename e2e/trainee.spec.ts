import { expect, test, type Page } from "@playwright/test";

const records = (page: Page) => page.getByRole("list", { name: "訓練紀錄" }).locator(":scope > li");
const record = (page: Page, classNo: number) => records(page).filter({ hasText: `第 ${classNo} 次上課` });
const roleSelect = (page: Page) => page.getByLabel("切換身分");

async function expectNoSideScroll(page: Page) {
  const width = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

/** 可點擊的項目至少 44px，輸入框字級至少 16px */
async function expectTouchFriendly(page: Page) {
  const problems = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("button, a, select, summary, textarea, input:not([type=checkbox])")]
      .filter((element) => element.getClientRects().length > 0)
      .filter((element) => {
        const isField = element.matches("input, select, textarea");
        return element.offsetHeight < 44 || (isField && parseFloat(getComputedStyle(element).fontSize) < 16);
      })
      .map((element) => element.outerHTML.slice(0, 120)),
  );
  expect(problems).toEqual([]);
}

test("搜尋：即時顯示、完全相符第一、結果很多時分批載入", async ({ page }) => {
  await page.goto("");
  await expect(page.getByText("還沒有看過學員")).toBeVisible();
  const input = page.getByLabel("學員編號");
  const links = page.getByRole("list", { name: "搜尋結果" }).getByRole("link");

  await input.fill("29");
  await expect(page.getByText("找到 11 位學員")).toBeVisible();
  await expect(links).toHaveCount(11);
  await expect(links.first()).toContainText("學員 29完全相符");
  await expectNoSideScroll(page);
  await expectTouchFriendly(page);

  await input.fill("1");
  await expect(page.getByText("找到 112 位學員")).toBeVisible();
  expect(await links.count()).toBeLessThan(112);
  await expect(async () => {
    await links.last().scrollIntoViewIfNeeded();
    expect(await links.count()).toBe(112);
  }).toPass();

  await input.fill("5000");
  await expect(page.getByText("沒有編號以「5000」開頭的學員")).toBeVisible();
});

test("切換：直接換人，並記住最近看過的學員", async ({ page }) => {
  await page.goto("trainee/?no=291");
  await expect(page.getByText("共 36 次")).toBeVisible();
  await page.getByRole("button", { name: "切換", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "切換學員" });
  await expect(dialog.getByLabel("學員編號")).toBeFocused();
  await expect(dialog.getByRole("link")).toHaveText([/學員 291目前/]);
  await dialog.getByLabel("學員編號").fill("7");
  await dialog.getByRole("link", { name: /學員 7\s*完全相符/ }).click();

  await expect(page.getByRole("heading", { name: "學員 7", exact: true })).toBeVisible();
  await expect(dialog).toBeHidden();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "學員 291" })).toBeVisible();

  await page.goto("");
  await expect(page.getByRole("list", { name: "最近看過的學員" }).getByRole("link")).toHaveText([/學員 291/, /學員 7/]);
});

test("過往課表：先載入 20 筆，往下捲載入更多，標題列固定", async ({ page }) => {
  await page.goto("trainee/?no=291");
  await expect(records(page)).toHaveCount(20);
  await expect(records(page).first()).toContainText("12/21第 36 次上課");
  await expect(records(page).first()).toContainText("徒手 × 8 × 4");
  await expect(records(page).first()).toContainText("32.5kg × 6 × 4 · RPE 9");
  await expect(records(page).first()).toContainText("最後修改：管理者，12/22 10:15");
  await expectNoSideScroll(page);
  await expectTouchFriendly(page);

  await expect(async () => {
    await records(page).last().scrollIntoViewIfNeeded();
    await expect(records(page)).toHaveCount(36, { timeout: 500 });
  }).toPass();
  await expect(records(page).last()).toContainText("第 1 次上課");

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const banner = (await page.getByText("展示版，資料皆為虛構").locator("../..").boundingBox())!;
  const header = (await page.locator("header").boundingBox())!;
  expect(Math.abs(header.y - (banner.y + banner.height))).toBeLessThanOrEqual(1);
});

test("篩選：動作、評估表、日期區間", async ({ page }) => {
  await page.goto("trainee/?no=291");
  await page.getByLabel("動作", { exact: true }).selectOption({ label: "伏地挺身" });
  await expect(page.getByText("共 36 次，符合篩選 9 次")).toBeVisible();
  await expect(records(page)).toHaveCount(9);
  await page.getByRole("button", { name: "清除篩選" }).click();
  await page.getByLabel("有評估表").check();
  await expect(page.getByText("符合篩選 12 次")).toBeVisible();
  await page.getByLabel("開始日期").fill("2026-12-01");
  await expect(records(page)).toHaveCount(2);
  await expectNoSideScroll(page);
  await page.getByLabel("結束日期").fill("2026-11-01");
  await expect(page.getByText("開始日期不能晚於結束日期")).toBeVisible();
  await page.getByLabel("開始日期").fill("2020-01-01");
  await page.getByLabel("結束日期").fill("2020-01-02");
  await expect(page.getByText("沒有符合篩選的紀錄")).toBeVisible();
});

test("評估表：沒有的不顯示，點開看完整文字和照片", async ({ page }) => {
  await page.goto("trainee/?no=291");
  await expect(record(page, 36).getByText("評估表")).toHaveCount(0);
  const item = record(page, 34);
  const summary = item.getByText("評估表：1 張照片・踝關節活動度");
  await expect(summary).toBeVisible();
  await expect(item.getByRole("img")).toHaveCount(0);
  await summary.click();
  await expect(item.getByText("踝關節活動度左右接近，深蹲時腳跟不再離地。")).toBeVisible();
  await item.getByRole("button", { name: "放大照片 1" }).click();
  await expect(page.getByRole("dialog", { name: "照片 1／1" }).getByRole("img")).toBeVisible();
});

test("教練可編輯別人的紀錄但不能刪除，修改後顯示最後修改的人", async ({ page }) => {
  await page.goto("trainee/?no=291");
  const item = record(page, 32);
  await expect(item).toContainText("教練 01");
  await expect(item.getByRole("button", { name: "刪除" })).toHaveCount(0);
  await expect(item).not.toContainText("最後修改");

  await item.getByRole("button", { name: "編輯" }).click();
  const form = page.getByRole("form", { name: "正在編輯 12/7 教練 01 的紀錄" });
  await expect(form.getByText("上課教練維持教練 01，修改人會記為教練 03")).toBeVisible();
  await expect(form.getByText("教練 01", { exact: true })).toBeVisible();
  await expectNoSideScroll(page);
  await expectTouchFriendly(page);

  await form.getByLabel("第幾次").fill("31");
  await expect(form.getByText("已經有第 31 次上課的紀錄")).toBeVisible();
  await form.getByLabel("第幾次").fill("32");
  await expect(form.getByText("已經有第")).toHaveCount(0);

  await form.getByLabel("動作 2 次數").fill("");
  await form.getByRole("button", { name: "儲存修改" }).click();
  await expect(form.getByText("請填寫次數")).toBeVisible();
  await form.getByLabel("動作 2 次數").fill("9");
  await form.getByLabel("動作 1 強度單位").selectOption("其他");
  await form.getByLabel("動作 1 強度", { exact: true }).fill("紅色彈力帶");
  await expectNoSideScroll(page);
  await form.getByLabel("備註").fill("測試修改");
  await form.getByRole("button", { name: "儲存修改" }).click();

  await expect(page.getByText("已儲存修改")).toBeVisible();
  await expect(item).toContainText("紅色彈力帶 × 6 × 4");
  await expect(item).toContainText("22kg × 9 × 4 · RPE 7");
  await expect(item).toContainText("測試修改");
  await expect(item).toContainText("最後修改：教練 03");
  await expect(item).toContainText("教練 01");
});

test("刪除自己建立的紀錄前先確認", async ({ page }) => {
  await page.goto("trainee/?no=291");
  const item = record(page, 31);
  await item.getByRole("button", { name: "刪除" }).click();
  await page.getByRole("button", { name: "取消" }).click();
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: "刪除" }).click();
  await page.getByRole("button", { name: "確定刪除" }).click();
  await expect(page.getByText("共 35 次")).toBeVisible();
  await expect(item).toHaveCount(0);
});

test("編輯到一半關掉頁面，可以還原或捨棄草稿", async ({ page }) => {
  await page.goto("trainee/?no=291");
  await record(page, 32).getByRole("button", { name: "編輯" }).click();
  await page.getByLabel("備註").fill("寫到一半");
  await page.reload();
  await expect(page.getByText("12/7 第 32 次上課，有還沒儲存的修改")).toBeVisible();
  await page.getByRole("button", { name: "繼續編輯" }).click();
  await expect(page.getByText("已還原上次還沒儲存的內容")).toBeVisible();
  await expect(page.getByLabel("備註")).toHaveValue("寫到一半");
  await page.getByRole("button", { name: "取消" }).click();
  await page.getByRole("button", { name: "放棄修改" }).click();
  await expect(page.getByText("有還沒儲存的修改")).toHaveCount(0);
  await expect(record(page, 32)).toContainText("呼吸節奏比上次好。");
});

test("兩個分頁改同一筆，後儲存的要選擇", async ({ page, context }) => {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto("trainee/?no=291");
    await record(tab, 36).getByRole("button", { name: "編輯" }).click();
  }
  await other.getByLabel("備註").fill("先儲存");
  await other.getByRole("button", { name: "儲存修改" }).click();
  await expect(other.getByText("已儲存修改")).toBeVisible();

  await page.getByLabel("備註").fill("後儲存");
  await page.getByRole("button", { name: "儲存修改" }).click();
  const dialog = page.getByRole("dialog", { name: "這筆紀錄剛被更新過" });
  await expect(dialog).toContainText("先儲存");
  await expectNoSideScroll(page);
  await dialog.getByRole("button", { name: "用我的內容覆蓋" }).click();
  await expect(page.getByText("已儲存修改")).toBeVisible();
  await expect(record(page, 36)).toContainText("後儲存");
});

test("唯讀看得到全部內容，沒有編輯和刪除；管理者可改上課教練", async ({ page }) => {
  await page.goto("trainee/?no=291");
  await roleSelect(page).selectOption("viewer");
  await expect(records(page)).toHaveCount(20);
  await expect(record(page, 36)).toContainText("最後修改：管理者");
  await expect(page.getByRole("button", { name: /編輯|刪除/ })).toHaveCount(0);
  await expect(page.getByText("本次上課", { exact: true })).toHaveCount(0);

  await roleSelect(page).selectOption("admin");
  await expect(record(page, 32).getByRole("button", { name: "刪除" })).toBeVisible();
  await record(page, 32).getByRole("button", { name: "編輯" }).click();
  await page.getByRole("form").getByLabel("教練", { exact: true }).selectOption({ label: "教練 09" });
  await page.getByRole("button", { name: "儲存修改" }).click();
  await expect(record(page, 32)).toContainText("教練 09");
});

test("沒有紀錄的學員顯示空狀態", async ({ page }) => {
  await page.goto("trainee/?no=5000");
  await expect(page.getByText("找不到學員 5000")).toBeVisible();
  await page.goto("trainee/?no=2");
  await expect(page.getByText("還沒有訓練紀錄")).toBeVisible();
});
