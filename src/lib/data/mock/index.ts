import type { z } from "zod";
import { can, canDeletePhoto, canDeleteSession, profileLockReason, type Permission } from "@/lib/domain/permissions";
import {
  exerciseNameSchema,
  profileSchema,
  sessionInputSchema,
  traineeNoSchema,
  type AssessmentPhoto,
  type Profile,
  type SessionInput,
  type SessionRecord,
} from "@/lib/domain/schemas";
import { rankExercises } from "@/lib/domain/exercises";
import { summarizeExport } from "@/lib/domain/export";
import { isSameName } from "@/lib/domain/names";
import { applyPhotoChanges, MAX_PHOTOS } from "@/lib/domain/photos";
import { compareNewestFirst, findPreviousAssessment, findPreviousSession, matchesCriteria } from "@/lib/domain/sessions";
import { MAX_IMPORT } from "@/lib/domain/trainee-import";
import { addRecentTrainee, searchTrainees } from "@/lib/domain/trainee-search";
import { ConflictError, DuplicateError, InvalidInputError, NotFoundError, PermissionError } from "../errors";
import type { DataStore, DemoControls, Page, PageParams } from "../types";
import { demoPhotoUrl } from "./photos";
import type { PhotoStorage } from "./photo-storage";
import { ADMIN_ID, buildSeed, coachId, VIEWER_ID, type SeedData } from "./seed";
import { createRepository, ROLE_KEY, type Changes, type KeyValueStorage } from "./storage";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

/** 每種身分優先代表的帳號 */
const PREFERRED_PROFILE = { admin: ADMIN_ID, coach: coachId(3), viewer: VIEWER_ID } as const;

function paginate<T>(all: T[], { page = 1, pageSize = DEFAULT_PAGE_SIZE }: PageParams): Page<T> {
  const safePage = Math.max(1, Math.floor(page));
  const size = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(pageSize)));
  const end = safePage * size;
  return {
    items: all.slice(end - size, end),
    total: all.length,
    page: safePage,
    pageSize: size,
    hasMore: end < all.length,
  };
}

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new InvalidInputError(result.error.issues[0]?.message ?? "資料格式不正確");
  return result.data;
}

/** 把瀏覽器裡的修改蓋在假資料上 */
function merge<T extends { id: string }>(seed: T[], changed: Record<string, T>): T[] {
  const seedIds = new Set(seed.map((row) => row.id));
  return [...seed.map((row) => changed[row.id] ?? row), ...Object.values(changed).filter((row) => !seedIds.has(row.id))];
}

/** 紀錄本身的欄位，不含動作與照片 */
function sessionFields(input: SessionInput) {
  const { coach_id, trained_on, class_no, note, assessment_text } = input;
  return { coach_id, trained_on, class_no, note, assessment_text };
}

/** 這筆紀錄存的內容是否就是這次要送出的內容 */
function hasSameContent(session: SessionRecord, input: SessionInput): boolean {
  const { exercises } = input;
  const fields = sessionFields(input);
  const photoIds = session.photos.map((photo) => photo.id);
  const saved = session.exercises.map(({ exercise_id, prescriptions }) => ({ exercise_id, prescriptions }));
  return (
    Object.entries(fields).every(([key, value]) => session[key as keyof typeof fields] === value) &&
    input.added_photo_ids.every((id) => photoIds.includes(id)) &&
    !input.removed_photo_ids.some((id) => photoIds.includes(id)) &&
    saved.length === exercises.length &&
    exercises.every((row, index) => {
      const other = saved[index]!;
      return (
        row.exercise_id === other.exercise_id &&
        row.prescriptions.length === other.prescriptions.length &&
        row.prescriptions.every((prescription, position) => {
          const savedPrescription = other.prescriptions[position]!;
          return Object.entries(prescription).every(
            ([key, value]) => savedPrescription[key as keyof typeof prescription] === value,
          );
        })
      );
    })
  );
}

/** 目前時間；保證比 previous 晚，才能用 updated_at 判斷是否有人先更新 */
function nowAfter(previous?: string): string {
  const now = Date.now();
  return new Date(previous ? Math.max(now, Date.parse(previous) + 1) : now).toISOString();
}

async function toDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000; // 一次轉換太多會超過函式參數的上限
  for (let start = 0; start < bytes.length; start += chunk) {
    binary += String.fromCharCode(...bytes.subarray(start, start + chunk));
  }
  return `data:${blob.type};base64,${btoa(binary)}`;
}

function buildExercises(sessionId: string, exercises: SessionInput["exercises"]): SessionRecord["exercises"] {
  return exercises.map(({ exercise_id, prescriptions }, position) => {
    const id = crypto.randomUUID();
    return {
      id,
      session_id: sessionId,
      exercise_id,
      position,
      prescriptions: prescriptions.map((prescription, index) => ({
        ...prescription,
        id: crypto.randomUUID(),
        session_exercise_id: id,
        position: index,
      })),
    };
  });
}

export function createMockData(
  storage: KeyValueStorage,
  photoStorage: PhotoStorage,
): { store: DataStore; demo: DemoControls } {
  const repository = createRepository(storage);
  const listeners = new Set<() => void>();

  let cachedSeed: SeedData | undefined;
  const seed = () => (cachedSeed ??= buildSeed());

  const profiles = () => merge(seed().profiles, repository.readChanges().profiles);
  const trainees = () => merge(seed().trainees, repository.readChanges().trainees);
  const exercises = () => merge(seed().exercises, repository.readChanges().exercises);
  const sessions = () =>
    merge(seed().sessions, repository.readChanges().sessions).filter((session) => session.deleted_at === null);

  function save<K extends keyof Changes>(table: K, ...rows: Changes[K][string][]) {
    const changes = repository.readChanges();
    for (const row of rows) (changes[table] as Record<string, typeof row>)[row.id] = row;
    repository.writeChanges(changes);
  }

  function findCurrentProfile(): Profile | undefined {
    const role = repository.readRole();
    const candidates = profiles().filter((profile) => profile.role === role && profile.is_active);
    return candidates.find(({ id }) => id === PREFERRED_PROFILE[role]) ?? candidates[0];
  }

  function currentProfile(): Profile {
    const profile = findCurrentProfile();
    if (!profile) throw new PermissionError("這個身分目前沒有啟用中的帳號");
    return profile;
  }

  function requirePermission(permission: Permission): Profile {
    const actor = currentProfile();
    if (!can(actor.role, permission)) throw new PermissionError();
    return actor;
  }

  function find<T extends { id: string }>(rows: T[], id: string, label: string): T {
    const row = rows.find((item) => item.id === id);
    if (!row) throw new NotFoundError(`找不到這${label}`);
    return row;
  }

  const findSession = (id: string) => find(sessions(), id, "筆上課紀錄");

  function checkExercises(input: SessionInput) {
    const known = new Set(exercises().map((exercise) => exercise.id));
    if (input.exercises.some((row) => !known.has(row.exercise_id))) throw new NotFoundError("找不到選擇的動作");
  }

  function checkCoach(id: string) {
    const coach = find(profiles(), id, "位教練");
    if (!can(coach.role, "writeSessions")) throw new InvalidInputError("這個帳號不能擔任上課教練");
    if (!coach.is_active) throw new InvalidInputError(`「${coach.display_name}」已停用，請選擇其他上課教練`);
  }

  function checkProfileName(name: string, exceptId?: string) {
    if (profiles().some((profile) => profile.id !== exceptId && isSameName(profile.display_name, name))) {
      throw new DuplicateError(`已經有名稱是「${name}」的帳號`);
    }
  }

  function parseExerciseName(input: string, exceptId?: string): string {
    const name = parseInput(exerciseNameSchema, input);
    const same = exercises().find((exercise) => exercise.id !== exceptId && isSameName(exercise.name, name));
    if (same) throw new DuplicateError(`「${same.name}」已經在動作清單裡${same.is_active ? "" : "（已停用）"}`);
    return name;
  }

  async function findMissingPhotos(ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const stored = new Set(await photoStorage.ids());
    return ids.filter((id) => !stored.has(id));
  }

  async function checkUploaded(input: SessionInput) {
    const missing = await findMissingPhotos(input.added_photo_ids);
    if (missing.length > 0) throw new NotFoundError(`有 ${missing.length} 張新加的照片找不到檔案，請移除後重新選擇。`);
  }

  /** 套用這次新增和刪除的照片，並檢查刪除權限和張數上限 */
  function changePhotos(sessionId: string, current: AssessmentPhoto[], input: SessionInput, actor: Profile) {
    const { kept, removed, addedIds } = applyPhotoChanges(current, {
      addedPhotoIds: input.added_photo_ids,
      removedPhotoIds: input.removed_photo_ids,
    });
    if (!removed.every((photo) => canDeletePhoto(actor, photo))) throw new PermissionError("只能刪除自己上傳的照片");
    const total = kept.length + addedIds.length;
    if (addedIds.length > 0 && total > MAX_PHOTOS) {
      throw new InvalidInputError(
        `合起來有 ${total} 張照片，每次上課最多 ${MAX_PHOTOS} 張。請先移除 ${total - MAX_PHOTOS} 張再儲存。`,
      );
    }
    const now = nowAfter();
    const added = addedIds.map((id) => ({
      id,
      session_id: sessionId,
      storage_path: `upload/${id}`,
      uploaded_by: actor.id,
      created_at: now,
    }));
    return { photos: [...kept, ...added], removedIds: removed.map((photo) => photo.id) };
  }

  /** 儲存對一筆紀錄的修改，並更新最後修改的人與時間 */
  function saveSession(session: SessionRecord, actor: Profile): SessionRecord {
    const updated = { ...session, updated_by: actor.id, updated_at: nowAfter(session.updated_at) };
    save("sessions", updated);
    return updated;
  }

  const store: DataStore = {
    async getCurrentProfile() {
      return currentProfile();
    },

    async listProfiles({ role, activeOnly, ...page } = {}) {
      return paginate(
        profiles().filter((profile) => (!role || profile.role === role) && (!activeOnly || profile.is_active)),
        page,
      );
    },
    async createProfile(input) {
      requirePermission("manageProfiles");
      const profile = parseInput(profileSchema, { ...input, id: crypto.randomUUID(), is_active: true });
      checkProfileName(profile.display_name);
      save("profiles", profile);
      return profile;
    },
    async updateProfile(id, changes) {
      const actor = requirePermission("manageProfiles");
      const current = find(profiles(), id, "個帳號");
      const updated = parseInput(profileSchema, { ...current, ...changes, id });
      if (updated.role !== current.role || (current.is_active && !updated.is_active)) {
        const reason = profileLockReason(actor, current, profiles());
        if (reason) throw new InvalidInputError(reason);
      }
      if (updated.display_name !== current.display_name) checkProfileName(updated.display_name, id);
      save("profiles", updated);
      return updated;
    },

    async listTrainees({ query = "", isActive, ...page } = {}) {
      return paginate(
        searchTrainees(trainees(), query).filter(
          (trainee) => isActive === undefined || trainee.is_active === isActive,
        ),
        page,
      );
    },
    async getTraineeByNo(traineeNo) {
      return trainees().find((trainee) => trainee.trainee_no === traineeNo) ?? null;
    },
    async findTrainees(traineeNos) {
      const wanted = new Set(traineeNos);
      return trainees()
        .filter((trainee) => wanted.has(trainee.trainee_no))
        .sort((a, b) => a.trainee_no - b.trainee_no);
    },
    async createTrainee(input) {
      requirePermission("addTrainee");
      const traineeNo = parseInput(traineeNoSchema, input);
      if (trainees().some((trainee) => trainee.trainee_no === traineeNo)) {
        throw new DuplicateError(`學員 ${traineeNo} 已經存在`);
      }
      const trainee = { id: crypto.randomUUID(), trainee_no: traineeNo, is_active: true, created_at: nowAfter() };
      save("trainees", trainee);
      return trainee;
    },
    async createTrainees(input) {
      requirePermission("importTrainees");
      const known = new Set(trainees().map((trainee) => trainee.trainee_no));
      const nos = [...new Set(parseInput(traineeNoSchema.array(), input))].filter((no) => !known.has(no));
      if (nos.length > MAX_IMPORT) throw new InvalidInputError(`一次最多新增 ${MAX_IMPORT} 個編號`);
      const now = nowAfter();
      const created = nos.map((no) => ({
        id: crypto.randomUUID(),
        trainee_no: no,
        is_active: true,
        created_at: now,
      }));
      if (created.length > 0) save("trainees", ...created);
      return created;
    },
    async setTraineeActive(id, isActive) {
      requirePermission("deactivateTrainee");
      const updated = { ...find(trainees(), id, "位學員"), is_active: isActive };
      save("trainees", updated);
      return updated;
    },
    async listRecentTrainees(page = {}) {
      const byId = new Map(trainees().map((trainee) => [trainee.id, trainee]));
      const recent = repository.readRecentTrainees(currentProfile().id).flatMap((id) => byId.get(id) ?? []);
      return paginate(recent, page);
    },
    async recordTraineeView(traineeId) {
      const { id } = find(trainees(), traineeId, "位學員");
      const actor = currentProfile();
      repository.writeRecentTrainees(actor.id, addRecentTrainee(repository.readRecentTrainees(actor.id), id));
    },

    async listExercises({ query = "", activeOnly, ...page } = {}) {
      const keyword = query.trim().toLowerCase();
      return paginate(
        exercises().filter(
          (exercise) => exercise.name.toLowerCase().includes(keyword) && (!activeOnly || exercise.is_active),
        ),
        page,
      );
    },
    async listTraineeExercises(traineeId, page = {}) {
      const used = new Set(
        sessions()
          .filter((session) => session.trainee_id === traineeId)
          .flatMap((session) => session.exercises.map((row) => row.exercise_id)),
      );
      return paginate(
        exercises()
          .filter((exercise) => used.has(exercise.id))
          .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant")),
        page,
      );
    },
    async listExerciseOptions(traineeId, { query = "", ...page } = {}) {
      const keyword = query.trim().toLowerCase();
      const matched = exercises().filter(({ name, is_active }) => is_active && name.toLowerCase().includes(keyword));
      return paginate(rankExercises(matched, sessions(), traineeId), page);
    },
    async createExercise(input) {
      requirePermission("addExercise");
      const exercise = { id: crypto.randomUUID(), name: parseExerciseName(input), is_active: true };
      save("exercises", exercise);
      return exercise;
    },
    async renameExercise(id, input) {
      requirePermission("renameExercise");
      const updated = { ...find(exercises(), id, "個動作"), name: parseExerciseName(input, id) };
      save("exercises", updated);
      return updated;
    },
    async setExerciseActive(id, isActive) {
      requirePermission("deactivateExercise");
      const updated = { ...find(exercises(), id, "個動作"), is_active: isActive };
      save("exercises", updated);
      return updated;
    },

    async listSessions({ page, pageSize, ...criteria } = {}) {
      return paginate(
        sessions()
          .filter((session) => matchesCriteria(session, criteria))
          .sort(compareNewestFirst),
        { page, pageSize },
      );
    },
    async summarizeSessions(criteria) {
      return summarizeExport(
        sessions().filter((session) => matchesCriteria(session, criteria)),
        criteria.exerciseId,
      );
    },
    async getSession(id) {
      return sessions().find((session) => session.id === id) ?? null;
    },
    async getNextClassNo(traineeId) {
      return sessions()
        .filter((session) => session.trainee_id === traineeId)
        .reduce((next, session) => Math.max(next, session.class_no + 1), 1);
    },
    async isClassNoUsed(traineeId, classNo, exceptSessionId) {
      return sessions().some(
        (session) =>
          session.trainee_id === traineeId && session.class_no === classNo && session.id !== exceptSessionId,
      );
    },
    async getPreviousSession(traineeId, before, exerciseId) {
      const own = sessions().filter((session) => session.trainee_id === traineeId);
      return findPreviousSession(own, before, exerciseId);
    },
    async getPreviousAssessment(traineeId, before) {
      const own = sessions().filter((session) => session.trainee_id === traineeId);
      return findPreviousAssessment(own, before);
    },
    async createSession(traineeId, rawInput, id = crypto.randomUUID()) {
      const actor = requirePermission("writeSessions");
      const input = parseInput(sessionInputSchema, rawInput);
      const trainee = find(trainees(), traineeId, "位學員");
      checkExercises(input);
      checkCoach(input.coach_id);
      if (input.coach_id !== actor.id && !can(actor.role, "changeSessionCoach")) {
        throw new PermissionError("只有管理者能更改上課教練");
      }
      await checkUploaded(input);
      // 從這裡到寫入之間不能有 await，才不會漏看別的分頁剛存的內容
      const existing = sessions().find((session) => session.id === id);
      if (existing) {
        if (hasSameContent(existing, input)) return existing;
        throw new ConflictError(existing);
      }
      if (!trainee.is_active) throw new InvalidInputError(`學員 ${trainee.trainee_no} 已停用，不能新增課表`);
      const now = nowAfter();
      const session: SessionRecord = {
        ...sessionFields(input),
        id,
        trainee_id: traineeId,
        created_by: actor.id,
        updated_by: actor.id,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        exercises: buildExercises(id, input.exercises),
        photos: changePhotos(id, [], input, actor).photos,
      };
      save("sessions", session);
      return session;
    },
    async updateSession(id, rawInput, expectedUpdatedAt) {
      const actor = requirePermission("writeSessions");
      const input = parseInput(sessionInputSchema, rawInput);
      await checkUploaded(input);
      // 從這裡到寫入之間不能有 await，才不會漏看別的分頁剛存的內容
      const current = findSession(id);
      if (current.updated_at !== expectedUpdatedAt) throw new ConflictError(current);
      checkExercises(input);
      if (input.coach_id !== current.coach_id) {
        if (!can(actor.role, "changeSessionCoach")) throw new PermissionError("只有管理者能更改上課教練");
        checkCoach(input.coach_id);
      }
      const { photos, removedIds } = changePhotos(id, current.photos, input, actor);
      const updated = saveSession(
        { ...current, ...sessionFields(input), exercises: buildExercises(id, input.exercises), photos },
        actor,
      );
      // 紀錄已存好；檔案刪不掉只是多佔空間，不算失敗
      await photoStorage.remove(removedIds).catch(() => undefined);
      return updated;
    },
    async deleteSession(id) {
      const actor = currentProfile();
      const session = findSession(id);
      if (!canDeleteSession(actor, session)) throw new PermissionError("只能刪除自己建立的紀錄");
      saveSession({ ...session, deleted_at: nowAfter() }, actor);
    },

    async uploadPhoto(id, image) {
      requirePermission("writeSessions");
      if (!image.type.startsWith("image/")) throw new InvalidInputError("只能上傳圖片");
      await photoStorage.put(id, image);
    },
    async discardPhotos(ids) {
      const used = new Set(
        Object.values(repository.readChanges().sessions).flatMap((session) => session.photos.map((photo) => photo.id)),
      );
      await photoStorage.remove(ids.filter((id) => !used.has(id)));
    },
    findMissingPhotos,
    async getPhotoUrl({ id, storage_path = "" }) {
      const demoUrl = demoPhotoUrl(storage_path);
      if (demoUrl) return demoUrl;
      const image = await photoStorage.get(id);
      if (!image) throw new NotFoundError("找不到這張照片");
      return toDataUrl(image);
    },
  };

  const demo: DemoControls = {
    getRole: () => repository.readRole(),
    setRole(role) {
      repository.writeRole(role);
      listeners.forEach((listener) => listener());
    },
    hasActiveProfile() {
      try {
        return findCurrentProfile() !== undefined;
      } catch {
        return true; // 資料損壞由各頁面顯示錯誤
      }
    },
    reset() {
      repository.clear();
      return photoStorage.clear();
    },
    subscribe(listener) {
      const onStorage = (event: StorageEvent) => {
        if (event.key === ROLE_KEY || event.key === null) listener();
      };
      listeners.add(listener);
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
  };

  return { store, demo };
}
