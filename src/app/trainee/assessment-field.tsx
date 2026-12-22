"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/dialogs";
import { dangerButton, field, secondaryButton, textButton } from "@/components/styles";
import { data } from "@/lib/data";
import { formatDate } from "@/lib/domain/format";
import { canDeletePhoto } from "@/lib/domain/permissions";
import { MAX_PHOTOS } from "@/lib/domain/photos";
import type { AssessmentPhoto, SessionRecord } from "@/lib/domain/schemas";
import type { SessionForm } from "@/lib/domain/session-form";
import type { SessionPoint } from "@/lib/domain/sessions";
import { photoTasks, type PhotoTask } from "@/lib/photos";
import type { Catalog } from "./catalog";
import { PhotoThumb, PhotoViewer, type PhotoRef } from "./photos";
import { AssessmentContent, AssessmentDetails } from "./session-content";

type AssessmentForm = Pick<SessionForm, "assessmentText" | "addedPhotoIds" | "removedPhotoIds">;

type AssessmentFieldProps = {
  traineeId: string;
  point: SessionPoint;
  catalog: Catalog;
  form: AssessmentForm;
  /** 紀錄裡原本就有的照片 */
  savedPhotos: AssessmentPhoto[];
  tasks: ReadonlyMap<string, PhotoTask>;
  saveLabel: string;
  onChange: (changes: Partial<AssessmentForm>) => void;
};

/** 本次上課的評估表，預設收合。電腦左邊照片、右邊文字；手機上下排列。 */
export function AssessmentField(props: AssessmentFieldProps) {
  const { traineeId, point, catalog, form, savedPhotos, tasks, saveLabel, onChange } = props;
  const { assessmentText: text, addedPhotoIds, removedPhotoIds } = form;
  const album = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [limitNotice, setLimitNotice] = useState("");

  const photos: PhotoRef[] = [
    ...savedPhotos.filter((photo) => !removedPhotoIds.includes(photo.id)),
    ...addedPhotoIds.filter((id) => !savedPhotos.some((photo) => photo.id === id)).map((id) => ({ id })),
  ];
  const isReady = ({ id }: PhotoRef) => (tasks.get(id)?.status ?? "done") === "done";
  const viewable = photos.filter(isReady);

  function addFiles(input: HTMLInputElement) {
    const files = [...(input.files ?? [])];
    input.value = ""; // 才能再次選擇同一張照片
    const accepted = files.slice(0, Math.max(0, MAX_PHOTOS - photos.length));
    const skipped = files.length - accepted.length;
    setLimitNotice(skipped > 0 ? `每次上課最多 ${MAX_PHOTOS} 張，有 ${skipped} 張沒有加入。` : "");
    if (accepted.length === 0) return;
    const items = accepted.map((file) => ({ id: crypto.randomUUID(), file }));
    // 先把 id 記進草稿再處理，處理到一半切換學員也不會遺失
    onChange({ addedPhotoIds: [...addedPhotoIds, ...items.map(({ id }) => id)] });
    photoTasks.add(items);
  }

  function removePhoto({ id }: PhotoRef) {
    setLimitNotice("");
    if (addedPhotoIds.includes(id)) {
      onChange({ addedPhotoIds: addedPhotoIds.filter((item) => item !== id) });
      photoTasks.remove([id]);
    } else {
      onChange({ removedPhotoIds: [...removedPhotoIds, id] });
    }
  }

  const isFull = photos.length >= MAX_PHOTOS;

  return (
    <AssessmentDetails photoCount={photos.length} text={text}>
      <PreviousAssessment traineeId={traineeId} point={point} catalog={catalog} />
      <div className="grid grid-cols-1 gap-4 pb-2 @form:grid-cols-[360px_minmax(0,1fr)]">
        <div>
          <p className="text-sm text-muted">
            照片 {photos.length}／{MAX_PHOTOS}
          </p>
          {photos.length > 0 && (
            <ul aria-label="本次評估表照片" className="mt-1 grid grid-cols-3 gap-2">
              {photos.map((photo, index) => (
                <li key={photo.id}>
                  {isReady(photo) ? (
                    <PhotoThumb photo={photo} no={index + 1} onOpen={() => setViewing(viewable.indexOf(photo))} />
                  ) : (
                    <TaskTile
                      no={index + 1}
                      failed={tasks.get(photo.id)?.status === "failed"}
                      onRetry={() => photoTasks.retry([photo.id])}
                      onRemove={() => removePhoto(photo)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          <Progress ids={addedPhotoIds} tasks={tasks} />
          {/* iPhone 會依 accept 把 HEIC 轉成 JPEG */}
          <input
            ref={album}
            type="file"
            aria-label="選擇評估表照片"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={(event) => addFiles(event.currentTarget)}
          />
          <input
            ref={camera}
            type="file"
            aria-label="拍攝評估表照片"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(event) => addFiles(event.currentTarget)}
          />
          {/* 新版 Android 選照片時可能沒有相機選項，所以觸控裝置另外放「拍照」 */}
          <div className="mt-2 flex gap-2">
            <div className="hidden flex-1 pointer-coarse:grid">
              <button
                type="button"
                disabled={isFull}
                className={secondaryButton}
                onClick={() => camera.current?.click()}
              >
                拍照
              </button>
            </div>
            <button
              type="button"
              disabled={isFull}
              className={`${secondaryButton} pointer-coarse:flex-1`}
              onClick={() => album.current?.click()}
            >
              <span className="pointer-coarse:hidden">選擇照片</span>
              <span className="hidden pointer-coarse:inline">從相簿選擇</span>
            </button>
          </div>
          {(limitNotice || isFull) && (
            <p role="status" className="mt-2 rounded-lg bg-notice p-2 text-sm">
              {limitNotice || `已經有 ${MAX_PHOTOS} 張，要先刪除才能再加。`}
            </p>
          )}
        </div>
        <label className="flex flex-col text-sm text-muted">
          評估表文字
          <textarea
            rows={4}
            className={`${field} block flex-1 py-2 text-ink`}
            value={text}
            onChange={(event) => onChange({ assessmentText: event.target.value })}
          />
        </label>
      </div>

      {viewing !== null && viewable.length > 0 && (
        <PhotoViewer
          photos={viewable}
          initialIndex={viewing}
          describe={(photo) => (photo.uploaded_by ? `${catalog.profileName(photo.uploaded_by)} 上傳` : "還沒儲存")}
          canDelete={({ uploaded_by = catalog.actor.id }) => canDeletePhoto(catalog.actor, { uploaded_by })}
          deleteNote={(photo) =>
            photo.uploaded_by ? `按「${saveLabel}」後才會真的刪除。` : "這張照片還沒儲存，刪除後要重新拍攝或選擇。"
          }
          onDelete={removePhoto}
          onClose={() => setViewing(null)}
        />
      )}
    </AssessmentDetails>
  );
}

type TaskTileProps = { no: number; failed: boolean; onRetry: () => void; onRemove: () => void };

/** 處理中或失敗的照片 */
function TaskTile({ no, failed, onRetry, onRemove }: TaskTileProps) {
  if (!failed) {
    return (
      <div className="grid aspect-3/4 animate-pulse place-items-center rounded-lg bg-highlight text-sm motion-reduce:animate-none">
        處理中…
      </div>
    );
  }
  return (
    <div className="flex aspect-3/4 flex-col items-center justify-center rounded-lg border border-danger text-sm">
      <p className="text-danger">失敗</p>
      <button type="button" aria-label={`重試照片 ${no}`} className={`${secondaryButton} px-3`} onClick={onRetry}>
        重試
      </button>
      <button type="button" aria-label={`移除照片 ${no}`} className={`${textButton} px-3`} onClick={onRemove}>
        移除
      </button>
    </div>
  );
}

/** 全部完成後就不再顯示 */
function Progress({ ids, tasks }: { ids: string[]; tasks: ReadonlyMap<string, PhotoTask> }) {
  const own = ids.flatMap((id) => tasks.get(id) ?? []);
  const done = own.filter((task) => task.status === "done").length;
  const failed = own.filter((task) => task.status === "failed");
  const visible = done < own.length;
  return (
    <div role="status" className={visible ? "mt-2 text-sm" : "sr-only"}>
      {visible && (
        <>
          <p>
            照片處理完成 {done}／{own.length}
            {failed.length > 0 && `，${failed.length} 張失敗`}
          </p>
          <progress className="h-1.5 w-full accent-brand" aria-hidden="true" max={own.length} value={done} />
          {[...new Set(failed.map((task) => task.message))].map((message) => (
            <p key={message} className="text-danger">
              {message}
            </p>
          ))}
        </>
      )}
    </div>
  );
}

type PreviousAssessmentProps = { traineeId: string; point: SessionPoint; catalog: Catalog };

/** 上一次的評估表，只供對照。在填寫區內展開，才能邊看邊打字。 */
function PreviousAssessment({ traineeId, point, catalog }: PreviousAssessmentProps) {
  const { trainedOn, createdAt, sessionId } = point;
  const [previous, setPrevious] = useState<SessionRecord | null>();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    data.getPreviousAssessment(traineeId, { trainedOn, createdAt, sessionId }).then(
      (session) => {
        if (!cancelled) setPrevious(session);
      },
      () => undefined, // 只是參考，查不到時不影響填寫
    );
    return () => {
      cancelled = true;
    };
  }, [traineeId, trainedOn, createdAt, sessionId]);

  if (previous === undefined) return <p className="min-h-11" />;
  if (previous === null) {
    return <p className="flex min-h-11 items-center text-sm text-muted">這位學員之前沒有評估表</p>;
  }
  if (!open) {
    return (
      <button type="button" className={textButton} onClick={() => setOpen(true)}>
        看上次評估表（{formatDate(previous.trained_on)}）
      </button>
    );
  }
  return (
    <section aria-label="上次評估表" className="mb-3 rounded-lg bg-highlight p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold">
          上次評估表 {formatDate(previous.trained_on)}・{catalog.profileName(previous.coach_id)}
        </h3>
        <button type="button" className={`${textButton} shrink-0`} onClick={() => setOpen(false)}>
          收起
        </button>
      </div>
      <AssessmentContent session={previous} catalog={catalog} />
      <p className="text-sm text-muted">只供對照，不會自動帶入</p>
    </section>
  );
}

type FailedPhotosDialogProps = { count: number; onRetry: () => void; onSkip: () => void; onClose: () => void };

/** 按儲存時還有失敗的照片，讓使用者決定怎麼處理 */
export function FailedPhotosDialog({ count, onRetry, onSkip, onClose }: FailedPhotosDialogProps) {
  return (
    <Modal title="有照片沒有處理成功" onClose={onClose}>
      <p className="mt-2">有 {count} 張照片沒有處理成功，還沒有儲存。文字和其他照片都還在。</p>
      <div className="mt-4 grid gap-2">
        <button type="button" className={secondaryButton} onClick={onRetry}>
          重試後儲存
        </button>
        <button type="button" className={dangerButton} onClick={onSkip}>
          不含這些照片，直接儲存
        </button>
        <button type="button" className={secondaryButton} onClick={onClose}>
          回去查看
        </button>
      </div>
    </Modal>
  );
}
