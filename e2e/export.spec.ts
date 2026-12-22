import { readFile } from "node:fs/promises";
import { expect, test, type Download, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

const report = (page: Page) => page.getByRole("region", { name: "報表匯出" });
const pack = (page: Page) => page.getByRole("region", { name: "學員資料打包" });

async function open(page: Page, tab?: "學員資料打包") {
  await page.goto("export/");
  await expect(report(page).getByText("符合 9,005 筆")).toBeVisible();
  if (tab) await page.getByRole("button", { name: tab }).click();
}

async function addTrainees(section: ReturnType<typeof report>, text: string) {
  await section.getByLabel("學員編號").fill(text);
  await section.getByRole("button", { name: "加入" }).click();
}

const read = async (download: Download) => new Uint8Array(await readFile(await download.path()));

async function expectUsable(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main button, main select, main input:not([type=radio])")]
      .filter((element) => element.getClientRects().length > 0)
      .filter(
        (element) =>
          element.offsetHeight < 44 ||
          (element.matches("input, select") && parseFloat(getComputedStyle(element).fontSize) < 16),
      )
      .map((element) => element.outerHTML.slice(0, 120)),
  );
  expect(small).toEqual([]);
}

test("報表：條件改變時更新筆數，下載 Excel 和 CSV", async ({ page }) => {
  await open(page);
  const section = report(page);
  await expectUsable(page);

  await section.getByLabel("指定學員").check();
  await expect(section.getByText("請先加入學員。")).toBeVisible();
  await expect(section.getByRole("button", { name: "下載 Excel" })).toBeDisabled();
  await addTrainees(section, "291, 7、128 5000");
  await expect(section.getByText("找不到學員 5000，請確認編號。")).toBeVisible();
  await expect(section.getByText("符合 578 筆")).toBeVisible();
  await section.getByLabel("開始日期").fill("2026-10-01");
  await expect(section.getByText("符合 402 筆")).toBeVisible();
  await expect(section.getByText("3 位學員、69 次上課")).toBeVisible();
  await expectUsable(page);

  const excel = page.waitForEvent("download");
  await section.getByRole("button", { name: "下載 Excel" }).click();
  expect((await excel).suggestedFilename()).toMatch(/^訓練紀錄_\d{4}-\d\d-\d\d\.xlsx$/);
  const sheet = strFromU8(unzipSync(await read(await excel))["xl/worksheets/sheet1.xml"]!);
  expect(sheet.match(/<row>/g)).toHaveLength(403);
  await expect(section.getByText("已下載 402 筆（Excel）。")).toBeVisible();

  const csv = page.waitForEvent("download");
  await section.getByRole("button", { name: "下載 CSV" }).click();
  const bytes = await read(await csv);
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = strFromU8(bytes.slice(3)).trimEnd().split("\r\n");
  expect(lines).toHaveLength(403);
  expect(lines).toContain("291,2026-12-21,36,教練 17,腿推,115,公斤,12,2,,熱身時髖部較緊，多做一組活動度。,,0");

  await section.getByLabel("結束日期").fill("2026-09-01");
  await expect(section.getByText("開始日期不能晚於結束日期。")).toBeVisible();
  await expect(section.getByRole("button", { name: "下載 CSV" })).toBeDisabled();
});

test("報表：教練和動作篩選，沒有符合時不能下載", async ({ page }) => {
  await open(page);
  const section = report(page);
  await section.getByLabel("指定學員").check();
  await addTrainees(section, "291");
  await section.getByLabel("動作").selectOption({ label: "腿推" });
  await section.getByLabel("教練").selectOption({ label: "教練 17" });
  const download = page.waitForEvent("download");
  await section.getByRole("button", { name: "下載 CSV" }).click();
  const [, ...lines] = strFromU8((await read(await download)).slice(3)).trimEnd().split("\r\n");
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) expect(line).toMatch(/^291,[\d-]+,\d+,教練 17,腿推,/);

  await section.getByLabel("開始日期").fill("2026-12-22");
  await expect(section.getByText("沒有符合的紀錄")).toBeVisible();
  await expect(section.getByRole("button", { name: "下載 CSV" })).toBeDisabled();
});

test("打包：資料夾、照片，以及單張照片失敗", async ({ page }) => {
  await open(page, "學員資料打包");
  const section = pack(page);
  await addTrainees(section, "291 1000");
  await expect(section.getByText("24 張照片")).toBeVisible();
  await expectUsable(page);

  // 讓第 2 張照片讀取失敗
  await page.evaluate(() => {
    const original = window.fetch;
    let count = 0;
    window.fetch = (...args) =>
      String(args[0]).startsWith("data:") && ++count === 2 ? Promise.reject(new Error("測試")) : original(...args);
  });
  const download = page.waitForEvent("download");
  await section.getByRole("button", { name: "下載 ZIP" }).click();
  await expect(section.getByText("已下載 2 位學員、23 張照片。1 張照片失敗，請看 ZIP 裡的「失敗清單.csv」。")).toBeVisible();
  const files = unzipSync(await read(await download));
  const photos = Object.keys(files).filter((name) => name.endsWith(".jpg"));
  expect(photos).toHaveLength(23);
  for (const name of photos) {
    expect(name).toMatch(/^學員 291\/評估表照片\/\d{4}-\d\d-\d\d_第\d+次_\d+\.jpg$/);
    expect([...files[name]!.slice(0, 2)]).toEqual([0xff, 0xd8]);
  }
  expect(Object.keys(files)).toContain("學員 1000/訓練紀錄.xlsx");
  expect(strFromU8(files["失敗清單.csv"]!)).toContain("照片無法讀取");
});

test("打包：可以取消；超過 50 位時提示分批", async ({ page }) => {
  await open(page, "學員資料打包");
  const section = pack(page);
  await addTrainees(section, "291");
  await expect(section.getByText("24 張照片")).toBeVisible();
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (...args) => {
      if (String(args[0]).startsWith("data:")) await new Promise((resolve) => setTimeout(resolve, 200));
      return original(...args);
    };
  });
  let downloads = 0;
  page.on("download", () => downloads++);
  await section.getByRole("button", { name: "下載 ZIP" }).click();
  await expect(section.getByText(/照片 \d+ \/ 24/)).toBeVisible();
  await expectUsable(page);
  await section.getByRole("button", { name: "取消" }).click();
  await expect(section.getByText("已取消，沒有下載檔案。")).toBeVisible();

  const nos = Array.from({ length: 51 }, (_, index) => index + 1);
  await addTrainees(section, nos.join(","));
  await expect(section.getByText("已選 52 位，一次最多 50 位，請分批下載。")).toBeVisible();
  await expect(section.getByRole("button", { name: "下載 ZIP" })).toBeDisabled();
  await expectUsable(page);
  for (const no of [1, 2]) await section.getByRole("button", { name: `移除學員 ${no}`, exact: true }).click();
  await expect(section.getByRole("button", { name: "下載 ZIP" })).toBeEnabled();
  expect(downloads).toBe(0);
});

test("權限：唯讀不能進入，打包中切換身分會取消", async ({ page }) => {
  await open(page);
  await page.getByLabel("切換身分").selectOption({ label: "唯讀" });
  await expect(page.getByText("此身分無法使用")).toBeVisible();
  await expect(page.getByRole("link", { name: "匯出" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "下載 Excel" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("此身分無法使用")).toBeVisible();

  await page.getByLabel("切換身分").selectOption({ label: "管理者" });
  await page.getByRole("button", { name: "學員資料打包" }).click();
  await addTrainees(pack(page), "291");
  let downloads = 0;
  page.on("download", () => downloads++);
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (...args) => {
      if (String(args[0]).startsWith("data:")) await new Promise((resolve) => setTimeout(resolve, 50));
      return original(...args);
    };
  });
  await pack(page).getByRole("button", { name: "下載 ZIP" }).click();
  await expect(pack(page).getByText(/照片 \d+ \/ 24/)).toBeVisible();
  await page.getByLabel("切換身分").selectOption({ label: "唯讀" });
  await expect(page.getByText("此身分無法使用")).toBeVisible();
  await page.waitForTimeout(2000);
  expect(downloads).toBe(0);
});
