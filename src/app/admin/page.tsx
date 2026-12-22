import type { Metadata } from "next";
import { Page } from "@/components/page";
import { AdminView } from "./admin-view";

export const metadata: Metadata = { title: "管理｜健身教練訓練紀錄（展示版）" };

export default function AdminPage() {
  return (
    <Page title="管理" permission="openAdmin">
      <AdminView />
    </Page>
  );
}
