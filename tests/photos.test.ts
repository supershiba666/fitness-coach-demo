import { describe, expect, it, vi } from "vitest";
import { createDrafts } from "@/lib/data/drafts";
import { InvalidInputError, StorageFullError } from "@/lib/data/errors";
import { memoryStorage } from "@/lib/data/mock/storage";
import { applyPhotoChanges, fitWithin } from "@/lib/domain/photos";
import { blankSessionForm, isSameForm, parseSessionForm } from "@/lib/domain/session-form";
import { createPhotoTasks } from "@/lib/photos/tasks";

const file = (text = "x") => new Blob([text]);
const statuses = (tasks: ReturnType<typeof createPhotoTasks>) =>
  Object.fromEntries([...tasks.snapshot()].map(([id, task]) => [id, task.status]));

/** 可以自己決定每張照片什麼時候處理完 */
function controlled() {
  const pending = new Map<string, { resolve: () => void; reject: (error: Error) => void }>();
  const discard = vi.fn(async () => undefined);
  const process = vi.fn(
    (id: string) => new Promise<void>((resolve, reject) => void pending.set(id, { resolve, reject })),
  );
  return { tasks: createPhotoTasks({ process, discard }), pending, discard, process };
}

describe("照片大小", () => {
  it("長邊縮到 2000px，維持比例；小照片不放大", () => {
    expect(fitWithin(4032, 3024, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(3024, 4032, 2000)).toEqual({ width: 1500, height: 2000 });
    expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(8000, 1, 2000)).toEqual({ width: 2000, height: 1 });
  });
});

describe("套用照片的修改", () => {
  it("只新增自己加的、只刪除自己刪的，重複的 id 不會加兩次", () => {
    const current = [{ id: "a" }, { id: "b" }];
    const result = applyPhotoChanges(current, { addedPhotoIds: ["b", "c", "c"], removedPhotoIds: ["a", "gone"] });
    expect(result).toEqual({ kept: [{ id: "b" }], removed: [{ id: "a" }], addedIds: ["c"] });
  });
});

describe("照片處理的排隊", () => {
  it("一次處理一張，一張失敗不影響其他張，失敗的可以重試", async () => {
    const { tasks, pending, process } = controlled();
    tasks.add([
      { id: "a", file: file() },
      { id: "b", file: file() },
    ]);
    expect(statuses(tasks)).toEqual({ a: "working", b: "waiting" });
    pending.get("a")!.reject(new StorageFullError());
    await vi.waitFor(() => expect(statuses(tasks)).toEqual({ a: "failed", b: "working" }));
    expect(tasks.snapshot().get("a")).toMatchObject({ message: expect.stringContaining("儲存空間已滿") });

    tasks.retry(["a", "b"]);
    expect(statuses(tasks)).toEqual({ a: "waiting", b: "working" });
    pending.get("b")!.resolve();
    await vi.waitFor(() => expect(statuses(tasks)).toEqual({ a: "working", b: "done" }));
    pending.get("a")!.resolve();
    await vi.waitFor(() => expect(statuses(tasks)).toEqual({ a: "done", b: "done" }));
    expect(process).toHaveBeenCalledTimes(3);
  });

  it("處理到一半移除的照片，處理完後會刪掉檔案", async () => {
    const { tasks, pending, discard } = controlled();
    tasks.add([{ id: "a", file: file() }]);
    tasks.remove(["a"]);
    discard.mockClear();
    pending.get("a")!.resolve();
    await vi.waitFor(() => expect(discard).toHaveBeenCalledWith(["a"]));
    expect(statuses(tasks)).toEqual({});
  });

  it("儲存後不再追蹤，但保留檔案", async () => {
    const { tasks, pending, discard } = controlled();
    tasks.add([{ id: "a", file: file() }]);
    pending.get("a")!.resolve();
    await vi.waitFor(() => expect(statuses(tasks)).toEqual({ a: "done" }));
    tasks.forget(["a"]);
    expect(statuses(tasks)).toEqual({});
    expect(discard).not.toHaveBeenCalled();
  });

  it("不明的錯誤不會把英文訊息顯示給使用者", async () => {
    const tasks = createPhotoTasks({
      process: async (id) => {
        throw id === "a" ? new Error("boom") : new InvalidInputError("只能上傳圖片");
      },
      discard: async () => undefined,
    });
    tasks.add([
      { id: "a", file: file() },
      { id: "b", file: file() },
    ]);
    await vi.waitFor(() => expect(statuses(tasks)).toEqual({ a: "failed", b: "failed" }));
    expect(tasks.snapshot().get("a")).toMatchObject({ message: "照片處理失敗，請再試一次。" });
    expect(tasks.snapshot().get("b")).toMatchObject({ message: "只能上傳圖片" });
  });
});

describe("草稿裡的照片", () => {
  const form = { ...blankSessionForm("coach-3", "2026-12-22", 5), addedPhotoIds: ["a"], assessmentText: "第一行\n第二行" };

  it("文字和照片一起還原；依帳號和學員分開", () => {
    const drafts = createDrafts(memoryStorage(), "test:");
    drafts.saveNew("coach-3", { id: "s", traineeId: "t-1", classNoEdited: false, form });
    expect(drafts.getNew("coach-3", "t-1")?.form).toEqual(form);
    expect(drafts.getNew("coach-3", "t-2")).toBeNull();
    expect(drafts.getNew("coach-4", "t-1")).toBeNull();
  });

  it("加入照片功能之前存的草稿仍可還原", () => {
    const storage = memoryStorage();
    const drafts = createDrafts(storage, "test:");
    const { addedPhotoIds: _added, removedPhotoIds: _removed, ...old } = form;
    void [_added, _removed];
    storage.setItem("test:draft:c:new:t", JSON.stringify({ id: "s", traineeId: "t", classNoEdited: false, form: old }));
    expect(drafts.getNew("c", "t")?.form).toEqual({ ...old, addedPhotoIds: [], removedPhotoIds: [] });
  });

  it("只有照片也算有內容，並會送出新增和刪除的照片", () => {
    const blank = blankSessionForm("coach-3", "2026-12-22", 5);
    const options = { today: "2026-12-22", requireContent: true };
    expect(parseSessionForm(blank, options).ok).toBe(false);
    const changed = { ...blank, addedPhotoIds: ["a"], removedPhotoIds: ["b"] };
    expect(isSameForm(blank, changed)).toBe(false);
    expect(parseSessionForm(changed, options)).toMatchObject({
      ok: true,
      input: { added_photo_ids: ["a"], removed_photo_ids: ["b"], exercises: [] },
    });
  });
});
