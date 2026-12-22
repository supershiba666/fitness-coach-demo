import { createDrafts } from "./drafts";
import { createMockData } from "./mock";
import { browserPhotoStorage } from "./mock/photo-storage";
import { browserStorage, PREFIX } from "./mock/storage";
import type { Page, PageParams } from "./types";

const storage = browserStorage();
const mock = createMockData(storage, browserPhotoStorage(`${PREFIX}photos`));

/** 第二階段在這裡換成 supabase 實作。 */
export const data = mock.store;
export const demo = mock.demo;
export const drafts = createDrafts(storage, PREFIX);

/** 讀完每一頁。只用在動作、教練這類數量不多的清單，以及需要全部紀錄的匯出。 */
export async function listAll<T>(load: (params: PageParams) => Promise<Page<T>>): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const result = await load({ page, pageSize: 100 });
    all.push(...result.items);
    if (!result.hasMore) return all;
  }
}

export type { NewSessionDraft, SessionDraft } from "./drafts";
export * from "./errors";
export type { DataStore, DemoControls, Page, PageParams, SessionFilter } from "./types";
