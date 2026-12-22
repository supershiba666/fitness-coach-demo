import { beforeEach, describe, expect, it } from "vitest";
import { DuplicateError, InvalidInputError, PermissionError } from "@/lib/data/errors";
import { createMockData } from "@/lib/data/mock";
import { memoryPhotoStorage } from "@/lib/data/mock/photo-storage";
import { ADMIN_ID, coachId, traineeId, VIEWER_ID } from "@/lib/data/mock/seed";
import { memoryStorage } from "@/lib/data/mock/storage";
import type { SessionInput } from "@/lib/domain/schemas";

let store: ReturnType<typeof createMockData>["store"];
let demo: ReturnType<typeof createMockData>["demo"];

beforeEach(() => {
  ({ store, demo } = createMockData(memoryStorage(), memoryPhotoStorage()));
  demo.setRole("admin");
});

const session = (coach: string): SessionInput => ({
  coach_id: coach,
  trained_on: "2026-12-22",
  class_no: 99,
  note: "測試",
  assessment_text: "",
  exercises: [],
  added_photo_ids: [],
  removed_photo_ids: [],
});

describe("學員編號", () => {
  it("批次新增：略過已存在和重複的，回傳實際新增的", async () => {
    const created = await store.createTrainees([1001, 291, 1002, 1001]);
    expect(created.map((trainee) => trainee.trainee_no)).toEqual([1001, 1002]);
    expect((await store.listTrainees()).total).toBe(1002);
    expect(await store.createTrainees([1001])).toEqual([]);
    expect((await store.findTrainees([1002, 5000, 291])).map((trainee) => trainee.trainee_no)).toEqual([291, 1002]);
  });

  it("有不正確的編號時整批不新增；教練不能批次新增", async () => {
    await expect(store.createTrainees([1001, 0])).rejects.toThrow(InvalidInputError);
    await expect(store.createTrainee(1234567)).rejects.toThrow(InvalidInputError);
    await expect(store.createTrainees(Array.from({ length: 2001 }, (_, i) => 2000 + i))).rejects.toThrow("一次最多");
    demo.setRole("coach");
    await expect(store.createTrainees([1001])).rejects.toThrow(PermissionError);
    expect(await store.getTraineeByNo(1001)).toBeNull();
  });

  it("停用後不能新增課表，紀錄仍在；恢復後可以新增", async () => {
    const id = traineeId(291);
    await store.setTraineeActive(id, false);
    expect((await store.listTrainees({ isActive: false })).items.map((trainee) => trainee.trainee_no)).toEqual([291]);
    expect((await store.listTrainees({ isActive: true })).total).toBe(999);
    expect((await store.listSessions({ traineeId: id })).total).toBe(36);
    await expect(store.createSession(id, session(ADMIN_ID))).rejects.toThrow("已停用");
    await store.setTraineeActive(id, true);
    await store.createSession(id, session(ADMIN_ID));
    expect((await store.listSessions({ traineeId: id })).total).toBe(37);
  });
});

describe("動作", () => {
  it("改名後舊紀錄仍對應同一個動作；不能和其他動作同名", async () => {
    const before = await store.listSessions({ exerciseId: "exercise-1" });
    await store.renameExercise("exercise-1", " 背蹲舉 ");
    expect((await store.listExercises({ query: "背蹲舉" })).items).toEqual([
      { id: "exercise-1", name: "背蹲舉", is_active: true },
    ]);
    expect((await store.listSessions({ exerciseId: "exercise-1" })).total).toBe(before.total);
    await expect(store.renameExercise("exercise-1", "前 蹲舉")).rejects.toThrow(DuplicateError);
    await expect(store.renameExercise("exercise-1", "  ")).rejects.toThrow(InvalidInputError);
    await store.renameExercise("exercise-1", "背 蹲舉"); // 只改自己的空白
    demo.setRole("coach");
    await expect(store.renameExercise("exercise-1", "x")).rejects.toThrow(PermissionError);
  });

  it("停用後不在新增紀錄的選單，恢復後出現", async () => {
    const isOption = async () =>
      (await store.listExerciseOptions(traineeId(291), { pageSize: 100 })).items.some(({ id }) => id === "exercise-1");
    await store.setExerciseActive("exercise-1", false);
    expect(await isOption()).toBe(false);
    await expect(store.createExercise("槓鈴深蹲")).rejects.toThrow("已停用");
    await store.setExerciseActive("exercise-1", true);
    expect(await isOption()).toBe(true);
  });
});

describe("帳號", () => {
  it("最後一位管理者不能停用或改角色", async () => {
    await expect(store.updateProfile(ADMIN_ID, { is_active: false })).rejects.toThrow("最後一位管理者");
    await expect(store.updateProfile(ADMIN_ID, { role: "coach" })).rejects.toThrow("最後一位管理者");

    const second = await store.createProfile({ display_name: "管理者 2", role: "admin" });
    await expect(store.updateProfile(ADMIN_ID, { is_active: false })).rejects.toThrow("不能停用自己");
    await store.updateProfile(second.id, { is_active: false });
    await expect(store.updateProfile(ADMIN_ID, { is_active: false })).rejects.toThrow("最後一位管理者");
    await store.updateProfile(second.id, { is_active: true });
    expect((await store.updateProfile(second.id, { role: "coach" })).role).toBe("coach");
  });

  it("名稱不能重複；停用的教練不能擔任上課教練，舊紀錄仍可修改", async () => {
    await expect(store.createProfile({ display_name: "教練01", role: "coach" })).rejects.toThrow(DuplicateError);
    await expect(store.createProfile({ display_name: " ", role: "coach" })).rejects.toThrow(InvalidInputError);

    const coach = coachId(3);
    const old = await store.createSession(traineeId(291), session(coach));
    await store.updateProfile(coach, { is_active: false });
    await expect(store.createSession(traineeId(291), session(coach))).rejects.toThrow("已停用");
    const edited = await store.updateSession(old.id, { ...session(coach), note: "改" }, old.updated_at);
    expect(edited).toMatchObject({ coach_id: coach, note: "改" });
  });

  it("身分沒有啟用中的帳號時可以判斷，恢復後正常", async () => {
    await store.updateProfile(VIEWER_ID, { is_active: false });
    demo.setRole("viewer");
    expect(demo.hasActiveProfile()).toBe(false);
    demo.setRole("admin");
    expect(demo.hasActiveProfile()).toBe(true);
    await store.updateProfile(VIEWER_ID, { is_active: true });
    demo.setRole("viewer");
    expect(demo.hasActiveProfile()).toBe(true);
  });
});
