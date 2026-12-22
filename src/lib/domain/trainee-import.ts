import { TRAINEE_NO_DIGITS, traineeNoSchema, type Trainee } from "./schemas";

export const MAX_IMPORT = 2000;

/** 批次新增的預覽。只有 fresh 會新增。 */
export type TraineeImport = {
  fresh: number[];
  existing: Pick<Trainee, "trainee_no" | "is_active">[];
  /** 這次出現不只一次的編號，不含已經存在的 */
  repeated: { no: number; count: number }[];
  invalid: { text: string; reason: string }[];
};

type ParsedNos = Pick<TraineeImport, "invalid"> & {
  /** 編號和出現的次數 */
  counts: Map<number, number>;
};

/** 全形數字轉半形，開頭的 0 不算 */
export function parseTraineeNo(raw: string): { no: number } | { reason: string } {
  const text = raw.normalize("NFKC").trim();
  if (!/^\d+$/.test(text)) return { reason: "只能是正整數" };
  const no = Number(text);
  if (no === 0) return { reason: "必須大於 0" };
  if (!traineeNoSchema.safeParse(no).success) return { reason: `最多 ${TRAINEE_NO_DIGITS} 位數` };
  return { no };
}

/** 用逗號、頓號、分號、空白或換行分開 */
export function splitTraineeNos(raw: string): string[] {
  return raw
    .normalize("NFKC")
    .split(/[,、;\s]+/)
    .filter(Boolean);
}

export function parseImport(parts: readonly string[]): ParsedNos {
  const counts = new Map<number, number>();
  const invalid = new Map<string, string>();
  for (const part of parts) {
    const result = parseTraineeNo(part);
    if ("no" in result) counts.set(result.no, (counts.get(result.no) ?? 0) + 1);
    else invalid.set(part, result.reason);
  }
  return { counts, invalid: [...invalid].map(([text, reason]) => ({ text, reason })) };
}

export function buildImport({ counts, invalid }: ParsedNos, existing: readonly Trainee[]): TraineeImport {
  const known = new Set(existing.map((trainee) => trainee.trainee_no));
  const fresh = [...counts.keys()].filter((no) => !known.has(no));
  return {
    fresh,
    existing: existing.map(({ trainee_no, is_active }) => ({ trainee_no, is_active })),
    repeated: fresh.map((no) => ({ no, count: counts.get(no)! })).filter(({ count }) => count > 1),
    invalid,
  };
}

/** 拆成一列一列的儲存格。引號裡的分隔符號和換行屬於內容。 */
function parseCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    rows.push([...row, cell]);
    row = [];
    cell = "";
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') cell += text[++index]!;
      else quoted = false;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n") endRow();
    else if (char !== "\r") cell += char;
  }
  endRow();
  return rows;
}

/** 有「學員編號」標題就讀那一欄，沒有就讀第一欄。其他欄位的內容不會用到。 */
export function readCsvTraineeNos(text: string): string[] {
  const firstLine = text.split("\n", 1)[0]!;
  const delimiter = [",", "\t", ";"].find((char) => firstLine.includes(char)) ?? ",";
  const rows = parseCsv(text, delimiter);
  const column = rows[0]!.findIndex((cell) => cell.normalize("NFKC").replace(/\s/g, "") === "學員編號");
  return (column === -1 ? rows : rows.slice(1))
    .map((row) => (row[Math.max(column, 0)] ?? "").trim())
    .filter(Boolean);
}

/** Excel 在中文 Windows 另存的 CSV 是 Big5，不是 UTF-8 */
export function decodeCsv(bytes: Uint8Array<ArrayBuffer>): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("big5").decode(bytes);
  }
}
