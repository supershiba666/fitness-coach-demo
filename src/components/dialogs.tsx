"use client";

import { useEffect, useId, useRef } from "react";
import { dangerButton, primaryButton, secondaryButton } from "./styles";

type ModalProps = {
  title: string;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
};

/** 需要時才放進畫面，出現時自動打開。內容裡標示 data-autofocus 的欄位會取得焦點。 */
export function Modal({ title, onClose, className = "m-auto max-w-sm", children }: ModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    element.showModal();
    element.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className={`max-h-[calc(100dvh-2rem-var(--keyboard-inset))] w-[calc(100%-2rem)] overflow-y-auto rounded-xl p-5 text-ink backdrop:bg-black/50 ${className}`}
    >
      <h2 id={titleId} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

type ConfirmDialogProps = {
  title: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
  children: React.ReactNode;
};

export function ConfirmDialog(props: ConfirmDialogProps) {
  const { title, confirmLabel, danger, busy, error, onConfirm, onClose, children } = props;
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mt-2 text-muted">{children}</p>
      {error && (
        <p role="alert" className="mt-2 text-danger">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-3">
        <button type="button" className={secondaryButton} onClick={onClose}>
          取消
        </button>
        <button type="button" className={danger ? dangerButton : primaryButton} disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
