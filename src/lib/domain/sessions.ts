import type { SessionRecord } from "./schemas";

export type SessionCriteria = {
  traineeId?: string;
  /** 其中任何一位；空的清單代表沒有選學員，不會符合任何紀錄 */
  traineeIds?: string[];
  /** 這次上課的教練，不是最後修改的人 */
  coachId?: string;
  /** 含當天，格式 YYYY-MM-DD */
  from?: string;
  /** 含當天，格式 YYYY-MM-DD */
  to?: string;
  /** 課表裡有這個動作 */
  exerciseId?: string;
  /** true 時只留下有評估表的紀錄 */
  hasAssessment?: boolean;
};

/** 最新在最上方；同一天再看建立時間 */
export function compareNewestFirst(
  a: Pick<SessionRecord, "trained_on" | "created_at">,
  b: Pick<SessionRecord, "trained_on" | "created_at">,
): number {
  return b.trained_on.localeCompare(a.trained_on) || b.created_at.localeCompare(a.created_at);
}

/** 課表的先後位置。新的課表還沒有建立時間，排在同一天的最後。sessionId 是這筆紀錄自己，不算「上次」。 */
export type SessionPoint = { trainedOn: string; createdAt?: string; sessionId?: string };

/** 這個位置之前的紀錄，最新在最前面 */
function sessionsBefore(
  sessions: SessionRecord[],
  { trainedOn, createdAt = "9999", sessionId }: SessionPoint,
): SessionRecord[] {
  const point = { trained_on: trainedOn, created_at: createdAt };
  return sessions
    .filter((session) => session.id !== sessionId && compareNewestFirst(point, session) < 0)
    .sort(compareNewestFirst);
}

/** 這個位置之前最近的一次上課；指定動作時，找最近做過該動作的那一次。 */
export function findPreviousSession(
  sessions: SessionRecord[],
  before: SessionPoint,
  exerciseId?: string,
): SessionRecord | null {
  const hasExercise = (session: SessionRecord) =>
    session.exercises.some((row) => !exerciseId || row.exercise_id === exerciseId);
  return sessionsBefore(sessions, before).find(hasExercise) ?? null;
}

/** 這個位置之前，最近一次有填評估表的上課 */
export function findPreviousAssessment(sessions: SessionRecord[], before: SessionPoint): SessionRecord | null {
  return sessionsBefore(sessions, before).find(hasAssessment) ?? null;
}

/** 有照片或文字就算有評估表 */
export function hasAssessment(session: Pick<SessionRecord, "assessment_text" | "photos">): boolean {
  return session.photos.length > 0 || session.assessment_text.trim() !== "";
}

/** 所有條件都符合才算；沒有填的條件不限制 */
export function matchesCriteria(session: SessionRecord, criteria: SessionCriteria): boolean {
  const { traineeId, traineeIds, coachId, from, to, exerciseId } = criteria;
  return (
    (!traineeId || session.trainee_id === traineeId) &&
    (!traineeIds || traineeIds.includes(session.trainee_id)) &&
    (!coachId || session.coach_id === coachId) &&
    (!from || session.trained_on >= from) &&
    (!to || session.trained_on <= to) &&
    (!exerciseId || session.exercises.some((row) => row.exercise_id === exerciseId)) &&
    (!criteria.hasAssessment || hasAssessment(session))
  );
}

/** 最後修改的人不是建立的人 */
export function isModifiedByOther(session: Pick<SessionRecord, "created_by" | "updated_by">): boolean {
  return session.updated_by !== session.created_by;
}
