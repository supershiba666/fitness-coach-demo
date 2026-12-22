"use client";

import { useState } from "react";
import { field, primaryButton, secondaryButton } from "@/components/styles";
import { data, DataError, listAll } from "@/lib/data";
import { toTrainingTable } from "@/lib/domain/export";
import { taipeiToday } from "@/lib/domain/format";
import { can } from "@/lib/domain/permissions";
import type { Trainee } from "@/lib/domain/schemas";
import type { SessionCriteria } from "@/lib/domain/sessions";
import { loadSessions, saveFile, toCsv, toXlsx } from "@/lib/export";
import type { Catalog } from "../trainee/catalog";
import { JobMessage, SummaryLine } from "./export-parts";
import { TraineePicker } from "./trainee-picker";
import { useExportJob, useExportSummary } from "./use-export";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const NO_FILTER = { from: "", to: "", coachId: "", exerciseId: "" };

type Option = { id: string; name: string; isActive: boolean };

export function ReportExport({ catalog }: { catalog: Catalog }) {
  const [everyone, setEveryone] = useState(true);
  const [trainees, setTrainees] = useState<Trainee[]>([]);
  const [filter, setFilter] = useState(NO_FILTER);
  const { state: job, run, clear } = useExportJob();

  const { from, to, coachId, exerciseId } = filter;
  const criteria: SessionCriteria = {
    traineeIds: everyone ? undefined : trainees.map(({ id }) => id),
    from: from || undefined,
    to: to || undefined,
    coachId: coachId || undefined,
    exerciseId: exerciseId || undefined,
  };
  const { state: summary, retry } = useExportSummary(criteria);

  const wrongDates = from !== "" && to !== "" && from > to;
  const hint = wrongDates ? "請先修改日期。" : !everyone && trainees.length === 0 ? "請先加入學員。" : undefined;
  const canDownload =
    !hint && summary.status === "ready" && summary.summary.rows > 0 && job.status !== "running";

  /** 條件改變後，上一次的結果就不再適用 */
  function change<T>(update: (value: T) => void) {
    return (value: T) => {
      if (job.status !== "running") clear();
      update(value);
    };
  }
  const changeFilter = change((changes: Partial<typeof NO_FILTER>) => setFilter({ ...filter, ...changes }));

  function download(format: "xlsx" | "csv") {
    void run(async (signal) => {
      const [sessions, known] = await Promise.all([
        loadSessions(criteria),
        everyone ? listAll((page) => data.listTrainees(page)) : trainees,
      ]);
      const traineeNos = new Map(known.map((trainee) => [trainee.id, trainee.trainee_no]));
      const names = { ...catalog, traineeNo: (id: string) => traineeNos.get(id) ?? null };
      const table = toTrainingTable(sessions, names, criteria.exerciseId);
      if (table.rows.length === 0) throw new DataError("符合的紀錄剛剛被修改或刪除，請重新選擇條件。");
      const file =
        format === "xlsx"
          ? new Blob([toXlsx(table, "訓練紀錄")], { type: XLSX_TYPE })
          : new Blob([toCsv(table)], { type: "text/csv;charset=utf-8" });
      signal.throwIfAborted();
      saveFile(file, `訓練紀錄_${taipeiToday()}.${format}`);
      return `已下載 ${table.rows.length.toLocaleString()} 筆（${format === "xlsx" ? "Excel" : "CSV"}）。`;
    });
  }

  const dateField = (name: "from" | "to", label: string) => (
    <label className="min-w-0 text-sm text-muted">
      {label}
      <input
        type="date"
        aria-invalid={wrongDates}
        className={`${field} text-ink`}
        value={filter[name]}
        onChange={(event) => changeFilter({ [name]: event.target.value })}
      />
    </label>
  );
  const selectField = (name: "coachId" | "exerciseId", label: string, options: Option[]) => (
    <label className="min-w-0 text-sm text-muted">
      {label}
      <select
        aria-label={label}
        className={`${field} text-ink`}
        value={filter[name]}
        onChange={(event) => changeFilter({ [name]: event.target.value })}
      >
        <option value="">全部{label}</option>
        {options.map(({ id, name: text, isActive }) => (
          <option key={id} value={id}>
            {text}
            {!isActive && "（已停用）"}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <fieldset>
        <legend className="text-sm text-muted">學員</legend>
        <div className="flex gap-6">
          {[
            { value: true, label: "全部學員" },
            { value: false, label: "指定學員" },
          ].map(({ value, label }) => (
            <label key={label} className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="report-trainees"
                className="size-5 accent-brand"
                checked={everyone === value}
                onChange={() => change(setEveryone)(value)}
              />
              {label}
            </label>
          ))}
        </div>
        {!everyone && <TraineePicker selected={trainees} onChange={change(setTrainees)} />}
      </fieldset>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {dateField("from", "開始日期")}
        {dateField("to", "結束日期")}
        {selectField(
          "coachId",
          "教練",
          catalog.profiles
            .filter(({ role }) => can(role, "writeSessions"))
            .map(({ id, display_name, is_active }) => ({ id, name: display_name, isActive: is_active })),
        )}
        {selectField(
          "exerciseId",
          "動作",
          catalog.exercises.map(({ id, name, is_active }) => ({ id, name, isActive: is_active })),
        )}
      </div>
      {wrongDates && (
        <p role="alert" className="mt-2 text-danger">
          開始日期不能晚於結束日期。
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <SummaryLine hint={hint} state={summary} onRetry={retry}>
          {({ rows, trainees: traineeCount, sessions }) =>
            rows === 0 ? (
              <p className="font-bold">沒有符合的紀錄</p>
            ) : (
              <>
                <p className="text-xl font-bold">符合 {rows.toLocaleString()} 筆</p>
                <p className="text-sm text-muted">
                  {traineeCount.toLocaleString()} 位學員、{sessions.toLocaleString()} 次上課
                </p>
              </>
            )
          }
        </SummaryLine>
        <div className="flex gap-2 max-md:w-full">
          <button
            type="button"
            className={`${secondaryButton} max-md:flex-1`}
            disabled={!canDownload}
            onClick={() => download("csv")}
          >
            下載 CSV
          </button>
          <button
            type="button"
            className={`${primaryButton} max-md:flex-1`}
            disabled={!canDownload}
            onClick={() => download("xlsx")}
          >
            下載 Excel
          </button>
        </div>
      </div>
      <JobMessage state={job} />
    </>
  );
}
