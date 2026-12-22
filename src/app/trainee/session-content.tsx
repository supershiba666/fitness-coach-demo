"use client";

import { useState } from "react";
import { formatDate, formatDateTime, formatPrescription } from "@/lib/domain/format";
import type { SessionRecord } from "@/lib/domain/schemas";
import { hasAssessment, isModifiedByOther } from "@/lib/domain/sessions";
import type { Catalog } from "./catalog";
import { PhotoGrid } from "./photos";

type SessionContentProps = {
  session: SessionRecord;
  catalog: Catalog;
  /** 依動作篩選時，標出符合的那一列 */
  highlightExerciseId?: string;
  actions?: React.ReactNode;
};

/** 一次上課的完整內容（唯讀）。電腦三欄，手機由上到下。 */
export function SessionContent({ session, catalog, highlightExerciseId, actions }: SessionContentProps) {
  return (
    <div className="grid grid-cols-1 gap-2 @wide:grid-cols-[150px_minmax(0,1fr)_250px] @wide:gap-4">
      <div className="flex flex-wrap gap-x-3 @wide:block">
        <h3 className="font-bold">{formatDate(session.trained_on)}</h3>
        <p>第 {session.class_no} 次上課</p>
        <p>{catalog.profileName(session.coach_id)}</p>
      </div>

      <ExerciseList session={session} catalog={catalog} highlightExerciseId={highlightExerciseId} />

      <div>
        {session.note && <p className="wrap-anywhere whitespace-pre-wrap text-muted">{session.note}</p>}
        {isModifiedByOther(session) && (
          <p className="text-sm text-muted">
            最後修改：{catalog.profileName(session.updated_by)}，{formatDateTime(session.updated_at)}
          </p>
        )}
        {actions && <div className="mt-2 flex gap-2">{actions}</div>}
      </div>

      {hasAssessment(session) && (
        <div className="border-t border-dashed border-line @wide:col-span-2 @wide:col-start-2">
          <Assessment session={session} catalog={catalog} />
        </div>
      )}
    </div>
  );
}

type ExerciseListProps = Pick<SessionContentProps, "session" | "catalog" | "highlightExerciseId"> & {
  /** 四人比較用較小的字和行距 */
  compact?: boolean;
};

export function ExerciseList({ session, catalog, highlightExerciseId, compact = false }: ExerciseListProps) {
  return (
    <ul>
      {session.exercises.map((exercise) => (
        <li
          key={exercise.id}
          className={`-mx-2 flex justify-between gap-3 rounded-md px-2 ${compact ? "py-px text-[15px]/[1.45]" : "py-1"} ${
            exercise.exercise_id === highlightExerciseId ? "bg-highlight" : ""
          }`}
        >
          <span className="min-w-20 wrap-anywhere">{catalog.exerciseName(exercise.exercise_id)}</span>
          <span className="text-right wrap-anywhere tabular-nums">
            {exercise.prescriptions.map((prescription) => (
              <span key={prescription.id} className="block">
                {formatPrescription({ ...prescription, rpe: null })}
                {/* 欄位窄時 RPE 整段一起換行 */}
                {prescription.rpe !== null && (
                  <>
                    {" "}
                    <span className="whitespace-nowrap">· RPE {prescription.rpe}</span>
                  </>
                )}
              </span>
            ))}
          </span>
        </li>
      ))}
      {session.exercises.length === 0 && <li className="text-muted">沒有填寫動作</li>}
    </ul>
  );
}

function Assessment({ session, catalog }: { session: SessionRecord; catalog: Catalog }) {
  return (
    <AssessmentDetails photoCount={session.photos.length} text={session.assessment_text}>
      <AssessmentContent session={session} catalog={catalog} />
    </AssessmentDetails>
  );
}

/** 一份評估表的照片和文字（唯讀） */
export function AssessmentContent({ session, catalog }: { session: SessionRecord; catalog: Catalog }) {
  const { photos, assessment_text: text } = session;
  return (
    <div className={`grid grid-cols-1 gap-4 pb-2 ${photos.length > 0 ? "@wide:grid-cols-[360px_minmax(0,1fr)]" : ""}`}>
      {photos.length > 0 && <PhotoGrid photos={photos} profileName={catalog.profileName} />}
      {text.trim() && <p className="wrap-anywhere whitespace-pre-wrap">{text}</p>}
    </div>
  );
}

type AssessmentDetailsProps = {
  photoCount: number;
  text: string;
  /** 欄位窄時不顯示文字開頭，只寫「有文字」，避免被截斷 */
  brief?: boolean;
  children: React.ReactNode;
};

/** 評估表預設收合，標題顯示照片數量和文字開頭。展開後才讀取內容。 */
export function AssessmentDetails({ photoCount, text, brief = false, children }: AssessmentDetailsProps) {
  const [open, setOpen] = useState(false);
  // 展開後下方就有完整文字，標題不再重複。
  const textStart = !open && text.trim() && (brief ? "有文字" : text.trim());
  const summary = [photoCount > 0 && `${photoCount} 張照片`, textStart].filter(Boolean).join("・");

  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-brand">
        <span aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`}>
          ▸
        </span>
        <span className="truncate">評估表{summary && `：${summary}`}</span>
      </summary>
      {open && children}
    </details>
  );
}
