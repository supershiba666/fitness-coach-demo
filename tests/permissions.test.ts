import { describe, expect, it } from "vitest";
import { can, canDeletePhoto, canDeleteSession, profileLockReason } from "@/lib/domain/permissions";
import type { Profile, Role } from "@/lib/domain/schemas";

const actor = (role: Role): Profile => ({ id: "me", display_name: "我", role, is_active: true });

describe("權限判斷", () => {
  it.each([
    // 身分、查看、編輯、更改上課教練、刪除自己建立的、刪除別人建立的
    ["admin", true, true, true, true, true],
    ["coach", true, true, false, true, false],
    ["viewer", true, false, false, false, false],
  ] as const)("%s", (role, view, edit, changeCoach, deleteOwn, deleteOthers) => {
    expect(can(role, "viewRecords")).toBe(view);
    expect(can(role, "writeSessions")).toBe(edit);
    expect(can(role, "changeSessionCoach")).toBe(changeCoach);
    expect(canDeleteSession(actor(role), { created_by: "me" })).toBe(deleteOwn);
    expect(canDeleteSession(actor(role), { created_by: "other" })).toBe(deleteOthers);
    expect(canDeletePhoto(actor(role), { uploaded_by: "me" })).toBe(deleteOwn);
    expect(canDeletePhoto(actor(role), { uploaded_by: "other" })).toBe(deleteOthers);
  });

  it("管理頁、停用、改名和批次新增只限管理者；教練可以新增", () => {
    for (const permission of [
      "openAdmin",
      "deactivateTrainee",
      "deactivateExercise",
      "renameExercise",
      "importTrainees",
      "manageProfiles",
    ] as const) {
      expect([can("admin", permission), can("coach", permission), can("viewer", permission)]).toEqual([true, false, false]);
    }
    for (const permission of ["addTrainee", "addExercise"] as const) {
      expect([can("admin", permission), can("coach", permission), can("viewer", permission)]).toEqual([true, true, false]);
    }
  });

  it("保留最後一位啟用中的管理者，也不能停用自己", () => {
    const me = actor("admin");
    const other: Profile = { ...me, id: "other" };
    const coach: Profile = { ...me, id: "coach", role: "coach" };
    expect(profileLockReason(me, me, [me, coach])).toContain("最後一位管理者");
    expect(profileLockReason(me, me, [me, { ...other, is_active: false }])).toContain("最後一位管理者");
    expect(profileLockReason(me, me, [me, other])).toContain("不能停用自己");
    expect(profileLockReason(me, other, [me, other])).toBeUndefined();
    expect(profileLockReason(me, coach, [me, coach])).toBeUndefined();
  });
});
