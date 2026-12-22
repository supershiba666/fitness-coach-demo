"use client";

import { useEffect, useRef, useState } from "react";
import { ROLE_LABELS } from "@/lib/domain/format";
import { roleSchema } from "@/lib/domain/schemas";
import { ConfirmDialog } from "./dialogs";
import { useDemo } from "./demo-context";

export function DemoBanner() {
  const { role, setRole, reset } = useDemo();
  const banner = useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");

  // 學員頁的標題列固定在這一條的下方，所以要知道實際高度（字級放大時會折行）。
  useEffect(() => {
    const element = banner.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty("--banner-height", `${element.offsetHeight}px`);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function confirmReset() {
    reset();
    setConfirming(false);
    setMessage("已重設展示資料");
  }

  return (
    <div ref={banner} className="sticky top-0 z-30 border-b border-[#e0c25a] bg-notice pt-[env(safe-area-inset-top)]">
      <div className="flex min-h-13 flex-wrap items-center justify-between gap-x-2 px-3 py-1 md:px-6">
        <p className="text-[13px] font-medium md:text-base">展示版，資料皆為虛構</p>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <span className="sr-only md:not-sr-only">切換身分</span>
            <select
              className="min-h-11 rounded-lg border border-brand bg-white px-1 text-base md:px-2"
              value={role ?? ""}
              disabled={role === null}
              onChange={(event) => setRole(roleSchema.parse(event.target.value))}
            >
              {role === null && <option value="">讀取中</option>}
              {roleSchema.options.map((option) => (
                <option key={option} value={option}>
                  {ROLE_LABELS[option]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="min-h-11 rounded-lg px-1.5 text-[13px] text-brand underline underline-offset-4 md:px-3 md:text-sm"
            onClick={() => {
              setMessage("");
              setConfirming(true);
            }}
          >
            重設展示資料
          </button>
        </div>
      </div>
      <p role="status" className={message ? "bg-brand px-3 py-2 text-center text-sm text-white" : "sr-only"}>
        {message}
      </p>

      {confirming && (
        <ConfirmDialog
          title="重設展示資料？"
          confirmLabel="確定重設"
          onConfirm={confirmReset}
          onClose={() => setConfirming(false)}
        >
          你在這個瀏覽器新增或修改的內容都會清除，回到最初的假資料。
        </ConfirmDialog>
      )}
    </div>
  );
}
