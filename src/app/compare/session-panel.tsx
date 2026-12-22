"use client";

import { useEffect, useRef, useState } from "react";
import type { SessionDraft } from "@/lib/data";
import type { SessionRecord, Trainee } from "@/lib/domain/schemas";
import type { Catalog } from "../trainee/catalog";
import { NextClassNoContent, useNextClassNo } from "../trainee/next-class-no";
import { EditSessionForm, NewSessionForm } from "../trainee/session-form";

/** 沒有 edit 時是新增今天的課表 */
export type PanelTarget = { trainee: Trainee; edit?: { session: SessionRecord; draft: SessionDraft | null } };

type SessionPanelProps = {
  target: PanelTarget;
  catalog: Catalog;
  side: "left" | "right";
  onSaved: (session: SessionRecord) => void;
  onClose: () => void;
};

/** 四人比較的填寫區，和學員頁使用同一個表單。電腦佔一半寬度，平板和手機佔滿。收起時內容留在草稿。 */
export function SessionPanel({ target, catalog, side, onSaved, onClose }: SessionPanelProps) {
  const { trainee, edit } = target;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section
      aria-label={`學員 ${trainee.trainee_no} 的填寫區`}
      className={`fixed inset-x-0 top-(--banner-height) bottom-0 z-10 flex flex-col bg-canvas shadow-2xl md:absolute md:inset-0 xl:w-1/2 ${
        side === "right" ? "xl:left-1/2" : ""
      }`}
    >
      <header className="flex items-center justify-between gap-3 bg-brand py-1 pr-1.5 pl-4 text-white">
        <h2 ref={heading} tabIndex={-1} className="text-xl font-bold focus-visible:outline-none">
          學員 {trainee.trainee_no}
        </h2>
        <button
          type="button"
          className="min-h-11 rounded-lg bg-white px-4 text-brand focus-visible:outline-white"
          onClick={onClose}
        >
          收起
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* 留白放在內層，固定在下方的儲存列才會貼齊邊緣 */}
        <div className="p-2 pb-[calc(var(--nav-height)+0.5rem)]">
          {edit ? (
            <EditSessionForm
              session={edit.session}
              draft={edit.draft}
              catalog={catalog}
              onSaved={onSaved}
              onClose={onClose}
            />
          ) : (
            <NewSession traineeId={trainee.id} catalog={catalog} onSaved={onSaved} />
          )}
        </div>
      </div>
    </section>
  );
}

type NewSessionProps = { traineeId: string; catalog: Catalog; onSaved: (session: SessionRecord) => void };

function NewSession({ traineeId, catalog, onSaved }: NewSessionProps) {
  /** 每次清空後加 1，重新開始一份 */
  const [round, setRound] = useState(0);
  const nextClassNo = useNextClassNo(traineeId, true, round);
  return (
    <NextClassNoContent state={nextClassNo}>
      {(value) => (
        <NewSessionForm
          key={round}
          traineeId={traineeId}
          nextClassNo={value}
          catalog={catalog}
          onSaved={onSaved}
          onRestart={() => setRound((count) => count + 1)}
        />
      )}
    </NextClassNoContent>
  );
}
