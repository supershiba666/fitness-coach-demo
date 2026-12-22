"use client";

import { useEffect, useId, useState } from "react";
import { field, textButton } from "@/components/styles";
import { data } from "@/lib/data";
import { formatDate, formatPrescription } from "@/lib/domain/format";
import type { Prescription } from "@/lib/domain/schemas";
import {
  copySets,
  emptySet,
  isBlankExercise,
  isBlankSet,
  isSameSets,
  type ExerciseForm,
  type FormError,
  type SetForm,
} from "@/lib/domain/session-form";
import type { SessionPoint } from "@/lib/domain/sessions";
import type { Catalog } from "./catalog";
import { ExercisePicker } from "./exercise-picker";

/** 會蓋掉或移除已填內容的操作，先交給表單確認 */
export type AskConfirm = (request: { title: string; confirmLabel: string; text: string; run: () => void }) => void;

type ExerciseRowProps = {
  no: number;
  exercise: ExerciseForm;
  traineeId: string;
  /** 這份課表的先後位置，用來找「上次」 */
  point: SessionPoint;
  catalog: Catalog;
  errors: FormError[];
  onChange: (update: (exercise: ExerciseForm) => ExerciseForm) => void;
  onMenu: () => void;
  askConfirm: AskConfirm;
};

export function ExerciseRow(props: ExerciseRowProps) {
  const { no, exercise, traineeId, point, catalog, errors, onChange, onMenu, askConfirm } = props;
  const [picking, setPicking] = useState(false);
  const [rpeOpen, setRpeOpen] = useState(false);
  const errorId = useId();
  const showRpe = rpeOpen || exercise.sets.some((set) => set.rpe);
  const blank = isBlankExercise(exercise);
  const name = exercise.exerciseId ? catalog.exerciseName(exercise.exerciseId) : "";
  const exerciseError = errors.find((error) => error.field === exercise.key);
  const lastSet = exercise.sets.at(-1)!;

  const changeSets = (update: (sets: SetForm[]) => SetForm[]) =>
    onChange((item) => ({ ...item, sets: update(item.sets) }));

  function removeLastSet() {
    const run = () => changeSets((sets) => sets.slice(0, -1));
    if (isBlankSet(lastSet)) return run();
    askConfirm({ title: "移除最後一筆？", confirmLabel: "移除", text: "這一筆填好的內容會清除。", run });
  }

  function applyLast(sets: SetForm[]) {
    const run = () => changeSets(() => sets);
    if (exercise.sets.every(isBlankSet)) return run();
    askConfirm({ title: "帶入上次的內容？", confirmLabel: "帶入", text: `${name}已填的內容會被取代。`, run });
  }

  return (
    <fieldset className="grid min-w-0 grid-cols-1 gap-2 border-b border-line/60 py-2 @form:grid-cols-[1fr_1.6fr] @form:gap-3">
      <legend className="sr-only">動作 {no}</legend>
      <div className="grid min-w-0 content-start gap-2">
        <div className="flex min-w-0 gap-2">
          <button
            type="button"
            aria-label={name ? `動作 ${no}：${name}` : `選擇動作 ${no}`}
            data-invalid={exerciseError ? true : undefined}
            aria-describedby={exerciseError ? errorId : undefined}
            className={`${field} flex items-center gap-3 text-left data-invalid:border-2 data-invalid:border-danger`}
            onClick={() => setPicking(true)}
          >
            <span aria-hidden="true" className="text-sm text-muted tabular-nums">
              {no}
            </span>
            <span className={`wrap-anywhere ${name ? "" : "text-muted"}`}>{name || "選擇動作"}</span>
          </button>
          <button
            type="button"
            aria-label={`動作 ${no} 的順序與移除`}
            className="min-h-11 min-w-11 shrink-0 rounded-lg border border-line text-brand"
            onClick={onMenu}
          >
            <span aria-hidden="true">⋯</span>
          </button>
        </div>
        {exerciseError && (
          <p id={errorId} className="text-sm text-danger">
            {exerciseError.message}
          </p>
        )}
        {exercise.exerciseId && (
          <LastTime
            key={exercise.exerciseId}
            exerciseId={exercise.exerciseId}
            traineeId={traineeId}
            point={point}
            sets={exercise.sets}
            label={`帶入上次的${name}`}
            onApply={applyLast}
          />
        )}
      </div>

      {/* 手機上還沒選動作的列只佔一行 */}
      <div className={`min-w-0 content-start gap-2 ${blank ? "hidden @form:grid" : "grid"}`}>
        {exercise.sets.map((set, index) => (
          <SetRow
            key={set.key}
            label={exercise.sets.length > 1 ? `動作 ${no} 第 ${index + 1} 筆` : `動作 ${no}`}
            set={set}
            showRpe={showRpe}
            errors={errors.filter((error) => error.field.startsWith(`${set.key}.`))}
            onChange={(changes) =>
              changeSets((sets) => sets.map((other) => (other.key === set.key ? { ...other, ...changes } : other)))
            }
          />
        ))}
        {!blank && (
          <div className="flex flex-wrap gap-x-4">
            <button
              type="button"
              aria-label={`動作 ${no} 加一筆重量`}
              className={textButton}
              onClick={() => changeSets((sets) => [...sets, emptySet(lastSet.intensityType)])}
            >
              加一筆重量
            </button>
            {exercise.sets.length > 1 && (
              <button
                type="button"
                aria-label={`動作 ${no} 移除最後一筆`}
                className={textButton}
                onClick={removeLastSet}
              >
                移除最後一筆
              </button>
            )}
            {!showRpe && (
              <button
                type="button"
                aria-label={`動作 ${no} 加 RPE`}
                className={textButton}
                onClick={() => setRpeOpen(true)}
              >
                加 RPE
              </button>
            )}
          </div>
        )}
      </div>

      {picking && (
        <ExercisePicker
          title={`選擇動作 ${no}`}
          traineeId={traineeId}
          exercises={catalog.exercises}
          onCreated={catalog.addExercise}
          onClose={() => setPicking(false)}
          onPick={(exerciseId) => {
            onChange((item) => ({ ...item, exerciseId }));
            setPicking(false);
          }}
        />
      )}
    </fieldset>
  );
}

type LastTimeProps = {
  exerciseId: string;
  traineeId: string;
  point: SessionPoint;
  sets: SetForm[];
  label: string;
  onApply: (sets: SetForm[]) => void;
};

/** 上次做這個動作的內容，點一下帶入 */
function LastTime({ exerciseId, traineeId, point, sets, label, onApply }: LastTimeProps) {
  const { trainedOn, createdAt, sessionId } = point;
  const [last, setLast] = useState<{ trainedOn: string; prescriptions: Prescription[] } | null>();

  useEffect(() => {
    let cancelled = false;
    data.getPreviousSession(traineeId, { trainedOn, createdAt, sessionId }, exerciseId).then(
      (session) => {
        if (cancelled) return;
        const rows = session?.exercises.filter((row) => row.exercise_id === exerciseId) ?? [];
        setLast(session && { trainedOn: session.trained_on, prescriptions: rows.flatMap((row) => row.prescriptions) });
      },
      () => undefined, // 只是參考，查不到時不影響填寫
    );
    return () => {
      cancelled = true;
    };
  }, [traineeId, exerciseId, trainedOn, createdAt, sessionId]);

  if (last === undefined) return <p className="min-h-11" />;
  if (last === null) return <p className="flex min-h-11 items-center text-sm text-muted">這位學員之前沒做過這個動作</p>;

  const copied = copySets(last.prescriptions);
  const applied = isSameSets(copied, sets);
  return (
    <button
      type="button"
      aria-label={label}
      disabled={applied}
      className="flex min-h-11 w-full items-center gap-2 rounded-lg bg-highlight px-2 py-1 text-left text-sm"
      onClick={() => onApply(copied)}
    >
      <span className="shrink-0 text-muted">上次 {formatDate(last.trainedOn)}</span>
      <span className="min-w-0 flex-1 tabular-nums">
        {last.prescriptions.map((prescription) => (
          <span key={prescription.id} className="block wrap-anywhere">
            {formatPrescription(prescription)}
          </span>
        ))}
      </span>
      <span className={`shrink-0 font-bold ${applied ? "text-muted" : "text-brand"}`}>{applied ? "已帶入" : "帶入"}</span>
    </button>
  );
}

type SetRowProps = {
  label: string;
  set: SetForm;
  showRpe: boolean;
  errors: FormError[];
  onChange: (changes: Partial<SetForm>) => void;
};

const TITLES = { intensity: "強度", reps: "次數", sets: "組數", rpe: "RPE" } as const;

/** 強度 × 次數 × 組數。RPE 展開時，手機放在下一行。 */
function SetRow({ label, set, showRpe, errors, onChange }: SetRowProps) {
  const errorId = useId();
  const { intensityType } = set;

  const inputProps = (name: keyof typeof TITLES) => {
    const invalid = errors.some((error) => error.field === `${set.key}.${name}`) || undefined;
    return {
      type: "text",
      autoComplete: "off",
      enterKeyHint: "next",
      "aria-label": `${label} ${TITLES[name]}`,
      "aria-invalid": invalid,
      "aria-describedby": invalid && errorId,
      value: set[name],
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange({ [name]: event.target.value }),
      // 點進已有數字的欄位時全選，直接輸入就能取代
      onFocus: (event: React.FocusEvent<HTMLInputElement>) => event.currentTarget.select(),
    } as const;
  };
  const times = (
    <span aria-hidden="true" className="text-center">
      ×
    </span>
  );

  return (
    <div className="min-w-0">
      <div
        className={`grid grid-cols-[minmax(0,2fr)_0.75rem_minmax(0,0.9fr)_0.75rem_minmax(0,0.9fr)] items-center gap-x-0.5 gap-y-2 ${
          showRpe ? "@form:grid-cols-[minmax(0,2fr)_0.75rem_minmax(0,0.9fr)_0.75rem_minmax(0,0.9fr)_minmax(0,1.3fr)]" : ""
        }`}
      >
        <div className="flex min-h-11 min-w-0 rounded-lg border border-line bg-white has-aria-invalid:border-2 has-aria-invalid:border-danger">
          {intensityType !== "bodyweight" && (
            <input
              {...inputProps("intensity")}
              inputMode={intensityType === "kg" ? "decimal" : "text"}
              placeholder={intensityType === "kg" ? "重量" : "例如彈力帶"}
              className="min-h-11 w-0 min-w-0 flex-1 rounded-l-lg bg-transparent px-1.5 text-base"
            />
          )}
          <select
            aria-label={`${label} 強度單位`}
            className={`min-h-11 rounded-lg bg-transparent text-base text-brand ${
              intensityType === "bodyweight" ? "w-full px-1" : "w-14"
            }`}
            value={intensityType}
            onChange={(event) =>
              onChange({ intensityType: event.target.value as SetForm["intensityType"], intensity: "" })
            }
          >
            <option value="kg">kg</option>
            <option value="bodyweight">徒手</option>
            <option value="other">其他</option>
          </select>
        </div>
        {times}
        <input {...inputProps("reps")} inputMode="numeric" placeholder="次" className={field} />
        {times}
        <input {...inputProps("sets")} inputMode="numeric" placeholder="組" className={field} />
        {showRpe && (
          <label className="col-span-full flex items-center gap-2 text-sm text-muted @form:col-span-1 @form:pl-2">
            RPE
            <input
              {...inputProps("rpe")}
              inputMode="decimal"
              className={`${field} max-w-24 text-ink`}
            />
          </label>
        )}
      </div>
      {errors.length > 0 && (
        <p id={errorId} className="mt-1 flex flex-wrap gap-x-3 text-sm text-danger">
          {errors.map((error) => (
            <span key={error.field}>{error.message}</span>
          ))}
        </p>
      )}
    </div>
  );
}
