/** 每個畫面共用的三種狀態：載入中、沒有資料、發生錯誤。 */

const box = "rounded-xl bg-white p-8 text-center";

export function LoadingState() {
  return (
    <div role="status" className={`${box} text-muted`}>
      載入中…
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className={box}>
      <p className="font-bold">{title}</p>
      {description && <p className="mt-1 text-muted">{description}</p>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className={box}>
      <p className="font-bold">發生錯誤</p>
      <p className="mt-1 text-muted">{message}</p>
      <button type="button" className="mt-4 min-h-11 rounded-lg bg-brand px-4 text-white" onClick={onRetry}>
        再試一次
      </button>
    </div>
  );
}
