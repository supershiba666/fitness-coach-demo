/** 忽略空白、大小寫和全形半形的差異，避免同一個動作或帳號重複建立 */
export function isSameName(a: string, b: string): boolean {
  const normalize = (name: string) => name.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  return normalize(a) === normalize(b);
}
