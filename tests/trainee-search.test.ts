import { describe, expect, it } from "vitest";
import { createMockData } from "@/lib/data/mock";
import { traineeId } from "@/lib/data/mock/seed";
import { memoryPhotoStorage } from "@/lib/data/mock/photo-storage";
import { memoryStorage } from "@/lib/data/mock/storage";
import { addRecentTrainee, normalizeTraineeQuery, searchTrainees } from "@/lib/domain/trainee-search";

const search = (nos: number[], query: string) =>
  searchTrainees(
    nos.map((trainee_no) => ({ trainee_no })),
    query,
  ).map((trainee) => trainee.trainee_no);

describe("搜尋學員", () => {
  it("完全相符的排第一，其餘由小到大", () => {
    expect(search([291, 2900, 290, 29], "29")).toEqual([29, 290, 291, 2900]);
    expect(search([2910, 291], "291")).toEqual([291, 2910]);
  });

  it("只比對編號開頭", () => {
    expect(search([29, 129, 829, 92], "29")).toEqual([29]);
  });

  it("接受全形數字、空白和開頭的 0", () => {
    expect(normalizeTraineeQuery(" ０２９ ")).toBe("29");
    expect(normalizeTraineeQuery("0")).toBe("0");
    expect(search([29, 30], "２９")).toEqual([29]);
  });

  it("沒有結果時是空的", () => {
    expect(search([29, 30], "5000")).toEqual([]);
    expect(search([29, 30], "0")).toEqual([]);
    expect(search([29, 30], "abc")).toEqual([]);
  });

  it("結果很多時分頁，不會一次讀出全部", async () => {
    const { store } = createMockData(memoryStorage(), memoryPhotoStorage());
    const first = await store.listTrainees({ query: "1" });
    expect(first).toMatchObject({ total: 112, hasMore: true });
    expect(first.items).toHaveLength(20);
    expect(first.items[0]?.trainee_no).toBe(1);
  });
});

describe("最近看過", () => {
  it("最新在最前面，不重複，最多 10 位", () => {
    expect(addRecentTrainee(["a", "b", "c"], "c")).toEqual(["c", "a", "b"]);
    const ids = Array.from({ length: 12 }, (_, index) => String(index));
    const recent = ids.reduce<string[]>(addRecentTrainee, []);
    expect(recent).toEqual(["11", "10", "9", "8", "7", "6", "5", "4", "3", "2"]);
  });

  it("每種身分分開記錄，重設後清除", async () => {
    const { store, demo } = createMockData(memoryStorage(), memoryPhotoStorage());
    const recentNos = async () => (await store.listRecentTrainees()).items.map((trainee) => trainee.trainee_no);
    expect(await recentNos()).toEqual([]);
    await store.recordTraineeView(traineeId(291));
    await store.recordTraineeView(traineeId(7));
    expect(await recentNos()).toEqual([7, 291]);

    demo.setRole("viewer");
    expect(await recentNos()).toEqual([]);
    await store.recordTraineeView(traineeId(18));
    expect(await recentNos()).toEqual([18]);

    demo.setRole("coach");
    expect(await recentNos()).toEqual([7, 291]);
    demo.reset();
    expect(await recentNos()).toEqual([]);
  });

  it("儲存的內容損壞時，當作沒有看過", async () => {
    const storage = memoryStorage();
    storage.setItem("fitness-coach-demo:recent:profile-coach-03", "壞掉");
    expect((await createMockData(storage, memoryPhotoStorage()).store.listRecentTrainees()).items).toEqual([]);
  });
});
