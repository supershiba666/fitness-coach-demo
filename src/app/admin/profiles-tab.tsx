"use client";

import { useCallback, useState } from "react";
import { AsyncContent } from "@/components/async-content";
import { usePagedList } from "@/components/paged-list";
import { field } from "@/components/styles";
import { data } from "@/lib/data";
import { ROLE_LABELS } from "@/lib/domain/format";
import { profileLockReason } from "@/lib/domain/permissions";
import { roleSchema, type Profile, type Role } from "@/lib/domain/schemas";
import { ActionDialog, ActiveButton, AddForm, AdminList, card, RowName, type PendingAction, type TabProps } from "./admin-parts";

const loadActor = () => data.getCurrentProfile();

export function ProfilesTab({ onDone }: TabProps) {
  return <AsyncContent load={loadActor}>{(actor) => <ProfileList actor={actor} onDone={onDone} />}</AsyncContent>;
}

function ProfileList({ actor, onDone }: TabProps & { actor: Profile }) {
  const [newRole, setNewRole] = useState<Role>("coach");
  const [action, setAction] = useState<PendingAction | null>(null);
  const load = useCallback((page: number) => data.listProfiles({ page, pageSize: 100 }), []);
  const { reload, ...list } = usePagedList(load);
  const profiles = list.state.status === "ready" ? list.state.items : [];

  async function add(text: string) {
    const { id, display_name } = await data.createProfile({ display_name: text, role: newRole });
    onDone(`已新增${ROLE_LABELS[newRole]}帳號「${display_name}」`);
    await reload();
    // 新帳號排在最後，捲過去讓人看到
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "center" }));
  }

  function changeRole({ id, display_name, role }: Profile, next: Role) {
    setAction({
      title: `把「${display_name}」改成${ROLE_LABELS[next]}？`,
      confirmLabel: "更改角色",
      text: `目前是${ROLE_LABELS[role]}。以前的紀錄不受影響。`,
      run: async () => {
        await data.updateProfile(id, { role: next });
        onDone(`「${display_name}」已改成${ROLE_LABELS[next]}`);
        await reload();
      },
    });
  }

  function changeActive({ id, display_name, is_active }: Profile) {
    const run = async () => {
      await data.updateProfile(id, { is_active: !is_active });
      onDone(`已${is_active ? "停用" : "恢復"}「${display_name}」`);
      await reload();
    };
    setAction(
      is_active
        ? {
            title: `停用「${display_name}」？`,
            confirmLabel: "停用",
            danger: true,
            text: "停用後不能使用系統，也不能選為上課教練。以前的紀錄仍顯示這個名稱。之後可以恢復。",
            run,
          }
        : { title: `恢復「${display_name}」？`, confirmLabel: "恢復", text: "恢復後可以繼續使用系統。", run },
    );
  }

  return (
    <div className="max-w-2xl">
      <div className={`${card} mb-4`}>
        <AddForm label="新增帳號" placeholder="顯示名稱" submitLabel="新增帳號" onAdd={add}>
          <RoleSelect label="新帳號的角色" value={newRole} onChange={setNewRole} />
        </AddForm>
        <p className="mt-2 text-sm text-muted">展示版沒有登入，不需要電子郵件和密碼。</p>
      </div>
      <div className={card}>
        <AdminList {...list} label="帳號" unit="個帳號" emptyTitle="沒有帳號">
          {(profile) => {
            const { display_name, role, is_active } = profile;
            const locked = profileLockReason(actor, profile, profiles);
            return (
              <>
                <div className="flex items-center gap-2">
                  <RowName name={display_name} isActive={is_active} />
                  <RoleSelect
                    label={`${display_name}的角色`}
                    value={role}
                    disabled={locked !== undefined}
                    onChange={(next) => changeRole(profile, next)}
                  />
                  <ActiveButton
                    name={display_name}
                    isActive={is_active}
                    disabled={locked !== undefined}
                    onClick={() => changeActive(profile)}
                  />
                </div>
                {locked && <p className="mt-1 text-sm text-muted">{locked}</p>}
              </>
            );
          }}
        </AdminList>
      </div>
      {action && <ActionDialog action={action} onClose={() => setAction(null)} />}
    </div>
  );
}

type RoleSelectProps = { label: string; value: Role; disabled?: boolean; onChange: (role: Role) => void };

function RoleSelect({ label, value, disabled, onChange }: RoleSelectProps) {
  return (
    <div className="w-24 shrink-0">
      <select
        aria-label={label}
        disabled={disabled}
        className={`${field} disabled:opacity-60`}
        value={value}
        onChange={(event) => onChange(roleSchema.parse(event.target.value))}
      >
        {roleSchema.options.map((role) => (
          <option key={role} value={role}>
            {ROLE_LABELS[role]}
          </option>
        ))}
      </select>
    </div>
  );
}
