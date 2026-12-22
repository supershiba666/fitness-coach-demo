import { data, listAll } from "@/lib/data";
import type { ExportNames } from "@/lib/domain/export";
import type { AssessmentPhoto, SessionRecord, Trainee } from "@/lib/domain/schemas";
import type { SessionCriteria } from "@/lib/domain/sessions";
import { compressPhoto } from "@/lib/photos/compress";
import { packTrainees, type PackageProgress, type PackageResult } from "./package";

export { toCsv } from "./csv";
export { toXlsx } from "./xlsx";
export { FAILURE_FILE, type PackageProgress, type PackageResult } from "./package";

/** 符合條件的全部紀錄，最新在最前面 */
export async function loadSessions(criteria: SessionCriteria): Promise<SessionRecord[]> {
  const sessions = await listAll((page) => data.listSessions({ ...criteria, ...page }));
  // 分頁讀取期間若有人新增紀錄，前後兩頁會重疊
  return [...new Map(sessions.map((session) => [session.id, session])).values()];
}

async function loadPhoto(photo: AssessmentPhoto, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(await data.getPhotoUrl(photo), { signal });
  if (!response.ok) throw new Error(`照片下載失敗：${response.status}`);
  const image = await response.blob();
  // 上傳的照片已是 JPEG；展示用的示意圖是 SVG，要先轉換
  return image.type === "image/jpeg" ? image : compressPhoto(image);
}

export function packTraineeData(
  trainees: Trainee[],
  names: Omit<ExportNames, "traineeNo">,
  signal: AbortSignal,
  onProgress: (progress: PackageProgress) => void,
): Promise<PackageResult> {
  return packTrainees({
    trainees,
    names,
    signal,
    onProgress,
    loadSessions: (traineeId) => loadSessions({ traineeId }),
    loadPhoto,
  });
}

/** 讓瀏覽器存成檔案 */
export function saveFile(content: Blob, fileName: string): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // 立刻釋放的話，部分手機瀏覽器會來不及存檔
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
