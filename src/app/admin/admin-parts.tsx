"use client";

import { useId, useState } from "react";
import { ConfirmDialog } from "@/components/dialogs";
import { errorMessage, LoadMore, type usePagedList } from "@/components/paged-list";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { dangerButton, field, primaryButton, secondaryButton } from "@/components/styles";

export const card = "rounded-xl bg-white p-4 md:p-5";

export type TabProps = {
  /** 顯示操作結果 */
  onDone: (message: string) => void;
};

type AddFormProps = {
  label: string;
  placeholder?: string;
  submitLabel: string;
  numeric?: boolean;
  /** 失敗時丟出錯誤，內容會留在輸入框 */
  onAdd: (text: string) => Promise<void>;
  /** 輸入框和按鈕之間的其他欄位 */
  children?: React.ReactNode;
};

export function AddForm({ label, placeholder, submitLabel, numeric, onAdd, children }: AddFormProps) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const inputId = useId();
  const problemId = useId();

  async function submit() {
    setBusy(true);
    setProblem("");
    try {
      await onAdd(text);
      setText("");
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void submit();
      }}
    >
      <label htmlFor={inputId} className="text-sm text-muted">
        {label}
      </label>
      <div className="flex flex-wrap gap-2">
        <div className="min-w-32 flex-1">
          <input
            id={inputId}
            type="text"
            inputMode={numeric ? "numeric" : undefined}
            autoComplete="off"
            enterKeyHint="done"
            placeholder={placeholder}
            aria-invalid={problem !== ""}
            aria-describedby={problem ? problemId : undefined}
            className={field}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setProblem("");
            }}
          />
        </div>
        {children}
        <button type="submit" className={primaryButton} disabled={busy}>
          {submitLabel}
        </button>
      </div>
      {problem && (
        <p id={problemId} role="alert" className="mt-1 text-danger">
          {problem}
        </p>
      )}
    </form>
  );
}

type AdminListProps<T> = Omit<ReturnType<typeof usePagedList<T & { id: string }>>, "reload"> & {
  label: string;
  /** 例如「位」學員、「個」動作 */
  unit: string;
  emptyTitle: string;
  children: (item: T & { id: string }) => React.ReactNode;
};

export function AdminList<T>({ state, loadMore, retry, label, unit, emptyTitle, children }: AdminListProps<T>) {
  if (state.status === "loading") return <LoadingState />;
  if (state.status === "error") return <ErrorState message={state.message} onRetry={retry} />;
  return (
    <>
      <p role="status" className="my-2 text-sm text-muted">
        共 {state.total.toLocaleString()} {unit}
      </p>
      {state.items.length === 0 ? (
        <EmptyState title={emptyTitle} />
      ) : (
        <ul aria-label={label}>
          {state.items.map((item) => (
            <li key={item.id} id={item.id} className="border-t border-line/60 py-2">
              {children(item)}
            </li>
          ))}
        </ul>
      )}
      {state.hasMore && <LoadMore more={state.more} onLoadMore={loadMore} />}
    </>
  );
}

type ActiveButtonProps = { name: string; isActive: boolean; disabled?: boolean; onClick: () => void };

export function ActiveButton({ name, isActive, disabled, onClick }: ActiveButtonProps) {
  const label = isActive ? "停用" : "恢復";
  return (
    <button
      type="button"
      aria-label={`${label}${name}`}
      disabled={disabled}
      className={`${isActive ? dangerButton : secondaryButton} shrink-0`}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

export function RowName({ name, isActive }: { name: string; isActive: boolean }) {
  return (
    <span className="min-w-0 flex-1 wrap-anywhere">
      <span className="font-bold">{name}</span>
      {!isActive && <span className="ml-2 text-sm whitespace-nowrap text-muted">已停用</span>}
    </span>
  );
}

/** 等待確認的操作 */
export type PendingAction = {
  title: string;
  confirmLabel: string;
  danger?: boolean;
  text: string;
  run: () => Promise<void>;
};

/** 先確認再執行；失敗時留在視窗裡顯示原因 */
export function ActionDialog({ action, onClose }: { action: PendingAction; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function confirm() {
    setBusy(true);
    setProblem("");
    try {
      await action.run();
      onClose();
    } catch (error) {
      setProblem(errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      title={action.title}
      confirmLabel={action.confirmLabel}
      danger={action.danger}
      busy={busy}
      error={problem}
      onConfirm={confirm}
      onClose={onClose}
    >
      {action.text}
    </ConfirmDialog>
  );
}
