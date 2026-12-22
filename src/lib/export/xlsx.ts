import { strToU8, zipSync } from "fflate";
import { DataError } from "@/lib/data/errors";
import type { Cell, Table } from "@/lib/domain/export";

/**
 * 產生只有一張表格的 Excel 檔。xlsx 是一個裝著 XML 的 ZIP。
 * 文字一律存成文字儲存格（inlineStr），Excel 不會當成公式，所以內容不必修改。
 */

/** Excel 的上限，超過時檔案會打不開 */
const MAX_ROWS = 1_048_576;
const MAX_CELL_LENGTH = 32_767;
const TOO_LONG = "…（內容太長，後面省略）";

/** styles.xml 裡 cellXfs 的順序 */
const STYLE = { normal: 0, date: 1, header: 2 } as const;

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const DOCUMENT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CONTENT = "application/vnd.openxmlformats-officedocument.spreadsheetml";

function escapeXml(text: string): string {
  return (
    text
      .replace(/\r\n?/g, "\n")
      // XML 不允許的控制字元，留著會讓整個檔案打不開
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
      // Excel 會把 _x0041_ 這種寫法換成別的字
      .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, "_x005F_")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
  );
}

function textCell(text: string, style: number = STYLE.normal): string {
  const fitted = text.length > MAX_CELL_LENGTH ? text.slice(0, MAX_CELL_LENGTH - TOO_LONG.length) + TOO_LONG : text;
  return `<c t="inlineStr" s="${style}"><is><t xml:space="preserve">${escapeXml(fitted)}</t></is></c>`;
}

/** Excel 的日期是從 1899-12-30 起算的天數 */
function dateSerial(isoDate: string): number {
  return (Date.parse(`${isoDate}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

function cellXml(cell: Cell, isDate = false): string {
  if (cell === null || cell === "") return "<c/>";
  if (typeof cell === "number") return `<c s="${STYLE.normal}"><v>${cell}</v></c>`;
  return isDate ? `<c s="${STYLE.date}"><v>${dateSerial(cell)}</v></c>` : textCell(cell);
}

function sheetXml({ columns, rows }: Table): string {
  const cols = columns.map(({ width }, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`);
  const header = columns.map((column) => textCell(column.header, STYLE.header));
  const body = rows.map((row) => `<row>${row.map((cell, index) => cellXml(cell, columns[index]?.isDate)).join("")}</row>`);
  return (
    `${XML}<worksheet xmlns="${MAIN}">` +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<cols>${cols.join("")}</cols><sheetData><row>${header.join("")}</row>${body.join("")}</sheetData></worksheet>`
  );
}

const align = '<alignment vertical="top" wrapText="1"/>';
const styles = `${XML}<styleSheet xmlns="${MAIN}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts>
<fonts count="2"><font><sz val="12"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="12"/><name val="Microsoft JhengHei"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">${align}</xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1">${align}</xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">${align}</xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const contentTypes = `${XML}<Types xmlns="${PACKAGE}/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="${CONTENT}.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${CONTENT}.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="${CONTENT}.styles+xml"/>
</Types>`;

const packageRels = `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${DOCUMENT}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
const workbookRels = `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${DOCUMENT}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${DOCUMENT}/styles" Target="styles.xml"/></Relationships>`;

export function toXlsx(table: Table, sheetName: string): Uint8Array<ArrayBuffer> {
  if (table.rows.length >= MAX_ROWS) throw new DataError("筆數超過 Excel 的上限，請縮小日期區間後分次下載。");
  return zipSync({
    "[Content_Types].xml": strToU8(contentTypes),
    "_rels/.rels": strToU8(packageRels),
    "xl/workbook.xml": strToU8(
      `${XML}<workbook xmlns="${MAIN}" xmlns:r="${DOCUMENT}"><sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRels),
    "xl/styles.xml": strToU8(styles),
    "xl/worksheets/sheet1.xml": strToU8(sheetXml(table)),
  });
}
