"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore } from "react";
import { ConfirmDialog, Modal } from "@/components/dialogs";
import { errorMessage } from "@/components/paged-list";
import { dangerButton, field, primaryButton, secondaryButton, textButton } from "@/components/styles";
import { ConflictError, data, drafts, type NewSessionDraft, type SessionDraft } from "@/lib/data";
import { formatDate, formatDateTime, formatTime, taipeiToday } from "@/lib/domain/format";
import { can } from "@/lib/domain/permissions";
import type { AssessmentPhoto, SessionInput, SessionRecord } from "@/lib/domain/schemas";
import {
  blankSessionForm,
  copySets,
  emptyExercise,
  isBlankExercise,
  isSameForm,
  overwriteInput,
  padRows,
  parseSessionForm,
  toSessionForm,
  type ExerciseForm,
  type SessionForm,
} from "@/lib/domain/session-form";
import { photoTasks } from "@/lib/photos";
import { AssessmentField, FailedPhotosDialog } from "./assessment-field";
import type { Catalog } from "./catalog";
import { ExerciseRow, type AskConfirm } from "./exercise-row";
import { SessionContent } from "./session-content";

export const savedMessage = (session: SessionRecord) =>
  `已儲存 ${formatDate(session.trained_on)} 第 ${session.class_no} 次上課`;

type NewSessionFormProps = {
  traineeId: string;
  /** 沒有手動改過第幾次時，永遠顯示這個數字 */
  nextClassNo: number;
  catalog: Catalog;
  onSaved: (session: SessionRecord) => void;
  /** 清空，重新開始一份 */
  onRestart: () => void;
};

/** 新增「本次上課」 */
export function NewSessionForm({ traineeId, nextClassNo, catalog, onSaved, onRestart }: NewSessionFormProps) {
  const { actor } = catalog;
  const [draft] = useState<NewSessionDraft | null>(() => drafts.getNew(actor.id, traineeId));
  const [id] = useState(() => draft?.id ?? crypto.randomUUID());
  const [blank] = useState(() => blankSessionForm(actor.id, taipeiToday(), nextClassNo));

  return (
    <SessionFormView
      title="本次上課"
      traineeId={traineeId}
      point={{}}
      catalog={catalog}
      original={{ ...blank, classNo: String(nextClassNo) }}
      initial={draft?.form ?? blank}
      initialClassNoEdited={draft?.classNoEdited ?? false}
      restored={draft !== null}
      isNew
      saveLabel="儲存本次上課"
      saveDraft={(form, classNoEdited) => drafts.saveNew(actor.id, { id, traineeId, classNoEdited, form })}
      removeDraft={() => drafts.removeNew(actor.id, traineeId)}
      // 同一份草稿已在別的分頁存過時，改成更新那一筆
      save={(input, latest) =>
        latest ? data.updateSession(latest.id, input, latest.updated_at) : data.createSession(traineeId, input, id)
      }
      onSaved={onSaved}
      onTakeLatest={(_, photoIds) => {
        if (photoIds.length > 0) {
          const form = { ...blank, addedPhotoIds: photoIds };
          drafts.saveNew(actor.id, { id: crypto.randomUUID(), traineeId, classNoEdited: false, form });
        }
        onRestart();
      }}
      onClose={onRestart}
    />
  );
}

type EditSessionFormProps = {
  session: SessionRecord;
  draft: SessionDraft | null;
  catalog: Catalog;
  onSaved: (session: SessionRecord) => void;
  onClose: () => void;
};

/** 編輯舊紀錄，和新增使用同一個填寫區 */
export function EditSessionForm({ session, draft, catalog, onSaved, onClose }: EditSessionFormProps) {
  const { actor } = catalog;
  // 開始編輯時的紀錄。updatedAt 用來發現別人已先更新；草稿要沿用當時的時間。
  const [base, setBase] = useState({ record: session, updatedAt: draft?.baseUpdatedAt ?? session.updated_at, draft });
  const { record } = base;
  const coachName = catalog.profileName(record.coach_id);
  const original = toSessionForm(record);

  const saveDraft = (source: SessionRecord, baseUpdatedAt: string, form: SessionForm): SessionDraft => {
    const saved = {
      sessionId: source.id,
      traineeId: source.trainee_id,
      baseUpdatedAt,
      trainedOn: source.trained_on,
      classNo: source.class_no,
      form,
    };
    drafts.save(actor.id, saved);
    return saved;
  };

  return (
    <SessionFormView
      key={base.updatedAt}
      title={`正在編輯 ${formatDate(record.trained_on)} ${coachName} 的紀錄`}
      description={
        record.coach_id === actor.id
          ? undefined
          : can(actor.role, "changeSessionCoach")
            ? `修改人會記為${actor.display_name}。`
            : `上課教練維持${coachName}，修改人會記為${actor.display_name}。`
      }
      traineeId={record.trainee_id}
      point={{ createdAt: record.created_at, sessionId: record.id }}
      catalog={catalog}
      original={original}
      initial={base.draft?.form ?? original}
      initialClassNoEdited
      restored={base.draft !== null}
      savedPhotos={record.photos}
      saveLabel="儲存修改"
      saveDraft={(form) => void saveDraft(record, base.updatedAt, form)}
      removeDraft={() => drafts.remove(actor.id, record.id)}
      save={(input, latest) => data.updateSession(record.id, input, latest?.updated_at ?? base.updatedAt)}
      onSaved={onSaved}
      onTakeLatest={(latest, photoIds) => {
        const form = { ...toSessionForm(latest), addedPhotoIds: photoIds };
        const kept = photoIds.length > 0 ? saveDraft(latest, latest.updated_at, form) : null;
        setBase({ record: latest, updatedAt: latest.updated_at, draft: kept });
      }}
      onClose={onClose}
    />
  );
}

type SessionFormViewProps = {
  title: string;
  description?: string;
  traineeId: string;
  /** 編輯中的紀錄，「上次」要比它早；新增時是空的 */
  point: { createdAt?: string; sessionId?: string };
  catalog: Catalog;
  /** 還沒填寫或修改前的內容 */
  original: SessionForm;
  initial: SessionForm;
  initialClassNoEdited: boolean;
  restored: boolean;
  isNew?: boolean;
  /** 紀錄裡原本就有的照片 */
  savedPhotos?: AssessmentPhoto[];
  saveLabel: string;
  saveDraft: (form: SessionForm, classNoEdited: boolean) => void;
  removeDraft: () => void;
  /** latest 有值時，代表使用者選擇覆蓋這份最新的內容 */
  save: (input: SessionInput, latest?: SessionRecord) => Promise<SessionRecord>;
  onSaved: (session: SessionRecord) => void;
  /** photoIds 是自己新加、還沒存進紀錄的照片，要留在填寫區 */
  onTakeLatest: (latest: SessionRecord, photoIds: string[]) => void;
  /** 新增時是清空重填，編輯時是結束編輯 */
  onClose: () => void;
};

function SessionFormView(props: SessionFormViewProps) {
  const { title, description, traineeId, catalog, original, isNew = false, savedPhotos = [] } = props;
  const { sessionId } = props.point;
  const [today] = useState(() => taipeiToday());
  const [content, setContent] = useState(props.initial);
  const [classNoEdited, setClassNoEdited] = useState(props.initialClassNoEdited);
  const [showRestored, setShowRestored] = useState(props.restored);
  const [checking, setChecking] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState("");
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const savingNow = useRef(false);
  const [confirming, setConfirming] = useState<Parameters<AskConfirm>[0] | null>(null);
  const [menuKey, setMenuKey] = useState("");
  const [conflict, setConflict] = useState<{ latest: SessionRecord; input: SessionInput } | null>(null);
  /** 按了儲存，但照片還在處理；處理完會自動儲存 */
  const [waiting, setWaiting] = useState(false);
  const [askingFailed, setAskingFailed] = useState(false);
  const [initialPhotoIds] = useState(props.initial.addedPhotoIds);
  const tasks = useSyncExternalStore(photoTasks.subscribe, photoTasks.snapshot, photoTasks.snapshot);
  const formElement = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();

  const form: SessionForm = classNoEdited ? content : { ...content, classNo: original.classNo };
  const isDirty = !isSameForm(form, original);
  const parsed = parseSessionForm(form, { today, requireContent: isNew });
  // 按過儲存後才顯示錯誤，補上內容就立刻消失
  const errors = checking && !parsed.ok ? parsed.errors : [];
  const errorOf = (name: string) => errors.find((error) => error.field === name)?.message;
  const isDuplicate = useClassNoDuplicate(traineeId, form.classNo, sessionId);
  const hasExercises = form.exercises.some((exercise) => !isBlankExercise(exercise));
  const point = { ...props.point, trainedOn: form.trainedOn || today };
  const photoIdsIn = (...statuses: string[]) =>
    form.addedPhotoIds.filter((photoId) => statuses.includes(tasks.get(photoId)?.status ?? ""));
  const processingCount = photoIdsIn("waiting", "working").length;
  const failedIds = photoIdsIn("failed");

  // 開始編輯舊紀錄時，把畫面移到填寫區
  useEffect(() => {
    if (isNew) return;
    heading.current?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [isNew]);

  // 頁面放到隔天才回來，還沒填寫時改成新的一天
  const refreshDay = useEffectEvent(() => {
    if (isNew && !isDirty && document.visibilityState === "visible" && taipeiToday() !== today) props.onClose();
  });
  useEffect(() => {
    const listener = () => refreshDay();
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  }, []);

  // 上次還沒處理完就關閉頁面的照片，檔案已經不在了
  const dropPhotos = useEffectEvent((ids: string[]) => {
    change({ ...form, addedPhotoIds: form.addedPhotoIds.filter((photoId) => !ids.includes(photoId)) });
    setNotice(`上次有 ${ids.length} 張照片沒有處理完，請重新選擇。`);
  });
  useEffect(() => {
    const ids = initialPhotoIds.filter((photoId) => !photoTasks.snapshot().has(photoId));
    let cancelled = false;
    data.findMissingPhotos(ids).then(
      (missing) => {
        if (!cancelled && missing.length > 0) dropPhotos(missing);
      },
      () => undefined, // 讀不到的照片會在縮圖上說明
    );
    return () => {
      cancelled = true;
    };
  }, [initialPhotoIds]);

  const saveAfterPhotos = useEffectEvent(() => {
    setWaiting(false);
    submit();
  });
  useEffect(() => {
    if (!waiting || processingCount > 0) return;
    const timer = setTimeout(() => saveAfterPhotos());
    return () => clearTimeout(timer);
  }, [waiting, processingCount]);

  function change(next: SessionForm, nextClassNoEdited = classNoEdited) {
    setContent(next);
    setClassNoEdited(nextClassNoEdited);
    setNotice("");
    try {
      if (isSameForm(next, original)) {
        props.removeDraft();
        setDraftSavedAt("");
      } else {
        props.saveDraft(next, nextClassNoEdited);
        setDraftSavedAt(formatTime());
      }
      setProblem("");
    } catch {
      setDraftSavedAt("");
      setProblem("瀏覽器的儲存空間已滿，草稿無法自動保存。請先儲存，不要關閉頁面。");
    }
  }

  const changeExercises = (update: (exercises: ExerciseForm[]) => ExerciseForm[]) =>
    change({ ...form, exercises: update(form.exercises) });

  function removeExercise(exercise: ExerciseForm) {
    const run = () => changeExercises((exercises) => exercises.filter((item) => item.key !== exercise.key));
    setMenuKey("");
    if (isBlankExercise(exercise)) return run();
    const name = exercise.exerciseId ? catalog.exerciseName(exercise.exerciseId) : "這一列";
    setConfirming({
      title: `移除${name}？`,
      confirmLabel: "移除",
      text: "這一列填好的內容會清除。",
      run,
    });
  }

  function move(index: number, offset: -1 | 1) {
    changeExercises((exercises) => {
      const next = [...exercises];
      const [moved] = next.splice(index, 1);
      next.splice(index + offset, 0, moved!);
      return next;
    });
  }

  async function copyPrevious() {
    try {
      const previous = await data.getPreviousSession(traineeId, point);
      if (!previous) {
        setNotice(`${formatDate(point.trainedOn)} 之前沒有可以複製的課表。`);
        return;
      }
      const isActive = new Map(catalog.exercises.map((exercise) => [exercise.id, exercise.is_active]));
      const [usable, stopped] = [true, false].map((active) =>
        previous.exercises.filter((row) => (isActive.get(row.exercise_id) ?? false) === active),
      );
      const run = () => {
        changeExercises(() =>
          padRows(
            usable!.map((row) => ({
              key: crypto.randomUUID(),
              exerciseId: row.exercise_id,
              sets: copySets(row.prescriptions),
            })),
          ),
        );
        const skipped = stopped!.map((row) => catalog.exerciseName(row.exercise_id)).join("、");
        setNotice(
          `已複製 ${formatDate(previous.trained_on)} 的課表。${skipped && `${skipped}已停用，沒有帶入。`}`,
        );
      };
      if (!hasExercises) return run();
      setConfirming({
        title: "複製上次課表？",
        confirmLabel: "複製",
        text: "已填的動作會被取代，備註和評估表不受影響。",
        run,
      });
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  async function save(input: SessionInput, latest?: SessionRecord) {
    if (savingNow.current) return; // 連點時只送出一次
    savingNow.current = true;
    setSaving(true);
    setProblem("");
    try {
      const saved = await props.save(input, latest);
      props.removeDraft();
      photoTasks.forget(input.added_photo_ids);
      props.onSaved(saved);
    } catch (error) {
      if (error instanceof ConflictError) {
        setConflict({ latest: error.latest, input });
      } else {
        setConflict(null);
        setProblem(errorMessage(error));
      }
      savingNow.current = false;
      setSaving(false);
    }
  }

  /** target 是要儲存的內容，預設是目前畫面上的 */
  function submit(target = form, failed = failedIds) {
    const parsed = parseSessionForm(target, { today, requireContent: isNew });
    if (!parsed.ok) {
      setChecking(true);
      // 等錯誤標示出來後，移到第一個要補的欄位
      requestAnimationFrame(() => {
        const invalid = formElement.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-invalid=true]");
        invalid?.focus({ preventScroll: true });
        invalid?.scrollIntoView({ block: "center" });
      });
      return;
    }
    if (processingCount > 0) return setWaiting(true);
    if (failed.length > 0) return setAskingFailed(true);
    if (!isSameForm(target, original)) void save(parsed.input);
    else props.onClose();
  }

  function saveWithoutFailed() {
    const next = { ...form, addedPhotoIds: form.addedPhotoIds.filter((photoId) => !failedIds.includes(photoId)) };
    setAskingFailed(false);
    photoTasks.remove(failedIds);
    change(next);
    submit(next, []);
  }

  function discard() {
    const run = () => {
      props.removeDraft();
      photoTasks.remove(form.addedPhotoIds);
      props.onClose();
    };
    if (!isDirty) return run();
    setConfirming(
      isNew
        ? { title: "清空本次上課？", confirmLabel: "清空", text: "已填的內容和草稿都會消失。", run }
        : {
            title: "放棄這次的修改？",
            confirmLabel: "放棄修改",
            text: "還沒儲存的內容會消失，原本的紀錄不受影響。",
            run,
          },
    );
  }

  /** 按 Enter 移到下一欄，避免還沒填完就送出 */
  function focusNext(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    if (event.target.closest("dialog")) return; // 選擇動作的搜尋欄
    const inputs = [...event.currentTarget.querySelectorAll<HTMLElement>("input, textarea")].filter(
      (element) => element.getClientRects().length > 0,
    );
    inputs[inputs.indexOf(event.target) + 1]?.focus();
  }

  const menuIndex = form.exercises.findIndex((exercise) => exercise.key === menuKey);
  const menuExercise = form.exercises[menuIndex];
  const otherDay = isNew && showRestored && isDirty && form.trainedOn !== today;

  return (
    <form
      ref={formElement}
      noValidate
      aria-labelledby={`${id}-title`}
      className={`@container rounded-xl bg-white px-4 pt-4 ${isNew ? "" : "border-2 border-brand"}`}
      onKeyDown={focusNext}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div
        className={
          isNew
            ? "flex min-h-11 items-center justify-between gap-2"
            : "rounded-lg bg-notice px-3 py-2 @form:flex @form:items-center @form:justify-between @form:gap-4"
        }
      >
        <h2
          id={`${id}-title`}
          ref={heading}
          tabIndex={-1}
          className="scroll-mt-40 text-lg font-bold focus-visible:outline-none"
        >
          {title}
        </h2>
        {description && <p className="text-sm">{description}</p>}
        {isNew && (
          <div className="flex items-center gap-2">
            {isDirty && (
              <button type="button" className={textButton} onClick={discard}>
                清空
              </button>
            )}
            <button type="button" className={`${secondaryButton} px-3`} onClick={copyPrevious}>
              複製上次課表
            </button>
          </div>
        )}
      </div>

      {showRestored && isDirty && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 rounded-lg bg-notice px-3 py-1">
          <p className="py-2">
            {otherDay ? `這是 ${formatDate(form.trainedOn)} 的草稿，日期不是今天。` : "已還原上次還沒儲存的內容。"}
          </p>
          {otherDay && (
            <button type="button" className={textButton} onClick={() => change({ ...form, trainedOn: today })}>
              改成今天
            </button>
          )}
          <button type="button" className={textButton} onClick={() => setShowRestored(false)}>
            知道了
          </button>
        </div>
      )}
      <p role="status" className={notice ? "mt-2 rounded-lg bg-highlight p-3" : "sr-only"}>
        {notice}
      </p>

      <div className="mt-3 grid grid-cols-1 gap-3 @form:grid-cols-[150px_minmax(0,1fr)_250px] @form:gap-4">
        <div className="grid grid-cols-[1.5fr_0.7fr_1fr] content-start gap-2 @form:grid-cols-1">
          <label className="min-w-0 text-sm text-muted">
            日期
            <input
              type="date"
              max={today}
              className={`${field} text-ink`}
              aria-invalid={errorOf("trainedOn") ? true : undefined}
              aria-describedby={`${id}-meta-errors`}
              value={form.trainedOn}
              onChange={(event) => change({ ...form, trainedOn: event.target.value })}
            />
          </label>
          <label className="min-w-0 text-sm text-muted">
            第幾次
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="next"
              className={`${field} text-ink`}
              aria-invalid={errorOf("classNo") ? true : undefined}
              aria-describedby={`${id}-meta-errors`}
              value={form.classNo}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => change({ ...form, classNo: event.target.value }, true)}
            />
          </label>
          <CoachField catalog={catalog} coachId={form.coachId} onChange={(coachId) => change({ ...form, coachId })} />
          <p id={`${id}-meta-errors`} className="col-span-full text-sm text-danger empty:hidden">
            {[errorOf("trainedOn"), errorOf("classNo")].filter(Boolean).join("；")}
          </p>
          {isDuplicate && (
            <p role="status" className="col-span-full rounded-lg bg-notice p-2 text-sm">
              這位學員已經有第 {form.classNo.trim()} 次上課的紀錄，仍可儲存。
            </p>
          )}
        </div>

        <div className="min-w-0">
          <div aria-hidden="true" className="hidden grid-cols-[1fr_1.6fr] gap-3 text-sm text-muted @form:grid">
            <span>動作</span>
            <span>強度 × 次數 × 組數</span>
          </div>
          {form.exercises.map((exercise, index) => (
            <ExerciseRow
              key={exercise.key}
              no={index + 1}
              exercise={exercise}
              traineeId={traineeId}
              point={point}
              catalog={catalog}
              errors={errors}
              onChange={(update) =>
                changeExercises((exercises) =>
                  exercises.map((item) => (item.key === exercise.key ? update(item) : item)),
                )
              }
              onMenu={() => setMenuKey(exercise.key)}
              askConfirm={setConfirming}
            />
          ))}
          <button
            type="button"
            className={`${secondaryButton} mt-3`}
            onClick={() => changeExercises((exercises) => [...exercises, emptyExercise()])}
          >
            增加動作
          </button>
        </div>

        <label className="text-sm text-muted">
          備註
          <textarea
            rows={4}
            className={`${field} block py-2 text-ink`}
            value={form.note}
            onChange={(event) => change({ ...form, note: event.target.value })}
          />
        </label>

        <div className="min-w-0 border-t border-dashed border-line @form:col-span-2 @form:col-start-2">
          <AssessmentField
            traineeId={traineeId}
            point={point}
            catalog={catalog}
            form={form}
            savedPhotos={savedPhotos}
            tasks={tasks}
            saveLabel={props.saveLabel}
            onChange={(changes) => change({ ...form, ...changes })}
          />
        </div>
      </div>

      {/* 固定在畫面下方；手機避開導覽列，鍵盤打開時移到鍵盤上方 */}
      <div className="sticky bottom-[max(var(--nav-height),var(--keyboard-inset))] z-10 -mx-4 mt-3 rounded-b-xl border-t border-line bg-white px-4 py-2">
        {problem && (
          <p role="alert" className="mb-2 text-sm text-danger">
            {problem}
          </p>
        )}
        <div className="flex items-center gap-3 @form:justify-end">
          {errors.length > 0 ? (
            <p role="alert" className="w-21 shrink-0 text-sm text-balance text-danger @form:w-auto">
              {errorOf("form") ?? `還有 ${errors.length} 個地方要補`}
            </p>
          ) : (
            isDirty && !problem && <p className="w-21 shrink-0 text-sm text-muted @form:w-auto">草稿已保存 {draftSavedAt}</p>
          )}
          {!isNew && (
            <button type="button" className={`${secondaryButton} px-3`} onClick={discard}>
              取消
            </button>
          )}
          <button type="submit" disabled={saving || waiting} className={`${primaryButton} flex-1 px-2 @form:w-52 @form:flex-none`}>
            {saving ? "儲存中…" : waiting ? "照片處理中…" : props.saveLabel}
          </button>
        </div>
      </div>

      {/* 放在整張表單，而不是那一列：列移動時，視窗才不會跟著被重新放置而關閉 */}
      {menuExercise && (
        <RowMenu
          no={menuIndex + 1}
          count={form.exercises.length}
          name={menuExercise.exerciseId && catalog.exerciseName(menuExercise.exerciseId)}
          onMove={(offset) => move(menuIndex, offset)}
          onRemove={() => removeExercise(menuExercise)}
          onClose={() => setMenuKey("")}
        />
      )}
      {confirming && (
        <ConfirmDialog
          title={confirming.title}
          confirmLabel={confirming.confirmLabel}
          danger
          onClose={() => setConfirming(null)}
          onConfirm={() => {
            setConfirming(null);
            confirming.run();
          }}
        >
          {confirming.text}
        </ConfirmDialog>
      )}
      {askingFailed && (
        <FailedPhotosDialog
          count={failedIds.length}
          onRetry={() => {
            setAskingFailed(false);
            photoTasks.retry(failedIds);
            setWaiting(true);
          }}
          onSkip={saveWithoutFailed}
          onClose={() => setAskingFailed(false)}
        />
      )}
      {conflict && (
        <ConflictDialog
          latest={conflict.latest}
          catalog={catalog}
          newPhotoIds={newPhotoIds(conflict)}
          saving={saving}
          onClose={() => setConflict(null)}
          onTakeLatest={() => {
            props.removeDraft();
            props.onTakeLatest(conflict.latest, newPhotoIds(conflict));
          }}
          onOverwrite={() => save(overwriteInput(catalog.actor.role, conflict.input, conflict.latest), conflict.latest)}
        />
      )}
    </form>
  );
}

type RowMenuProps = {
  no: number;
  count: number;
  name: string;
  onMove: (offset: -1 | 1) => void;
  onRemove: () => void;
  onClose: () => void;
};

function RowMenu({ no, count, name, onMove, onRemove, onClose }: RowMenuProps) {
  return (
    <Modal title={`動作 ${no}${name && `：${name}`}`} onClose={onClose}>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button type="button" className={secondaryButton} disabled={no === 1} onClick={() => onMove(-1)}>
          上移
        </button>
        <button type="button" className={secondaryButton} disabled={no === count} onClick={() => onMove(1)}>
          下移
        </button>
        <button type="button" className={dangerButton} onClick={onRemove}>
          移除這一列
        </button>
        <button type="button" className={primaryButton} onClick={onClose}>
          完成
        </button>
      </div>
    </Modal>
  );
}

/** 同一位學員的其他紀錄是否已經用了這個次數 */
function useClassNoDuplicate(traineeId: string, classNoText: string, exceptSessionId?: string): boolean {
  const classNo = Number(classNoText.normalize("NFKC"));
  const [duplicate, setDuplicate] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    data.isClassNoUsed(traineeId, classNo, exceptSessionId).then(
      (used) => {
        if (!cancelled) setDuplicate(used ? classNo : null);
      },
      () => undefined, // 只是提醒，查不到時不影響編輯
    );
    return () => {
      cancelled = true;
    };
  }, [traineeId, exceptSessionId, classNo]);

  return duplicate === classNo;
}

type CoachFieldProps = { catalog: Catalog; coachId: string; onChange: (coachId: string) => void };

/** 只有管理者能更改上課教練 */
function CoachField({ catalog, coachId, onChange }: CoachFieldProps) {
  if (!can(catalog.actor.role, "changeSessionCoach")) {
    return (
      <div className="min-w-0 text-sm text-muted">
        教練
        <p className="flex min-h-11 items-center rounded-lg bg-canvas px-2 text-base text-ink">
          {catalog.profileName(coachId)}
        </p>
      </div>
    );
  }
  const coaches = catalog.profiles.filter(
    (profile) => profile.id === coachId || (profile.is_active && can(profile.role, "writeSessions")),
  );
  return (
    <label className="min-w-0 text-sm text-muted">
      教練
      <select
        aria-label="教練"
        className={`${field} text-ink`}
        value={coachId}
        onChange={(event) => onChange(event.target.value)}
      >
        {coaches.map((coach) => (
          <option key={coach.id} value={coach.id}>
            {coach.display_name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** 自己新加、還沒存進最新紀錄的照片 */
function newPhotoIds({ latest, input }: { latest: SessionRecord; input: SessionInput }): string[] {
  return input.added_photo_ids.filter((id) => !latest.photos.some((photo) => photo.id === id));
}

type ConflictDialogProps = {
  latest: SessionRecord;
  newPhotoIds: string[];
  catalog: Catalog;
  saving: boolean;
  onClose: () => void;
  onTakeLatest: () => void;
  onOverwrite: () => void;
};

function ConflictDialog({ latest, newPhotoIds, catalog, saving, onClose, onTakeLatest, onOverwrite }: ConflictDialogProps) {
  return (
    <Modal title="這筆紀錄剛被更新過" onClose={onClose} className="m-auto max-w-4xl">
      <p className="mt-2">
        {catalog.profileName(latest.updated_by)}在 {formatDateTime(latest.updated_at)}{" "}
        儲存了新的內容，你的修改還沒有存入。目前的最新內容是：
      </p>
      <div className="my-3 rounded-lg border border-line p-3">
        <SessionContent session={latest} catalog={catalog} />
      </div>
      {newPhotoIds.length > 0 && (
        <p className="mb-3">
          你新加的 {newPhotoIds.length} 張照片不會遺失：覆蓋時會和目前的照片放在一起；改用最新內容時會留在填寫區。
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-3">
        <button type="button" className={secondaryButton} disabled={saving} onClick={onTakeLatest}>
          改用最新內容
        </button>
        <button type="button" className={secondaryButton} disabled={saving} onClick={onOverwrite}>
          用我的內容覆蓋
        </button>
        <button type="button" className={secondaryButton} onClick={onClose}>
          回去繼續編輯
        </button>
      </div>
    </Modal>
  );
}
