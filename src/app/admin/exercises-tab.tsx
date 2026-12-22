"use client";

import { useCallback, useId, useState } from "react";
import { Modal } from "@/components/dialogs";
import { errorMessage, usePagedList } from "@/components/paged-list";
import { field, primaryButton, secondaryButton } from "@/components/styles";
import { data } from "@/lib/data";
import type { Exercise } from "@/lib/domain/schemas";
import { ActionDialog, ActiveButton, AddForm, AdminList, card, RowName, type PendingAction, type TabProps } from "./admin-parts";

export function ExercisesTab({ onDone }: TabProps) {
  const [query, setQuery] = useState("");
  const [action, setAction] = useState<PendingAction | null>(null);
  const [renaming, setRenaming] = useState<Exercise | null>(null);
  const load = useCallback((page: number) => data.listExercises({ query, page }), [query]);
  const { reload, ...list } = usePagedList(load);

  async function add(text: string) {
    const { name } = await data.createExercise(text);
    onDone(`已新增動作「${name}」`);
    await reload();
  }

  function changeActive({ id, name, is_active }: Exercise) {
    const run = async () => {
      await data.setExerciseActive(id, !is_active);
      onDone(`已${is_active ? "停用" : "恢復"}「${name}」`);
      await reload();
    };
    setAction(
      is_active
        ? {
            title: `停用「${name}」？`,
            confirmLabel: "停用",
            danger: true,
            text: "停用後不會出現在新增紀錄的選單，舊紀錄仍正常顯示。之後可以恢復。",
            run,
          }
        : { title: `恢復「${name}」？`, confirmLabel: "恢復", text: "恢復後可以在新增紀錄時選擇。", run },
    );
  }

  return (
    <div className={`${card} max-w-2xl`}>
      <AddForm label="新增動作" placeholder="動作名稱" submitLabel="新增" onAdd={add} />
      <label className="mt-4 block text-sm text-muted">
        搜尋動作
        <input
          type="text"
          autoComplete="off"
          enterKeyHint="search"
          className={`${field} text-ink`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <AdminList {...list} label="動作清單" unit="個動作" emptyTitle="沒有符合的動作">
        {(exercise) => (
          <div className="flex items-center gap-2">
            <RowName name={exercise.name} isActive={exercise.is_active} />
            <button
              type="button"
              aria-label={`改名${exercise.name}`}
              className={`${secondaryButton} shrink-0`}
              onClick={() => setRenaming(exercise)}
            >
              改名
            </button>
            <ActiveButton name={exercise.name} isActive={exercise.is_active} onClick={() => changeActive(exercise)} />
          </div>
        )}
      </AdminList>
      {action && <ActionDialog action={action} onClose={() => setAction(null)} />}
      {renaming && (
        <RenameDialog
          exercise={renaming}
          onClose={() => setRenaming(null)}
          onRenamed={async (name) => {
            onDone(`已改名為「${name}」`);
            await reload();
          }}
        />
      )}
    </div>
  );
}

type RenameDialogProps = { exercise: Exercise; onClose: () => void; onRenamed: (name: string) => Promise<void> };

function RenameDialog({ exercise, onClose, onRenamed }: RenameDialogProps) {
  const [name, setName] = useState(exercise.name);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const problemId = useId();

  async function save() {
    setBusy(true);
    setProblem("");
    try {
      const updated = await data.renameExercise(exercise.id, name);
      await onRenamed(updated.name);
      onClose();
    } catch (error) {
      setProblem(errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <Modal title={`「${exercise.name}」改名`} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void save();
        }}
      >
        <label className="mt-3 block text-sm text-muted">
          新名稱
          <input
            data-autofocus
            type="text"
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={problem !== ""}
            aria-describedby={problem ? problemId : undefined}
            className={`${field} text-ink`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setProblem("");
            }}
          />
        </label>
        {problem && (
          <p id={problemId} role="alert" className="mt-1 text-danger">
            {problem}
          </p>
        )}
        <p className="mt-2 text-muted">舊紀錄和匯出也會顯示新名稱。如果是不同的動作，請停用舊的再新增。</p>
        <div className="mt-5 flex justify-end gap-3">
          <button type="button" className={secondaryButton} onClick={onClose}>
            取消
          </button>
          <button type="submit" className={primaryButton} disabled={busy || name.trim() === exercise.name}>
            儲存
          </button>
        </div>
      </form>
    </Modal>
  );
}
