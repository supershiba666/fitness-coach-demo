"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AsyncContent } from "@/components/async-content";
import { useDemo } from "@/components/demo-context";
import { NoticeToast, type Notice } from "@/components/notice-toast";
import { LoadingState } from "@/components/states";
import { data, listAll } from "@/lib/data";
import { COMPARE_SLOTS, parseCompareNos, type CompareNos } from "@/lib/domain/compare";
import { matchesCriteria } from "@/lib/domain/sessions";
import { loadCatalog, useCatalog, type CatalogData } from "../trainee/catalog";
import { savedMessage } from "../trainee/session-form";
import { CompareColumn, type ColumnRefresh } from "./compare-column";
import { CompareFilterBar, NO_COMPARE_FILTER, type CompareFilter } from "./compare-filter";
import { SessionPanel, type PanelTarget } from "./session-panel";

export function CompareView() {
  const { role } = useDemo();
  const nos = parseCompareNos(useSearchParams().get("no"));
  if (role === null) return <LoadingState />;
  return <AsyncContent load={loadCatalog}>{(catalogData) => <CompareBoard nos={nos} catalogData={catalogData} />}</AsyncContent>;
}

function CompareBoard({ nos, catalogData }: { nos: CompareNos; catalogData: CatalogData }) {
  const catalog = useCatalog(catalogData);
  const [filter, setFilter] = useState<CompareFilter>(NO_COMPARE_FILTER);
  const [target, setTarget] = useState<PanelTarget | null>(null);
  const [refresh, setRefresh] = useState<ColumnRefresh>({ count: 0 });
  const [notice, setNotice] = useState<Notice | null>(null);
  const exerciseIds = useTraineeExerciseIds(nos, refresh.count);
  const { scroller, slot: visibleSlot, onScroll, show } = useVisibleSlot();

  // 填寫中的學員被換掉或清空時，收起填寫區；內容留在草稿
  const targetSlot = target ? nos.indexOf(target.trainee.trainee_no) : -1;
  const panel = targetSlot === -1 ? null : target;

  function finish(sessionId?: string) {
    if (target) setRefresh(({ count }) => ({ count: count + 1, traineeId: target.trainee.id, sessionId }));
    setTarget(null);
  }

  return (
    <div className="flex h-[calc(100dvh-var(--banner-height)-var(--nav-height))] min-h-96 flex-col">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <h1 className="mr-1 text-xl font-bold max-md:sr-only">四人比較</h1>
        <CompareFilterBar
          filter={filter}
          exercises={catalog.exercises.filter(({ id }) => exerciseIds.has(id) || id === filter.exerciseId)}
          onChange={setFilter}
        />
        <SlotSwitcher nos={nos} visibleSlot={visibleSlot} onShow={show} />
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* 電腦四欄；平板一次兩欄、手機一次一欄，左右滑動切換 */}
        <div
          ref={scroller}
          className="flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto overflow-y-hidden px-3 pb-2 [scrollbar-width:none] scroll-px-3 xl:gap-2"
          onScroll={onScroll}
        >
          {nos.map((no, slot) => (
            <CompareColumn
              key={`${slot}-${no}`}
              nos={nos}
              slot={slot}
              filter={filter}
              catalog={catalog}
              refresh={refresh}
              target={panel}
              onOpen={(next) => {
                setNotice(null);
                setTarget(next);
              }}
            />
          ))}
        </div>

        {panel && (
          <SessionPanel
            key={`${panel.trainee.id}-${panel.edit?.session.id ?? "new"}`}
            target={panel}
            catalog={catalog}
            // 蓋住另外兩欄，正在填的學員和隔壁一位仍看得到
            side={targetSlot < COMPARE_SLOTS / 2 ? "right" : "left"}
            onSaved={(session) => {
              const hidden = !matchesCriteria(session, filter) && "。不符合目前的篩選，清除篩選後才看得到";
              setNotice({ text: `${panel.edit ? "已儲存修改" : savedMessage(session)}${hidden || ""}` });
              finish(session.id);
            }}
            onClose={() => finish()}
          />
        )}
      </div>
      {notice && <NoticeToast notice={notice} onClose={() => setNotice(null)} />}
    </div>
  );
}

/** 這幾位學員做過的動作，給共用的篩選選單 */
function useTraineeExerciseIds(nos: CompareNos, version: number): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const key = nos.join();

  useEffect(() => {
    let cancelled = false;
    const load = async (no: number | null) => {
      const trainee = no && (await data.getTraineeByNo(no));
      return trainee ? listAll((page) => data.listTraineeExercises(trainee.id, page)) : [];
    };
    Promise.all(parseCompareNos(key).map(load)).then(
      (lists) => {
        if (!cancelled) setIds(new Set(lists.flat().map((exercise) => exercise.id)));
      },
      () => undefined, // 各欄會顯示錯誤
    );
    return () => {
      cancelled = true;
    };
  }, [key, version]);

  return ids;
}

/** 平板和手機目前看到第幾欄 */
function useVisibleSlot() {
  const scroller = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState(0);
  const columns = () => [...(scroller.current?.children ?? [])] as HTMLElement[];

  return {
    scroller,
    slot,
    onScroll() {
      const [first, second] = columns();
      if (!first || !second || !scroller.current) return;
      setSlot(Math.round(scroller.current.scrollLeft / (second.offsetLeft - first.offsetLeft)));
    },
    show(next: number) {
      const [first] = columns();
      const column = columns()[next];
      if (first && column) scroller.current?.scrollTo({ left: column.offsetLeft - first.offsetLeft });
    },
  };
}

type SlotSwitcherProps = { nos: CompareNos; visibleSlot: number; onShow: (slot: number) => void };

function SlotSwitcher({ nos, visibleSlot, onShow }: SlotSwitcherProps) {
  const nameOf = (slot: number) => nos[slot] ?? "空";
  const button = (active: boolean) =>
    `min-h-11 min-w-0 rounded-lg border border-brand px-2 whitespace-nowrap max-md:flex-1 ${active ? "bg-brand text-white" : "bg-white text-brand"}`;
  return (
    <>
      <div role="group" aria-label="切換顯示的學員" className="flex w-full gap-1.5 md:hidden">
        {nos.map((_, slot) => (
          <button
            key={slot}
            type="button"
            aria-pressed={slot === visibleSlot}
            className={button(slot === visibleSlot)}
            onClick={() => onShow(slot)}
          >
            {nameOf(slot)}
          </button>
        ))}
      </div>
      <div role="group" aria-label="切換顯示的學員" className="ml-auto hidden gap-1.5 md:flex xl:hidden">
        {[0, 2].map((slot) => (
          <button
            key={slot}
            type="button"
            aria-pressed={slot === (visibleSlot < 1 ? 0 : 2)}
            className={button(slot === (visibleSlot < 1 ? 0 : 2))}
            onClick={() => onShow(slot)}
          >
            {nameOf(slot)}、{nameOf(slot + 1)}
          </button>
        ))}
      </div>
    </>
  );
}
