import { expect, test, type Locator, type Page } from "@playwright/test";

const newForm = (page: Page) => page.getByRole("form", { name: "本次上課" });
const records = (page: Page) => page.getByRole("list", { name: "訓練紀錄" }).locator(":scope > li");
const saveButton = (page: Page) => page.getByRole("button", { name: "儲存本次上課" });

async function open(page: Page, no = 291) {
  await page.clock.setFixedTime(new Date("2026-12-22T18:20:00+08:00"));
  await page.goto(`trainee/?no=${no}`);
  await expect(newForm(page)).toBeVisible();
}

async function pick(page: Page, no: number, name: string) {
  await newForm(page).getByRole("button", { name: new RegExp(`^(選擇)?動作 ${no}(：.*)?$`) }).click();
  const dialog = page.getByRole("dialog", { name: `選擇動作 ${no}` });
  await dialog.getByLabel("搜尋動作").fill(name);
  await dialog.getByRole("button", { name: new RegExp(`^${name}(\\s*上次|$)`) }).click();
  await expect(dialog).toBeHidden();
}

async function fillSet(form: Locator, label: string, intensity: string, reps: string, sets: string) {
  await form.getByLabel(`${label} 強度`, { exact: true }).fill(intensity);
  await form.getByLabel(`${label} 次數`).fill(reps);
  await form.getByLabel(`${label} 組數`).fill(sets);
}

async function switchTo(page: Page, no: number) {
  await page.getByRole("button", { name: "切換", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "切換學員" });
  await dialog.getByLabel("學員編號").fill(String(no));
  await dialog.getByRole("link", { name: /完全相符/ }).click();
  await expect(page.getByRole("heading", { name: `學員 ${no}`, exact: true })).toBeVisible();
  await expect(newForm(page)).toBeVisible();
}

test("主要流程：填 3 個動作和備註，切換學員再回來內容還在，儲存後在過往課表最上方", async ({ page }) => {
  await open(page);
  const form = newForm(page);
  await expect(form.getByLabel("日期")).toHaveValue("2026-12-22");
  await expect(form.getByLabel("第幾次")).toHaveValue("37");
  await expect(form.getByText("教練 03", { exact: true })).toBeVisible();
  await expect(form.getByRole("button", { name: /^選擇動作/ })).toHaveCount(6);

  await pick(page, 1, "槓鈴深蹲");
  await fillSet(form, "動作 1", "62.5", "10", "3");
  await pick(page, 2, "伏地挺身");
  await form.getByLabel("動作 2 強度單位").selectOption("徒手");
  await form.getByLabel("動作 2 次數").fill("12");
  await form.getByLabel("動作 2 組數").fill("3");
  await pick(page, 3, "側向走");
  await form.getByLabel("動作 3 強度單位").selectOption("其他");
  await fillSet(form, "動作 3", "紅色彈力帶", "15", "2");
  await form.getByLabel("備註").fill("第一行\n第二行");
  await expect(form.getByText("草稿已保存 18:20")).toBeVisible();

  await switchTo(page, 7);
  await expect(form.getByRole("button", { name: /^選擇動作/ })).toHaveCount(6);
  await expect(form.getByLabel("備註")).toHaveValue("");
  await form.getByLabel("備註").fill("學員 7 的備註");

  await switchTo(page, 291);
  await expect(form.getByText("已還原上次還沒儲存的內容")).toBeVisible();
  await expect(form.getByRole("button", { name: "動作 1：槓鈴深蹲" })).toBeVisible();
  await expect(form.getByLabel("動作 1 強度", { exact: true })).toHaveValue("62.5");
  await expect(form.getByLabel("動作 3 強度", { exact: true })).toHaveValue("紅色彈力帶");
  await expect(form.getByLabel("備註")).toHaveValue("第一行\n第二行");

  await saveButton(page).click();
  await expect(page.getByText("已儲存 12/22 第 37 次上課")).toBeVisible();
  const first = records(page).first();
  await expect(first).toContainText("12/22第 37 次上課教練 03");
  await expect(first).toContainText("槓鈴深蹲62.5kg × 10 × 3");
  await expect(first).toContainText("伏地挺身徒手 × 12 × 3");
  await expect(first).toContainText("側向走紅色彈力帶 × 15 × 2");
  await expect(first).toContainText("第二行");
  await expect(page.getByText("共 37 次")).toBeVisible();

  // 填寫區清空，次數接著往上加；學員 7 的草稿不受影響
  await expect(form.getByRole("button", { name: /^選擇動作/ })).toHaveCount(6);
  await expect(form.getByLabel("備註")).toHaveValue("");
  await expect(form.getByLabel("第幾次")).toHaveValue("38");
  await page.reload();
  await expect(form.getByLabel("備註")).toHaveValue("");
  await switchTo(page, 7);
  await expect(form.getByLabel("備註")).toHaveValue("學員 7 的備註");
});

test("上次的內容：點一下帶入；加第二筆、RPE、調整順序與移除", async ({ page }) => {
  await open(page);
  const form = newForm(page);
  await pick(page, 1, "腿推");
  const last = form.getByRole("button", { name: "帶入上次的腿推" });
  await expect(last).toContainText("上次 12/21115kg × 12 × 2120kg × 10 × 1");
  await last.click();
  await expect(form.getByLabel("動作 1 第 1 筆 強度", { exact: true })).toHaveValue("115");
  await expect(form.getByLabel("動作 1 第 2 筆 次數")).toHaveValue("10");
  await expect(last).toContainText("已帶入");

  await form.getByRole("button", { name: "動作 1 加一筆重量" }).click();
  await fillSet(form, "動作 1 第 3 筆", "125", "6", "1");
  await last.click();
  await page.getByRole("dialog", { name: "帶入上次的內容？" }).getByRole("button", { name: "取消" }).click();
  await expect(form.getByLabel("動作 1 第 3 筆 強度", { exact: true })).toHaveValue("125");

  await expect(form.getByRole("textbox", { name: /RPE$/ })).toHaveCount(0);
  await form.getByRole("button", { name: "動作 1 加 RPE" }).click();
  await form.getByLabel("動作 1 第 3 筆 RPE").fill("8.5");

  await pick(page, 2, "伏地挺身");
  await form.getByRole("button", { name: "帶入上次的伏地挺身" }).click();
  await form.getByRole("button", { name: "動作 1 的順序與移除" }).click();
  await page.getByRole("button", { name: "下移" }).click();
  await expect(page.getByRole("dialog", { name: "動作 2：腿推" })).toBeVisible();
  await page.getByRole("button", { name: "完成" }).click();
  await expect(form.getByRole("button", { name: "動作 1：伏地挺身" })).toBeVisible();

  await pick(page, 3, "臀推");
  await form.getByRole("button", { name: "動作 3 的順序與移除" }).click();
  await page.getByRole("button", { name: "移除這一列" }).click();
  await page.getByRole("dialog", { name: "移除臀推？" }).getByRole("button", { name: "移除" }).click();
  await expect(form.getByRole("button", { name: /臀推/ })).toHaveCount(0);
  await form.getByRole("button", { name: "增加動作" }).click();
  await expect(form.getByRole("button", { name: /^選擇動作/ })).toHaveCount(4);

  await saveButton(page).click();
  await expect(records(page).first()).toContainText(/伏地挺身徒手 × 8 × 4腿推.*125kg × 6 × 1 · RPE 8\.5/);
});

test("複製上次課表：不帶備註，蓋掉已填內容前先確認", async ({ page }) => {
  await open(page);
  const form = newForm(page);
  await page.getByRole("button", { name: "複製上次課表" }).click();
  await expect(form.getByText("已複製 12/21 的課表")).toBeVisible();
  await expect(form.getByRole("button", { name: "動作 5：伏地挺身" })).toBeVisible();
  await expect(form.getByRole("button", { name: /^選擇動作/ })).toHaveCount(1);
  await expect(form.getByLabel("備註")).toHaveValue("");
  await expect(form.getByRole("textbox", { name: /RPE$/ })).toHaveCount(0);

  await form.getByLabel("動作 2 強度", { exact: true }).fill("45");
  await page.getByRole("button", { name: "複製上次課表" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "取消" }).click();
  await expect(form.getByLabel("動作 2 強度", { exact: true })).toHaveValue("45");
  await saveButton(page).click();
  await expect(records(page).first()).toContainText("坐姿划船45kg × 15 × 4");
});

test("漏填時在欄位旁說明，補上就消失；整張空白不能儲存", async ({ page }) => {
  await open(page);
  const form = newForm(page);
  await saveButton(page).click();
  await expect(form.getByText("還沒有填寫內容")).toBeVisible();

  await pick(page, 1, "硬舉");
  await form.getByLabel("動作 1 強度", { exact: true }).fill("70");
  await saveButton(page).click();
  await expect(form.getByText("請填寫次數")).toBeVisible();
  await expect(form.getByText("請填寫組數")).toBeVisible();
  await expect(form.getByText("還有 2 個地方要補")).toBeVisible();
  await expect(form.getByLabel("動作 1 次數")).toBeFocused();
  await form.getByLabel("動作 1 次數").fill("6");
  await expect(form.getByText("請填寫次數")).toHaveCount(0);

  // Enter 移到下一欄，不會送出
  await form.getByLabel("動作 1 次數").press("Enter");
  await expect(form.getByLabel("動作 1 組數")).toBeFocused();
  await form.getByLabel("動作 1 組數").fill("4");
  await form.getByLabel("日期").fill("2026-12-23");
  await saveButton(page).click();
  await expect(form.getByText("日期不能晚於今天")).toBeVisible();

  // 改成過去的日期：排在正確的位置
  await form.getByLabel("日期").fill("2026-12-17");
  await saveButton(page).click();
  await expect(page.getByText("已儲存 12/17 第 37 次上課")).toBeVisible();
  await expect(records(page).nth(0)).toContainText("12/21");
  await expect(records(page).nth(1)).toContainText("12/17第 37 次上課");
  await expect(records(page).nth(2)).toContainText("12/16");
});

test("連點儲存只會有一筆", async ({ page }) => {
  await open(page);
  await newForm(page).getByLabel("備註").fill("連點測試");
  await saveButton(page).evaluate((button: HTMLButtonElement) => {
    for (let i = 0; i < 5; i++) button.click();
  });
  await expect(page.getByText("共 37 次")).toBeVisible();
  await expect(records(page).filter({ hasText: "連點測試" })).toHaveCount(1);
});

test("兩個分頁儲存同一份草稿，後儲存的要選擇，不會多一筆", async ({ page, context }) => {
  await open(page);
  await newForm(page).getByLabel("備註").fill("同一份");
  const other = await context.newPage();
  await open(other);
  await expect(newForm(other).getByLabel("備註")).toHaveValue("同一份");
  await saveButton(page).click();
  await expect(page.getByText("共 37 次")).toBeVisible();

  await newForm(other).getByLabel("備註").fill("後儲存");
  await saveButton(other).click();
  const dialog = other.getByRole("dialog", { name: "這筆紀錄剛被更新過" });
  await dialog.getByRole("button", { name: "用我的內容覆蓋" }).click();
  await expect(other.getByText("共 37 次")).toBeVisible();
  await expect(records(other).first()).toContainText("後儲存");
});

test("動作清單：常做的在前面，沒有的可以新增", async ({ page }) => {
  await open(page);
  const form = newForm(page);
  await form.getByRole("button", { name: "選擇動作 1" }).click();
  const dialog = page.getByRole("dialog", { name: "選擇動作 1" });
  await expect(dialog.getByRole("region", { name: "這位學員常做" }).getByRole("button").first()).toContainText("上次");
  await dialog.getByLabel("搜尋動作").fill("藥球砸地");
  await dialog.getByRole("button", { name: "新增動作「藥球砸地」" }).click();
  await expect(form.getByRole("button", { name: "動作 1：藥球砸地" })).toBeVisible();
  await expect(form.getByText("這位學員之前沒做過這個動作")).toBeVisible();
  await fillSet(form, "動作 1", "6", "10", "3");
  await saveButton(page).click();
  await expect(records(page).first()).toContainText("藥球砸地6kg × 10 × 3");
});

test("很長的新動作名稱會換行，「清空」至少 44px", async ({ page }) => {
  await open(page);
  const name = "單腳站姿彈力帶抗旋轉推舉加上藥球過頭砸地";
  await newForm(page).getByRole("button", { name: "選擇動作 1" }).click();
  await page.getByLabel("搜尋動作").fill(name);
  const add = page.getByRole("button", { name: `新增動作「${name}」` });
  await expect(add).toBeVisible();
  expect(await add.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  await add.click();
  const box = (await newForm(page).getByRole("button", { name: "清空" }).boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
});

test("編輯舊紀錄時保留還沒儲存的本次上課，完成後回到原位", async ({ page }) => {
  await open(page);
  await newForm(page).getByLabel("備註").fill("今天寫到一半");
  const old = records(page).filter({ hasText: "第 32 次上課" });
  await old.getByRole("button", { name: "編輯" }).click();
  const edit = page.getByRole("form", { name: "正在編輯 12/7 教練 01 的紀錄" });
  await expect(edit.getByRole("heading")).toBeInViewport();
  await expect(newForm(page)).toHaveCount(0);
  await expect(old).toContainText("正在上方編輯");
  await edit.getByText("評估表", { exact: false }).first().click();
  await edit.getByLabel("評估表文字").fill("補上評估");
  await edit.getByRole("button", { name: "儲存修改" }).click();
  await expect(old).toBeInViewport();
  await expect(old).toContainText("評估表：補上評估");
  await expect(old).toContainText("教練 01");
  await expect(old).toContainText("最後修改：教練 03");
  await expect(newForm(page).getByLabel("備註")).toHaveValue("今天寫到一半");
});

test("隔天還原草稿時提醒日期；別人先存了一筆時次數重新計算", async ({ page }) => {
  await open(page);
  await newForm(page).getByLabel("備註").fill("昨天的");
  await page.clock.setFixedTime(new Date("2026-12-23T09:00:00+08:00"));
  await page.reload();
  await expect(page.getByText("這是 12/22 的草稿，日期不是今天")).toBeVisible();
  await expect(newForm(page).getByLabel("日期")).toHaveValue("2026-12-22");
  await page.getByRole("button", { name: "改成今天" }).click();
  await expect(newForm(page).getByLabel("日期")).toHaveValue("2026-12-23");

  // 管理者先存了第 37 次
  await page.getByLabel("切換身分").selectOption("admin");
  await expect(newForm(page).getByLabel("備註")).toHaveValue("");
  await newForm(page).getByLabel("教練", { exact: true }).selectOption({ label: "教練 09" });
  await newForm(page).getByLabel("備註").fill("管理者代填");
  await saveButton(page).click();
  await expect(records(page).first()).toContainText("第 37 次上課教練 09");

  await page.getByLabel("切換身分").selectOption("coach");
  await expect(newForm(page).getByLabel("備註")).toHaveValue("昨天的");
  await expect(newForm(page).getByLabel("第幾次")).toHaveValue("38");
  await page.getByRole("button", { name: "清空" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "清空" }).click();
  await expect(newForm(page).getByLabel("備註")).toHaveValue("");
});

test("儲存按鈕固定在畫面下方，鍵盤打開時移到鍵盤上方；沒有橫向捲動", async ({ page }, testInfo) => {
  await open(page);
  const form = newForm(page);
  await page.getByRole("button", { name: "複製上次課表" }).click();
  await form.getByRole("button", { name: "動作 3 加 RPE" }).click();
  await form.getByLabel("動作 5 強度單位").selectOption("其他");
  await form.getByLabel("動作 5 強度", { exact: true }).fill("紅色彈力帶加長版本");
  const { width, height } = page.viewportSize()!;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const small = await form.locator("button:visible, select:visible, input:visible, textarea:visible, summary:visible").evaluateAll(
    (items) =>
      items
        .filter((item) => (item as HTMLElement).offsetHeight < 44 || (item.matches("input, select, textarea") && parseFloat(getComputedStyle(item).fontSize) < 16))
        .map((item) => item.outerHTML.slice(0, 100)),
  );
  expect(small).toEqual([]);

  const bottom = async () => {
    const box = (await saveButton(page).boundingBox())!;
    return box.y + box.height;
  };
  await expect(saveButton(page)).toBeInViewport({ ratio: 1 });
  if (testInfo.project.name !== "手機") return;
  const nav = (await page.getByRole("navigation", { name: "主要導覽" }).boundingBox())!;
  expect(await bottom()).toBeLessThanOrEqual(nav.y);

  // 模擬 320px 高的手機鍵盤
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", { value: window.innerHeight - 320, configurable: true });
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect.poll(bottom).toBeLessThanOrEqual(height - 320);
  expect(await bottom()).toBeGreaterThan(height - 320 - 60);
});
