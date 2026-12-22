import { z } from "zod";

/**
 * 資料模型。欄位名稱和 CLAUDE.md（以及正式版的資料表）相同。
 * TypeScript 型別一律由 Zod 產生，避免兩邊不一致。
 *
 * 不可加入姓名、電話、生日等個資欄位，也不要加入「訓練部位」。
 */

const id = z.string().min(1);
const timestamp = z.iso.datetime();
const positiveInt = (label: string) =>
  z.number({ error: `${label}必須是數字` }).int(`${label}必須是整數`).positive(`${label}必須大於 0`);

export const roleSchema = z.enum(["admin", "coach", "viewer"]);

export const profileSchema = z.object({
  id,
  display_name: z.string().trim().min(1, "請輸入顯示名稱"),
  role: roleSchema,
  is_active: z.boolean(),
});

/** 避免誤把電話號碼當成學員編號 */
export const TRAINEE_NO_DIGITS = 6;
export const traineeNoSchema = positiveInt("學員編號").max(
  10 ** TRAINEE_NO_DIGITS - 1,
  `學員編號最多 ${TRAINEE_NO_DIGITS} 位數`,
);

export const traineeSchema = z.object({
  id,
  trainee_no: traineeNoSchema,
  is_active: z.boolean(),
  created_at: timestamp,
});

export const exerciseNameSchema = z.string().trim().min(1, "請輸入動作名稱");

export const exerciseSchema = z.object({
  id,
  name: exerciseNameSchema,
  is_active: z.boolean(),
});

export const rpeSchema = z
  .number({ error: "RPE 必須是數字" })
  .min(1, "RPE 最小是 1")
  .max(10, "RPE 最大是 10")
  .multipleOf(0.5, "RPE 每 0.5 一級");

const volume = {
  reps: positiveInt("次數"),
  sets: positiveInt("組數"),
  rpe: rpeSchema.nullable(),
};

/** 強度 × 次數 × 組數。三種強度各自只能填自己的欄位。 */
export const prescriptionInputSchema = z.discriminatedUnion("intensity_type", [
  z.object({
    intensity_type: z.literal("kg"),
    intensity_value: z.number({ error: "請輸入重量" }).positive("重量必須大於 0"),
    intensity_text: z.null(),
    ...volume,
  }),
  z.object({
    intensity_type: z.literal("bodyweight"),
    intensity_value: z.null(),
    intensity_text: z.null(),
    ...volume,
  }),
  z.object({
    intensity_type: z.literal("other"),
    intensity_value: z.null(),
    intensity_text: z.string({ error: "請輸入強度說明" }).trim().min(1, "請輸入強度說明"),
    ...volume,
  }),
]);

export const prescriptionSchema = prescriptionInputSchema.and(
  z.object({ id, session_exercise_id: id, position: z.number().int().nonnegative() }),
);

export const sessionExerciseSchema = z.object({
  id,
  session_id: id,
  exercise_id: id,
  position: z.number().int().nonnegative(),
});

export const assessmentPhotoSchema = z.object({
  id,
  session_id: id,
  storage_path: z.string().min(1),
  uploaded_by: id,
  created_at: timestamp,
});

export const sessionSchema = z.object({
  id,
  trainee_id: id,
  coach_id: id,
  trained_on: z.iso.date("請選擇日期"),
  class_no: positiveInt("第幾次上課"),
  note: z.string(),
  assessment_text: z.string(),
  created_by: id,
  updated_by: id,
  created_at: timestamp,
  updated_at: timestamp,
  deleted_at: timestamp.nullable(),
});

/** 一次上課的完整內容：動作、強度與評估表照片一起讀寫。 */
export const sessionRecordSchema = sessionSchema.extend({
  exercises: z.array(sessionExerciseSchema.extend({ prescriptions: z.array(prescriptionSchema).min(1) })),
  photos: z.array(assessmentPhotoSchema),
});

/** 儲存一次上課時，畫面要送出的內容。 */
export const sessionInputSchema = sessionSchema
  .pick({ coach_id: true, trained_on: true, class_no: true, note: true, assessment_text: true })
  .extend({
    exercises: z.array(
      z.object({
        exercise_id: z.string().min(1, "請選擇動作"),
        prescriptions: z.array(prescriptionInputSchema).min(1, "請填寫強度、次數和組數"),
      }),
    ),
    /** 這次新增的評估表照片，檔案已先存好 */
    added_photo_ids: z.array(id),
    /** 這次要刪除的評估表照片 */
    removed_photo_ids: z.array(id),
  });

export type Role = z.infer<typeof roleSchema>;
export type Profile = z.infer<typeof profileSchema>;
export type Trainee = z.infer<typeof traineeSchema>;
export type Exercise = z.infer<typeof exerciseSchema>;
export type PrescriptionInput = z.infer<typeof prescriptionInputSchema>;
export type Prescription = z.infer<typeof prescriptionSchema>;
export type SessionExercise = z.infer<typeof sessionExerciseSchema>;
export type AssessmentPhoto = z.infer<typeof assessmentPhotoSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type SessionRecord = z.infer<typeof sessionRecordSchema>;
export type SessionInput = z.infer<typeof sessionInputSchema>;
