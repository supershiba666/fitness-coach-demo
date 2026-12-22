import { describe, expect, it } from "vitest";
import { createMockData } from "@/lib/data/mock";
import { buildSeed, traineeId } from "@/lib/data/mock/seed";
import { memoryPhotoStorage } from "@/lib/data/mock/photo-storage";
import { memoryStorage } from "@/lib/data/mock/storage";
import { formatDate, formatDateTime, formatPrescription } from "@/lib/domain/format";
import type { SessionRecord } from "@/lib/domain/schemas";
import { compareNewestFirst, hasAssessment, isModifiedByOther, matchesCriteria } from "@/lib/domain/sessions";
import { parseSessionForm, toSessionForm } from "@/lib/domain/session-form";

const T291 = traineeId(291);
const base = buildSeed().sessions.find((session) => session.trainee_id === T291)!;
const make = (overrides: Partial<SessionRecord>): SessionRecord => ({
  ...base,
  assessment_text: "",
  photos: [],
  ...overrides,
});

const newStore = () => createMockData(memoryStorage(), memoryPhotoStorage()).store;

describe("排序", () => {
  it("日期由新到舊，同一天再看建立時間", () => {
    const sessions = [
      make({ id: "舊", trained_on: "2025-12-31", created_at: "2026-12-22T00:00:00.000Z" }),
      make({ id: "同日先建立", trained_on: "2026-12-21", created_at: "2026-12-21T01:00:00.000Z" }),
      make({ id: "最新", trained_on: "2026-12-22", created_at: "2026-12-01T00:00:00.000Z" }),
      make({ id: "同日後建立", trained_on: "2026-12-21", created_at: "2026-12-21T02:00:00.000Z" }),
    ];
    expect(sessions.sort(compareNewestFirst).map((session) => session.id)).toEqual([
      "最新",
      "同日後建立",
      "同日先建立",
      "舊",
    ]);
  });

  it("修改日期後移到正確的位置", async () => {
    const store = newStore();
    const latest = (await store.listSessions({ traineeId: T291 })).items[0]!;
    const form = parseSessionForm({ ...toSessionForm(latest), trainedOn: "2026-12-15" }, { today: "2026-12-22" });
    if (!form.ok) throw new Error("表單應該正確");
    await store.updateSession(latest.id, form.input, latest.updated_at);
    const { items } = await store.listSessions({ traineeId: T291 });
    expect(items.slice(0, 3).map((session) => session.trained_on)).toEqual(["2026-12-16", "2026-12-15", "2026-12-14"]);
  });
});

describe("篩選", () => {
  it("日期區間包含開始和結束當天，也可以只填一邊", () => {
    const session = make({ trained_on: "2026-12-10" });
    expect(matchesCriteria(session, { from: "2026-12-10", to: "2026-12-10" })).toBe(true);
    expect(matchesCriteria(session, { from: "2026-12-11" })).toBe(false);
    expect(matchesCriteria(session, { to: "2026-12-09" })).toBe(false);
    expect(matchesCriteria(session, { from: "2026-12-01" })).toBe(true);
    expect(matchesCriteria(session, {})).toBe(true);
  });

  it("只有照片或只有文字也算有評估表，空白文字不算", () => {
    const photo = { id: "p", session_id: base.id, storage_path: "x", uploaded_by: "u", created_at: base.created_at };
    expect(hasAssessment(make({ photos: [photo] }))).toBe(true);
    expect(hasAssessment(make({ assessment_text: "重心偏左" }))).toBe(true);
    expect(hasAssessment(make({ assessment_text: "  \n" }))).toBe(false);
    expect(matchesCriteria(make({}), { hasAssessment: true })).toBe(false);
    expect(matchesCriteria(make({}), { hasAssessment: false })).toBe(true);
  });

  it("依動作篩選，並能和其他條件合併", async () => {
    const store = newStore();
    const exercise = (await store.listExercises({ query: "伏地挺身" })).items[0]!;
    const total = async (criteria: object) => (await store.listSessions({ traineeId: T291, ...criteria })).total;
    expect(await total({})).toBe(36);
    expect(await total({ exerciseId: exercise.id })).toBe(9);
    expect(await total({ hasAssessment: true })).toBe(12);

    const criteria = { exerciseId: exercise.id, hasAssessment: true, from: "2026-09-01" };
    const { items } = await store.listSessions({ traineeId: T291, ...criteria });
    expect(items.length).toBeGreaterThan(0);
    for (const session of items) {
      expect(session.exercises.some((row) => row.exercise_id === exercise.id)).toBe(true);
      expect(hasAssessment(session)).toBe(true);
      expect(session.trained_on >= "2026-09-01").toBe(true);
    }
  });

  it("動作選單只列出這位學員做過的動作", async () => {
    const store = newStore();
    const { items } = await store.listTraineeExercises(T291, { pageSize: 100 });
    const { items: sessions } = await store.listSessions({ traineeId: T291, pageSize: 100 });
    const used = new Set(sessions.flatMap((session) => session.exercises.map((row) => row.exercise_id)));
    expect(new Set(items.map((exercise) => exercise.id))).toEqual(used);
    const trainee = await store.createTrainee(1001);
    expect((await store.listTraineeExercises(trainee.id)).items).toEqual([]);
  });
});

describe("最後修改", () => {
  it("修改的人不是建立的人才顯示", () => {
    expect(isModifiedByOther(make({ created_by: "a", updated_by: "a" }))).toBe(false);
    expect(isModifiedByOther(make({ created_by: "a", updated_by: "b" }))).toBe(true);
  });
});

describe("顯示格式", () => {
  const volume = { reps: 12, sets: 3, rpe: null };
  const now = new Date("2026-12-22T00:00:00Z");

  it("強度 × 次數 × 組數，有 RPE 時接在後面", () => {
    const kg = { intensity_type: "kg", intensity_value: 60, intensity_text: null, reps: 10, sets: 3, rpe: null } as const;
    expect(formatPrescription(kg)).toBe("60kg × 10 × 3");
    expect(formatPrescription({ ...kg, intensity_value: 57.5, rpe: 8.5 })).toBe("57.5kg × 10 × 3 · RPE 8.5");
    expect(
      formatPrescription({ intensity_type: "bodyweight", intensity_value: null, intensity_text: null, ...volume }),
    ).toBe("徒手 × 12 × 3");
    expect(
      formatPrescription({ intensity_type: "other", intensity_value: null, intensity_text: "紅色彈力帶", ...volume }),
    ).toBe("紅色彈力帶 × 12 × 3");
  });

  it("今年省略年份，時間換成台北時間", () => {
    expect(formatDate("2026-12-01", now)).toBe("12/1");
    expect(formatDate("2025-12-21", now)).toBe("2025/12/21");
    expect(formatDateTime("2026-12-21T16:05:00.000Z", now)).toBe("12/22 00:05");
    // 台北已經跨年
    expect(formatDate("2026-12-31", new Date("2026-12-31T16:00:00Z"))).toBe("2026/12/31");
  });
});
