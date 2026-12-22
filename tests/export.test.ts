import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { NotFoundError } from "@/lib/data/errors";
import { createMockData } from "@/lib/data/mock";
import { memoryPhotoStorage } from "@/lib/data/mock/photo-storage";
import { buildSeed, coachId, traineeId } from "@/lib/data/mock/seed";
import { memoryStorage } from "@/lib/data/mock/storage";
import { namePhotos, summarizeExport, toTrainingTable, type Table } from "@/lib/domain/export";
import type { AssessmentPhoto, PrescriptionInput, SessionRecord, Trainee } from "@/lib/domain/schemas";
import { matchesCriteria, type SessionCriteria } from "@/lib/domain/sessions";
import { parseTraineeNos } from "@/lib/domain/trainee-search";
import { escapeFormula, toCsv } from "@/lib/export/csv";
import { FAILURE_FILE, packTrainees, type PackageProgress } from "@/lib/export/package";
import { toXlsx } from "@/lib/export/xlsx";

const NO_RPE = { reps: 10, sets: 2, rpe: null };
const kg = (value: number, rest = NO_RPE as { reps: number; sets: number; rpe: number | null }): PrescriptionInput => ({
  intensity_type: "kg",
  intensity_value: value,
  intensity_text: null,
  ...rest,
});
const bodyweight: PrescriptionInput = {
  intensity_type: "bodyweight",
  intensity_value: null,
  intensity_text: null,
  ...NO_RPE,
};
const band: PrescriptionInput = {
  intensity_type: "other",
  intensity_value: null,
  intensity_text: "紅色彈力帶",
  ...NO_RPE,
};

const photo = (id: string): AssessmentPhoto => ({
  id,
  session_id: "s",
  storage_path: `upload/${id}`,
  uploaded_by: "coach-7",
  created_at: "2026-12-31T00:00:00.000Z",
});

type Row = [exerciseId: string, prescriptions: PrescriptionInput[]];

function session(rows: Row[], overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: "s",
    trainee_id: "t291",
    coach_id: "coach-7",
    trained_on: "2026-12-31",
    class_no: 25,
    note: "狀況良好",
    assessment_text: "重心偏左",
    created_by: "coach-7",
    updated_by: "coach-9",
    created_at: "2026-12-31T00:00:00.000Z",
    updated_at: "2026-12-31T00:00:00.000Z",
    deleted_at: null,
    exercises: rows.map(([exercise_id, prescriptions], position) => ({
      id: `row-${position}`,
      session_id: "s",
      exercise_id,
      position,
      prescriptions: prescriptions.map((prescription, index) => ({
        ...prescription,
        id: `p-${position}-${index}`,
        session_exercise_id: `row-${position}`,
        position: index,
      })),
    })),
    photos: [],
    ...overrides,
  };
}

const names = {
  traineeNo: (id: string) => Number(id.slice(1)),
  profileName: (id: string) => id.replace("coach-", "教練 0"),
  exerciseName: (id: string) => ({ squat: "深蹲", pushup: "伏地挺身" })[id] ?? id,
};

describe("報表欄位", () => {
  it("每一筆「強度 × 次數 × 組數」一列，13 個欄位依序排列", () => {
    const record = session(
      [
        ["squat", [kg(60), kg(65.5, { reps: 8, sets: 1, rpe: 8.5 })]],
        ["pushup", [bodyweight, band]],
      ],
      { photos: [photo("a"), photo("b")] },
    );
    const { columns, rows } = toTrainingTable([record], names);
    expect(columns.map((column) => column.header)).toEqual([
      "學員編號",
      "日期",
      "第幾次上課",
      "教練",
      "動作",
      "強度",
      "單位",
      "次數",
      "組數",
      "RPE",
      "備註",
      "評估表文字",
      "評估表照片數量",
    ]);
    // 教練是上課的教練，不是最後修改的人
    const before = [291, "2026-12-31", 25, "教練 07"];
    const after = ["狀況良好", "重心偏左", 2];
    expect(rows).toEqual([
      [...before, "深蹲", 60, "公斤", 10, 2, null, ...after],
      [...before, "深蹲", 65.5, "公斤", 8, 1, 8.5, ...after],
      [...before, "伏地挺身", "徒手", null, 10, 2, null, ...after],
      [...before, "伏地挺身", "紅色彈力帶", null, 10, 2, null, ...after],
    ]);
  });

  it("沒有動作的上課仍輸出一列；篩選動作時不輸出", () => {
    const record = session([]);
    expect(toTrainingTable([record], names).rows).toEqual([
      [291, "2026-12-31", 25, "教練 07", null, null, null, null, null, null, "狀況良好", "重心偏左", 0],
    ]);
    expect(toTrainingTable([record], names, "squat").rows).toEqual([]);
    expect(summarizeExport([record]).rows).toBe(1);
    expect(summarizeExport([record], "squat").rows).toBe(0);
  });

  it("篩選動作時只留該動作的列", () => {
    const record = session([
      ["squat", [kg(60), kg(65)]],
      ["pushup", [bodyweight]],
    ]);
    expect(toTrainingTable([record], names, "squat").rows.map((row) => row[4])).toEqual(["深蹲", "深蹲"]);
  });
});

describe("篩選結果", () => {
  const store = () => createMockData(memoryStorage(), memoryPhotoStorage()).store;
  const T7 = traineeId(7);
  const T291 = traineeId(291);

  it("學員：一位、多位、全部；沒有選學員時不符合任何紀錄", async () => {
    const data = store();
    expect(await data.summarizeSessions({ traineeIds: [T291] })).toMatchObject({ rows: 211, sessions: 36, trainees: 1 });
    expect(await data.summarizeSessions({ traineeIds: [T291, T7] })).toMatchObject({
      rows: 389,
      sessions: 69,
      trainees: 2,
      photos: 45,
    });
    expect(await data.summarizeSessions({})).toMatchObject({ rows: 9005, sessions: 1590, trainees: 320 });
    expect(await data.summarizeSessions({ traineeIds: [] })).toEqual({ rows: 0, sessions: 0, trainees: 0, photos: 0 });
  });

  it("筆數和檔案列數一致，而且每一列都符合全部條件", async () => {
    const data = store();
    const all = buildSeed().sessions;
    const exerciseId = all.find((record) => record.trainee_id === T291 && record.trained_on === "2026-12-21")!
      .exercises[0]!.exercise_id;
    const cases: SessionCriteria[] = [
      {},
      { traineeIds: [T291, T7] },
      { coachId: coachId(17) },
      { exerciseId },
      { from: "2026-12-01", to: "2026-12-14" },
      { traineeIds: [T291], from: "2026-10-01", to: "2026-12-21", coachId: coachId(17), exerciseId },
    ];
    const plain = { traineeNo: names.traineeNo, profileName: (id: string) => id, exerciseName: (id: string) => id };
    for (const criteria of cases) {
      const sessions = all.filter((record) => matchesCriteria(record, criteria));
      const { rows } = toTrainingTable(sessions, plain, criteria.exerciseId);
      expect(rows.length).toBeGreaterThan(0);
      expect((await data.summarizeSessions(criteria)).rows).toBe(rows.length);
      for (const row of rows) {
        const date = String(row[1]);
        if (criteria.from) expect(date >= criteria.from && date <= criteria.to!).toBe(true);
        if (criteria.coachId) expect(row[3]).toBe(criteria.coachId);
        if (criteria.exerciseId) expect(row[4]).toBe(criteria.exerciseId);
      }
      expect(sessions.every((record) => !criteria.traineeIds || criteria.traineeIds.includes(record.trainee_id))).toBe(
        true,
      );
    }
  });

  it("已刪除的紀錄不計入", async () => {
    const { store: data, demo } = createMockData(memoryStorage(), memoryPhotoStorage());
    demo.setRole("admin");
    const latest = (await data.listSessions({ traineeId: T291 })).items[0]!;
    await data.deleteSession(latest.id);
    expect((await data.summarizeSessions({ traineeIds: [T291] })).sessions).toBe(35);
  });
});

describe("輸入多個編號", () => {
  it("逗號、頓號、空白都能分開，全形也可以，重複的只留一個", () => {
    expect(parseTraineeNos(" 291，7、１２８  007\n291")).toEqual({ nos: [291, 7, 128], invalid: [] });
    expect(parseTraineeNos("0, 12a, -3, 1.5, 1e3")).toEqual({ nos: [], invalid: ["0", "12a", "-3", "1.5", "1e3"] });
    expect(parseTraineeNos(" , ")).toEqual({ nos: [], invalid: [] });
  });
});

const table = (...cells: Table["rows"][number]): Table => ({
  columns: cells.map((_, index) => ({ header: `欄${index + 1}`, width: 10 })),
  rows: [cells],
});

describe("CSV", () => {
  const text = (value: Table) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(toCsv(value));

  it("開頭是 UTF-8 BOM", () => {
    expect([...toCsv(table("中文")).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(text(table("中文", 62.5, null))).toBe("\uFEFF欄1,欄2,欄3\r\n中文,62.5,\r\n");
  });

  it("=、+、-、@ 開頭的文字前面加單引號，包含前面有空白和全形符號", () => {
    for (const formula of ["=1+1", "+886", "-膝蓋不適", "@SUM(A1)", " =1", "\t=1", "\n=1", "＝1", "＋1", "－1", "＠A"]) {
      expect(escapeFormula(formula)).toBe(`'${formula}`);
    }
    for (const safe of ["深蹲", "60-65 公斤", "a=1", "", "'=1"]) expect(escapeFormula(safe)).toBe(safe);
  });

  it("數字不加單引號；逗號、引號、換行不會弄亂欄位", () => {
    expect(text(table(-1, '他說"好",繼續', '=HYPERLINK("x","y")', "第一行\n第二行"))).toContain(
      `\r\n-1,"他說""好"",繼續","'=HYPERLINK(""x"",""y"")","第一行\n第二行"\r\n`,
    );
  });
});

describe("Excel", () => {
  const sheet = (value: Table) => strFromU8(unzipSync(toXlsx(value, "訓練紀錄"))["xl/worksheets/sheet1.xml"]!);

  it("數字存成數字，日期存成日期，空白存成空格", () => {
    const xml = sheet({
      columns: [
        { header: "強度", width: 10 },
        { header: "日期", width: 10, isDate: true },
        { header: "RPE", width: 10 },
      ],
      rows: [[62.5, "2026-12-31", null]],
    });
    // 2026-12-31 是 Excel 的第 46387 天
    expect(xml).toContain('<row><c s="0"><v>62.5</v></c><c s="1"><v>46387</v></c><c/></row>');
  });

  it("公式開頭的文字存成文字，內容不變", () => {
    const xml = sheet(table("=1+1", "-膝蓋不適"));
    expect(xml).toContain('<c t="inlineStr" s="0"><is><t xml:space="preserve">=1+1</t></is></c>');
    expect(xml).toContain(">-膝蓋不適<");
    expect(xml).not.toContain("<f>");
  });

  it("特殊符號和控制字元不會讓檔案損壞，太長的文字會標示省略", () => {
    expect(sheet(table("<a> & b\u0000\u000B_x0041_"))).toContain(">&lt;a&gt; &amp; b_x005F_x0041_<");
    const long = sheet(table("長".repeat(40_000))).match(/長+[^<]*/)![0];
    expect(long.length).toBe(32_767);
    expect(long.endsWith("…（內容太長，後面省略）")).toBe(true);
  });
});

describe("學員資料打包", () => {
  const trainee = (no: number): Trainee => ({
    id: `t${no}`,
    trainee_no: no,
    is_active: true,
    created_at: "2025-01-01T00:00:00.000Z",
  });
  const photos = { photos: [photo("a"), photo("b")] };
  const records: Record<string, SessionRecord[]> = {
    t291: [
      session([["squat", [kg(60)]]], { id: "new", photos: [photo("c")] }),
      session([["squat", [kg(60)]]], { id: "old", ...photos }),
      session([], { id: "older", trained_on: "2026-12-28", class_no: 24, photos: [photo("d")] }),
    ],
    t7: [],
  };

  function pack(overrides: Partial<Parameters<typeof packTrainees>[0]> = {}) {
    const progress: PackageProgress[] = [];
    const result = packTrainees({
      trainees: [trainee(291), trainee(7)],
      names,
      loadSessions: async (id) => records[id]!,
      loadPhoto: async ({ id }) => new Blob([`照片 ${id}`]),
      signal: new AbortController().signal,
      onProgress: (next) => progress.push(next),
      ...overrides,
    });
    return { result, progress };
  }
  const unzip = async (zip: Blob) => unzipSync(new Uint8Array(await zip.arrayBuffer()));

  it("同一天相同次數的照片編號接續，不互相覆蓋", () => {
    expect(namePhotos(records.t291!).map(({ photo: { id }, fileName }) => [id, fileName])).toEqual([
      ["d", "2026-12-28_第24次_1.jpg"],
      ["a", "2026-12-31_第25次_1.jpg"],
      ["b", "2026-12-31_第25次_2.jpg"],
      ["c", "2026-12-31_第25次_3.jpg"],
    ]);
  });

  it("每位學員一個資料夾，沒有失敗時不附失敗清單", async () => {
    const { result, progress } = pack();
    const { zip, photosSaved, photosFailed } = await result;
    const files = await unzip(zip);
    expect(Object.keys(files).sort()).toEqual(
      [
        "學員 291/訓練紀錄.xlsx",
        "學員 291/評估表照片/",
        "學員 291/評估表照片/2026-12-28_第24次_1.jpg",
        "學員 291/評估表照片/2026-12-31_第25次_1.jpg",
        "學員 291/評估表照片/2026-12-31_第25次_2.jpg",
        "學員 291/評估表照片/2026-12-31_第25次_3.jpg",
        "學員 7/訓練紀錄.xlsx",
        "學員 7/評估表照片/",
      ].sort(),
    );
    expect(strFromU8(files["學員 291/評估表照片/2026-12-31_第25次_3.jpg"]!)).toBe("照片 c");
    const xlsx = unzipSync(files["學員 291/訓練紀錄.xlsx"]!);
    expect(strFromU8(xlsx["xl/worksheets/sheet1.xml"]!)).toContain("重心偏左");
    expect([photosSaved, photosFailed]).toEqual([4, 0]);
    expect(progress.at(-1)).toEqual({
      traineeIndex: 2,
      traineeNo: 7,
      traineeCount: 2,
      photosDone: 4,
      photosTotal: 4,
      photosFailed: 0,
    });
  });

  it("單張照片失敗時繼續，並附上失敗清單", async () => {
    const { result } = pack({
      loadPhoto: async ({ id }) => {
        if (id === "a") throw new NotFoundError("找不到這張照片");
        if (id === "c") throw new Error("壞掉");
        return new Blob([id]);
      },
    });
    const { zip, photosSaved, photosFailed } = await result;
    const files = await unzip(zip);
    expect([photosSaved, photosFailed]).toEqual([2, 2]);
    expect(files["學員 291/評估表照片/2026-12-31_第25次_1.jpg"]).toBeUndefined();
    expect(files["學員 291/評估表照片/2026-12-31_第25次_2.jpg"]).toBeDefined();
    expect(new TextDecoder().decode(files[FAILURE_FILE]).split("\r\n")).toEqual([
      "學員編號,日期,第幾次上課,照片檔名,原因",
      "291,2026-12-31,25,2026-12-31_第25次_1.jpg,找不到照片檔案",
      "291,2026-12-31,25,2026-12-31_第25次_3.jpg,照片無法讀取",
      "",
    ]);
  });

  it("取消後停止，不會當成照片失敗", async () => {
    const controller = new AbortController();
    const loaded: string[] = [];
    const { result } = pack({
      signal: controller.signal,
      loadPhoto: async ({ id }, signal) => {
        loaded.push(id);
        if (id === "a") controller.abort();
        signal.throwIfAborted();
        return new Blob([id]);
      },
    });
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(loaded).toEqual(["d", "a"]);
  });

  it("讀不到訓練紀錄時整個停止", async () => {
    const { result } = pack({ loadSessions: () => Promise.reject(new Error("斷線")) });
    await expect(result).rejects.toThrow("斷線");
  });
});
