import { expect, test, type Page } from "@playwright/test";

const newForm = (page: Page) => page.getByRole("form", { name: "本次上課" });
const records = (page: Page) => page.getByRole("list", { name: "訓練紀錄" }).locator(":scope > li");
const saveButton = (page: Page) => page.getByRole("button", { name: "儲存本次上課" });
const thumbs = (page: Page) =>
  page.getByRole("list", { name: "本次評估表照片" }).getByRole("button", { name: /^放大照片/ });
const text = (page: Page) => page.getByRole("textbox", { name: "評估表文字" });

async function open(page: Page, no = 291) {
  await page.clock.setFixedTime(new Date("2026-12-22T18:20:00+08:00"));
  await page.goto(`trainee/?no=${no}`);
  await expect(newForm(page)).toBeVisible();
}

const expand = (page: Page, form = newForm(page)) => form.locator("summary").click();

async function switchTo(page: Page, no: number) {
  await page.getByRole("button", { name: "切換", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "切換學員" });
  await dialog.getByLabel("學員編號").fill(String(no));
  await dialog.getByRole("link", { name: /完全相符/ }).click();
  await expect(page.getByRole("heading", { name: `學員 ${no}`, exact: true })).toBeVisible();
  await expect(newForm(page)).toBeVisible();
}

const SECRET = "SECRET-LOCATION";

/** 模擬手機拍的照片：橫的像素、方向標記為直的，EXIF 裡有可辨識的文字 */
async function photo(page: Page, name = "photo.jpg", width = 3000, height = 2250) {
  const base64 = await page.evaluate(
    ([w, h, label]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#f4f2ec";
      context.fillRect(0, 0, w, h);
      context.fillStyle = "#223";
      context.font = `${h / 10}px sans-serif`;
      context.fillText(label, w / 10, h / 2);
      return canvas.toDataURL("image/jpeg", 0.9).split(",")[1]!;
    },
    [width, height, name] as const,
  );
  const jpeg = Buffer.from(base64, "base64");

  const make = Buffer.from(`${SECRET}\0`);
  const tiff = Buffer.alloc(38 + make.length);
  tiff.write("II*\0", 0, "latin1");
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(2, 8);
  tiff.set([0x0f, 0x01, 2, 0], 10); // Make
  tiff.writeUInt32LE(make.length, 14);
  tiff.writeUInt32LE(38, 18);
  tiff.set([0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0], 22); // Orientation = 6
  make.copy(tiff, 38);
  const exif = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(exif.length + 2, 2);
  const buffer = Buffer.concat([jpeg.subarray(0, 2), header, exif, jpeg.subarray(2)]);
  expect(buffer.includes(SECRET)).toBe(true);
  return { name, mimeType: "image/jpeg", buffer };
}

const choose = (page: Page, files: Parameters<ReturnType<Page["getByLabel"]>["setInputFiles"]>[0]) =>
  page.getByLabel("選擇評估表照片").setInputFiles(files);

/** IndexedDB 裡存的照片 */
const storedPhotos = (page: Page) =>
  page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("fitness-coach-demo:photos");
      request.onsuccess = () => resolve(request.result);
    });
    const rows = await new Promise<{ type: string; bytes: ArrayBuffer }[]>((resolve) => {
      const request = database.transaction("photos").objectStore("photos").getAll();
      request.onsuccess = () => resolve(request.result);
    });
    database.close();
    return Promise.all(
      rows.map(async ({ type, bytes }) => {
        const { width, height } = await createImageBitmap(new Blob([bytes], { type }));
        return { type, width, height, raw: new TextDecoder("latin1").decode(bytes) };
      }),
    );
  });

test("主要流程：加照片和文字，切換學員和重新整理後還在，儲存後在過往課表看得到", async ({ page }) => {
  await open(page);
  await expect(text(page)).toHaveCount(0); // 預設收合
  await expand(page);
  await text(page).fill("第一行\n第二行");
  await choose(page, [await photo(page, "a.jpg"), await photo(page, "b.jpg", 1200, 900)]);
  await expect(thumbs(page)).toHaveCount(2);
  await expect(thumbs(page).first().getByRole("img")).toBeVisible();

  // 長邊 2000px、已轉正、沒有 EXIF
  const stored = await storedPhotos(page);
  expect(stored.map(({ type, width, height }) => [type, width, height]).sort()).toEqual([
    ["image/jpeg", 1500, 2000],
    ["image/jpeg", 900, 1200],
  ]);
  expect(stored.some(({ raw }) => raw.includes(SECRET) || raw.includes("Exif"))).toBe(false);

  await switchTo(page, 7);
  await expand(page);
  await expect(thumbs(page)).toHaveCount(0);
  await expect(text(page)).toHaveValue("");
  await switchTo(page, 291);
  await expect(newForm(page).getByText("評估表：2 張照片・第一行")).toBeVisible();
  await page.reload();
  await expand(page);
  await expect(text(page)).toHaveValue("第一行\n第二行");
  await expect(thumbs(page).getByRole("img")).toHaveCount(2);

  await saveButton(page).click();
  const first = records(page).first();
  await first.getByText("評估表：2 張照片・第一行").click();
  await expect(first.getByText("第一行\n第二行")).toHaveCSS("white-space", "pre-wrap");
  await expect(first.getByRole("img")).toHaveCount(2);
  // 填寫區已清空
  await expect(newForm(page).locator("summary")).toHaveText(/評估表$/);
});

test("放大照片：左右切換、放大、確認後刪除", async ({ page }, testInfo) => {
  await open(page);
  await expand(page);
  await choose(page, [await photo(page, "1.jpg"), await photo(page, "2.jpg"), await photo(page, "3.jpg")]);
  await expect(thumbs(page)).toHaveCount(3);
  await thumbs(page).nth(1).click();
  await expect(page.getByRole("dialog", { name: "照片 2／3" })).toBeVisible();
  const image = (no: number) => page.getByRole("dialog").getByRole("img", { name: `評估表照片 ${no}` });
  await expect(image(2)).toBeInViewport({ ratio: 0.9 });
  await page.screenshot({ path: testInfo.outputPath("viewer.png") });
  await page.getByRole("button", { name: "下一張" }).click();
  await expect(page.getByRole("dialog", { name: "照片 3／3" })).toBeVisible();
  await expect(image(3)).toBeInViewport({ ratio: 0.9 });
  await expect(page.getByRole("button", { name: "下一張" })).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await expect(image(2)).toBeInViewport({ ratio: 0.9 });

  await image(2).dblclick();
  await expect(page.getByRole("button", { name: "縮小" })).toBeVisible();
  // 放大後至少是壓縮後的原始大小
  expect((await image(2).boundingBox())!.width).toBeGreaterThanOrEqual(1500);
  await page.screenshot({ path: testInfo.outputPath("zoomed.png") });
  await page.getByRole("button", { name: "縮小" }).click();

  await page.getByRole("button", { name: "刪除這張" }).click();
  const confirm = page.getByRole("dialog", { name: "刪除這張照片？" });
  await confirm.getByRole("button", { name: "取消" }).click();
  await expect(page.getByRole("dialog", { name: "照片 2／3" })).toBeVisible();
  await page.getByRole("button", { name: "刪除這張" }).click();
  await confirm.getByRole("button", { name: "刪除" }).click();
  await expect(page.getByRole("dialog", { name: "照片 2／2" })).toBeVisible();
  await page.getByRole("button", { name: "關閉" }).click();
  await expect(thumbs(page)).toHaveCount(2);
  await expect.poll(async () => (await storedPhotos(page)).length).toBe(2);
});

test("手機上滑動可以切換照片", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "手機", "電腦用按鈕和方向鍵");
  await open(page);
  await expand(page);
  await expect(page.getByRole("button", { name: "拍照" })).toBeVisible();
  await choose(page, [await photo(page, "1.jpg"), await photo(page, "2.jpg")]);
  await expect(thumbs(page)).toHaveCount(2);
  await thumbs(page).first().click();
  await expect(page.getByRole("dialog", { name: "照片 1／2" })).toBeVisible();
  const client = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
    client.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: 400 }] });
  await touch("touchStart", 300);
  for (let x = 280; x > 40; x -= 20) await touch("touchMove", x);
  await touch("touchEnd");
  await expect(page.getByRole("dialog", { name: "照片 2／2" })).toBeVisible();
});

test("最多 10 張：多選的不加入並說明，刪除後才能再加", async ({ page }) => {
  await open(page);
  await expand(page);
  const small = await photo(page, "s.jpg", 400, 300);
  await choose(page, Array.from({ length: 12 }, () => small));
  await expect(page.getByText("每次上課最多 10 張，有 2 張沒有加入")).toBeVisible();
  await expect(thumbs(page)).toHaveCount(10);
  await expect(page.getByText("照片 10／10")).toBeVisible();
  const add = page.getByRole("button", { name: /^(選擇照片|從相簿選擇)$/ });
  await expect(add).toBeDisabled();
  await thumbs(page).first().click();
  await page.getByRole("button", { name: "刪除這張" }).click();
  await page.getByRole("dialog", { name: "刪除這張照片？" }).getByRole("button", { name: "刪除" }).click();
  await page.getByRole("button", { name: "關閉" }).click();
  await expect(add).toBeEnabled();
});

test("單張失敗可以重試，不影響文字和其他照片；儲存前要先決定怎麼處理", async ({ page }, testInfo) => {
  await open(page);
  await expand(page);
  await text(page).fill("文字還在");
  // 存第一張時模擬空間不足
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    let failures = 1;
    IDBObjectStore.prototype.put = function (...args) {
      if (failures-- > 0) throw new DOMException("full", "QuotaExceededError");
      return original.apply(this, args);
    };
  });
  const broken = { name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") };
  await choose(page, [await photo(page, "a.jpg"), await photo(page, "b.jpg"), broken]);
  await expect(page.getByText("照片處理完成 1／3，2 張失敗")).toBeVisible();
  await expect(page.getByText(/儲存空間已滿/)).toBeVisible();
  await expect(page.getByText(/這張照片無法讀取/)).toBeVisible();
  await page.getByText("照片處理完成").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("failed.png") });
  await page.getByRole("button", { name: "重試照片 1" }).click();
  await expect(thumbs(page)).toHaveCount(2);
  await expect(text(page)).toHaveValue("文字還在");

  await saveButton(page).click();
  const dialog = page.getByRole("dialog", { name: "有照片沒有處理成功" });
  await expect(dialog).toContainText("有 1 張照片");
  await dialog.getByRole("button", { name: "重試後儲存" }).click();
  await expect(dialog).toBeVisible(); // 檔案真的壞掉，重試後仍然失敗
  await dialog.getByRole("button", { name: "不含這些照片，直接儲存" }).click();
  await expect(records(page).first()).toContainText("評估表：2 張照片・文字還在");
});

test("處理中就按儲存，處理完自動存入；切換學員時繼續處理", async ({ page }) => {
  await open(page);
  await expand(page);
  // 讓每張照片多花一點時間
  await page.evaluate(() => {
    const original = window.createImageBitmap;
    window.createImageBitmap = (async (source: Blob) => {
      await new Promise((resolve) => setTimeout(resolve, 700));
      return original(source);
    }) as typeof window.createImageBitmap;
  });
  await choose(page, [await photo(page, "a.jpg"), await photo(page, "b.jpg")]);
  await saveButton(page).click();
  await expect(page.getByRole("button", { name: "照片處理中…" })).toBeDisabled();
  await expect(records(page).first()).toContainText("評估表：2 張照片");

  await expand(page);
  await choose(page, [await photo(page, "c.jpg")]);
  await expect(page.getByText("處理中…", { exact: true })).toBeVisible();
  await switchTo(page, 7);
  await switchTo(page, 291);
  await expand(page);
  await expect(thumbs(page)).toHaveCount(1);
});

test("還沒處理完就重新整理時，說明要重新選擇", async ({ page }) => {
  await open(page);
  await expand(page);
  await text(page).fill("保留的文字");
  await page.evaluate(() => {
    window.createImageBitmap = () => new Promise(() => undefined);
  });
  await choose(page, [await photo(page)]);
  await expect(page.getByText("處理中…", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("上次有 1 張照片沒有處理完，請重新選擇")).toBeVisible();
  await expand(page);
  await expect(text(page)).toHaveValue("保留的文字");
  await expect(page.getByText("照片 0／10")).toBeVisible();
});

test("編輯別人的紀錄：可以加照片，不能刪別人的照片；取消後不變", async ({ page }) => {
  await open(page);
  const old = records(page).filter({ hasText: "評估表：1 張照片・踝關節活動度" });
  await old.getByRole("button", { name: "編輯" }).click();
  const edit = page.getByRole("form", { name: /^正在編輯/ });
  await expand(page, edit);
  await thumbs(page).first().click();
  const viewer = page.getByRole("dialog", { name: "照片 1／1" });
  await expect(viewer).toContainText("上傳");
  await expect(viewer.getByRole("button", { name: "刪除這張" })).toHaveCount(0);
  await viewer.getByRole("button", { name: "關閉" }).click();
  await choose(page, [await photo(page)]);
  await expect(thumbs(page)).toHaveCount(2);
  await edit.getByRole("button", { name: "取消" }).click();
  await page.getByRole("button", { name: "放棄修改" }).click();
  await expect(old).toBeVisible();
  await expect.poll(async () => (await storedPhotos(page)).length).toBe(0);

  // 管理者可以刪除，按儲存才生效
  await page.getByLabel("切換身分").selectOption("admin");
  await old.getByRole("button", { name: "編輯" }).click();
  await expand(page, edit);
  await thumbs(page).first().click();
  await page.getByRole("button", { name: "刪除這張" }).click();
  const confirm = page.getByRole("dialog", { name: "刪除這張照片？" });
  await expect(confirm).toContainText("按「儲存修改」後才會真的刪除");
  await confirm.getByRole("button", { name: "刪除" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(old).toBeVisible();
  await edit.getByRole("button", { name: "儲存修改" }).click();
  await expect(old).toHaveCount(0);
  await expect(records(page).filter({ hasText: "評估表：踝關節活動度" })).toHaveCount(1);
});

test("兩個分頁同時編輯：覆蓋時兩邊的照片都保留；改用最新內容時自己的照片留在填寫區", async ({ page, context }) => {
  await open(page);
  const other = await context.newPage();
  await open(other);
  const target = (which: Page) => records(which).filter({ hasText: "第 32 次上課" });
  const form = (which: Page) => which.getByRole("form", { name: /^正在編輯/ });
  for (const which of [page, other]) {
    await target(which).getByRole("button", { name: "編輯" }).click();
    await expand(which, form(which));
  }
  // 同一個帳號共用草稿，所以各自加照片後各自儲存
  await choose(page, [await photo(page, "a.jpg")]);
  await expect(thumbs(page)).toHaveCount(1);
  await form(page).getByRole("button", { name: "儲存修改" }).click();
  await expect(target(page)).toContainText("評估表：1 張照片");

  await choose(other, [await photo(other, "b.jpg")]);
  await expect(thumbs(other)).toHaveCount(1);
  await form(other).getByRole("button", { name: "儲存修改" }).click();
  const dialog = other.getByRole("dialog", { name: "這筆紀錄剛被更新過" });
  await expect(dialog).toContainText("你新加的 1 張照片不會遺失");
  await dialog.getByRole("button", { name: "改用最新內容" }).click();
  await expand(other, form(other));
  await expect(thumbs(other)).toHaveCount(2);

  // 另一個分頁又先更新一次，這次選擇覆蓋
  await target(page).getByRole("button", { name: "編輯" }).click();
  await form(page).getByLabel("備註").fill("先更新");
  await form(page).getByRole("button", { name: "儲存修改" }).click();
  await expect(target(page)).toContainText("先更新");
  await text(other).fill("後儲存");
  await form(other).getByRole("button", { name: "儲存修改" }).click();
  await dialog.getByRole("button", { name: "用我的內容覆蓋" }).click();
  await expect(target(other)).toContainText("評估表：2 張照片・後儲存");
});

test("對照上次評估表不會自動帶入；複製上次課表也不動評估表", async ({ page }, testInfo) => {
  await open(page);
  await expand(page);
  await text(page).fill("今天的評估");
  await choose(page, [await photo(page)]);
  await page.getByRole("button", { name: /^看上次評估表（/ }).click();
  const previous = page.getByRole("region", { name: "上次評估表" });
  await expect(previous.getByRole("img").first()).toBeVisible();
  await expect(previous).toContainText("只供對照");
  await page.getByRole("button", { name: "複製上次課表" }).click();
  await expect(page.getByText(/^已複製/)).toBeVisible();
  await expect(text(page)).toHaveValue("今天的評估");
  await expect(thumbs(page)).toHaveCount(1);

  // 版面：手機上下、電腦左右，沒有橫向捲動，可點擊區域夠大
  const { width } = page.viewportSize()!;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const list = (await page.getByRole("list", { name: "本次評估表照片" }).boundingBox())!;
  const area = (await text(page).boundingBox())!;
  if (testInfo.project.name === "手機") {
    expect(area.y).toBeGreaterThan(list.y + list.height);
  } else {
    expect(area.x).toBeGreaterThan(list.x + list.width);
    await expect(page.getByRole("button", { name: "拍照" })).toBeHidden();
  }
  const small = await newForm(page)
    .locator("button:visible, textarea:visible, summary:visible")
    .evaluateAll((items) => items.filter((item) => (item as HTMLElement).offsetHeight < 44).map((item) => item.outerHTML));
  expect(small).toEqual([]);
  await text(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("form.png") });
});

test("唯讀只能看；重設展示資料會清掉照片", async ({ page }) => {
  await open(page);
  await expand(page);
  await choose(page, [await photo(page)]);
  await expect(thumbs(page)).toHaveCount(1);
  await saveButton(page).click();
  const first = records(page).first();
  await expect(first).toContainText("評估表：1 張照片");

  await page.getByLabel("切換身分").selectOption("viewer");
  await first.locator("summary").click();
  await first.getByRole("button", { name: "放大照片 1" }).click();
  await expect(page.getByRole("dialog", { name: "照片 1／1" })).toContainText("教練 03 上傳");
  await expect(page.getByRole("button", { name: "刪除這張" })).toHaveCount(0);
  await page.getByRole("button", { name: "關閉" }).click();
  await expect(page.getByLabel("選擇評估表照片")).toHaveCount(0);

  await page.getByRole("button", { name: "重設展示資料" }).click();
  await page.getByRole("button", { name: "確定重設" }).click();
  await expect(page.getByText("共 36 次")).toBeVisible();
  await expect.poll(async () => (await storedPhotos(page)).length).toBe(0);
});
