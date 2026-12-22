"use client";

import { AsyncContent } from "@/components/async-content";
import { Tabs } from "@/components/tabs";
import { loadCatalog, useCatalog, type CatalogData } from "../trainee/catalog";
import { PackageExport } from "./package-export";
import { ReportExport } from "./report-export";

export function ExportView() {
  return <AsyncContent load={loadCatalog}>{(catalogData) => <ExportTabs catalogData={catalogData} />}</AsyncContent>;
}

function ExportTabs({ catalogData }: { catalogData: CatalogData }) {
  const catalog = useCatalog(catalogData);
  return (
    <Tabs
      label="匯出方式"
      // 兩邊都保留，切換時已選的條件和進行中的打包不會中斷
      tabs={[
        { id: "report", label: "報表匯出", content: <ReportExport catalog={catalog} /> },
        { id: "package", label: "學員資料打包", content: <PackageExport catalog={catalog} /> },
      ]}
      panelClassName="rounded-xl bg-white p-4 md:p-5"
    />
  );
}
