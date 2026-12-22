/** 固定種子的亂數（mulberry32）。同一個種子永遠得到同一串結果，所以假資料在任何裝置都相同。 */
export function createRandom(seed: number) {
  let state = seed >>> 0;

  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** 包含頭尾的整數 */
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const chance = (probability: number) => next() < probability;

  function pick<T>(items: readonly T[]): T {
    return items[int(0, items.length - 1)] as T;
  }

  /** 不重複地挑出 count 個 */
  function sample<T>(items: readonly T[], count: number): T[] {
    const pool = [...items];
    return Array.from({ length: Math.min(count, pool.length) }, () => pool.splice(int(0, pool.length - 1), 1)[0] as T);
  }

  return { int, chance, pick, sample };
}

export type Random = ReturnType<typeof createRandom>;
