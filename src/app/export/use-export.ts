"use client";

import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/components/paged-list";
import { data } from "@/lib/data";
import type { ExportSummary } from "@/lib/domain/export";
import type { SessionCriteria } from "@/lib/domain/sessions";

export type SummaryState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; summary: ExportSummary };

/** 符合條件的數量。條件一改變就回到載入中，不會顯示舊條件的數量。 */
export function useExportSummary(criteria: SessionCriteria): { state: SummaryState; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ request: string; state: SummaryState } | null>(null);
  const key = JSON.stringify(criteria);
  const request = `${attempt} ${key}`;

  useEffect(() => {
    let cancelled = false;
    const show = (state: SummaryState) => {
      if (!cancelled) setResult({ request, state });
    };
    data.summarizeSessions(JSON.parse(key) as SessionCriteria).then(
      (summary) => show({ status: "ready", summary }),
      (error: unknown) => show({ status: "error", message: errorMessage(error) }),
    );
    return () => {
      cancelled = true;
    };
  }, [key, request]);

  return {
    state: result?.request === request ? result.state : { status: "loading" },
    retry: () => setAttempt((count) => count + 1),
  };
}

export type JobState =
  | { status: "idle" | "running" }
  | { status: "done"; message: string }
  | { status: "error"; message: string };

/** 一次執行一件匯出工作，回傳完成的訊息。離開頁面、切換身分或重設時自動取消。 */
export function useExportJob() {
  const [state, setState] = useState<JobState>({ status: "idle" });
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function run(job: (signal: AbortSignal) => Promise<string>) {
    controller.current?.abort();
    const { signal } = (controller.current = new AbortController());
    setState({ status: "running" });
    try {
      const message = await job(signal);
      if (!signal.aborted) setState({ status: "done", message });
    } catch (error) {
      if (!signal.aborted) setState({ status: "error", message: errorMessage(error) });
    }
  }

  function cancel() {
    controller.current?.abort();
    setState({ status: "done", message: "已取消，沒有下載檔案。" });
  }

  return { state, run, cancel, clear: () => setState({ status: "idle" }) };
}
