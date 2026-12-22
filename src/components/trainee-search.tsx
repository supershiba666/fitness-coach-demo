"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { data } from "@/lib/data";
import { can } from "@/lib/domain/permissions";
import { parseTraineeNo } from "@/lib/domain/trainee-import";
import { normalizeTraineeQuery, RECENT_TRAINEE_LIMIT } from "@/lib/domain/trainee-search";
import { useDemo } from "./demo-context";
import { ConfirmDialog } from "./dialogs";
import { errorMessage, LoadMore, usePagedList } from "./paged-list";
import { EmptyState, ErrorState, LoadingState } from "./states";
import { primaryButton } from "./styles";

export type TraineeSearchProps = {
  /** 目前正在看的學員 */
  currentNo?: number;
  onSelect?: () => void;
  /** 選了這位學員要前往的網址，預設是學員頁 */
  hrefFor?: (traineeNo: number) => string;
  /** 不能選的原因；可以選時回傳空的 */
  blockedReason?: (traineeNo: number) => string | undefined;
};

const traineeHref = (traineeNo: number) => `/trainee?no=${traineeNo}`;

/** 搜尋頁和學員頁的「切換」共用。沒有輸入時顯示最近看過的學員。 */
export function TraineeSearch(props: TraineeSearchProps) {
  const { currentNo, onSelect, hrefFor = traineeHref, blockedReason } = props;
  const [text, setText] = useState("");
  const query = normalizeTraineeQuery(text);
  const load = useCallback(
    (page: number) =>
      query ? data.listTrainees({ query, page }) : data.listRecentTrainees({ pageSize: RECENT_TRAINEE_LIMIT }),
    [query],
  );
  const { state, loadMore, retry } = usePagedList(load);
  const { role } = useDemo();
  const parsed = parseTraineeNo(query);
  const newNo = "no" in parsed && role && can(role, "addTrainee") && !blockedReason?.(parsed.no) ? parsed.no : null;

  return (
    <>
      <div className="relative">
        <input
          data-autofocus
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="search"
          aria-label="學員編號"
          placeholder="輸入學員編號"
          className="min-h-13 w-full rounded-lg border-2 border-brand bg-white pr-16 pl-3 text-xl"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {text && (
          <button
            type="button"
            className="absolute inset-y-0 right-0 min-w-14 px-3 text-muted"
            onClick={() => setText("")}
          >
            清除
          </button>
        )}
      </div>

      <p role="status" className="my-3 text-sm text-muted">
        {!query ? "最近看過的學員" : state.status === "ready" && `找到 ${state.total} 位學員`}
      </p>

      {state.status === "loading" && <LoadingState />}
      {state.status === "error" && <ErrorState message={state.message} onRetry={retry} />}
      {state.status === "ready" &&
        (state.items.length === 0 ? (
          query ? (
            <>
              <EmptyState title="找不到學員" description={`沒有編號以「${query}」開頭的學員。`} />
              {newNo !== null && <AddTrainee key={newNo} {...props} no={newNo} />}
            </>
          ) : (
            <EmptyState title="還沒有看過學員" description="輸入編號開始搜尋。" />
          )
        ) : (
          <>
            <ul aria-label={query ? "搜尋結果" : "最近看過的學員"} className="rounded-xl bg-white">
              {state.items.map((trainee) => (
                <li key={trainee.id} className="border-t border-line/50 first:border-t-0">
                  <TraineeOption
                    traineeNo={trainee.trainee_no}
                    href={hrefFor(trainee.trainee_no)}
                    blocked={blockedReason?.(trainee.trainee_no)}
                    tags={[
                      String(trainee.trainee_no) === query && "完全相符",
                      trainee.trainee_no === currentNo && "目前",
                      !trainee.is_active && "已停用",
                    ]}
                    onSelect={onSelect}
                  />
                </li>
              ))}
            </ul>
            {newNo !== null && <AddTrainee key={newNo} {...props} no={newNo} />}
            {state.hasMore && <LoadMore more={state.more} onLoadMore={loadMore} />}
          </>
        ))}
    </>
  );
}

/** 編號不存在時可以直接新增，確認後打開這位學員。已存在（包含已停用）時不顯示。 */
function AddTrainee({ no, currentNo, onSelect, hrefFor = traineeHref }: TraineeSearchProps & { no: number }) {
  const router = useRouter();
  const [isNew, setIsNew] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let cancelled = false;
    data.getTraineeByNo(no).then(
      (trainee) => {
        if (!cancelled) setIsNew(trainee === null);
      },
      () => undefined, // 搜尋結果會顯示錯誤
    );
    return () => {
      cancelled = true;
    };
  }, [no]);

  async function create() {
    setBusy(true);
    setProblem("");
    try {
      await data.createTrainee(no);
    } catch (error) {
      setProblem(errorMessage(error));
      setBusy(false);
      return;
    }
    // 畫面已經停在這個編號的「找不到學員」時，網址不會改變，要重新讀取
    if (no === currentNo) return window.location.reload();
    router.push(hrefFor(no));
    onSelect?.();
  }

  if (!isNew) return null;
  return (
    <>
      <button type="button" className={`${primaryButton} mt-3 w-full`} onClick={() => setConfirming(true)}>
        新增學員 {no}
      </button>
      {confirming && (
        <ConfirmDialog
          title={`新增學員 ${no}？`}
          confirmLabel="新增"
          busy={busy}
          error={problem}
          onConfirm={create}
          onClose={() => {
            setConfirming(false);
            setProblem("");
          }}
        >
          請確認編號沒有打錯。新增後會直接打開這位學員，只有管理者能停用編號。
        </ConfirmDialog>
      )}
    </>
  );
}

type TraineeOptionProps = {
  traineeNo: number;
  href: string;
  blocked?: string;
  tags: (string | false)[];
  onSelect?: () => void;
};

function TraineeOption({ traineeNo, href, blocked, tags, onSelect }: TraineeOptionProps) {
  const row = "flex min-h-13 items-center gap-3 px-4";
  const note = <span className="text-sm text-muted">{[...tags, blocked].filter(Boolean).join("・")}</span>;
  if (blocked) {
    return (
      <p className={`${row} text-muted`}>
        <span className="flex-1">學員 {traineeNo}</span>
        {note}
      </p>
    );
  }
  return (
    <Link href={href} prefetch={false} onClick={onSelect} className={row}>
      <span className="flex-1 font-bold">學員 {traineeNo}</span>
      {note}
      <span aria-hidden="true" className="text-muted">
        ›
      </span>
    </Link>
  );
}
