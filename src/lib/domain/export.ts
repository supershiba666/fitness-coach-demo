import type { PrescriptionInput, SessionRecord } from "./schemas";

/** 學員資料打包一次最多幾位 */
export const MAX_PACKAGE_TRAINEES = 50;

export type Cell = string | number | null;

export type Column = {
  header: string;
  /** Excel 的欄寬，約等於幾個半形字 */
  width: number;
  /** 內容是 YYYY-MM-DD，在 Excel 裡存成真正的日期 */
  isDate?: boolean;
};

export type Table = { columns: readonly Column[]; rows: Cell[][] };

export const TRAINING_COLUMNS: readonly Column[] = [
  { header: "學員編號", width: 10 },
  { header: "日期", width: 12, isDate: true },
  { header: "第幾次上課", width: 12 },
  { header: "教練", width: 12 },
  { header: "動作", width: 20 },
  { header: "強度", width: 14 },
  { header: "單位", width: 8 },
  { header: "次數", width: 8 },
  { header: "組數", width: 8 },
  { header: "RPE", width: 8 },
  { header: "備註", width: 36 },
  { header: "評估表文字", width: 48 },
  { header: "評估表照片數量", width: 16 },
];

export type ExportNames = {
  traineeNo: (id: string) => number | null;
  profileName: (id: string) => string;
  exerciseName: (id: string) => string;
};

/** 公斤是可以計算的數字；徒手和其他強度是文字，沒有單位 */
function intensityCells(prescription: PrescriptionInput): [intensity: Cell, unit: Cell] {
  switch (prescription.intensity_type) {
    case "kg":
      return [prescription.intensity_value, "公斤"];
    case "bodyweight":
      return ["徒手", null];
    case "other":
      return [prescription.intensity_text, null];
  }
}

/** 要匯出的「強度 × 次數 × 組數」。篩選動作時只留該動作。 */
function selectPrescriptions(session: SessionRecord, exerciseId?: string) {
  return session.exercises
    .filter((row) => !exerciseId || row.exercise_id === exerciseId)
    .flatMap((row) => row.prescriptions.map((prescription) => ({ exerciseId: row.exercise_id, prescription })));
}

/** 只寫了備註或評估表、沒有動作的上課也要輸出，否則內容會不見 */
const isWithoutExercises = (session: SessionRecord, exerciseId?: string) =>
  !exerciseId && session.exercises.length === 0;

/** 每一筆「強度 × 次數 × 組數」一列。備註和評估表屬於整次上課，所以每列都重複。 */
export function toTrainingTable(sessions: SessionRecord[], names: ExportNames, exerciseId?: string): Table {
  const rows = sessions.flatMap((session) => {
    const row = (training: Cell[]): Cell[] => [
      names.traineeNo(session.trainee_id),
      session.trained_on,
      session.class_no,
      names.profileName(session.coach_id),
      ...training,
      session.note,
      session.assessment_text,
      session.photos.length,
    ];
    if (isWithoutExercises(session, exerciseId)) return [row([null, null, null, null, null, null])];
    return selectPrescriptions(session, exerciseId).map(({ exerciseId: id, prescription }) =>
      row([
        names.exerciseName(id),
        ...intensityCells(prescription),
        prescription.reps,
        prescription.sets,
        prescription.rpe,
      ]),
    );
  });
  return { columns: TRAINING_COLUMNS, rows };
}

/** rows 和 toTrainingTable 的列數相同 */
export type ExportSummary = { rows: number; sessions: number; trainees: number; photos: number };

export function summarizeExport(sessions: SessionRecord[], exerciseId?: string): ExportSummary {
  const sum = (count: (session: SessionRecord) => number) =>
    sessions.reduce((total, session) => total + count(session), 0);
  return {
    rows: sum((session) =>
      isWithoutExercises(session, exerciseId) ? 1 : selectPrescriptions(session, exerciseId).length,
    ),
    sessions: sessions.length,
    trainees: new Set(sessions.map((session) => session.trainee_id)).size,
    photos: sum((session) => session.photos.length),
  };
}

export type NamedPhoto = { session: SessionRecord; photo: SessionRecord["photos"][number]; fileName: string };

/**
 * 照片檔名，例如 2026-12-31_第25次_1.jpg。sessions 是同一位學員的紀錄，最新在最前面。
 * 同一天有兩筆相同次數的上課時編號接續，才不會互相覆蓋。
 */
export function namePhotos(sessions: SessionRecord[]): NamedPhoto[] {
  const counts = new Map<string, number>();
  return sessions.toReversed().flatMap((session) =>
    session.photos.map((photo) => {
      const prefix = `${session.trained_on}_第${session.class_no}次`;
      const count = (counts.get(prefix) ?? 0) + 1;
      counts.set(prefix, count);
      return { session, photo, fileName: `${prefix}_${count}.jpg` };
    }),
  );
}
