"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/dialogs";
import { errorMessage, LoadMore, usePagedList } from "@/components/paged-list";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { field, secondaryButton } from "@/components/styles";
import { data } from "@/lib/data";
import type { ExerciseOption } from "@/lib/domain/exercises";
import { formatDate } from "@/lib/domain/format";
import { isSameName } from "@/lib/domain/names";
import type { Exercise } from "@/lib/domain/schemas";

type ExercisePickerProps = {
  title: string;
  traineeId: string;
  /** 全部動作，包含已停用的，用來判斷名稱是否已存在 */
  exercises: Exercise[];
  onPick: (exerciseId: string) => void;
  /** 新增清單沒有的動作後，讓其他地方也查得到名稱 */
  onCreated: (exercise: Exercise) => void;
  onClose: () => void;
};

/** 可搜尋的動作清單，這位學員常做的排前面。清單沒有的可以直接新增。 */
export function ExercisePicker({ title, traineeId, exercises, onPick, onCreated, onClose }: ExercisePickerProps) {
  const [text, setText] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const name = text.trim();

  // 手機先不叫出鍵盤，常用動作才不會被蓋住；電腦可以直接打字。
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus();
  }, []);

  const load = useCallback(
    (page: number) => data.listExerciseOptions(traineeId, { query: name, page }),
    [traineeId, name],
  );
  const { state, loadMore, retry } = usePagedList(load);
  const sameName = exercises.find((exercise) => isSameName(exercise.name, name));

  async function create() {
    setCreating(true);
    setCreateError("");
    try {
      const exercise = await data.createExercise(name);
      onCreated(exercise);
      onPick(exercise.id);
    } catch (error) {
      setCreateError(errorMessage(error));
      setCreating(false);
    }
  }

  const items = state.status === "ready" ? state.items : [];
  const groups = [
    { label: "這位學員常做", items: items.filter((item) => item.last_trained_on) },
    { label: "其他動作", items: items.filter((item) => !item.last_trained_on) },
  ].filter((group) => group.items.length > 0);

  return (
    <Modal title={title} onClose={onClose} className="mx-auto mt-4 mb-auto max-w-lg">
      <div data-autofocus tabIndex={-1} className="mt-3 flex gap-2 focus-visible:outline-none">
        <input
          ref={input}
          type="text"
          autoComplete="off"
          enterKeyHint="search"
          aria-label="搜尋動作"
          placeholder="搜尋動作名稱"
          className={field}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setCreateError("");
          }}
        />
        <button type="button" className={`${secondaryButton} shrink-0`} onClick={onClose}>
          關閉
        </button>
      </div>

      {name && !sameName && (
        <button
          type="button"
          disabled={creating}
          className={`${secondaryButton} mt-3 w-full py-1 whitespace-normal! wrap-anywhere`}
          onClick={create}
        >
          {creating ? "新增中…" : `新增動作「${name}」`}
        </button>
      )}
      {sameName && !sameName.is_active && (
        <p className="mt-3 rounded-lg bg-notice p-3">「{sameName.name}」已停用，請管理者重新啟用。</p>
      )}
      {createError && (
        <p role="alert" className="mt-3 text-danger">
          {createError}
        </p>
      )}

      {state.status === "loading" && <LoadingState />}
      {state.status === "error" && <ErrorState message={state.message} onRetry={retry} />}
      {state.status === "ready" && items.length === 0 && (
        <EmptyState title="清單沒有這個動作" description="確認名稱後，可以用上方的按鈕新增。" />
      )}
      {groups.map((group) => (
        <OptionGroup key={group.label} {...group} onPick={onPick} />
      ))}
      {state.status === "ready" && state.hasMore && <LoadMore more={state.more} onLoadMore={loadMore} />}
    </Modal>
  );
}

type OptionGroupProps = { label: string; items: ExerciseOption[]; onPick: (exerciseId: string) => void };

function OptionGroup({ label, items, onPick }: OptionGroupProps) {
  return (
    <section aria-label={label} className="mt-3">
      <h3 className="text-sm text-muted">{label}</h3>
      <ul>
        {items.map((item) => (
          <li key={item.id} className="border-t border-line/60">
            <button
              type="button"
              className="flex min-h-13 w-full items-center justify-between gap-3 text-left"
              onClick={() => onPick(item.id)}
            >
              <span className="wrap-anywhere">{item.name}</span>
              {item.last_trained_on && (
                <span className="shrink-0 text-sm text-muted">上次 {formatDate(item.last_trained_on)}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
