import { data } from "@/lib/data";
import { compressPhoto } from "./compress";
import { createPhotoTasks } from "./tasks";

/** 整個網站共用一份，切換學員時才不會中斷 */
export const photoTasks = createPhotoTasks({
  process: async (id, file) => data.uploadPhoto(id, await compressPhoto(file)),
  discard: (ids) => data.discardPhotos(ids),
});

export type { PhotoTask } from "./tasks";
