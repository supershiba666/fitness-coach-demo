"use client";

import { field, textButton } from "@/components/styles";
import type { Exercise } from "@/lib/domain/schemas";

export type HistoryFilter = { exerciseId: string; from: string; to: string; hasAssessment: boolean };

export const NO_FILTER: HistoryFilter = { exerciseId: "", from: "", to: "", hasAssessment: false };

export const isFiltering = (filter: HistoryFilter) =>
  Boolean(filter.exerciseId || filter.from || filter.to || filter.hasAssessment);

type HistoryFilterBarProps = {
  filter: HistoryFilter;
  /** 這位學員做過的動作 */
  exercises: Exercise[];
  onChange: (filter: HistoryFilter) => void;
};

export function HistoryFilterBar({ filter, exercises, onChange }: HistoryFilterBarProps) {
  return (
    <div role="group" aria-label="篩選" className="grid grid-cols-2 items-end gap-2 lg:flex">
      <label className="min-w-0 text-sm text-muted lg:w-48">
        動作
        <select
          aria-label="動作"
          className={`${field} text-ink`}
          value={filter.exerciseId}
          onChange={(event) => onChange({ ...filter, exerciseId: event.target.value })}
        >
          <option value="">全部動作</option>
          {exercises.map((exercise) => (
            <option key={exercise.id} value={exercise.id}>
              {exercise.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 lg:order-last">
        <input
          type="checkbox"
          className="size-5 accent-brand"
          checked={filter.hasAssessment}
          onChange={(event) => onChange({ ...filter, hasAssessment: event.target.checked })}
        />
        有評估表
      </label>
      <label className="min-w-0 text-sm text-muted">
        開始日期
        <input
          type="date"
          className={`${field} text-ink`}
          value={filter.from}
          onChange={(event) => onChange({ ...filter, from: event.target.value })}
        />
      </label>
      <label className="min-w-0 text-sm text-muted">
        結束日期
        <input
          type="date"
          className={`${field} text-ink`}
          value={filter.to}
          onChange={(event) => onChange({ ...filter, to: event.target.value })}
        />
      </label>
      {isFiltering(filter) && (
        <button type="button" className={`${textButton} justify-self-start lg:order-last`} onClick={() => onChange(NO_FILTER)}>
          清除篩選
        </button>
      )}
    </div>
  );
}
