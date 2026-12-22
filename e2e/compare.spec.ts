import { expect, test, type Page } from "@playwright/test";

const column = (page: Page, no: number) => page.getByRole("region", { name: `學員 ${no}`, exact: true });
const scroller = (page: Page, no: number) => page.getByRole("region", { name: `學員 ${no} 的過往課表` });
const records = (page: Page, no: number) => page.getByRole("list", { name: `學員 ${no} 的訓練紀錄` }).locator(":scope > li");
const panel = (page: Page, no: number) => page.getByRole("region", { name: `學員 ${no} 的填寫區` });
const FOUR = "compare/?no=291,7,512,128";

async function open(page: Page, path = FOUR) {
  await page.clock.setFixedTime(new Date("2026-12-22T18:20:00+08:00"));
  await page.goto(path);
}

/** 文字沒有超出自己的欄位，也沒有被截斷 */
async function expectNoClippedText(page: Page) {
  const problems = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main section *, main [role=group] *")]
      .filter((element) => element.offsetWidth > 1 && element.textContent?.trim())
      .filter((element) => {
        const box = element.getBoundingClientRect();
        const section = element.closest("section, [role=group]")!.getBoundingClientRect();
        const { overflowX, display } = getComputedStyle(element);
        const cut = display !== "inline" && overflowX !== "visible" && element.scrollWidth > element.clientWidth + 1;
        return cut || box.left < section.left - 1 || box.right > section.right + 1;
      })
      .map((element) => element.outerHTML.slice(0, 160)),
  );
  expect(problems).toEqual([]);
}

test.describe("電腦", () => {
  test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== "電腦"));

  test("1280、1440、1920 都並排四欄，文字不被截斷；1440x900 看得到最近 2 次", async ({ page }) => {
    await open(page);
    for (const [width, height] of [[1280, 800], [1440, 900], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      for (const no of [291, 7, 512, 128]) {
        await expect(records(page, no).nth(1)).toBeInViewport({ ratio: 1 });
      }
      await expectNoClippedText(page);
      const root = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
      expect(root).toEqual([width, height]);
    }
  });

  test("各欄獨立捲動並載入更多，標題固定", async ({ page }) => {
    await open(page);
    await expect(records(page, 291)).toHaveCount(20);
    await expect(async () => {
      await scroller(page, 291).evaluate((element) => element.scrollTo(0, element.scrollHeight));
      await expect(records(page, 291)).toHaveCount(36, { timeout: 500 });
    }).toPass();
    expect(await scroller(page, 7).evaluate((element) => element.scrollTop)).toBe(0);
    await expect(records(page, 7)).toHaveCount(20);
    await expect(column(page, 291).getByRole("heading", { name: "學員 291" })).toBeInViewport();
  });

  test("切換、不可重複、清空，重新整理後相同", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "切換學員 7", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "切換第 2 欄的學員" });
    await dialog.getByLabel("學員編號").fill("512");
    await expect(dialog.getByText("已在第 3 欄")).toBeVisible();
    await expect(dialog.getByRole("link")).toHaveCount(0);
    await dialog.getByLabel("學員編號").fill("66");
    await dialog.getByRole("link", { name: /完全相符/ }).click();
    await expect(dialog).toBeHidden();
    await expect(records(page, 66).first()).toBeVisible();
    await expect(page).toHaveURL(/no=291,66,512,128$/);

    await page.getByRole("button", { name: "切換學員 512" }).click();
    await page.getByRole("button", { name: "清空這一欄" }).click();
    await expect(page.getByText("這一欄還沒有選擇學員")).toHaveCount(1);
    await page.reload();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["學員 291", "學員 66", "第 3 欄", "學員 128"]);

    await page.goto("compare/?no=7,7,5000,abc");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["學員 7", "第 2 欄", "學員 5000", "第 4 欄"]);
    await expect(page.getByText("找不到學員 5000")).toBeVisible();
  });

  test("共用篩選：動作和日期套用到四欄，評估表展開看內容", async ({ page }) => {
    await open(page);
    await expect(column(page, 291).getByText("共 36 次")).toBeVisible();
    const filter = page.getByRole("group", { name: "四欄共用篩選" });
    await filter.getByLabel("動作").selectOption("臀推");
    for (const no of [291, 7, 512, 128]) {
      await expect(column(page, no).getByText(/符合篩選 \d+ 次/)).toBeVisible();
      for (const text of await records(page, no).allTextContents()) expect(text).toContain("臀推");
    }
    await filter.getByLabel("開始日期").fill("2030-01-01");
    await expect(page.getByText("沒有符合篩選的紀錄")).toHaveCount(4);
    await filter.getByLabel("結束日期").fill("2029-01-01");
    await expect(page.getByText("開始日期不能晚於結束日期")).toBeVisible();
    await filter.getByRole("button", { name: "清除篩選" }).click();
    await expect(column(page, 291).getByText("共 36 次")).toBeVisible();

    const details = column(page, 291).locator("details").first();
    await expect(details).toContainText(/評估表：\d 張照片・有文字/);
    await expect(details).not.toHaveAttribute("open");
    await details.locator("summary").click();
    await expect(details.getByRole("button", { name: "放大照片 1" })).toBeVisible();
    await expectNoClippedText(page);
  });

  test("編輯舊紀錄：填寫區在另一側，草稿保留，儲存後只更新那一欄", async ({ page }) => {
    await open(page);
    for (const width of [1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.getByRole("button", { name: /編輯 12\/21 第 36 次上課/ }).click();
      const form = panel(page, 291).getByRole("form");
      await expect(form).toContainText("正在編輯 12/21 教練 17 的紀錄");
      const box = (await panel(page, 291).boundingBox())!;
      const next = (await column(page, 7).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(next.x + next.width - 8);
      await expectNoClippedText(page);
      await panel(page, 291).getByRole("button", { name: "收起" }).click();
    }

    await page.getByRole("button", { name: /編輯 12\/21 第 36 次上課/ }).click();
    await panel(page, 291).getByLabel("備註").fill("四人比較時修改");
    // 直接改填另一位，前一位的內容留在草稿
    await column(page, 7).getByRole("button", { name: "新增今天課表" }).click();
    await expect(panel(page, 7).getByLabel("備註")).toHaveValue("");
    await panel(page, 7).getByRole("button", { name: "收起" }).click();
    await page.getByRole("button", { name: "繼續編輯 12/21 第 36 次上課" }).click();
    await expect(panel(page, 291).getByLabel("備註")).toHaveValue("四人比較時修改");
    await panel(page, 291).getByRole("button", { name: "儲存修改" }).click();
    await expect(page.getByText("已儲存修改")).toBeVisible();
    await expect(panel(page, 291)).toBeHidden();
    await expect(records(page, 291).first()).toContainText("四人比較時修改");
    await expect(records(page, 291).first()).toContainText("教練 17"); // 上課教練不變
  });

  test("編輯時別人已先更新：先提醒，不直接覆蓋", async ({ page, context }) => {
    const edit = async (target: Page, note: string) => {
      await target.getByRole("button", { name: /編輯 12\/21 第 36 次上課/ }).click();
      await panel(target, 291).getByLabel("備註").fill(note);
    };
    await open(page);
    await edit(page, "我的修改");
    const other = await context.newPage();
    await other.clock.setFixedTime(new Date("2026-12-22T18:30:00+08:00"));
    await other.goto(FOUR);
    await other.getByLabel("切換身分").selectOption("admin");
    await edit(other, "管理者先改");
    await panel(other, 291).getByRole("button", { name: "儲存修改" }).click();
    await expect(other.getByText("已儲存修改")).toBeVisible();
    await other.getByLabel("切換身分").selectOption("coach");

    await page.getByRole("button", { name: "繼續編輯 12/21 第 36 次上課" }).click();
    await panel(page, 291).getByRole("button", { name: "儲存修改" }).click();
    const dialog = page.getByRole("dialog", { name: "這筆紀錄剛被更新過" });
    await expect(dialog).toContainText("管理者先改");
    await dialog.getByRole("button", { name: "用我的內容覆蓋" }).click();
    await expect(records(page, 291).first()).toContainText("我的修改");
  });

  test("新增今天課表：第三、四欄的填寫區在左邊，儲存後排在最上方", async ({ page }) => {
    await open(page);
    await column(page, 128).getByRole("button", { name: "新增今天課表" }).click();
    const area = panel(page, 128);
    expect((await area.boundingBox())!.x).toBeLessThan(100);
    await area.getByRole("button", { name: "複製上次課表" }).click();
    await area.getByLabel("備註").fill("比較後新增");
    await area.getByRole("button", { name: "收起" }).click();
    await column(page, 128).getByRole("button", { name: "繼續填寫課表" }).click();
    await area.getByRole("button", { name: "儲存本次上課" }).click();
    await expect(page.getByText("已儲存 12/22 第 44 次上課")).toBeVisible();
    await expect(records(page, 128).first()).toContainText("比較後新增");
    await expect(column(page, 128).getByText("共 34 次")).toBeVisible();
    await expect(column(page, 128).getByRole("button", { name: "新增今天課表" })).toBeVisible();
  });

  test("清空正在填寫的學員時收起填寫區；唯讀看不到編輯和新增", async ({ page }) => {
    await open(page);
    await column(page, 291).getByRole("button", { name: "新增今天課表" }).click();
    await page.getByRole("button", { name: "切換學員 291" }).click();
    await page.getByRole("button", { name: "清空這一欄" }).click();
    await expect(panel(page, 291)).toBeHidden();

    await page.getByLabel("切換身分").selectOption("viewer");
    await expect(records(page, 7).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /編輯|課表/ })).toHaveCount(0);
  });

  test("平板一次兩欄，可切換到另外兩位", async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1100 });
    await open(page);
    await expect(column(page, 7)).toBeInViewport({ ratio: 0.99 });
    await expect(column(page, 512)).not.toBeInViewport();
    await page.getByRole("button", { name: "512、128" }).click();
    await expect(column(page, 512)).toBeInViewport({ ratio: 0.99 });
    await expect(column(page, 128)).toBeInViewport({ ratio: 0.99 });
    await expect(column(page, 7)).not.toBeInViewport();
    await expectNoClippedText(page);
  });
});

test("手機一次一位，左右切換；填寫區佔滿畫面", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "手機");
  await open(page);
  await expect(column(page, 291)).toBeInViewport({ ratio: 0.99 });
  await expect(column(page, 7)).not.toBeInViewport();
  await page.getByRole("button", { name: "512", exact: true }).click();
  await expect(column(page, 512)).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByRole("button", { name: "512", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expectNoClippedText(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("button, a, select, summary, input")]
      .filter((element) => element.getClientRects().length > 0 && element.offsetHeight < 44)
      .map((element) => element.outerHTML.slice(0, 120)),
  );
  expect(small).toEqual([]);

  await column(page, 512).getByRole("button", { name: "新增今天課表" }).click();
  const save = panel(page, 512).getByRole("button", { name: "儲存本次上課" });
  await expect(save).toBeInViewport({ ratio: 1 });
  await expectNoClippedText(page);
  await panel(page, 512).getByRole("button", { name: "收起" }).click();
  await page.getByRole("button", { name: "篩選", exact: true }).click();
  await expect(page.getByLabel("開始日期")).toBeVisible();
});

test("很長的動作名稱、備註和強度會換行，不會被截斷", async ({ page }) => {
  await open(page);
  await expect(records(page, 291).first()).toBeVisible();
  // 直接換掉畫面上的文字，檢查版面能不能容納
  await records(page, 291).first().evaluate((record) => {
    const long = "單邊懸吊保加利亞分腿蹲接單手推舉加強版".repeat(3);
    record.querySelector("li > span")!.textContent = long;
    record.querySelector("li > span + span > span")!.textContent = `${"SuperLongBandName".repeat(5)} × 12 × 3`;
    record.querySelector("ul + p")!.textContent = "W".repeat(200);
  });
  await expectNoClippedText(page);
});
