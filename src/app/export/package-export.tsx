"use client";

import { useState } from "react";
import { primaryButton, secondaryButton } from "@/components/styles";
import { MAX_PACKAGE_TRAINEES } from "@/lib/domain/export";
import { taipeiToday } from "@/lib/domain/format";
import type { Trainee } from "@/lib/domain/schemas";
import { FAILURE_FILE, packTraineeData, saveFile, type PackageProgress } from "@/lib/export";
import type { Catalog } from "../trainee/catalog";
import { JobMessage, SummaryLine } from "./export-parts";
import { TraineePicker } from "./trainee-picker";
import { useExportJob, useExportSummary } from "./use-export";

export function PackageExport({ catalog }: { catalog: Catalog }) {
  const [trainees, setTrainees] = useState<Trainee[]>([]);
  const [progress, setProgress] = useState<PackageProgress | null>(null);
  const { state: job, run, cancel, clear } = useExportJob();
  const { state: summary, retry } = useExportSummary({ traineeIds: trainees.map(({ id }) => id) });

  const tooMany = trainees.length > MAX_PACKAGE_TRAINEES;

  function download() {
    setProgress(null);
    void run(async (signal) => {
      const { zip, photosSaved, photosFailed } = await packTraineeData(trainees, catalog, signal, (next) => {
        if (!signal.aborted) setProgress(next);
      });
      signal.throwIfAborted();
      saveFile(zip, `學員資料_${taipeiToday()}.zip`);
      const failed = photosFailed > 0 ? `${photosFailed} 張照片失敗，請看 ZIP 裡的「${FAILURE_FILE}」。` : "";
      return `已下載 ${trainees.length} 位學員、${photosSaved} 張照片。${failed}`;
    });
  }

  if (job.status === "running") return <Progress progress={progress} onCancel={cancel} />;

  return (
    <>
      <p className="mb-3 text-muted">
        每位學員一個資料夾，包含所有日期的訓練紀錄和評估表照片。已選 {trainees.length} 位，一次最多{" "}
        {MAX_PACKAGE_TRAINEES} 位。
      </p>
      <TraineePicker
        selected={trainees}
        onChange={(update) => {
          clear();
          setTrainees(update);
        }}
      />

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        {tooMany ? (
          <p role="alert" className="text-danger">
            已選 {trainees.length} 位，一次最多 {MAX_PACKAGE_TRAINEES} 位，請分批下載。
          </p>
        ) : (
          <SummaryLine hint={trainees.length === 0 ? "請先加入學員。" : undefined} state={summary} onRetry={retry}>
            {({ sessions, photos }) => (
              <p className="text-xl font-bold">
                {sessions.toLocaleString()} 次上課、{photos.toLocaleString()} 張照片
              </p>
            )}
          </SummaryLine>
        )}
        <button
          type="button"
          className={`${primaryButton} max-md:w-full`}
          disabled={tooMany || trainees.length === 0}
          onClick={download}
        >
          下載 ZIP
        </button>
      </div>
      <JobMessage state={job} />
    </>
  );
}

function Progress({ progress, onCancel }: { progress: PackageProgress | null; onCancel: () => void }) {
  // 學員和照片各算一步，沒有照片時進度也會前進
  const percent = progress
    ? Math.floor(
        ((progress.traineeIndex - 1 + progress.photosDone) / (progress.traineeCount + progress.photosTotal)) * 100,
      )
    : 0;
  return (
    <>
      <p className="font-bold">正在打包，請不要關閉頁面</p>
      <div
        role="progressbar"
        aria-label="打包進度"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="my-3 h-3 overflow-hidden rounded-full bg-highlight"
      >
        <div className="h-full bg-brand" style={{ width: `${percent}%` }} />
      </div>
      {progress ? (
        <>
          <p>
            第 {progress.traineeIndex} 位，共 {progress.traineeCount} 位：學員 {progress.traineeNo}
          </p>
          <p>
            照片 {progress.photosDone} / {progress.photosTotal}
          </p>
          {progress.photosFailed > 0 && (
            <p className="text-danger">{progress.photosFailed} 張照片失敗，已略過</p>
          )}
        </>
      ) : (
        <p>正在讀取訓練紀錄…</p>
      )}
      <button type="button" className={`${secondaryButton} mt-4 max-md:w-full`} onClick={onCancel}>
        取消
      </button>
    </>
  );
}
