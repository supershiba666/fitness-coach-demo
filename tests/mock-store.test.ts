import { beforeEach, describe, expect, it } from "vitest";
import {
  ConflictError,
  DuplicateError,
  InvalidInputError,
  PermissionError,
  StorageCorruptedError,
  StorageFullError,
} from "@/lib/data/errors";
import { createMockData } from "@/lib/data/mock";
import { ADMIN_ID, coachId, traineeId } from "@/lib/data/mock/seed";
import { memoryPhotoStorage, type PhotoStorage } from "@/lib/data/mock/photo-storage";
import { memoryStorage, type KeyValueStorage } from "@/lib/data/mock/storage";
import type { SessionInput, SessionRecord } from "@/lib/domain/schemas";

const T291 = traineeId(291);

function input(overrides: Partial<SessionInput> = {}): SessionInput {
  return {
    coach_id: coachId(3),
    trained_on: "2026-12-22",
    class_no: 99,
    note: "測試備註",
    assessment_text: "",
    exercises: [
      {
        exercise_id: "exercise-1",
        prescriptions: [
          { intensity_type: "kg", intensity_value: 60, intensity_text: null, reps: 10, sets: 2, rpe: null },
          { intensity_type: "kg", intensity_value: 65, intensity_text: null, reps: 8, sets: 1, rpe: 8 },
        ],
      },
    ],
    added_photo_ids: [],
    removed_photo_ids: [],
    ...overrides,
  };
}

const jpeg = (text = "abc") => new Blob([text], { type: "image/jpeg" });

const inputFrom = (session: SessionRecord, overrides: Partial<SessionInput> = {}) =>
  input({ coach_id: session.coach_id, trained_on: session.trained_on, class_no: session.class_no, ...overrides });

let storage: KeyValueStorage;
let photoStorage: PhotoStorage;
let store: ReturnType<typeof createMockData>["store"];
let demo: ReturnType<typeof createMockData>["demo"];

beforeEach(() => {
  storage = memoryStorage();
  photoStorage = memoryPhotoStorage();
  ({ store, demo } = createMockData(storage, photoStorage));
});

/** 291 號由其他教練建立的一筆紀錄 */
async function sessionByOtherCoach() {
  const { items } = await store.listSessions({ traineeId: T291, pageSize: 100 });
  return items.find((session) => session.created_by !== coachId(3))!;
}

describe("讀取", () => {
  it("過往課表分頁，且最新在最上方", async () => {
    const first = await store.listSessions({ traineeId: T291 });
    const second = await store.listSessions({ traineeId: T291, page: 2 });
    expect(first.items).toHaveLength(20);
    expect(first.hasMore).toBe(true);
    expect(second.hasMore).toBe(false);
    expect(first.items.length + second.items.length).toBe(first.total);
    const dates = [...first.items, ...second.items].map((session) => session.trained_on);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("同一天的紀錄，後建立的在上方", async () => {
    const first = await store.createSession(T291, input());
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await store.createSession(T291, input());
    const { items } = await store.listSessions({ traineeId: T291 });
    expect(items.slice(0, 2).map((session) => session.id)).toEqual([second.id, first.id]);
  });

  it("以編號開頭搜尋學員", async () => {
    const { items } = await store.listTrainees({ query: "29" });
    expect(items.map((trainee) => trainee.trainee_no)).toEqual([29, 290, 291, 292, 293, 294, 295, 296, 297, 298, 299]);
  });
});

describe("新增與修改", () => {
  it("存進瀏覽器，重新開啟後仍在", async () => {
    const created = await store.createSession(T291, input());
    const reopened = createMockData(storage, photoStorage).store;
    expect(await reopened.getSession(created.id)).toEqual(created);
    expect((await reopened.listSessions({ traineeId: T291 })).items[0]?.id).toBe(created.id);
  });

  it("自動帶入下一次的次數，並能檢查重複", async () => {
    await store.createSession(T291, input({ class_no: 200 }));
    expect(await store.getNextClassNo(T291)).toBe(201);
    expect(await store.isClassNoUsed(T291, 200)).toBe(true);
    expect(await store.isClassNoUsed(T291, 201)).toBe(false);
    const { id } = await store.createTrainee(1001);
    expect(await store.getNextClassNo(id)).toBe(1);
  });

  it("其他教練修改時，上課教練不變，只更新最後修改的人", async () => {
    const before = await sessionByOtherCoach();
    const after = await store.updateSession(before.id, inputFrom(before, { note: "已修改" }), before.updated_at);
    expect(after).toMatchObject({ coach_id: before.coach_id, created_by: before.created_by, updated_by: coachId(3) });
    await expect(
      store.updateSession(before.id, inputFrom(before, { coach_id: coachId(3) }), after.updated_at),
    ).rejects.toThrow(PermissionError);
    demo.setRole("admin");
    const byAdmin = await store.updateSession(before.id, inputFrom(before, { coach_id: coachId(3) }), after.updated_at);
    expect(byAdmin).toMatchObject({ coach_id: coachId(3), updated_by: ADMIN_ID });
  });

  it("別人已先更新時不覆蓋，並提供最新內容", async () => {
    const created = await store.createSession(T291, input());
    const otherTab = createMockData(storage, photoStorage).store;
    const latest = await otherTab.updateSession(created.id, input({ note: "先儲存" }), created.updated_at);

    const conflict = await store
      .updateSession(created.id, input({ note: "後儲存" }), created.updated_at)
      .catch((error: unknown) => error);
    expect(conflict).toBeInstanceOf(ConflictError);
    expect((conflict as ConflictError).latest).toEqual(latest);
    expect((await store.getSession(created.id))?.note).toBe("先儲存");

    const overwritten = await store.updateSession(created.id, input({ note: "後儲存" }), latest.updated_at);
    expect(overwritten.note).toBe("後儲存");
  });

  it("拒絕重複的學員編號和動作，以及不正確的內容", async () => {
    await expect(store.createTrainee(291)).rejects.toThrow(DuplicateError);
    await expect(store.createExercise(" 槓鈴 深蹲 ")).rejects.toThrow(DuplicateError);
    await expect(store.createSession(T291, input({ class_no: 0 }))).rejects.toThrow(InvalidInputError);
  });
});

describe("填寫課表的輔助資料", () => {
  it("同一份課表重送只會存一筆，內容不同時要讓使用者選擇", async () => {
    const [first, again] = await Promise.all([
      store.createSession(T291, input(), "new-1"),
      store.createSession(T291, input(), "new-1"),
    ]);
    expect(again).toEqual(first);
    expect((await store.listSessions({ traineeId: T291 })).total).toBe(37);
    await expect(store.createSession(T291, input({ note: "不同" }), "new-1")).rejects.toThrow(ConflictError);
  });

  it("可選的動作：這位學員做最多次的在最前面，不含已停用的", async () => {
    const { items: records } = await store.listSessions({ traineeId: T291, pageSize: 100 });
    const times = (id: string) => records.filter((row) => row.exercises.some((item) => item.exercise_id === id)).length;
    const { items } = await store.listExerciseOptions(T291, { pageSize: 100 });
    expect(items).toHaveLength(40);
    const counts = items.map((item) => times(item.id));
    expect(counts).toEqual([...counts].sort((a, b) => b - a));

    demo.setRole("admin");
    await store.setExerciseActive(items[0]!.id, false);
    const after = await store.listExerciseOptions(T291, { pageSize: 100 });
    expect(after.items.map((item) => item.id)).not.toContain(items[0]!.id);
    const found = await store.listExerciseOptions(T291, { query: "划船" });
    expect(found.items.length).toBeGreaterThan(0);
    expect(found.items.every((item) => item.name.includes("划船"))).toBe(true);
  });

  it("沒有紀錄的學員，依全部學員的常用程度排序", async () => {
    const { items } = await store.listExerciseOptions(traineeId(2));
    expect(items.every((item) => item.last_trained_on === null)).toBe(true);
    expect(items).toHaveLength(20);
  });

  it("上次的內容要早於這份課表的日期，並且做過該動作", async () => {
    const { items } = await store.listSessions({ traineeId: T291, pageSize: 100 });
    const [latest, previous] = [items[0]!, items[1]!];
    expect((await store.getPreviousSession(T291, { trainedOn: "2026-12-22" }))?.id).toBe(latest.id);
    const beforeLatest = { trainedOn: latest.trained_on, createdAt: latest.created_at };
    expect((await store.getPreviousSession(T291, beforeLatest))?.id).toBe(previous.id);

    const exerciseId = items[5]!.exercises[0]!.exercise_id;
    const expected = items.find((row) => row.exercises.some((item) => item.exercise_id === exerciseId));
    expect((await store.getPreviousSession(T291, { trainedOn: "2026-12-22" }, exerciseId))?.id).toBe(expected?.id);
    expect(await store.getPreviousSession(T291, { trainedOn: "2000-01-01" })).toBeNull();
  });
});

describe("權限", () => {
  it("教練只能刪除自己建立的紀錄；刪除是軟刪除", async () => {
    const others = await sessionByOtherCoach();
    await expect(store.deleteSession(others.id)).rejects.toThrow(PermissionError);
    const own = await store.createSession(T291, input());
    await store.deleteSession(own.id);
    expect(await store.getSession(own.id)).toBeNull();
    expect(JSON.stringify(storage.getItem("fitness-coach-demo:changes:v1"))).toContain(own.id);
    demo.setRole("admin");
    await store.deleteSession(others.id);
    expect(await store.getSession(others.id)).toBeNull();
  });

  it("教練可新增學員和動作，但不能停用或管理帳號", async () => {
    const trainee = await store.createTrainee(1001);
    const exercise = await store.createExercise("地雷管推舉");
    await expect(store.setTraineeActive(trainee.id, false)).rejects.toThrow(PermissionError);
    await expect(store.setExerciseActive(exercise.id, false)).rejects.toThrow(PermissionError);
    await expect(store.createProfile({ display_name: "教練 31", role: "coach" })).rejects.toThrow(PermissionError);
    demo.setRole("admin");
    expect((await store.setTraineeActive(trainee.id, false)).is_active).toBe(false);
  });

  it("唯讀可以查看，但不能寫入", async () => {
    demo.setRole("viewer");
    const session = (await store.listSessions({ traineeId: T291 })).items[0]!;
    await expect(store.createSession(T291, input())).rejects.toThrow(PermissionError);
    await expect(store.updateSession(session.id, inputFrom(session), session.updated_at)).rejects.toThrow(PermissionError);
    await expect(store.deleteSession(session.id)).rejects.toThrow(PermissionError);
    await expect(store.createTrainee(1001)).rejects.toThrow(PermissionError);
    await expect(store.uploadPhoto("p", jpeg())).rejects.toThrow(PermissionError);
  });
});

describe("儲存空間與重設", () => {
  it("重設會清除所有修改，保留身分和其他網站的資料", async () => {
    const original = await store.listSessions({ traineeId: T291 });
    storage.setItem("other-site", "keep");
    demo.setRole("admin");
    await store.createTrainee(1001);
    await store.deleteSession(original.items[0]!.id);
    await store.uploadPhoto("p", jpeg());
    await store.createSession(T291, input({ coach_id: ADMIN_ID, added_photo_ids: ["p"] }));

    await demo.reset();

    expect(await store.listSessions({ traineeId: T291 })).toEqual(original);
    expect(await store.getTraineeByNo(1001)).toBeNull();
    expect(demo.getRole()).toBe("admin");
    expect(storage.getItem("other-site")).toBe("keep");
    expect(storage.length).toBe(2);
    expect(await photoStorage.ids()).toEqual([]);
  });

  it("空間已滿時明確報錯，原紀錄和已處理好的照片都不變", async () => {
    const session = await store.createSession(T291, input());
    await store.uploadPhoto("p", jpeg());
    const full: KeyValueStorage = Object.create(storage, {
      setItem: {
        value: () => {
          throw new Error("QuotaExceededError");
        },
      },
    });
    const fullStore = createMockData(full, photoStorage).store;
    await expect(
      fullStore.updateSession(session.id, input({ added_photo_ids: ["p"] }), session.updated_at),
    ).rejects.toThrow(StorageFullError);
    expect(await store.getSession(session.id)).toEqual(session);
    expect(await store.findMissingPhotos(["p"])).toEqual([]);
  });

  it("資料損壞時報錯，重設後恢復", async () => {
    storage.setItem("fitness-coach-demo:changes:v1", "{壞掉");
    await expect(store.listTrainees()).rejects.toThrow(StorageCorruptedError);
    await demo.reset();
    expect((await store.listTrainees()).total).toBe(1000);
  });
});

describe("評估表照片", () => {
  const upload = (...ids: string[]) => Promise.all(ids.map((id) => store.uploadPhoto(id, jpeg(id))));
  const ids = (count: number, prefix = "p") => Array.from({ length: count }, (_, index) => `${prefix}${index}`);
  const photoIds = (session: SessionRecord | null) => session?.photos.map((photo) => photo.id);

  /** 讓展示版的「教練」換成另一位教練 */
  async function becomeOtherCoach() {
    demo.setRole("admin");
    await store.updateProfile(coachId(3), { is_active: false });
    demo.setRole("coach");
    const actor = await store.getCurrentProfile();
    expect(actor.id).not.toBe(coachId(3));
    return actor;
  }

  it("照片和上課內容一起儲存，記下上傳的人；刪除後檔案也清掉", async () => {
    await upload("a", "b");
    const session = await store.createSession(T291, input({ added_photo_ids: ["a", "b"] }));
    expect(session.photos).toMatchObject([
      { id: "a", session_id: session.id, uploaded_by: coachId(3) },
      { id: "b", uploaded_by: coachId(3) },
    ]);
    expect(await store.getPhotoUrl(session.photos[0]!)).toBe(`data:image/jpeg;base64,${btoa("a")}`);

    const updated = await store.updateSession(session.id, input({ removed_photo_ids: ["a"] }), session.updated_at);
    expect(photoIds(updated)).toEqual(["b"]);
    expect(await photoStorage.ids()).toEqual(["b"]);
  });

  it("評估表留空也能儲存；檔案不存在的照片不能存", async () => {
    expect((await store.createSession(T291, input())).photos).toEqual([]);
    await expect(store.createSession(T291, input({ added_photo_ids: ["lost"] }), "x")).rejects.toThrow("找不到檔案");
    expect(await store.getSession("x")).toBeNull();
    expect(await store.findMissingPhotos(["lost"])).toEqual(["lost"]);
  });

  it("權限：可以在別人的紀錄加照片，但只能刪自己上傳的；管理者可刪全部", async () => {
    await upload("own");
    const session = await store.createSession(T291, input({ added_photo_ids: ["own"] }));

    const other = await becomeOtherCoach();
    await upload("other");
    const edit = (changes: Partial<SessionInput>, updatedAt: string) =>
      store.updateSession(session.id, input(changes), updatedAt);
    const added = await edit({ added_photo_ids: ["other"] }, session.updated_at);
    expect(added).toMatchObject({ coach_id: coachId(3), updated_by: other.id });
    expect(added.photos[1]).toMatchObject({ id: "other", uploaded_by: other.id });

    // 同時改了文字時，整次都不會存入
    await expect(edit({ note: "改了", removed_photo_ids: ["own"] }, added.updated_at)).rejects.toThrow(PermissionError);
    expect(await store.getSession(session.id)).toEqual(added);

    const removed = await edit({ removed_photo_ids: ["other"] }, added.updated_at);
    expect(photoIds(removed)).toEqual(["own"]);

    demo.setRole("viewer");
    await expect(edit({ removed_photo_ids: ["own"] }, removed.updated_at)).rejects.toThrow(PermissionError);
    demo.setRole("admin");
    expect(photoIds(await edit({ removed_photo_ids: ["own"] }, removed.updated_at))).toEqual([]);
  });

  it("上限：剛好 10 張可以，11 張不行；刪一張就能換一張", async () => {
    await upload(...ids(11));
    await expect(store.createSession(T291, input({ added_photo_ids: ids(11) }))).rejects.toThrow("最多 10 張");
    const session = await store.createSession(T291, input({ added_photo_ids: ids(10) }));
    await expect(
      store.updateSession(session.id, input({ added_photo_ids: ["p10"] }), session.updated_at),
    ).rejects.toThrow("請先移除 1 張");
    const swapped = await store.updateSession(
      session.id,
      input({ added_photo_ids: ["p10"], removed_photo_ids: ["p0"] }),
      session.updated_at,
    );
    expect(swapped.photos).toHaveLength(10);
  });

  it("同時更新：覆蓋時保留對方新增的照片，對方刪除的不會回來", async () => {
    await upload("base", "theirs", "mine");
    const session = await store.createSession(T291, input({ added_photo_ids: ["base"] }));
    const otherTab = createMockData(storage, photoStorage).store;
    const latest = await otherTab.updateSession(
      session.id,
      input({ added_photo_ids: ["theirs"], removed_photo_ids: ["base"] }),
      session.updated_at,
    );

    const mine = input({ note: "我的", added_photo_ids: ["mine"], removed_photo_ids: ["base"] });
    await expect(store.updateSession(session.id, mine, session.updated_at)).rejects.toThrow(ConflictError);
    expect(await store.findMissingPhotos(["mine"])).toEqual([]);

    const overwritten = await store.updateSession(session.id, mine, latest.updated_at);
    expect(photoIds(overwritten)).toEqual(["theirs", "mine"]);
    expect(overwritten.note).toBe("我的");
  });

  it("同時更新：兩邊合起來超過 10 張時不儲存，說明要移除幾張", async () => {
    await upload(...ids(6), ...ids(6, "q"));
    const session = await store.createSession(T291, input());
    const latest = await store.updateSession(session.id, input({ added_photo_ids: ids(6) }), session.updated_at);
    await expect(
      store.updateSession(session.id, input({ added_photo_ids: ids(6, "q") }), latest.updated_at),
    ).rejects.toThrow("合起來有 12 張照片，每次上課最多 10 張。請先移除 2 張");
    expect(await store.getSession(session.id)).toEqual(latest);
  });

  it("同一份課表重送時不會重複加照片", async () => {
    await upload("a", "b");
    const first = await store.createSession(T291, input({ added_photo_ids: ["a"] }), "new-1");
    expect(await store.createSession(T291, input({ added_photo_ids: ["a"] }), "new-1")).toEqual(first);
    await expect(store.createSession(T291, input({ added_photo_ids: ["a", "b"] }), "new-1")).rejects.toThrow(
      ConflictError,
    );
    const merged = await store.updateSession("new-1", input({ added_photo_ids: ["a", "b"] }), first.updated_at);
    expect(photoIds(merged)).toEqual(["a", "b"]);
  });

  it("捨棄草稿的照片時，已存進紀錄的不受影響", async () => {
    await upload("saved", "draft");
    await store.createSession(T291, input({ added_photo_ids: ["saved"] }));
    await store.discardPhotos(["saved", "draft"]);
    expect(await photoStorage.ids()).toEqual(["saved"]);
  });

  it("上次的評估表：往前找最近一次有填的，不包含這筆自己", async () => {
    const { items } = await store.listSessions({ traineeId: T291, pageSize: 100 });
    const assessed = items.filter((item) => item.assessment_text || item.photos.length > 0);
    expect((await store.getPreviousAssessment(T291, { trainedOn: "2026-12-22" }))?.id).toBe(assessed[0]!.id);
    const { id, created_at: createdAt } = assessed[0]!;
    // 把日期改晚時，也不會找到自己
    const point = { trainedOn: "2026-12-22", createdAt, sessionId: id };
    expect((await store.getPreviousAssessment(T291, point))?.id).toBe(assessed[1]!.id);
    expect(await store.getPreviousAssessment(T291, { trainedOn: "2000-01-01" })).toBeNull();
  });
});
