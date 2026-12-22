"use client";

import { useEffect, useId, useState } from "react";
import { errorMessage } from "@/components/paged-list";
import { field, secondaryButton } from "@/components/styles";
import { data } from "@/lib/data";
import type { Trainee } from "@/lib/domain/schemas";
import { parseTraineeNos, RECENT_TRAINEE_LIMIT } from "@/lib/domain/trainee-search";

const traineeLabel = ({ trainee_no, is_active }: Trainee) => `學員 ${trainee_no}${is_active ? "" : "（已停用）"}`;

type TraineePickerProps = {
  selected: Trainee[];
  onChange: (update: (selected: Trainee[]) => Trainee[]) => void;
};

/** 選擇多位學員：輸入一個或多個編號，或從最近看過的選。 */
export function TraineePicker({ selected, onChange }: TraineePickerProps) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<Trainee[]>([]);
  const inputId = useId();
  const hintId = useId();

  useEffect(() => {
    // 讀不到最近看過的學員時，仍可輸入編號
    data.listRecentTrainees({ pageSize: RECENT_TRAINEE_LIMIT }).then(
      ({ items }) => setRecent(items),
      () => undefined,
    );
  }, []);

  function add(trainees: Trainee[]) {
    onChange((current) => {
      const known = new Set(current.map(({ id }) => id));
      return [...current, ...trainees.filter(({ id }) => !known.has(id))];
    });
  }

  async function addFromText() {
    const { nos, invalid } = parseTraineeNos(text);
    if (nos.length + invalid.length === 0) return setProblem("請輸入學員編號。");
    setBusy(true);
    try {
      const found = await Promise.all(nos.map((no) => data.getTraineeByNo(no)));
      add(found.filter((trainee) => trainee !== null));
      // 找不到的留在輸入框，方便修改
      const missing = [...nos.filter((_, index) => !found[index]).map(String), ...invalid];
      setText(missing.join(", "));
      setProblem(missing.length > 0 ? `找不到學員 ${missing.join("、")}，請確認編號。` : "");
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const selectedIds = new Set(selected.map(({ id }) => id));
  const suggestions = recent.filter(({ id }) => !selectedIds.has(id));

  return (
    <div>
      <form
        className="max-w-lg"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void addFromText();
        }}
      >
        <label htmlFor={inputId} className="text-sm text-muted">
          學員編號
        </label>
        <div className="flex gap-2">
          <input
            id={inputId}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="enter"
            aria-invalid={problem !== ""}
            aria-describedby={hintId}
            className={field}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setProblem("");
            }}
          />
          <button type="submit" className={secondaryButton} disabled={busy}>
            加入
          </button>
        </div>
        <p id={hintId} className="mt-1 text-sm text-muted">
          可以一次貼上多個編號，用逗號或空白分開。
        </p>
        {problem && (
          <p role="alert" className="mt-1 text-danger">
            {problem}
          </p>
        )}
      </form>

      {selected.length > 0 && (
        <ul aria-label="已選學員" className="mt-3 flex max-h-64 flex-wrap gap-2 overflow-y-auto">
          {selected.map((trainee) => (
            <li key={trainee.id}>
              <button
                type="button"
                aria-label={`移除${traineeLabel(trainee)}`}
                className="inline-flex min-h-11 items-center gap-3 rounded-lg bg-highlight px-3"
                onClick={() => onChange((current) => current.filter(({ id }) => id !== trainee.id))}
              >
                {traineeLabel(trainee)}
                <span aria-hidden="true">✕</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected.length > 1 && (
        <button
          type="button"
          className="min-h-11 text-brand underline underline-offset-4"
          onClick={() => onChange(() => [])}
        >
          全部移除
        </button>
      )}

      {suggestions.length > 0 && (
        <div className="mt-3">
          <p className="mb-1 text-sm text-muted">最近看過的學員</p>
          <ul aria-label="最近看過的學員" className="flex flex-wrap gap-2">
            {suggestions.map((trainee) => (
              <li key={trainee.id}>
                <button type="button" className={secondaryButton} onClick={() => add([trainee])}>
                  <span aria-hidden="true">＋&nbsp;</span>
                  {traineeLabel(trainee)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
