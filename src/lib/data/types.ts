import type {
  AssessmentPhoto,
  Exercise,
  Profile,
  Role,
  SessionInput,
  SessionRecord,
  Trainee,
} from "@/lib/domain/schemas";
import type { ExerciseOption } from "@/lib/domain/exercises";
import type { ExportSummary } from "@/lib/domain/export";
import type { SessionCriteria, SessionPoint } from "@/lib/domain/sessions";

export type PageParams = {
  /** 從 1 開始 */
  page?: number;
  /** 預設 20，最多 100 */
  pageSize?: number;
};

export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};

export type SessionFilter = PageParams & SessionCriteria;

/**
 * 頁面讀寫資料的唯一入口。
 * 第一階段由 mock 實作，第二階段換成 supabase 實作，頁面不需要改。
 * 沒有權限、資料重複、別人已先更新等情況，會丟出 errors.ts 裡的錯誤。
 */
export interface DataStore {
  getCurrentProfile(): Promise<Profile>;

  listProfiles(params?: PageParams & { role?: Role; activeOnly?: boolean }): Promise<Page<Profile>>;
  createProfile(input: Pick<Profile, "display_name" | "role">): Promise<Profile>;
  /** 至少要保留一位啟用中的管理者，也不能停用自己或改自己的角色 */
  updateProfile(id: string, changes: Partial<Omit<Profile, "id">>): Promise<Profile>;

  /** query 比對編號開頭，完全相符的排第一，例如 29 會找到 29、290 到 299 */
  listTrainees(params?: PageParams & { query?: string; isActive?: boolean }): Promise<Page<Trainee>>;
  getTraineeByNo(traineeNo: number): Promise<Trainee | null>;
  /** 這些編號之中已經存在的學員，依編號排序 */
  findTrainees(traineeNos: number[]): Promise<Trainee[]>;
  createTrainee(traineeNo: number): Promise<Trainee>;
  /** 批次新增，只限管理者。已經存在的略過，回傳實際新增的學員。 */
  createTrainees(traineeNos: number[]): Promise<Trainee[]>;
  setTraineeActive(id: string, isActive: boolean): Promise<Trainee>;
  /** 目前帳號最近看過的學員，最新在最前面，最多 10 位 */
  listRecentTrainees(params?: PageParams): Promise<Page<Trainee>>;
  recordTraineeView(traineeId: string): Promise<void>;

  /** query 比對名稱的任何一段文字 */
  listExercises(params?: PageParams & { query?: string; activeOnly?: boolean }): Promise<Page<Exercise>>;
  /** 這位學員的課表出現過的動作，包含已停用的，依名稱排序 */
  listTraineeExercises(traineeId: string, params?: PageParams): Promise<Page<Exercise>>;
  /** 填寫課表時可選的動作：不含已停用的，這位學員常做的排前面 */
  listExerciseOptions(traineeId: string, params?: PageParams & { query?: string }): Promise<Page<ExerciseOption>>;
  createExercise(name: string): Promise<Exercise>;
  /** 舊紀錄也會顯示新名稱 */
  renameExercise(id: string, name: string): Promise<Exercise>;
  setExerciseActive(id: string, isActive: boolean): Promise<Exercise>;

  /** 最新在最上方，不含已刪除的紀錄 */
  listSessions(filter?: SessionFilter): Promise<Page<SessionRecord>>;
  /** 匯出前顯示的數量，不必讀出全部紀錄 */
  summarizeSessions(criteria: SessionCriteria): Promise<ExportSummary>;
  getSession(id: string): Promise<SessionRecord | null>;
  /** 該學員最大的次數加 1 */
  getNextClassNo(traineeId: string): Promise<number>;
  /** 用來提醒次數重複；重複仍可儲存 */
  isClassNoUsed(traineeId: string, classNo: number, exceptSessionId?: string): Promise<boolean>;
  /** 某個位置之前最近的一次上課。指定動作時，找最近做過該動作的那一次。 */
  getPreviousSession(traineeId: string, before: SessionPoint, exerciseId?: string): Promise<SessionRecord | null>;
  /** 某個位置之前，最近一次有填評估表的上課 */
  getPreviousAssessment(traineeId: string, before: SessionPoint): Promise<SessionRecord | null>;
  /**
   * id 由畫面產生，同一份課表重送時只會存一筆。
   * 同一個 id 已經存過不同的內容時，丟出 ConflictError。
   */
  createSession(traineeId: string, input: SessionInput, id?: string): Promise<SessionRecord>;
  /**
   * expectedUpdatedAt 是開始編輯時讀到的 updated_at。
   * 若別人已先更新，丟出帶有最新內容的 ConflictError；
   * 使用者選擇覆蓋時，改用最新的 updated_at 再送一次。
   * 照片只套用這次新增和刪除的，不會影響別人剛新增的照片。
   */
  updateSession(id: string, input: SessionInput, expectedUpdatedAt: string): Promise<SessionRecord>;
  deleteSession(id: string): Promise<void>;

  /**
   * 先存好照片檔案，儲存上課紀錄時再用 added_photo_ids 放進評估表。id 由畫面產生。
   * 呼叫前要先縮小照片並移除 EXIF。
   */
  uploadPhoto(id: string, image: Blob): Promise<void>;
  /** 刪除還沒放進任何紀錄的照片檔案；已在紀錄裡的不受影響 */
  discardPhotos(ids: string[]): Promise<void>;
  /** 其中有哪些照片檔案不存在，例如還沒處理完就關閉頁面 */
  findMissingPhotos(ids: string[]): Promise<string[]>;
  /** 還沒放進紀錄的照片只有 id */
  getPhotoUrl(photo: Pick<AssessmentPhoto, "id"> & Partial<AssessmentPhoto>): Promise<string>;
}

/** 只有展示版才有的功能。正式版改為真正的登入。 */
export interface DemoControls {
  getRole(): Role;
  setRole(role: Role): void;
  /** 目前的身分是否還有啟用中的帳號 */
  hasActiveProfile(): boolean;
  /** 清除所有新增與修改，保留目前身分。照片檔案清完後才算完成，其他資料立刻清除。 */
  reset(): Promise<void>;
  /** 身分改變（包含其他分頁）時通知，回傳取消訂閱的函式 */
  subscribe(listener: () => void): () => void;
}
