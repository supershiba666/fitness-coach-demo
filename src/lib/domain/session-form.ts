import { z } from "zod";
import { can } from "./permissions";
import { sessionInputSchema, type Prescription, type PrescriptionInput, type Role, type SessionInput, type SessionRecord } from "./schemas";

/** 填寫中的內容。數字先保留使用者輸入的文字，儲存時才轉換和驗證。 */
const setFormSchema = z.object({
  key: z.string(),
  intensityType: z.enum(["kg", "bodyweight", "other"]),
  intensity: z.string(),
  reps: z.string(),
  sets: z.string(),
  rpe: z.string(),
});

const exerciseFormSchema = z.object({
  key: z.string(),
  exerciseId: z.string(),
  sets: z.array(setFormSchema).min(1),
});

export const sessionFormSchema = z.object({
  coachId: z.string(),
  trainedOn: z.string(),
  classNo: z.string(),
  note: z.string(),
  assessmentText: z.string(),
  exercises: z.array(exerciseFormSchema),
  // 加入照片功能之前存的草稿沒有這兩項
  addedPhotoIds: z.array(z.string()).default([]),
  removedPhotoIds: z.array(z.string()).default([]),
});

export type SetForm = z.infer<typeof setFormSchema>;
export type ExerciseForm = z.infer<typeof exerciseFormSchema>;
export type SessionForm = z.infer<typeof sessionFormSchema>;

export type FormError = {
  /** 有錯的欄位：欄位名稱、「動作的 key」、「強度的 key.欄位名稱」，或代表整張表單的 form */
  field: string;
  message: string;
};

export type FormResult = { ok: true; input: SessionInput } | { ok: false; errors: FormError[] };

/** 紙本表單的列數 */
export const DEFAULT_ROWS = 6;

export function emptySet(intensityType: SetForm["intensityType"] = "kg"): SetForm {
  return { key: crypto.randomUUID(), intensityType, intensity: "", reps: "", sets: "", rpe: "" };
}

export function emptyExercise(): ExerciseForm {
  return { key: crypto.randomUUID(), exerciseId: "", sets: [emptySet()] };
}

/** 不足預設列數時補上空白列 */
export function padRows(exercises: ExerciseForm[]): ExerciseForm[] {
  const missing = Math.max(0, DEFAULT_ROWS - exercises.length);
  return [...exercises, ...Array.from({ length: missing }, emptyExercise)];
}

export function blankSessionForm(coachId: string, trainedOn: string, classNo: number): SessionForm {
  return {
    coachId,
    trainedOn,
    classNo: String(classNo),
    note: "",
    assessmentText: "",
    exercises: padRows([]),
    addedPhotoIds: [],
    removedPhotoIds: [],
  };
}

function toSetForm(prescription: Prescription): SetForm {
  return {
    key: prescription.id,
    intensityType: prescription.intensity_type,
    intensity: String(prescription.intensity_value ?? prescription.intensity_text ?? ""),
    reps: String(prescription.reps),
    sets: String(prescription.sets),
    rpe: prescription.rpe === null ? "" : String(prescription.rpe),
  };
}

/** 帶入上次的強度、次數、組數。RPE 是當天的感受，不帶入。 */
export function copySets(prescriptions: Prescription[]): SetForm[] {
  return prescriptions.map((prescription) => ({ ...toSetForm(prescription), key: crypto.randomUUID(), rpe: "" }));
}

export function toSessionForm(session: SessionRecord): SessionForm {
  return {
    coachId: session.coach_id,
    trainedOn: session.trained_on,
    classNo: String(session.class_no),
    note: session.note,
    assessmentText: session.assessment_text,
    exercises: session.exercises.map((exercise) => ({
      key: exercise.id,
      exerciseId: exercise.exercise_id,
      sets: exercise.prescriptions.map(toSetForm),
    })),
    addedPhotoIds: [],
    removedPhotoIds: [],
  };
}

/** 空白或不是數字時是 NaN，交給驗證規則產生錯誤訊息；全形數字也接受 */
function toNumber(text: string): number {
  const trimmed = text.normalize("NFKC").trim();
  return trimmed === "" ? NaN : Number(trimmed);
}

export const isBlankSet = (set: SetForm) => ![set.intensity, set.reps, set.sets, set.rpe].some((text) => text.trim());
export const isBlankExercise = (exercise: ExerciseForm) => !exercise.exerciseId && exercise.sets.every(isBlankSet);

function toPrescription(set: SetForm): PrescriptionInput {
  const volume = {
    reps: toNumber(set.reps),
    sets: toNumber(set.sets),
    rpe: set.rpe.trim() === "" ? null : toNumber(set.rpe),
  };
  switch (set.intensityType) {
    case "kg":
      return { intensity_type: "kg", intensity_value: toNumber(set.intensity), intensity_text: null, ...volume };
    case "bodyweight":
      return { intensity_type: "bodyweight", intensity_value: null, intensity_text: null, ...volume };
    case "other":
      return { intensity_type: "other", intensity_value: null, intensity_text: set.intensity, ...volume };
  }
}

const SET_FIELDS: Record<string, string> = {
  intensity_value: "intensity",
  intensity_text: "intensity",
  reps: "reps",
  sets: "sets",
  rpe: "rpe",
};
const SESSION_FIELDS: Record<string, string> = { coach_id: "coachId", trained_on: "trainedOn", class_no: "classNo" };

const BLANK_MESSAGES = { reps: "請填寫次數", sets: "請填寫組數" } as const;

/** 空白的欄位說明缺少什麼；有填但不正確時，用驗證規則的說明。 */
function describeSetError(set: SetForm, name: string, message: string): string {
  if (name === "intensity" && !set.intensity.trim()) return set.intensityType === "kg" ? "請填寫重量" : "請填寫強度";
  if ((name === "reps" || name === "sets") && !set[name].trim()) return BLANK_MESSAGES[name];
  return name === "intensity" && set.intensityType === "kg" && Number.isNaN(toNumber(set.intensity))
    ? "重量必須是數字"
    : message;
}

type ParseOptions = {
  /** 今天的日期；上課日期不能比它晚 */
  today: string;
  /** 新的課表至少要有動作、備註或評估表其中一項 */
  requireContent?: boolean;
};

/** 轉成要儲存的內容。完全空白的列會忽略。 */
export function parseSessionForm(form: SessionForm, { today, requireContent }: ParseOptions): FormResult {
  const rows = form.exercises.flatMap((exercise) => {
    if (isBlankExercise(exercise)) return [];
    const filled = exercise.sets.filter((set) => !isBlankSet(set));
    return [{ exercise, sets: filled.length > 0 ? filled : exercise.sets.slice(0, 1) }];
  });

  const result = sessionInputSchema.safeParse({
    coach_id: form.coachId,
    trained_on: form.trainedOn,
    class_no: toNumber(form.classNo),
    note: form.note.trim(),
    assessment_text: form.assessmentText.trim(),
    exercises: rows.map(({ exercise, sets }) => ({
      exercise_id: exercise.exerciseId,
      prescriptions: sets.map(toPrescription),
    })),
    added_photo_ids: form.addedPhotoIds,
    removed_photo_ids: form.removedPhotoIds,
  } satisfies SessionInput);
  const extraErrors: FormError[] = [];
  if (form.trainedOn > today) extraErrors.push({ field: "trainedOn", message: "日期不能晚於今天" });
  const hasContent = rows.length > 0 || form.note.trim() || form.assessmentText.trim() || form.addedPhotoIds.length > 0;
  if (requireContent && !hasContent) {
    extraErrors.push({ field: "form", message: "還沒有填寫內容" });
  }
  if (result.success) {
    return extraErrors.length > 0 ? { ok: false, errors: extraErrors } : { ok: true, input: result.data };
  }

  const errors = result.error.issues.map(({ path, message }): FormError => {
    const [name, rowIndex, part, setIndex, setField] = path;
    const row = name === "exercises" ? rows[Number(rowIndex)] : undefined;
    if (!row) {
      const field = SESSION_FIELDS[String(name)] ?? String(name);
      return { field, message: field === "classNo" && !form.classNo.trim() ? "請填寫第幾次上課" : message };
    }
    const set = part === "prescriptions" ? row.sets[Number(setIndex)] : undefined;
    if (!set) return { field: row.exercise.key, message };
    const setName = SET_FIELDS[String(setField)] ?? "intensity";
    return { field: `${set.key}.${setName}`, message: describeSetError(set, setName, message) };
  });
  return { ok: false, errors: [...extraErrors, ...errors] };
}

/** 內容和原本不同才需要存草稿或儲存。空白列不算內容。 */
export function isSameForm(a: SessionForm, b: SessionForm): boolean {
  const content = (form: SessionForm) =>
    JSON.stringify({
      ...form,
      exercises: form.exercises
        .filter((exercise) => !isBlankExercise(exercise))
        .map(({ exerciseId, sets }) => ({ exerciseId, sets: sets.map((set) => ({ ...set, key: "" })) })),
    });
  return content(a) === content(b);
}

/** 強度、次數、組數都相同；不比較 RPE */
export function isSameSets(a: SetForm[], b: SetForm[]): boolean {
  const content = (sets: SetForm[]) => JSON.stringify(sets.map((set) => ({ ...set, key: "", rpe: "" })));
  return content(a) === content(b);
}

/**
 * 用自己的內容覆蓋別人剛更新的紀錄時，要送出的內容。
 * 不能更改上課教練的身分，沿用最新紀錄的教練，避免把管理者剛改的教練改回去。
 */
export function overwriteInput(role: Role, input: SessionInput, latest: Pick<SessionRecord, "coach_id">): SessionInput {
  return can(role, "changeSessionCoach") ? input : { ...input, coach_id: latest.coach_id };
}
