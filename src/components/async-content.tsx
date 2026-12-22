"use client";

import { useEffect, useState } from "react";
import { DataError } from "@/lib/data";
import { ErrorState, LoadingState } from "./states";

type Result<T> = { status: "loading" } | { status: "ready"; value: T } | { status: "error"; message: string };

type AsyncContentProps<T> = {
  /** 必須是固定的函式（模組層級或 useCallback），改變時會重新讀取 */
  load: () => Promise<T>;
  children: (value: T) => React.ReactNode;
};

/** 讀取資料，並統一處理載入中與發生錯誤。沒有資料時由 children 決定怎麼顯示。 */
export function AsyncContent<T>({ load, children }: AsyncContentProps<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result<T>>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    load().then(
      (value) => {
        if (!cancelled) setResult({ status: "ready", value });
      },
      (error: unknown) => {
        const message = error instanceof DataError ? error.message : "無法讀取資料，請稍後再試。";
        if (!cancelled) setResult({ status: "error", message });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [load, attempt]);

  if (result.status === "loading") return <LoadingState />;
  if (result.status === "error") {
    return <ErrorState message={result.message} onRetry={() => setAttempt((count) => count + 1)} />;
  }
  return children(result.value);
}
