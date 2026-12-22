"use client";

import { useState } from "react";
import { field, secondaryButton, textButton } from "@/components/styles";
import type { Exercise } from "@/lib/domain/schemas";

export type CompareFilter = { exerciseId: string; from: string; to: string };

export const NO_COMPARE_FILTER: CompareFilter = { exerciseId: "", from: "", to: "" };

export const isFiltering = ({ exerciseId, from, to }: CompareFilter) => Boolean(exerciseId || from || to);

type CompareFilterBarProps = {
  filter: CompareFilter;
  exercises: Exercise[];
  onChange: (filter: CompareFilter) => void;
};

/** 四欄共用的篩選。手機預設收合。 */
export function CompareFilterBar({ filter, exercises, onChange }: CompareFilterBarProps) {
  const [open, setOpen] = useState(false);
  const active = isFiltering(filter);
  const label = "flex min-w-0 items-center gap-2 text-sm whitespace-nowrap text-muted";
  const dateField = (name: "from" | "to", text: string) => (
    <label className={label}>
      {text}
      <input
        type="date"
        className={`${field} text-ink md:w-38`}
        value={filter[name]}
        onChange={(event) => onChange({ ...filter, [name]: event.target.value })}
      />
    </label>
  );

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        className={`${secondaryButton} w-full md:hidden`}
        onClick={() => setOpen(!open)}
      >
        {open ? "收起篩選" : active ? "篩選（使用中）" : "篩選"}
      </button>
      <div
        role="group"
        aria-label="四欄共用篩選"
        className={`w-full gap-2 md:order-last md:flex xl:order-none xl:w-auto md:flex-wrap md:items-center md:gap-3 ${open ? "grid" : "hidden"}`}
      >
        <label className={label}>
          動作
          <select
            className={`${field} text-ink md:w-44`}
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
        {dateField("from", "開始日期")}
        {dateField("to", "結束日期")}
        {active && (
          <button type="button" className={`${textButton} justify-self-start`} onClick={() => onChange(NO_COMPARE_FILTER)}>
            清除篩選
          </button>
        )}
      </div>
      {filter.from && filter.to && filter.from > filter.to && (
        <p role="alert" className="text-sm text-danger">
          開始日期不能晚於結束日期。
        </p>
      )}
    </>
  );
}
