/** 每次上課的評估表最多幾張照片 */
export const MAX_PHOTOS = 10;
/** 壓縮後的長邊，單位 px */
export const MAX_PHOTO_EDGE = 2000;

/** 等比例縮到長邊不超過 max；比較小的照片不放大 */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** 填寫中對照片的修改，按儲存才生效 */
export type PhotoChanges = { addedPhotoIds: string[]; removedPhotoIds: string[] };

/**
 * 把這次新增和刪除的照片套用到紀錄目前的照片上。
 * 只套用自己的修改，所以別人剛新增的會保留，別人剛刪除的也不會被加回來。
 */
export function applyPhotoChanges<T extends { id: string }>(
  current: T[],
  { addedPhotoIds, removedPhotoIds }: PhotoChanges,
): { kept: T[]; removed: T[]; addedIds: string[] } {
  const existing = new Set(current.map((photo) => photo.id));
  const removing = new Set(removedPhotoIds);
  return {
    kept: current.filter((photo) => !removing.has(photo.id)),
    removed: current.filter((photo) => removing.has(photo.id)),
    addedIds: [...new Set(addedPhotoIds)].filter((id) => !existing.has(id) && !removing.has(id)),
  };
}
