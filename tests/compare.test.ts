import { describe, expect, it } from "vitest";
import { compareHref, parseCompareNos, replaceSlot, slotTakenBy } from "@/lib/domain/compare";

describe("四人比較的網址", () => {
  it("依欄位順序讀出四位，空的欄位保留位置", () => {
    expect(parseCompareNos("291,7,512,128")).toEqual([291, 7, 512, 128]);
    expect(parseCompareNos("291,,512")).toEqual([291, null, 512, null]);
    expect(parseCompareNos(null)).toEqual([null, null, null, null]);
  });

  it("重複時只保留第一個，不是編號的當作沒選，第五位以後忽略", () => {
    expect(parseCompareNos("7,7,291,7")).toEqual([7, null, 291, null]);
    expect(parseCompareNos("abc,-1,1.5,0")).toEqual([null, null, null, null]);
    expect(parseCompareNos("1,2,3,4,5")).toEqual([1, 2, 3, 4]);
  });

  it("寫進網址再讀回來相同", () => {
    for (const nos of [[291, 7, 512, 128], [null, 7, null, 128], [null, null, null, null]]) {
      const query = compareHref(nos).split("?no=")[1] ?? null;
      expect(parseCompareNos(query)).toEqual(nos);
    }
  });

  it("更換或清空一欄，不影響其他欄", () => {
    expect(replaceSlot([291, 7, 512, 128], 1, 66)).toEqual([291, 66, 512, 128]);
    expect(replaceSlot([291, 7, 512, 128], 1, null)).toEqual([291, null, 512, 128]);
  });

  it("找出已在其他欄的學員，自己這一欄不算", () => {
    expect(slotTakenBy([291, 7, null, null], 2, 7)).toBe(2);
    expect(slotTakenBy([291, 7, null, null], 1, 7)).toBeUndefined();
    expect(slotTakenBy([291, 7, null, null], 1, 66)).toBeUndefined();
  });
});
