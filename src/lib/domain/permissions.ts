import type { AssessmentPhoto, Profile, Role, Session } from "./schemas";

/**
 * 角色權限表。正式版還必須由資料庫 RLS 強制執行，這裡只是同一套規則的前端版本。
 * 新增學員編號和動作：管理者與教練都可以（2026-12-22 使用者決定）；停用、改名和批次新增只限管理者。
 */
const allowed = {
  viewRecords: ["admin", "coach", "viewer"],
  writeSessions: ["admin", "coach"],
  changeSessionCoach: ["admin"],
  addTrainee: ["admin", "coach"],
  addExercise: ["admin", "coach"],
  deactivateTrainee: ["admin"],
  deactivateExercise: ["admin"],
  renameExercise: ["admin"],
  importTrainees: ["admin"],
  manageProfiles: ["admin"],
  exportData: ["admin", "coach"],
  openAdmin: ["admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof allowed;

export function can(role: Role, permission: Permission): boolean {
  return (allowed[permission] as readonly Role[]).includes(role);
}

/** 管理者可刪除全部；教練只能刪除自己建立的。 */
export function canDeleteSession(actor: Profile, session: Pick<Session, "created_by">): boolean {
  return actor.role === "admin" || (actor.role === "coach" && session.created_by === actor.id);
}

/** 管理者可刪除全部；教練只能刪除自己上傳的。 */
export function canDeletePhoto(actor: Profile, photo: Pick<AssessmentPhoto, "uploaded_by">): boolean {
  return actor.role === "admin" || (actor.role === "coach" && photo.uploaded_by === actor.id);
}

/** 不能停用這個帳號或改角色的原因；可以時回傳空的。profiles 是全部帳號。 */
export function profileLockReason(actor: Profile, profile: Profile, profiles: readonly Profile[]): string | undefined {
  const isActiveAdmin = ({ role, is_active }: Profile) => role === "admin" && is_active;
  if (isActiveAdmin(profile) && !profiles.some((other) => other.id !== profile.id && isActiveAdmin(other))) {
    return "這是最後一位管理者，不能停用或改角色。";
  }
  if (profile.id === actor.id) return "不能停用自己或改自己的角色，請由另一位管理者操作。";
}
