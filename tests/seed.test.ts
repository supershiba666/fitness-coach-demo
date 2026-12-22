import { describe, expect, it } from "vitest";
import { EXERCISE_TEMPLATES } from "@/lib/data/mock/catalog";
import { demoPhotoUrl } from "@/lib/data/mock/photos";
import { buildSeed, LATEST_SESSION_DATE, RICH_TRAINEE_NOS, traineeId } from "@/lib/data/mock/seed";
import { exerciseSchema, profileSchema, sessionRecordSchema, traineeSchema } from "@/lib/domain/schemas";

const seed = buildSeed();
const sessionsOf = (no: number) => seed.sessions.filter((session) => session.trainee_id === traineeId(no));

describe("假資料", () => {
  it("每次產生的內容都相同", () => {
    expect(buildSeed()).toEqual(seed);
  });

  it("數量符合需求", () => {
    expect(seed.profiles.filter((profile) => profile.role === "coach")).toHaveLength(30);
    expect(seed.trainees.map((trainee) => trainee.trainee_no)).toEqual(Array.from({ length: 1000 }, (_, i) => i + 1));
    expect(new Set(EXERCISE_TEMPLATES.map((exercise) => exercise.name)).size).toBe(40);
    expect(new Set(seed.sessions.map((session) => session.trainee_id)).size).toBe(320);
  });

  it("20 位學員（含 291）各有 30 筆以上，約三分之一有評估表文字和照片", () => {
    expect(new Set(RICH_TRAINEE_NOS).size).toBe(20);
    expect(RICH_TRAINEE_NOS).toContain(291);
    for (const no of RICH_TRAINEE_NOS) {
      const sessions = sessionsOf(no);
      const assessed = sessions.filter((session) => session.assessment_text && session.photos.length > 0);
      expect(sessions.length).toBeGreaterThanOrEqual(30);
      expect(assessed.length / sessions.length).toBeGreaterThan(0.3);
      expect(assessed.length / sessions.length).toBeLessThan(0.37);
    }
  });

  it("同一位學員由多位教練上課", () => {
    for (const no of RICH_TRAINEE_NOS) {
      expect(new Set(sessionsOf(no).map((session) => session.coach_id)).size).toBeGreaterThanOrEqual(3);
    }
  });

  it("全部通過資料驗證，識別碼不重複，日期不超過固定的最後一天", () => {
    seed.profiles.forEach((row) => profileSchema.parse(row));
    seed.trainees.forEach((row) => traineeSchema.parse(row));
    seed.exercises.forEach((row) => exerciseSchema.parse(row));
    seed.sessions.forEach((row) => sessionRecordSchema.parse(row));
    expect(new Set(seed.sessions.map((session) => session.id)).size).toBe(seed.sessions.length);
    const dates = seed.sessions.map((session) => session.trained_on).sort();
    expect(dates.at(-1)).toBe(LATEST_SESSION_DATE);
  });

  it("照片是標示「示意圖」的程式繪圖", () => {
    const photo = seed.sessions.flatMap((session) => session.photos)[0]!;
    expect(decodeURIComponent(demoPhotoUrl(photo.storage_path)!)).toContain("示意圖");
  });
});
