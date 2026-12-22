"use client";

import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { ConfirmDialog } from "@/components/dialogs";
import type { Notice } from "@/components/notice-toast";
import { errorMessage, LoadMore, usePagedList } from "@/components/paged-list";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { dangerButton, secondaryButton } from "@/components/styles";
import { data, drafts, listAll, type SessionDraft } from "@/lib/data";
import { formatDate } from "@/lib/domain/format";
import { can, canDeleteSession } from "@/lib/domain/permissions";
import type { Exercise, SessionRecord } from "@/lib/domain/schemas";
import { photoTasks } from "@/lib/photos";
import type { Catalog } from "./catalog";
import { HistoryFilterBar, isFiltering, type HistoryFilter } from "./history-filter";
import { SessionContent } from "./session-content";

/** 內容有變動時要重新讀取。sessionId 有值時，讀完把畫面移到那一筆。 */
export type Refresh = { count: number; sessionId?: string };

type TrainingHistoryProps = {
  traineeId: string;
  catalog: Catalog;
  filter: HistoryFilter;
  onFilterChange: (filter: HistoryFilter) => void;
  refresh: Refresh;
  /** 正在上方填寫區編輯的紀錄 */
  editingId?: string;
  onEdit: (session: SessionRecord, draft: SessionDraft | null) => void;
  onDeleted: () => void;
  onNotice: (notice: Notice | null) => void;
};

type Confirming = { action: "delete"; session: SessionRecord } | { action: "discard"; draft: SessionDraft };

export function TrainingHistory(props: TrainingHistoryProps) {
  const { traineeId, catalog, filter, onFilterChange, refresh, editingId, onEdit, onDeleted, onNotice } = props;
  const { actor } = catalog;
  const canEdit = can(actor.role, "writeSessions");
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [, redraw] = useState(0);
  const pendingDrafts = canEdit ? drafts.list(actor.id, traineeId).filter((draft) => draft.sessionId !== editingId) : [];

  // 篩選前的總次數，以及動作選單。內容有變動時重新讀取。
  const [overview, setOverview] = useState<{ total: number; exercises: Exercise[] }>();
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      data.listSessions({ traineeId, pageSize: 1 }),
      listAll((page) => data.listTraineeExercises(traineeId, page)),
    ]).then(
      ([sessions, exercises]) => {
        if (!cancelled) setOverview({ total: sessions.total, exercises });
      },
      () => undefined, // 清單本身會顯示錯誤
    );
    return () => {
      cancelled = true;
    };
  }, [traineeId, refresh.count]);

  const load = useCallback(
    (page: number) =>
      data.listSessions({
        traineeId,
        page,
        exerciseId: filter.exerciseId,
        from: filter.from,
        to: filter.to,
        hasAssessment: filter.hasAssessment,
      }),
    [traineeId, filter],
  );
  const { state, loadMore, reload, retry } = usePagedList(load);
  const invalidRange = Boolean(filter.from && filter.to && filter.from > filter.to);

  const applyRefresh = useEffectEvent(async () => {
    await reload();
    const { sessionId } = refresh;
    if (!sessionId) return;
    requestAnimationFrame(() => document.getElementById(`record-${sessionId}`)?.scrollIntoView({ block: "center" }));
  });
  useEffect(() => {
    if (refresh.count > 0) void applyRefresh();
  }, [refresh.count]);

  function removeDraft(sessionId: string) {
    photoTasks.remove(drafts.get(actor.id, sessionId)?.form.addedPhotoIds ?? []);
    drafts.remove(actor.id, sessionId);
  }

  async function continueDraft(draft: SessionDraft) {
    try {
      const session = await data.getSession(draft.sessionId);
      if (session) return onEdit(session, draft);
      removeDraft(draft.sessionId);
      onNotice({ text: "這筆紀錄已經被刪除，草稿也一併移除。", error: true });
    } catch (error) {
      onNotice({ text: errorMessage(error), error: true });
    }
  }

  return (
    <section aria-labelledby="history-title" className="@container rounded-xl bg-white p-4">
      <h2 id="history-title" className="text-lg font-bold">
        過往訓練課表
        {overview && (
          <span role="status" className="ml-2 text-sm font-normal text-muted">
            共 {overview.total} 次
            {isFiltering(filter) && !invalidRange && state.status === "ready" && `，符合篩選 ${state.total} 次`}
          </span>
        )}
      </h2>
      <div className="mt-3">
        <HistoryFilterBar filter={filter} exercises={overview?.exercises ?? []} onChange={onFilterChange} />
      </div>

      {pendingDrafts.map((draft) => (
          <div key={draft.sessionId} className="mt-3 rounded-lg bg-notice p-3">
            <p>
              {formatDate(draft.trainedOn)} 第 {draft.classNo} 次上課，有還沒儲存的修改。
            </p>
            <div className="mt-2 flex gap-2">
              <button type="button" className={secondaryButton} onClick={() => continueDraft(draft)}>
                繼續編輯
              </button>
              <button
                type="button"
                className="min-h-11 px-3 text-danger"
                onClick={() => setConfirming({ action: "discard", draft })}
              >
                捨棄
              </button>
            </div>
          </div>
        ))}

      <div className="mt-3">
        {invalidRange ? (
          <p role="alert" className="border-t border-line py-6 text-center text-danger">
            開始日期不能晚於結束日期。
          </p>
        ) : state.status === "loading" ? (
          <LoadingState />
        ) : state.status === "error" ? (
          <ErrorState message={state.message} onRetry={retry} />
        ) : state.items.length === 0 ? (
          isFiltering(filter) ? (
            <EmptyState title="沒有符合篩選的紀錄" description="請調整或清除篩選條件。" />
          ) : (
            <EmptyState title="還沒有訓練紀錄" />
          )
        ) : (
          <>
            <ul aria-label="訓練紀錄">
              {state.items.map((session) => (
                <li key={session.id} id={`record-${session.id}`} className="border-t border-line py-3">
                    <SessionContent
                      session={session}
                      catalog={catalog}
                      highlightExerciseId={filter.exerciseId}
                      actions={
                        canEdit &&
                        (session.id === editingId ? (
                          <p className="font-bold text-brand">正在上方編輯</p>
                        ) : (
                          <>
                            <button type="button" className={secondaryButton} onClick={() => onEdit(session, drafts.get(actor.id, session.id))}>
                              編輯
                            </button>
                            {canDeleteSession(actor, session) && (
                              <button
                                type="button"
                                className={dangerButton}
                                onClick={() => setConfirming({ action: "delete", session })}
                              >
                                刪除
                              </button>
                            )}
                          </>
                        ))
                      }
                    />
                </li>
              ))}
            </ul>
            {state.hasMore && <LoadMore more={state.more} onLoadMore={loadMore} />}
          </>
        )}
      </div>

      {confirming?.action === "delete" && (
        <DeleteDialog
          session={confirming.session}
          onClose={() => setConfirming(null)}
          onDeleted={() => {
            removeDraft(confirming.session.id);
            setConfirming(null);
            onDeleted();
          }}
        />
      )}
      {confirming?.action === "discard" && (
        <ConfirmDialog
          title="捨棄草稿？"
          confirmLabel="捨棄"
          danger
          onClose={() => setConfirming(null)}
          onConfirm={() => {
            removeDraft(confirming.draft.sessionId);
            setConfirming(null);
            redraw((count) => count + 1);
          }}
        >
          還沒儲存的修改會消失，原本的紀錄不受影響。
        </ConfirmDialog>
      )}
    </section>
  );
}

type DeleteDialogProps = { session: SessionRecord; onClose: () => void; onDeleted: () => void };

function DeleteDialog({ session, onClose, onDeleted }: DeleteDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setBusy(true);
    try {
      await data.deleteSession(session.id);
      onDeleted();
    } catch (cause) {
      setError(errorMessage(cause));
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      title="刪除這次上課紀錄？"
      confirmLabel="確定刪除"
      danger
      busy={busy}
      error={error}
      onConfirm={confirm}
      onClose={onClose}
    >
      {formatDate(session.trained_on)} 第 {session.class_no} 次上課的課表、備註和評估表都會從畫面移除。
    </ConfirmDialog>
  );
}
