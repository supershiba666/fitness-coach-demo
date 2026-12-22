import { Zip, ZipPassThrough } from "fflate";
import { NotFoundError } from "@/lib/data/errors";
import { namePhotos, toTrainingTable, type Cell, type Column, type ExportNames } from "@/lib/domain/export";
import type { AssessmentPhoto, SessionRecord, Trainee } from "@/lib/domain/schemas";
import { toCsv } from "./csv";
import { toXlsx } from "./xlsx";

export const FAILURE_FILE = "失敗清單.csv";

const FAILURE_COLUMNS: readonly Column[] = ["學員編號", "日期", "第幾次上課", "照片檔名", "原因"].map((header) => ({
  header,
  width: 16,
}));

export type PackageProgress = {
  /** 目前第幾位，從 1 開始 */
  traineeIndex: number;
  traineeNo: number;
  traineeCount: number;
  photosDone: number;
  photosTotal: number;
  photosFailed: number;
};

export type PackageResult = { zip: Blob; photosSaved: number; photosFailed: number };

type PackageOptions = {
  trainees: Trainee[];
  names: Omit<ExportNames, "traineeNo">;
  /** 一位學員的所有紀錄，最新在最前面 */
  loadSessions: (traineeId: string) => Promise<SessionRecord[]>;
  /** 讀出一張 JPEG */
  loadPhoto: (photo: AssessmentPhoto, signal: AbortSignal) => Promise<Blob>;
  signal: AbortSignal;
  onProgress: (progress: PackageProgress) => void;
};

/** 邊處理邊寫入 ZIP。每一段交給瀏覽器以 Blob 保管，不把全部照片留在記憶體。 */
function createZip() {
  const parts: Blob[] = [];
  let failure: Error | null = null;
  const zip = new Zip((error, chunk) => {
    if (error) failure = error;
    else parts.push(new Blob([new Uint8Array(chunk)]));
  });
  return {
    /** 照片和 xlsx 都已壓縮過，直接存放比較快。path 以 / 結尾是空資料夾。 */
    add(path: string, bytes: Uint8Array = new Uint8Array()) {
      const file = new ZipPassThrough(path);
      zip.add(file);
      file.push(bytes, true);
    },
    finish(): Blob {
      zip.end();
      if (failure) throw failure;
      return new Blob(parts, { type: "application/zip" });
    },
  };
}

/**
 * 每位學員一個資料夾：訓練紀錄.xlsx 和「評估表照片」。
 * 單張照片失敗時記在失敗清單並繼續；讀不到訓練紀錄時整個停止，避免拿到不完整的檔案。
 * 取消時丟出 signal 的原因。
 */
export async function packTrainees(options: PackageOptions): Promise<PackageResult> {
  const { trainees, names, loadSessions, loadPhoto, signal, onProgress } = options;

  const folders: { trainee: Trainee; sessions: SessionRecord[] }[] = [];
  for (const trainee of trainees) {
    signal.throwIfAborted();
    folders.push({ trainee, sessions: await loadSessions(trainee.id) });
  }

  const zip = createZip();
  const failures: Cell[][] = [];
  const photosTotal = folders.reduce(
    (total, { sessions }) => sessions.reduce((sum, session) => sum + session.photos.length, total),
    0,
  );
  let photosDone = 0;

  for (const [index, { trainee, sessions }] of folders.entries()) {
    signal.throwIfAborted();
    const report = () =>
      onProgress({
        traineeIndex: index + 1,
        traineeNo: trainee.trainee_no,
        traineeCount: trainees.length,
        photosDone,
        photosTotal,
        photosFailed: failures.length,
      });
    report();

    const folder = `學員 ${trainee.trainee_no}/`;
    const table = toTrainingTable(sessions, { ...names, traineeNo: () => trainee.trainee_no });
    zip.add(`${folder}訓練紀錄.xlsx`, toXlsx(table, "訓練紀錄"));
    zip.add(`${folder}評估表照片/`);

    for (const { session, photo, fileName } of namePhotos(sessions)) {
      try {
        const image = await loadPhoto(photo, signal);
        const bytes = new Uint8Array(await image.arrayBuffer());
        signal.throwIfAborted();
        zip.add(`${folder}評估表照片/${fileName}`, bytes);
      } catch (error) {
        signal.throwIfAborted();
        const reason = error instanceof NotFoundError ? "找不到照片檔案" : "照片無法讀取";
        failures.push([trainee.trainee_no, session.trained_on, session.class_no, fileName, reason]);
      }
      photosDone++;
      report();
    }
  }

  if (failures.length > 0) zip.add(FAILURE_FILE, toCsv({ columns: FAILURE_COLUMNS, rows: failures }));
  return { zip: zip.finish(), photosSaved: photosTotal - failures.length, photosFailed: failures.length };
}
