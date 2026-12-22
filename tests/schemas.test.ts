import { describe, expect, it } from "vitest";
import { prescriptionInputSchema, rpeSchema, traineeNoSchema } from "@/lib/domain/schemas";

const kg = { intensity_type: "kg", intensity_value: 57.5, intensity_text: null, reps: 10, sets: 3, rpe: 7.5 };
const valid = (value: unknown) => prescriptionInputSchema.safeParse(value).success;

describe("資料驗證", () => {
  it("接受小數重量、徒手與文字強度", () => {
    expect(valid(kg)).toBe(true);
    expect(valid({ ...kg, intensity_type: "bodyweight", intensity_value: null, rpe: null })).toBe(true);
    expect(valid({ ...kg, intensity_type: "other", intensity_value: null, intensity_text: "紅色彈力帶" })).toBe(true);
  });

  it("強度的類型和內容必須一致", () => {
    expect(valid({ ...kg, intensity_value: null })).toBe(false);
    expect(valid({ ...kg, intensity_type: "bodyweight" })).toBe(false);
    expect(valid({ ...kg, intensity_type: "other", intensity_value: null, intensity_text: " " })).toBe(false);
  });

  it("次數、組數與學員編號必須是正整數", () => {
    for (const bad of [0, -1, 1.5]) {
      expect(valid({ ...kg, reps: bad })).toBe(false);
      expect(valid({ ...kg, sets: bad })).toBe(false);
      expect(traineeNoSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("RPE 是 1 到 10，每 0.5 一級", () => {
    for (const good of [1, 7.5, 10]) expect(rpeSchema.safeParse(good).success).toBe(true);
    for (const bad of [0.5, 7.3, 10.5]) expect(rpeSchema.safeParse(bad).success).toBe(false);
  });
});
