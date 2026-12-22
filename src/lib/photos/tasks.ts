import { DataError } from "@/lib/data/errors";

export type PhotoTask = { status: "waiting" | "working" | "done" } | { status: "failed"; message: string };

export type PhotoTasks = ReturnType<typeof createPhotoTasks>;

type PhotoTasksOptions = {
  /** 壓縮並存好一張照片 */
  process: (id: string, file: Blob) => Promise<void>;
  /** 刪除已存好、但不再需要的照片 */
  discard: (ids: string[]) => Promise<void>;
};

/**
 * 照片處理的排隊清單。不屬於任何畫面，所以切換學員後仍會繼續處理。
 * 一次只處理一張，避免手機記憶體不足；一張失敗不影響其他張。
 */
export function createPhotoTasks({ process, discard }: PhotoTasksOptions) {
  let tasks: ReadonlyMap<string, PhotoTask> = new Map();
  const files = new Map<string, Blob>();
  const listeners = new Set<() => void>();
  let running = false;

  function update(change: (next: Map<string, PhotoTask>) => void) {
    const next = new Map(tasks);
    change(next);
    tasks = next;
    listeners.forEach((listener) => listener());
  }

  async function processOne(id: string, file: Blob) {
    update((next) => next.set(id, { status: "working" }));
    let result: PhotoTask = { status: "done" };
    try {
      await process(id, file);
    } catch (error) {
      result = { status: "failed", message: error instanceof DataError ? error.message : "照片處理失敗，請再試一次。" };
    }
    // 處理到一半被移除
    if (!tasks.has(id)) return discard([id]).catch(() => undefined);
    if (result.status === "done") files.delete(id);
    update((next) => next.set(id, result));
  }

  async function run() {
    if (running) return;
    running = true;
    for (;;) {
      const id = [...tasks].find(([, task]) => task.status === "waiting")?.[0];
      const file = id && files.get(id);
      if (!id || !file) break;
      await processOne(id, file);
    }
    running = false;
  }

  function forget(ids: Iterable<string>) {
    const known = [...ids].filter((id) => tasks.has(id));
    if (known.length === 0) return;
    known.forEach((id) => files.delete(id));
    update((next) => known.forEach((id) => next.delete(id)));
  }

  return {
    add(items: { id: string; file: Blob }[]) {
      items.forEach(({ id, file }) => files.set(id, file));
      update((next) => items.forEach(({ id }) => next.set(id, { status: "waiting" })));
      void run();
    },
    retry(ids: string[]) {
      update((next) =>
        ids.filter((id) => next.get(id)?.status === "failed").forEach((id) => next.set(id, { status: "waiting" })),
      );
      void run();
    },
    /** 不再追蹤這些照片，已存好的檔案保留 */
    forget,
    /** 移除還沒存進紀錄的照片，連同檔案一起刪除 */
    remove(ids: string[]) {
      forget(ids);
      // 刪不掉只是多佔一點空間，不影響填寫
      if (ids.length > 0) void discard(ids).catch(() => undefined);
    },
    clear: () => forget([...tasks.keys()]),
    /** 內容沒有變動時會是同一個物件 */
    snapshot: () => tasks,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
