"use client";

import { useCallback, useState } from "react";
import { usePagedList } from "@/components/paged-list";
import { field } from "@/components/styles";
import { data, InvalidInputError } from "@/lib/data";
import type { Trainee } from "@/lib/domain/schemas";
import { parseTraineeNo } from "@/lib/domain/trainee-import";
import { ActionDialog, ActiveButton, AddForm, AdminList, card, RowName, type PendingAction, type TabProps } from "./admin-parts";
import { TraineeImportForm } from "./trainee-import-form";

const FILTERS = { all: undefined, active: true, inactive: false } as const;
type Filter = keyof typeof FILTERS;

export function TraineesTab({ onDone }: TabProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [action, setAction] = useState<PendingAction | null>(null);
  const load = useCallback(
    (page: number) => data.listTrainees({ query, isActive: FILTERS[filter], page }),
    [query, filter],
  );
  const { reload, ...list } = usePagedList(load);

  async function add(text: string) {
    const parsed = parseTraineeNo(text);
    if ("reason" in parsed) throw new InvalidInputError(`學員編號${parsed.reason}。`);
    await data.createTrainee(parsed.no);
    onDone(`已新增學員 ${parsed.no}`);
    await reload();
  }

  function changeActive({ id, trainee_no, is_active }: Trainee) {
    const run = async () => {
      await data.setTraineeActive(id, !is_active);
      onDone(`已${is_active ? "停用" : "恢復"}學員 ${trainee_no}`);
      await reload();
    };
    setAction(
      is_active
        ? {
            title: `停用學員 ${trainee_no}？`,
            confirmLabel: "停用",
            danger: true,
            text: "停用後不能再新增課表，過往紀錄仍可查看和匯出。之後可以恢復。",
            run,
          }
        : {
            title: `恢復學員 ${trainee_no}？`,
            confirmLabel: "恢復",
            text: "恢復後可以繼續新增課表，原本的紀錄都還在。",
            run,
          },
    );
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className={card}>
        <AddForm label="新增一個編號" placeholder="例如 1001" submitLabel="新增" numeric onAdd={add} />
        <hr className="my-4 border-line/60" />
        <TraineeImportForm
          onImported={(message) => {
            onDone(message);
            void reload();
          }}
        />
      </div>
      <div className={card}>
        <div className="flex gap-2">
          <label className="min-w-0 flex-1 text-sm text-muted">
            搜尋編號
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="search"
              className={`${field} text-ink`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className="w-32 text-sm text-muted">
            狀態
            <select
              className={`${field} text-ink`}
              value={filter}
              onChange={(event) => setFilter(event.target.value as Filter)}
            >
              <option value="all">全部</option>
              <option value="active">啟用中</option>
              <option value="inactive">已停用</option>
            </select>
          </label>
        </div>
        <AdminList {...list} label="學員編號" unit="位學員" emptyTitle="沒有符合的學員">
          {(trainee) => (
            <div className="flex items-center gap-2">
              <RowName name={`學員 ${trainee.trainee_no}`} isActive={trainee.is_active} />
              <ActiveButton
                name={`學員 ${trainee.trainee_no}`}
                isActive={trainee.is_active}
                onClick={() => changeActive(trainee)}
              />
            </div>
          )}
        </AdminList>
      </div>
      {action && <ActionDialog action={action} onClose={() => setAction(null)} />}
    </div>
  );
}
