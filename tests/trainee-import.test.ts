import { describe, expect, it } from "vitest";
import type { Trainee } from "@/lib/domain/schemas";
import { buildImport, decodeCsv, parseImport, readCsvTraineeNos, splitTraineeNos } from "@/lib/domain/trainee-import";

const trainee = (no: number, isActive = true): Trainee => ({
  id: `t${no}`,
  trainee_no: no,
  is_active: isActive,
  created_at: "2026-01-01T00:00:00.000Z",
});

describe("批次新增的預覽", () => {
  it("分成可以新增、已經存在、這次重複和格式錯誤", () => {
    const parsed = parseImport(splitTraineeNos("1001, １００２、291\n1002 A12;0 -5 12.5 1234567 0031 A12 291"));
    expect(buildImport(parsed, [trainee(291, false)])).toEqual({
      fresh: [1001, 1002, 31],
      existing: [{ trainee_no: 291, is_active: false }],
      repeated: [{ no: 1002, count: 2 }],
      invalid: [
        { text: "A12", reason: "只能是正整數" },
        { text: "0", reason: "必須大於 0" },
        { text: "-5", reason: "只能是正整數" },
        { text: "12.5", reason: "只能是正整數" },
        { text: "1234567", reason: "最多 6 位數" },
      ],
    });
  });

  it("電話號碼不會被當成學員編號", () => {
    expect(parseImport(["0912345678"]).counts.size).toBe(0);
  });
});

describe("CSV", () => {
  it("有標題時只讀學員編號那一欄，欄位裡的逗號和換行不會錯位", () => {
    const text = '\uFEFF備註,學員編號\r\n"有,逗號\n和換行",1001\r\n"說 ""好""",1002\r\n空白,\r\n';
    expect(readCsvTraineeNos(new TextDecoder().decode(new TextEncoder().encode(text)))).toEqual(["1001", "1002"]);
  });

  it("標題在第一欄且開頭有 BOM", () => {
    expect(readCsvTraineeNos(decodeCsv(new TextEncoder().encode("\uFEFF學員編號,日期\n7,2026-01-01")))).toEqual(["7"]);
  });

  it("沒有標題時讀第一欄，含千分位的數字算格式錯誤，不會拆成兩個編號", () => {
    const parts = readCsvTraineeNos('1001,王\n"1,234",李\n');
    expect(parts).toEqual(["1001", "1,234"]);
    expect(parseImport(parts).invalid).toEqual([{ text: "1,234", reason: "只能是正整數" }]);
  });

  it("支援分號、Tab 和空檔案", () => {
    expect(readCsvTraineeNos("日期;學員編號\nx;8")).toEqual(["8"]);
    expect(readCsvTraineeNos("日期\t學員編號\nx\t9")).toEqual(["9"]);
    expect(readCsvTraineeNos("")).toEqual([]);
  });

  it("Excel 另存的 Big5 和 UTF-16 都讀得出標題", () => {
    // 「學員編號」的 Big5 編碼
    const big5 = [0xbe, 0xc7, 0xad, 0xfb, 0xbd, 0x73, 0xb8, 0xb9];
    const ascii = [...new TextEncoder().encode("\r\n1001")];
    expect(readCsvTraineeNos(decodeCsv(new Uint8Array([...big5, ...ascii])))).toEqual(["1001"]);

    const utf16 = [..."\uFEFF日期\t學員編號\nx\t9"].flatMap((char) => [char.charCodeAt(0) & 255, char.charCodeAt(0) >> 8]);
    expect(readCsvTraineeNos(decodeCsv(new Uint8Array(utf16)))).toEqual(["9"]);
  });
});
