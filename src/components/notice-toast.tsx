export type Notice = { text: string; error?: boolean };

/** 操作結果。固定在儲存按鈕上方，捲到哪裡都看得到。 */
export function NoticeToast({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--nav-height)+5rem)] z-20 flex justify-center px-4">
      <div
        role={notice.error ? "alert" : "status"}
        className={`pointer-events-auto flex items-center gap-2 rounded-lg pl-4 text-white shadow-lg ${notice.error ? "bg-danger" : "bg-brand"}`}
      >
        {notice.text}
        <button type="button" className="min-h-11 shrink-0 px-4 underline underline-offset-4" onClick={onClose}>
          關閉
        </button>
      </div>
    </div>
  );
}
