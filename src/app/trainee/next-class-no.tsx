"use client";

import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "@/components/paged-list";
import { ErrorState, LoadingState } from "@/components/states";
import { data } from "@/lib/data";

export type NextClassNo =
  | { status: "loading" }
  | { status: "ready"; value: number }
  | { status: "error"; message: string; retry: () => void };

/** 下一次是第幾次上課。紀錄有變動時重新計算，新的結果到達前保留原本的數字。 */
export function useNextClassNo(traineeId: string, enabled: boolean, version: number): NextClassNo {
  const [state, setState] = useState<NextClassNo>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    data.getNextClassNo(traineeId).then(
      (value) => {
        if (!cancelled) setState({ status: "ready", value });
      },
      (error: unknown) => {
        if (cancelled) return;
        // 已經有數字時保留，不打斷填寫
        setState((current) =>
          current.status === "ready" ? current : { status: "error", message: errorMessage(error), retry },
        );
      },
    );
    return () => {
      cancelled = true;
    };
  }, [traineeId, enabled, version, attempt, retry]);

  return state;
}

type NextClassNoContentProps = { state: NextClassNo; children: (nextClassNo: number) => React.ReactNode };

/** 知道下一次是第幾次之後，才顯示「本次上課」 */
export function NextClassNoContent({ state, children }: NextClassNoContentProps) {
  if (state.status === "ready") return children(state.value);
  return (
    <div className="rounded-xl bg-white p-4">
      {state.status === "loading" ? <LoadingState /> : <ErrorState message={state.message} onRetry={state.retry} />}
    </div>
  );
}
