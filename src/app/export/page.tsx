import type { Metadata } from "next";
import { Page } from "@/components/page";
import { ExportView } from "./export-view";

export const metadata: Metadata = { title: "匯出｜健身教練訓練紀錄（展示版）" };

export default function ExportPage() {
  return (
    <Page title="匯出" permission="exportData">
      <ExportView />
    </Page>
  );
}
