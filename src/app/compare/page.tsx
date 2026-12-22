import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/states";
import { CompareView } from "./compare-view";

export const metadata: Metadata = { title: "四人比較｜健身教練訓練紀錄（展示版）" };

export default function ComparePage() {
  return (
    // 網址的查詢參數只有在瀏覽器裡才知道，所以需要 Suspense。
    <Suspense fallback={<LoadingState />}>
      <CompareView />
    </Suspense>
  );
}
