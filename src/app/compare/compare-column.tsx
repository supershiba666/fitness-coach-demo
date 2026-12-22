"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { AsyncContent } from "@/components/async-content";
import { LoadMore, usePagedList } from "@/components/paged-list";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { secondaryButton, textButton } from "@/components/styles";
import { data, drafts } from "@/lib/data";
import { compareHref, replaceSlot, slotTakenBy, type CompareNos } from "@/lib/domain/compare";
import { formatDate, formatDateTime } from "@/lib/domain/format";
import { can } from "@/lib/domain/permissions";
import type { SessionRecord, Trainee } from "@/lib/domain/schemas";
import { hasAssessment, isModifiedByOther } from "@/lib/domain/sessions";
import type { Catalog } from "../trainee/catalog";
import { AssessmentContent, AssessmentDetails, ExerciseList } from "../trainee/session-content";
import { SwitchDialog } from "../trainee/trainee-header";
import { isFiltering, type CompareFilter } from "./compare-filter";
import type { PanelTarget } from "./session-panel";

/** 哪位學員的紀錄有變動。sessionId 有值時，讀完把那一欄捲到那一筆。 */
export type ColumnRefresh = { count: number; traineeId?: string; sessionId?: string };

type SharedProps = {
  filter: CompareFilter;
  catalog: Catalog;
  refresh: ColumnRefresh;
  /** 填寫區正在處理的學員和紀錄 */
  target: PanelTarget | null;
  onOpen: (target: PanelTarget) => void;
};

type CompareColumnProps = SharedProps & { nos: CompareNos; slot: number };

/** 一位學員：標題固定在上方，課表自己捲動 */
export function CompareColumn({ nos, slot, ...shared }: CompareColumnProps) {
  const router = useRouter();
  const [switching, setSwitching] = useState(false);
  const no = nos[slot] ?? null;
  const load = useCallback(() => (no === null ? Promise.resolve(null) : data.getTraineeByNo(no)), [no]);
  const title = no === null ? `第 ${slot + 1} 欄` : `學員 ${no}`;

  return (
    <section
      aria-label={title}
      className="flex min-w-0 shrink-0 basis-full flex-col overflow-hidden rounded-xl bg-white max-md:snap-start md:basis-[calc(50%-0.375rem)] md:odd:snap-start xl:flex-1 xl:basis-0"
    >
      <header className="flex items-center justify-between gap-2 bg-brand py-1 pr-1.5 pl-3 text-white">
        <h2 className="min-w-0 text-xl font-bold wrap-anywhere">
          {no === null ? (
            title
          ) : (
            <Link
              href={`/trainee?no=${no}`}
              prefetch={false}
              className="flex min-h-11 items-center underline-offset-4 hover:underline focus-visible:outline-white"
            >
              {title}
            </Link>
          )}
        </h2>
        <button
          type="button"
          aria-label={`切換${title}`}
          className="min-h-11 shrink-0 rounded-lg bg-white px-4 text-brand focus-visible:outline-white"
          onClick={() => setSwitching(true)}
        >
          切換
        </button>
      </header>

      {no === null ? (
        <div className="p-6 text-center">
          <p className="mb-3 text-muted">這一欄還沒有選擇學員</p>
          <button type="button" className={secondaryButton} onClick={() => setSwitching(true)}>
            選擇學員
          </button>
        </div>
      ) : (
        <AsyncContent load={load}>
          {(trainee) =>
            trainee ? (
              <ColumnHistory trainee={trainee} {...shared} />
            ) : (
              <EmptyState title={`找不到學員 ${no}`} description="請按「切換」重新選擇。" />
            )
          }
        </AsyncContent>
      )}

      {switching && (
        <SwitchDialog
          title={`切換第 ${slot + 1} 欄的學員`}
          currentNo={no ?? undefined}
          hrefFor={(next) => compareHref(replaceSlot(nos, slot, next))}
          blockedReason={(next) => {
            const taken = slotTakenBy(nos, slot, next);
            return taken ? `已在第 ${taken} 欄` : undefined;
          }}
          onClose={() => setSwitching(false)}
        >
          {no !== null && (
            <button
              type="button"
              className={secondaryButton}
              onClick={() => {
                setSwitching(false);
                router.push(compareHref(replaceSlot(nos, slot, null)));
              }}
            >
              清空這一欄
            </button>
          )}
        </SwitchDialog>
      )}
    </section>
  );
}

function ColumnHistory({ trainee, filter, catalog, refresh, target, onOpen }: SharedProps & { trainee: Trainee }) {
  const { actor } = catalog;
  const canWrite = can(actor.role, "writeSessions");
  const scroller = useRef<HTMLDivElement>(null);
  const load = useCallback(
    (page: number) => data.listSessions({ ...filter, traineeId: trainee.id, page }),
    [trainee.id, filter],
  );
  const { state, loadMore, reload, retry } = usePagedList(load);
  const isTarget = target?.trainee.id === trainee.id;

  useEffect(() => {
    // 「最近看過」只是方便功能，存不進去時不影響查看課表。
    data.recordTraineeView(trainee.id).catch(() => undefined);
  }, [trainee.id]);

  // 改變篩選後從最新的看起
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [filter]);

  const applyRefresh = useEffectEvent(async () => {
    if (refresh.traineeId !== trainee.id) return;
    await reload();
    const { sessionId } = refresh;
    if (!sessionId) return;
    requestAnimationFrame(() => {
      const record = scroller.current?.querySelector(`[data-session="${CSS.escape(sessionId)}"]`);
      record?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  });
  useEffect(() => {
    if (refresh.count > 0) void applyRefresh();
  }, [refresh.count]);

  return (
    <div
      ref={scroller}
      role="region"
      aria-label={`學員 ${trainee.trainee_no} 的過往課表`}
      tabIndex={0}
      className="min-h-0 flex-1 overflow-y-auto px-3 [scrollbar-width:thin] focus-visible:-outline-offset-3"
    >
      <div className="flex min-h-11 items-center justify-between gap-2">
        <p role="status" className="text-sm text-muted">
          {state.status === "ready" && (isFiltering(filter) ? `符合篩選 ${state.total} 次` : `共 ${state.total} 次`)}
        </p>
        {!trainee.is_active ? (
          <p className="text-sm text-muted">編號已停用</p>
        ) : (
          canWrite &&
          (isTarget && !target.edit ? (
            <p className="font-bold text-brand">填寫中</p>
          ) : (
            <button type="button" className={`${textButton} -mr-1`} onClick={() => onOpen({ trainee })}>
              {drafts.getNew(actor.id, trainee.id) ? "繼續填寫課表" : "新增今天課表"}
            </button>
          ))
        )}
      </div>

      {state.status === "loading" ? (
        <LoadingState />
      ) : state.status === "error" ? (
        <ErrorState message={state.message} onRetry={retry} />
      ) : state.items.length === 0 ? (
        <EmptyState title={isFiltering(filter) ? "沒有符合篩選的紀錄" : "還沒有訓練紀錄"} />
      ) : (
        <>
          <ul aria-label={`學員 ${trainee.trainee_no} 的訓練紀錄`}>
            {state.items.map((session) => {
              const draft = canWrite ? drafts.get(actor.id, session.id) : null;
              const label = draft ? "繼續編輯" : "編輯";
              return (
                <li key={session.id} data-session={session.id} className="border-t border-line pb-1.5">
                  <CompactSession
                    session={session}
                    catalog={catalog}
                    highlightExerciseId={filter.exerciseId}
                    action={
                      canWrite &&
                      (isTarget && target.edit?.session.id === session.id ? (
                        <p className="shrink-0 font-bold text-brand">編輯中</p>
                      ) : (
                        <button
                          type="button"
                          aria-label={`${label} ${formatDate(session.trained_on)} 第 ${session.class_no} 次上課`}
                          className={`${textButton} -mr-1 min-w-11 shrink-0 justify-end`}
                          onClick={() => onOpen({ trainee, edit: { session, draft } })}
                        >
                          {label}
                        </button>
                      ))
                    }
                  />
                </li>
              );
            })}
          </ul>
          {state.hasMore && (
            <div className="pb-4">
              <LoadMore more={state.more} onLoadMore={loadMore} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

type CompactSessionProps = {
  session: SessionRecord;
  catalog: Catalog;
  highlightExerciseId: string;
  action: React.ReactNode;
};

/** 精簡版的一次上課：日期、次數、教練排成一行 */
function CompactSession({ session, catalog, highlightExerciseId, action }: CompactSessionProps) {
  return (
    <>
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h3 className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="font-bold">{formatDate(session.trained_on)}</span>
          <span className="text-sm text-muted wrap-anywhere">
            第 {session.class_no} 次・{catalog.profileName(session.coach_id)}
          </span>
        </h3>
        {action}
      </div>
      <ExerciseList session={session} catalog={catalog} highlightExerciseId={highlightExerciseId} compact />
      {session.note && <p className="mt-0.5 text-sm wrap-anywhere whitespace-pre-wrap text-muted">{session.note}</p>}
      {isModifiedByOther(session) && (
        <p className="mt-0.5 text-sm text-muted">
          最後修改：{catalog.profileName(session.updated_by)}，{formatDateTime(session.updated_at)}
        </p>
      )}
      {hasAssessment(session) && (
        <AssessmentDetails photoCount={session.photos.length} text={session.assessment_text} brief>
          <AssessmentContent session={session} catalog={catalog} />
        </AssessmentDetails>
      )}
    </>
  );
}
