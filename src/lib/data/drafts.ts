import { z } from "zod";
import { sessionFormSchema } from "@/lib/domain/session-form";
import { StorageFullError } from "./errors";

const sessionDraftSchema = z.object({
  sessionId: z.string(),
  traineeId: z.string(),
  /** 開始編輯時的 updated_at，還原後仍能發現別人已先更新 */
  baseUpdatedAt: z.string(),
  /** 原紀錄的日期和次數，用來說明是哪一筆草稿 */
  trainedOn: z.string(),
  classNo: z.number(),
  form: sessionFormSchema,
});
export type SessionDraft = z.infer<typeof sessionDraftSchema>;

/** 還沒儲存過的「本次上課」 */
const newSessionDraftSchema = z.object({
  /** 儲存時使用的紀錄 id，重送也只會存一筆 */
  id: z.string(),
  traineeId: z.string(),
  /** 沒有手動改過第幾次時，還原後會重新計算 */
  classNoEdited: z.boolean(),
  form: sessionFormSchema,
});
export type NewSessionDraft = z.infer<typeof newSessionDraftSchema>;

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/** 草稿只存在這台裝置，每個帳號、每位學員分開。正式版也沿用。 */
export function createDrafts(storage: DraftStorage, keyPrefix: string) {
  const prefixOf = (profileId: string) => `${keyPrefix}draft:${profileId}:session:`;

  const newKey = (profileId: string, traineeId: string) => `${keyPrefix}draft:${profileId}:new:${traineeId}`;

  function read<T>(key: string, schema: z.ZodType<T>): T | null {
    const raw = storage.getItem(key);
    if (raw === null) return null;
    try {
      return schema.parse(JSON.parse(raw));
    } catch {
      return null; // 草稿格式不符時當作沒有草稿
    }
  }

  function write(key: string, draft: SessionDraft | NewSessionDraft) {
    try {
      storage.setItem(key, JSON.stringify(draft));
    } catch {
      throw new StorageFullError();
    }
  }

  return {
    getNew: (profileId: string, traineeId: string) => read(newKey(profileId, traineeId), newSessionDraftSchema),
    saveNew: (profileId: string, draft: NewSessionDraft) => write(newKey(profileId, draft.traineeId), draft),
    removeNew: (profileId: string, traineeId: string) => storage.removeItem(newKey(profileId, traineeId)),

    get: (profileId: string, sessionId: string) => read(prefixOf(profileId) + sessionId, sessionDraftSchema),
    list(profileId: string, traineeId: string): SessionDraft[] {
      const prefix = prefixOf(profileId);
      return Array.from({ length: storage.length }, (_, index) => storage.key(index))
        .filter((key): key is string => !!key?.startsWith(prefix))
        .map((key) => read(key, sessionDraftSchema))
        .filter((draft): draft is SessionDraft => draft?.traineeId === traineeId)
        .sort((a, b) => b.trainedOn.localeCompare(a.trainedOn) || b.classNo - a.classNo);
    },
    save: (profileId: string, draft: SessionDraft) => write(prefixOf(profileId) + draft.sessionId, draft),
    remove(profileId: string, sessionId: string) {
      storage.removeItem(prefixOf(profileId) + sessionId);
    },
  };
}
