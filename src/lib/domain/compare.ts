import { traineeNoSchema } from "./schemas";

export const COMPARE_SLOTS = 4;

/** 四欄的學員編號，依欄位順序；沒有選的是 null */
export type CompareNos = (number | null)[];

/** 讀取網址的 no，例如「291,7,,128」。不是編號的當作沒選；重複時只保留第一個。 */
export function parseCompareNos(raw: string | null): CompareNos {
  const parts = (raw ?? "").split(",");
  const nos = Array.from({ length: COMPARE_SLOTS }, (_, slot) => {
    const text = parts[slot]?.trim();
    return (text && traineeNoSchema.safeParse(Number(text)).data) || null;
  });
  return nos.map((no, slot) => (nos.indexOf(no) === slot ? no : null));
}

export function replaceSlot(nos: CompareNos, slot: number, no: number | null): CompareNos {
  return nos.map((current, index) => (index === slot ? no : current));
}

/** 空的欄位也保留位置，重新整理後順序不變 */
export function compareHref(nos: CompareNos): string {
  if (nos.every((no) => no === null)) return "/compare";
  return `/compare?no=${nos.map((no) => no ?? "").join(",")}`;
}

/** 這位學員已經在其他欄時，回傳是第幾欄（從 1 開始） */
export function slotTakenBy(nos: CompareNos, slot: number, no: number): number | undefined {
  const index = nos.indexOf(no);
  return index === -1 || index === slot ? undefined : index + 1;
}
