import { describe, expect, it } from "vitest";
import { createDrafts, type SessionDraft } from "@/lib/data/drafts";
import { buildSeed } from "@/lib/data/mock/seed";
import { memoryStorage } from "@/lib/data/mock/storage";
import {
  blankSessionForm,
  copySets,
  emptyExercise,
  emptySet,
  isSameForm,
  isSameSets,
  overwriteInput,
  parseSessionForm,
  toSessionForm,
  type SessionForm,
  type SetForm,
} from "@/lib/domain/session-form";

const session = buildSeed().sessions.find((item) => item.id === "session-291-36")!;
const form = toSessionForm(session);

const withSet = (changes: Partial<SetForm>): SessionForm => ({
  ...form,
  exercises: [{ key: "row", exerciseId: "exercise-1", sets: [{ ...emptySet(), key: "set", ...changes }] }],
});

function parsed(value: SessionForm) {
  const result = parseSessionForm(value, { today: "2026-12-22" });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.input;
}
function errors(value: SessionForm) {
  const result = parseSessionForm(value, { today: "2026-12-22" });
  return result.ok ? [] : result.errors;
}

describe("編輯表單", () => {
  it("沒有修改時，轉出來的內容和原紀錄相同", () => {
    const input = parsed(form);
    expect(input).toMatchObject({ coach_id: session.coach_id, class_no: session.class_no, note: session.note });
    const values = (rows: typeof input.exercises | typeof session.exercises) =>
      rows.map((row) => [row.exercise_id, row.prescriptions.map((p) => [p.intensity_value, p.reps, p.sets, p.rpe])]);
    expect(values(input.exercises)).toEqual(values(session.exercises));
  });

  it("忽略完全空白的動作和重量", () => {
    const first = form.exercises[0]!;
    const input = parsed({
      ...form,
      exercises: [emptyExercise(), { ...first, sets: [...first.sets, emptySet()] }, emptyExercise()],
    });
    expect(input.exercises).toHaveLength(1);
    expect(input.exercises[0]!.prescriptions).toHaveLength(first.sets.length);
  });

  it("接受小數、全形數字和 0.5 一級的 RPE", () => {
    const input = parsed(withSet({ intensity: "６２.5", reps: "10", sets: "3", rpe: "8.5" }));
    expect(input.exercises[0]!.prescriptions[0]).toMatchObject({ intensity_value: 62.5, reps: 10, sets: 3, rpe: 8.5 });
  });

  it("徒手不需要強度，其他要填說明", () => {
    const input = parsed(withSet({ intensityType: "bodyweight", reps: "15", sets: "3" }));
    expect(input.exercises[0]!.prescriptions[0]).toMatchObject({ intensity_value: null, intensity_text: null });
    expect(errors(withSet({ intensityType: "other", reps: "15", sets: "3" }))).toEqual([
      { field: "set.intensity", message: "請填寫強度" },
    ]);
  });

  it("錯誤會指出是哪個動作的哪個欄位", () => {
    const broken = withSet({ intensity: "60", reps: "1.5", sets: "", rpe: "8.3" });
    expect(errors({ ...broken, exercises: [emptyExercise(), ...broken.exercises], classNo: "0" })).toEqual(
      expect.arrayContaining([
        { field: "classNo", message: "第幾次上課必須大於 0" },
        { field: "set.reps", message: "次數必須是整數" },
        { field: "set.sets", message: "請填寫組數" },
        { field: "set.rpe", message: "RPE 每 0.5 一級" },
      ]),
    );
    const noExercise = withSet({ intensity: "60", reps: "10", sets: "3" });
    noExercise.exercises[0]!.exerciseId = "";
    expect(errors(noExercise)).toEqual([{ field: "row", message: "請選擇動作" }]);
  });

  it("只選動作時，列出缺少的每一項；重量不是數字時說明原因", () => {
    expect(errors(withSet({})).map((error) => error.message)).toEqual(["請填寫重量", "請填寫次數", "請填寫組數"]);
    expect(errors(withSet({ intensity: "六十", reps: "10", sets: "3" }))).toEqual([
      { field: "set.intensity", message: "重量必須是數字" },
    ]);
  });

  it("日期可以是今天或過去，不能是未來", () => {
    expect(errors({ ...form, trainedOn: "2026-12-22" })).toEqual([]);
    expect(errors({ ...form, trainedOn: "2026-12-23" })).toEqual([
      { field: "trainedOn", message: "日期不能晚於今天" },
    ]);
    expect(errors({ ...form, trainedOn: "" })).toEqual([{ field: "trainedOn", message: "請選擇日期" }]);
  });

  it("新的課表整張空白時不能儲存，只有備註可以", () => {
    const blank = blankSessionForm("coach", "2026-12-22", 37);
    const parse = (value: SessionForm) => parseSessionForm(value, { today: "2026-12-22", requireContent: true });
    expect(blank.exercises).toHaveLength(6);
    expect(parse(blank)).toEqual({ ok: false, errors: [{ field: "form", message: "還沒有填寫內容" }] });
    expect(parse({ ...blank, note: "只做評估" })).toMatchObject({ ok: true, input: { class_no: 37, exercises: [] } });
  });

  it("比較內容時忽略空白列，但順序不同算有修改", () => {
    expect(isSameForm({ ...form, exercises: [...form.exercises, emptyExercise()] }, form)).toBe(true);
    expect(isSameForm({ ...form, exercises: [...form.exercises].reverse() }, form)).toBe(false);
  });

  it("帶入上次的內容時不帶 RPE", () => {
    const prescriptions = session.exercises.flatMap((row) => row.prescriptions);
    expect(prescriptions.some((prescription) => prescription.rpe !== null)).toBe(true);
    const copied = copySets(prescriptions);
    expect(copied.every((set) => set.rpe === "")).toBe(true);
    expect(isSameSets(copied, form.exercises.flatMap((row) => row.sets))).toBe(true);
  });

  it("覆蓋別人的更新時，教練不會改掉上課教練，管理者可以", () => {
    const input = parsed(form);
    const latest = { coach_id: "profile-coach-07" };
    expect(overwriteInput("coach", input, latest).coach_id).toBe("profile-coach-07");
    expect(overwriteInput("admin", input, latest).coach_id).toBe(input.coach_id);
  });
});

describe("草稿", () => {
  const draft: SessionDraft = {
    sessionId: session.id,
    traineeId: session.trainee_id,
    baseUpdatedAt: session.updated_at,
    trainedOn: session.trained_on,
    classNo: session.class_no,
    form: { ...form, note: "寫到一半" },
  };

  it("存入後可以還原，每個帳號和學員分開", () => {
    const storage = memoryStorage();
    createDrafts(storage, "t:").save("a", draft);
    const drafts = createDrafts(storage, "t:");
    expect(drafts.get("a", session.id)).toEqual(draft);
    expect(isSameForm(drafts.get("a", session.id)!.form, form)).toBe(false);
    expect(drafts.list("a", session.trainee_id)).toEqual([draft]);
    expect(drafts.list("a", "trainee-1")).toEqual([]);
    expect(drafts.list("b", session.trainee_id)).toEqual([]);
    drafts.remove("a", session.id);
    expect(drafts.get("a", session.id)).toBeNull();
  });

  it("本次上課的草稿依帳號和學員分開，也不會混進編輯草稿", () => {
    const drafts = createDrafts(memoryStorage(), "t:");
    const first = { id: "new-1", traineeId: "trainee-291", classNoEdited: false, form };
    drafts.saveNew("a", first);
    drafts.saveNew("a", { ...first, id: "new-2", traineeId: "trainee-7" });
    expect(drafts.getNew("a", "trainee-291")).toEqual(first);
    expect(drafts.getNew("a", "trainee-7")?.id).toBe("new-2");
    expect(drafts.getNew("b", "trainee-291")).toBeNull();
    expect(drafts.list("a", "trainee-291")).toEqual([]);
    drafts.removeNew("a", "trainee-291");
    expect(drafts.getNew("a", "trainee-291")).toBeNull();
    expect(drafts.getNew("a", "trainee-7")).not.toBeNull();
  });

  it("內容損壞時當作沒有草稿", () => {
    const storage = memoryStorage();
    storage.setItem(`t:draft:a:session:${session.id}`, "{}");
    expect(createDrafts(storage, "t:").get("a", session.id)).toBeNull();
  });
});
