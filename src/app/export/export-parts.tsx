import { secondaryButton } from "@/components/styles";
import type { ExportSummary } from "@/lib/domain/export";
import type { JobState, SummaryState } from "./use-export";

type SummaryLineProps = {
  /** 條件不完整時說明要做什麼，不顯示數量 */
  hint?: string;
  state: SummaryState;
  onRetry: () => void;
  children: (summary: ExportSummary) => React.ReactNode;
};

/** 匯出前的數量 */
export function SummaryLine({ hint, state, onRetry, children }: SummaryLineProps) {
  if (hint || state.status !== "error") {
    return (
      <div role="status">{hint ?? (state.status === "ready" ? children(state.summary) : <p className="text-muted">計算中…</p>)}</div>
    );
  }
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <p className="text-danger">{state.message}</p>
      <button type="button" className={secondaryButton} onClick={onRetry}>
        再試一次
      </button>
    </div>
  );
}

/** 匯出的結果 */
export function JobMessage({ state }: { state: JobState }) {
  if (state.status === "error") {
    return (
      <p role="alert" className="mt-3 text-danger">
        沒有下載成功：{state.message}
      </p>
    );
  }
  return (
    <p role="status" className={state.status === "done" ? "mt-3 rounded-lg bg-highlight p-3" : ""}>
      {state.status === "done" && state.message}
    </p>
  );
}
