"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { DataError, type Page } from "@/lib/data";
import { secondaryButton } from "./styles";

type State<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; items: T[]; total: number; page: number; hasMore: boolean; more: "idle" | "loading" | "error" };

export function errorMessage(error: unknown): string {
  return error instanceof DataError ? error.message : "無法連到資料，請稍後再試。";
}

/**
 * 分頁讀取的清單。load 必須是固定的函式（useCallback），改變時從第一頁重新讀取，
 * 新資料到達前先保留原本的畫面。
 */
export function usePagedList<T extends { id: string }>(load: (page: number) => Promise<Page<T>>) {
  const [state, setState] = useState<State<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  // 每次重新讀取加 1，較早送出、較晚回來的結果就不採用。
  const generation = useRef(0);

  function show(pages: Page<T>[]) {
    const last = pages.at(-1)!;
    setState({
      status: "ready",
      items: pages.flatMap((page) => page.items),
      total: last.total,
      page: last.page,
      hasMore: last.hasMore,
      more: "idle",
    });
  }

  const showFirstPage = useEffectEvent((page: Page<T>) => show([page]));

  useEffect(() => {
    const current = ++generation.current;
    load(1).then(
      (page) => {
        if (current === generation.current) showFirstPage(page);
      },
      (error: unknown) => {
        if (current === generation.current) setState({ status: "error", message: errorMessage(error) });
      },
    );
  }, [load, attempt]);

  function retry() {
    setState({ status: "loading" });
    setAttempt((count) => count + 1);
  }

  async function loadMore() {
    if (state.status !== "ready" || !state.hasMore || state.more === "loading") return;
    const current = generation.current;
    setState({ ...state, more: "loading" });
    try {
      const next = await load(state.page + 1);
      if (current !== generation.current) return;
      // 讀取期間若有人新增紀錄，下一頁會和前一頁重疊。
      const known = new Set(state.items.map((item) => item.id));
      setState({
        status: "ready",
        items: [...state.items, ...next.items.filter((item) => !known.has(item.id))],
        total: next.total,
        page: next.page,
        hasMore: next.hasMore,
        more: "idle",
      });
    } catch {
      if (current === generation.current) setState({ ...state, more: "error" });
    }
  }

  /** 修改或刪除後，重新讀取目前已載入的範圍 */
  async function reload() {
    const current = ++generation.current;
    const pageCount = state.status === "ready" ? state.page : 1;
    try {
      const pages = await Promise.all(Array.from({ length: pageCount }, (_, index) => load(index + 1)));
      if (current === generation.current) show(pages);
    } catch (error) {
      if (current === generation.current) setState({ status: "error", message: errorMessage(error) });
    }
  }

  return { state, loadMore, reload, retry };
}

/** 放在清單最下面：捲到附近時自動載入，也可以按按鈕。 */
export function LoadMore({ more, onLoadMore }: { more: "idle" | "loading" | "error"; onLoadMore: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const loadNext = useEffectEvent(onLoadMore);

  useEffect(() => {
    // 失敗後不自動重試，等使用者按按鈕。
    if (more !== "idle" || !button.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) loadNext();
      },
      { rootMargin: "300px" },
    );
    observer.observe(button.current);
    return () => observer.disconnect();
  }, [more]);

  return (
    <div className="pt-4 text-center">
      {more === "error" && (
        <p role="alert" className="mb-2 text-danger">
          載入失敗，請再試一次。
        </p>
      )}
      <button ref={button} type="button" className={secondaryButton} disabled={more === "loading"} onClick={onLoadMore}>
        {more === "loading" ? "載入中…" : "載入更多"}
      </button>
    </div>
  );
}
