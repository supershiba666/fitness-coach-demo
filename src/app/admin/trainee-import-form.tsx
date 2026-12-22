"use client";

import { useId, useRef, useState } from "react";
import { errorMessage } from "@/components/paged-list";
import { field, primaryButton, secondaryButton } from "@/components/styles";
import { data } from "@/lib/data";
import {
  buildImport,
  decodeCsv,
  MAX_IMPORT,
  parseImport,
  readCsvTraineeNos,
  splitTraineeNos,
  type TraineeImport,
} from "@/lib/domain/trainee-import";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** 貼上或選擇 CSV，先預覽再新增 */
export function TraineeImportForm({ onImported }: { onImported: (message: string) => void }) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<(TraineeImport & { fileName?: string }) | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const latest = useRef(0); // 內容改變後，較早開始的讀取不採用
  const textId = useId();
  const hintId = useId();

  function clearPreview() {
    latest.current++;
    setPreview(null);
    setProblem("");
    setBusy(false);
  }

  /** read 回傳要檢查的編號，或直接回傳無法處理的原因 */
  async function showPreview(read: () => Promise<string[] | string>, fileName?: string) {
    clearPreview();
    const current = latest.current;
    setBusy(true);
    try {
      const parts = await read();
      if (current !== latest.current) return;
      if (typeof parts === "string") return setProblem(parts);
      const parsed = parseImport(parts);
      if (parsed.counts.size > MAX_IMPORT) {
        return setProblem(
          `有 ${parsed.counts.size.toLocaleString()} 個編號，一次最多 ${MAX_IMPORT.toLocaleString()} 個，請分批新增。`,
        );
      }
      const existing = await data.findTrainees([...parsed.counts.keys()]);
      if (current === latest.current) setPreview({ ...buildImport(parsed, existing), fileName });
    } catch (error) {
      if (current === latest.current) setProblem(errorMessage(error));
    } finally {
      if (current === latest.current) setBusy(false);
    }
  }

  function previewText() {
    const parts = splitTraineeNos(text);
    void showPreview(async () => (parts.length > 0 ? parts : "請先貼上編號，或選擇 CSV 檔。"));
  }

  function previewFile(file: File) {
    setText("");
    void showPreview(async () => {
      if (file.size > MAX_FILE_BYTES) return "檔案太大，最多 5 MB。";
      let bytes: Uint8Array<ArrayBuffer>;
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        return "無法讀取這個檔案，請重新選擇。";
      }
      // Excel 活頁簿是 ZIP（PK 開頭）或舊格式（D0 CF 開頭）
      if ((bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) {
        return "這是 Excel 檔，請先在 Excel 另存成 CSV 檔。";
      }
      const parts = readCsvTraineeNos(decodeCsv(bytes));
      return parts.length > 0 ? parts : "檔案裡沒有學員編號。";
    }, file.name);
  }

  async function importFresh(fresh: number[]) {
    setBusy(true);
    setProblem("");
    try {
      const created = await data.createTrainees(fresh);
      const skipped = fresh.length - created.length;
      setText("");
      clearPreview();
      onImported(`已新增 ${created.length} 個編號${skipped > 0 ? `，${skipped} 個剛才已被新增，略過` : ""}`);
    } catch (error) {
      setProblem(errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <>
      <h2 className="text-lg font-bold">批次新增</h2>
      <label htmlFor={textId} className="text-sm text-muted">
        貼上多個編號
      </label>
      <textarea
        id={textId}
        rows={3}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={hintId}
        className={`${field} py-2`}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          clearPreview();
        }}
      />
      <p id={hintId} className="text-sm text-muted">
        用逗號、空白或換行分開。CSV 檔讀取「學員編號」欄，沒有這個標題就讀第一欄。
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={secondaryButton} disabled={busy} onClick={() => fileInput.current?.click()}>
          選擇 CSV 檔
        </button>
        <button type="button" className={secondaryButton} disabled={busy} onClick={previewText}>
          預覽
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          hidden
          aria-label="CSV 檔"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = ""; // 改好同一個檔案後可以再選一次
            if (file) previewFile(file);
          }}
        />
      </div>
      {problem && (
        <p role="alert" className="mt-3 text-danger">
          {problem}
        </p>
      )}
      {preview && (
        <Preview
          preview={preview}
          busy={busy}
          onClear={() => {
            setText("");
            clearPreview();
          }}
          onImport={() => importFresh(preview.fresh)}
        />
      )}
    </>
  );
}

type PreviewProps = {
  preview: TraineeImport & { fileName?: string };
  busy: boolean;
  onClear: () => void;
  onImport: () => void;
};

function Preview({ preview, busy, onClear, onImport }: PreviewProps) {
  const { fresh, existing, repeated, invalid, fileName } = preview;
  const duplicates = [
    ...existing.map(({ trainee_no, is_active }) => `${trainee_no}：已經存在${is_active ? "" : "（已停用，請在清單恢復）"}`),
    ...repeated.map(({ no, count }) => `${no}：這次出現 ${count} 次，只新增一次`),
  ];
  return (
    <section aria-label="預覽" className="mt-4 grid gap-2">
      {fileName && <p className="text-sm wrap-anywhere text-muted">檔案：{fileName}</p>}
      <Group className="bg-highlight" title={`可以新增 ${fresh.length} 個`} lines={fresh.length > 0 ? [fresh.join("、")] : []} />
      {duplicates.length > 0 && (
        <Group className="bg-notice" title={`重複 ${duplicates.length} 個，不會重複新增`} lines={duplicates} />
      )}
      {invalid.length > 0 && (
        <Group
          className="border border-danger"
          title={`格式錯誤 ${invalid.length} 個，不會新增`}
          lines={invalid.map(({ text, reason }) => `${text}：${reason}`)}
        />
      )}
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onClear}>
          清除
        </button>
        <button type="button" className={primaryButton} disabled={busy || fresh.length === 0} onClick={onImport}>
          新增 {fresh.length} 個編號
        </button>
      </div>
    </section>
  );
}

function Group({ title, lines, className }: { title: string; lines: string[]; className: string }) {
  return (
    <div className={`rounded-lg px-3 py-2 ${className}`}>
      <p className="font-bold">{title}</p>
      {lines.length > 0 && (
        <ul className="max-h-48 overflow-y-auto wrap-anywhere">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
