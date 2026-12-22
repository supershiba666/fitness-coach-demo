import type { SessionRecord } from "@/lib/domain/schemas";

/** 訊息都可以直接顯示給使用者。 */
export class DataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class PermissionError extends DataError {
  constructor(message = "目前的身分不能執行這個動作") {
    super(message);
  }
}

export class NotFoundError extends DataError {}
export class DuplicateError extends DataError {}
export class InvalidInputError extends DataError {}

/** 別人已先更新同一筆紀錄。latest 是目前最新的內容。 */
export class ConflictError extends DataError {
  constructor(readonly latest: SessionRecord) {
    super("這筆紀錄已被其他人更新");
  }
}

export class StorageFullError extends DataError {
  constructor() {
    super("瀏覽器的儲存空間已滿，這次的內容沒有存入。請刪除部分照片，或重設展示資料。");
  }
}

export class StorageCorruptedError extends DataError {
  constructor() {
    super("瀏覽器裡的展示資料無法讀取。請按上方的「重設展示資料」。");
  }
}
