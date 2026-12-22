import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/states";
import { TraineeView } from "./trainee-view";

export const metadata: Metadata = { title: "學員｜健身教練訓練紀錄（展示版）" };

export default function TraineePage() {
  return (
    // 網址的查詢參數只有在瀏覽器裡才知道，所以需要 Suspense。
    <Suspense fallback={<LoadingState />}>
      <TraineeView />
    </Suspense>
  );
}
