import type { Cell, Table } from "@/lib/domain/export";

/** 開頭的空白之後是 =、+、-、@（含全形），試算表軟體可能當成公式 */
const FORMULA_START = /^\s*[=+\-@＝＋－＠]/;

/** 前面加單引號，Excel 才會當成文字。CSV 沒有文字格式，所以單引號看得到。 */
export function escapeFormula(text: string): string {
  return FORMULA_START.test(text) ? `'${text}` : text;
}

function csvCell(cell: Cell): string {
  if (cell === null) return "";
  if (typeof cell === "number") return String(cell);
  const text = escapeFormula(cell);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** 開頭的 BOM 讓 Excel 用 UTF-8 讀取，中文才不會變成亂碼 */
export function toCsv({ columns, rows }: Table): Uint8Array<ArrayBuffer> {
  const lines = [columns.map((column) => column.header), ...rows].map((row) => row.map(csvCell).join(","));
  return new TextEncoder().encode(`\uFEFF${lines.join("\r\n")}\r\n`);
}
