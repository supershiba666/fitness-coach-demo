import type { Trainee } from "./schemas";
import { parseImport, splitTraineeNos } from "./trainee-import";

export const RECENT_TRAINEE_LIMIT = 10;

/** 全形數字轉半形，去掉空白和開頭的 0，例如「０２９ 」視為 29 */
export function normalizeTraineeQuery(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/^0+(?=\d)/, "");
}

/** 從編號開頭比對；完全相符的排第一，其餘由小到大。沒有輸入時列出全部。 */
export function searchTrainees<T extends Pick<Trainee, "trainee_no">>(trainees: readonly T[], rawQuery: string): T[] {
  const query = normalizeTraineeQuery(rawQuery);
  const isExact = (trainee: T) => String(trainee.trainee_no) === query;
  return trainees
    .filter((trainee) => String(trainee.trainee_no).startsWith(query))
    .sort((a, b) => Number(isExact(b)) - Number(isExact(a)) || a.trainee_no - b.trainee_no);
}

/** 把剛看過的學員移到最前面，不重複，最多保留 10 位 */
export function addRecentTrainee(recentIds: readonly string[], traineeId: string): string[] {
  return [traineeId, ...recentIds.filter((id) => id !== traineeId)].slice(0, RECENT_TRAINEE_LIMIT);
}

/** 一次輸入多個編號，用逗號、頓號或空白分開，例如「291, 7、128」。重複的只留一個。 */
export function parseTraineeNos(raw: string): { nos: number[]; invalid: string[] } {
  const { counts, invalid } = parseImport(splitTraineeNos(raw));
  return { nos: [...counts.keys()], invalid: invalid.map(({ text }) => text) };
}
