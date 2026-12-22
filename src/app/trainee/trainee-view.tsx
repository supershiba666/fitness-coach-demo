"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";
import { AsyncContent } from "@/components/async-content";
import { useDemo } from "@/components/demo-context";
import { EmptyState, LoadingState } from "@/components/states";
import { data } from "@/lib/data";
import { traineeNoSchema, type Trainee } from "@/lib/domain/schemas";
import { TraineeHeader } from "./trainee-header";
import { loadCatalog } from "./catalog";
import { TraineeRecords } from "./trainee-records";

export function TraineeView() {
  const { role } = useDemo();
  const parsed = traineeNoSchema.safeParse(Number(useSearchParams().get("no")));
  const traineeNo = parsed.data;

  return (
    <>
      <TraineeHeader traineeNo={traineeNo} />
      <div className="mx-auto max-w-6xl p-4 md:px-6">
        {role === null ? (
          <LoadingState />
        ) : traineeNo ? (
          // 換學員時重新建立內容，不會短暫顯示上一位的資料
          <TraineeContent key={traineeNo} traineeNo={traineeNo} />
        ) : (
          <EmptyState title="沒有指定學員" description="請按右上角的「切換」選擇學員。" />
        )}
      </div>
    </>
  );
}

function TraineeContent({ traineeNo }: { traineeNo: number }) {
  const load = useCallback(() => data.getTraineeByNo(traineeNo), [traineeNo]);
  return (
    <AsyncContent load={load}>
      {(trainee) =>
        trainee ? (
          <LoadedTrainee trainee={trainee} />
        ) : (
          <EmptyState title={`找不到學員 ${traineeNo}`} description="請按右上角的「切換」重新選擇。" />
        )
      }
    </AsyncContent>
  );
}

function LoadedTrainee({ trainee }: { trainee: Trainee }) {
  useEffect(() => {
    // 「最近看過」只是方便功能，存不進去時不影響查看課表。
    data.recordTraineeView(trainee.id).catch(() => undefined);
  }, [trainee.id]);

  return (
    <>
      {!trainee.is_active && (
        <p className="mb-3 rounded-xl bg-white p-4 text-muted">這個學員編號已停用，不能新增課表。</p>
      )}
      <AsyncContent load={loadCatalog}>
        {(catalogData) => <TraineeRecords trainee={trainee} catalogData={catalogData} />}
      </AsyncContent>
    </>
  );
}
