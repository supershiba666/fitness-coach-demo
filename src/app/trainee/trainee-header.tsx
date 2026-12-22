"use client";

import { useState } from "react";
import { Modal } from "@/components/dialogs";
import { TraineeSearch, type TraineeSearchProps } from "@/components/trainee-search";

/** 固定在展示標示下方的標題列。traineeNo 是空的代表網址沒有指定學員。 */
export function TraineeHeader({ traineeNo }: { traineeNo?: number }) {
  const [switching, setSwitching] = useState(false);
  const close = () => setSwitching(false);

  return (
    <header className="sticky top-(--banner-height) z-10 bg-brand text-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 md:px-6">
        <h1 className="min-w-0 truncate text-2xl font-bold">{traineeNo ? `學員 ${traineeNo}` : "學員"}</h1>
        <button
          type="button"
          className="min-h-11 shrink-0 rounded-lg bg-white px-4 text-brand focus-visible:outline-white"
          onClick={() => setSwitching(true)}
        >
          切換
        </button>
      </div>
      {switching && (
        <SwitchDialog currentNo={traineeNo} onClose={close} />
      )}
    </header>
  );
}

type SwitchDialogProps = Omit<TraineeSearchProps, "onSelect"> & {
  title?: string;
  onClose: () => void;
  /** 左下角的其他操作 */
  children?: React.ReactNode;
};

/** 學員頁和四人比較共用的切換視窗 */
export function SwitchDialog({ title = "切換學員", onClose, children, ...search }: SwitchDialogProps) {
  return (
    <Modal title={title} onClose={onClose} className="mx-auto mt-4 mb-auto max-w-lg bg-canvas">
      <div className="mt-3">
        <TraineeSearch {...search} onSelect={onClose} />
      </div>
      <div className="mt-4 flex justify-between">
        {children}
        <button type="button" className="ml-auto min-h-11 px-4 text-brand" onClick={onClose}>
          關閉
        </button>
      </div>
    </Modal>
  );
}
