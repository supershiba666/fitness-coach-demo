"use client";

import { useRef, useState } from "react";
import { NoticeToast, type Notice } from "@/components/notice-toast";
import type { SessionDraft } from "@/lib/data";
import { can } from "@/lib/domain/permissions";
import type { SessionRecord, Trainee } from "@/lib/domain/schemas";
import { useCatalog, type CatalogData } from "./catalog";
import { NO_FILTER, type HistoryFilter } from "./history-filter";
import { NextClassNoContent, useNextClassNo } from "./next-class-no";
import { EditSessionForm, NewSessionForm, savedMessage } from "./session-form";
import { TrainingHistory, type Refresh } from "./training-history";

type Editing = { session: SessionRecord; draft: SessionDraft | null };

/** 填寫區（新增或編輯）與過往訓練課表 */
export function TraineeRecords({ trainee, catalogData }: { trainee: Trainee; catalogData: CatalogData }) {
  const traineeId = trainee.id;
  const catalog = useCatalog(catalogData);
  const canWrite = can(catalog.actor.role, "writeSessions");

  const [filter, setFilter] = useState<HistoryFilter>(NO_FILTER);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [refresh, setRefresh] = useState<Refresh>({ count: 0 });
  const [notice, setNotice] = useState<Notice | null>(null);
  /** 每次儲存或清空後加 1，重新開始一份空白的本次上課 */
  const [round, setRound] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const nextClassNo = useNextClassNo(traineeId, canWrite && trainee.is_active, refresh.count);

  const reload = (sessionId?: string) => setRefresh(({ count }) => ({ count: count + 1, sessionId }));

  function finishEdit(text?: string) {
    const sessionId = editing?.session.id;
    setEditing(null);
    if (text) setNotice({ text });
    reload(sessionId);
  }

  return (
    <div ref={top} className="grid scroll-mt-40 grid-cols-1 gap-4">
      {editing ? (
        <EditSessionForm
          key={editing.session.id}
          session={editing.session}
          draft={editing.draft}
          catalog={catalog}
          onSaved={() => finishEdit("已儲存修改")}
          onClose={() => finishEdit()}
        />
      ) : (
        canWrite &&
        trainee.is_active && (
          <NextClassNoContent state={nextClassNo}>
            {(value) => (
              <NewSessionForm
                key={round}
                traineeId={traineeId}
                nextClassNo={value}
                catalog={catalog}
                onSaved={(session) => {
                  setNotice({ text: `${savedMessage(session)}，可在過往課表查看` });
                  setFilter(NO_FILTER); // 避免剛存的紀錄被篩掉
                  setRound((count) => count + 1);
                  reload();
                  top.current?.scrollIntoView({ block: "start" });
                }}
                onRestart={() => {
                  setRound((count) => count + 1);
                  reload();
                }}
              />
            )}
          </NextClassNoContent>
        )
      )}

      <TrainingHistory
        traineeId={traineeId}
        catalog={catalog}
        filter={filter}
        onFilterChange={setFilter}
        refresh={refresh}
        editingId={editing?.session.id}
        onEdit={(session, draft) => {
          setNotice(null);
          setEditing({ session, draft });
        }}
        onDeleted={() => {
          setNotice({ text: "已刪除紀錄" });
          reload();
        }}
        onNotice={setNotice}
      />

      {notice && <NoticeToast notice={notice} onClose={() => setNotice(null)} />}
    </div>
  );
}
