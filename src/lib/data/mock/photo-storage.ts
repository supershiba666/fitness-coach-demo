import { StorageFullError } from "../errors";

/** 展示版的照片檔案。localStorage 只有幾 MB，放不下照片，所以另外存在 IndexedDB。 */
export interface PhotoStorage {
  get(id: string): Promise<Blob | null>;
  put(id: string, image: Blob): Promise<void>;
  remove(ids: string[]): Promise<void>;
  ids(): Promise<string[]>;
  clear(): Promise<void>;
}

export function memoryPhotoStorage(): PhotoStorage {
  const map = new Map<string, Blob>();
  return {
    get: async (id) => map.get(id) ?? null,
    put: async (id, image) => void map.set(id, image),
    remove: async (ids) => ids.forEach((id) => map.delete(id)),
    ids: async () => [...map.keys()],
    clear: async () => map.clear(),
  };
}

const STORE = "photos";

/** 直接存 Blob 在部分 Safari 會失敗，所以存成位元組 */
type StoredPhoto = { type: string; bytes: ArrayBuffer };

function openDatabase(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function indexedDbPhotoStorage(database: IDBDatabase): PhotoStorage {
  /** 等整筆交易寫完才算成功，空間不足時不會留下一半的照片 */
  function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const fail = (error: DOMException | null) =>
        reject(error?.name === "QuotaExceededError" ? new StorageFullError() : error);
      transaction.onabort = () => fail(transaction.error);
      transaction.onerror = () => fail(transaction.error);
      try {
        const request = action(transaction.objectStore(STORE));
        transaction.oncomplete = () => resolve(request?.result as T);
      } catch (error) {
        fail(error as DOMException);
      }
    });
  }

  return {
    async get(id) {
      const stored = await run<StoredPhoto | undefined>("readonly", (store) => store.get(id));
      return stored ? new Blob([stored.bytes], { type: stored.type }) : null;
    },
    async put(id, image) {
      const stored: StoredPhoto = { type: image.type, bytes: await image.arrayBuffer() };
      await run("readwrite", (store) => store.put(stored, id));
    },
    async remove(ids) {
      if (ids.length > 0) await run<undefined>("readwrite", (store) => ids.forEach((id) => store.delete(id)));
    },
    ids: async () => (await run("readonly", (store) => store.getAllKeys())).map(String),
    clear: () => run<undefined>("readwrite", (store) => store.clear()),
  };
}

/** 第一次用到照片時才打開。瀏覽器禁止使用 IndexedDB 時改存在記憶體，關閉頁面後就會消失。 */
export function browserPhotoStorage(name: string): PhotoStorage {
  let opened: Promise<PhotoStorage> | undefined;
  const storage = () =>
    (opened ??=
      typeof indexedDB === "undefined"
        ? Promise.resolve(memoryPhotoStorage())
        : openDatabase(name).then(indexedDbPhotoStorage, memoryPhotoStorage));
  return {
    get: async (id) => (await storage()).get(id),
    put: async (id, image) => (await storage()).put(id, image),
    remove: async (ids) => (await storage()).remove(ids),
    ids: async () => (await storage()).ids(),
    clear: async () => (await storage()).clear(),
  };
}
