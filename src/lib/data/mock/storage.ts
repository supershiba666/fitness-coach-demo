import { z } from "zod";
import {
  exerciseSchema,
  profileSchema,
  roleSchema,
  sessionRecordSchema,
  traineeSchema,
  type Role,
} from "@/lib/domain/schemas";
import { StorageCorruptedError, StorageFullError } from "../errors";

/** 同一個 github.io 網域下可能有其他網站，所以鍵名都加上前綴。 */
export const PREFIX = "fitness-coach-demo:";
export const ROLE_KEY = `${PREFIX}role`;
const CHANGES_KEY = `${PREFIX}changes:v1`;
const recentKey = (profileId: string) => `${PREFIX}recent:${profileId}`;

const DEFAULT_ROLE: Role = "coach";

/** 只存新增或修改過的資料，以 id 對應；沒改過的部分由程式重新產生。 */
const changesSchema = z.object({
  profiles: z.record(z.string(), profileSchema),
  trainees: z.record(z.string(), traineeSchema),
  exercises: z.record(z.string(), exerciseSchema),
  sessions: z.record(z.string(), sessionRecordSchema),
});
export type Changes = z.infer<typeof changesSchema>;

const emptyChanges = (): Changes => ({ profiles: {}, trainees: {}, exercises: {}, sessions: {} });

export type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export function memoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

/** 產生靜態頁面時，或瀏覽器禁止使用 localStorage 時，改存在記憶體。 */
export function browserStorage(): KeyValueStorage {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.getItem(ROLE_KEY);
      return window.localStorage;
    }
  } catch {
    // 使用者封鎖了網站資料
  }
  return memoryStorage();
}

export function createRepository(storage: KeyValueStorage) {
  function write(key: string, value: string) {
    try {
      storage.setItem(key, value);
    } catch {
      throw new StorageFullError();
    }
  }

  return {
    readRole(): Role {
      return roleSchema.catch(DEFAULT_ROLE).parse(storage.getItem(ROLE_KEY));
    },
    writeRole(role: Role) {
      write(ROLE_KEY, role);
    },
    /** 每次都重新讀取，才看得到其他分頁剛存的內容。 */
    readChanges(): Changes {
      const raw = storage.getItem(CHANGES_KEY);
      if (raw === null) return emptyChanges();
      try {
        return changesSchema.parse(JSON.parse(raw));
      } catch {
        throw new StorageCorruptedError();
      }
    },
    writeChanges(changes: Changes) {
      write(CHANGES_KEY, JSON.stringify(changes));
    },
    /** 最近看過的學員 id。內容不正確時當作沒有看過。 */
    readRecentTrainees(profileId: string): string[] {
      try {
        return z.array(z.string()).parse(JSON.parse(storage.getItem(recentKey(profileId)) ?? "[]"));
      } catch {
        return [];
      }
    },
    writeRecentTrainees(profileId: string, traineeIds: string[]) {
      write(recentKey(profileId), JSON.stringify(traineeIds));
    },
    /** 清除本網站的所有資料，只保留身分 */
    clear() {
      const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
      for (const key of keys) {
        if (key?.startsWith(PREFIX) && key !== ROLE_KEY) storage.removeItem(key);
      }
    },
  };
}
