import type { PrescriptionInput, Role } from "./schemas";

export const ROLE_LABELS: Record<Role, string> = { admin: "管理者", coach: "教練", viewer: "唯讀" };

/** 例如 60kg × 10 × 3、徒手 × 15 × 3、紅色彈力帶 × 12 × 3 · RPE 8 */
export function formatPrescription(prescription: PrescriptionInput): string {
  const { reps, sets, rpe } = prescription;
  const volume = `${formatIntensity(prescription)} × ${reps} × ${sets}`;
  return rpe === null ? volume : `${volume} · RPE ${rpe}`;
}

function formatIntensity(prescription: PrescriptionInput): string {
  switch (prescription.intensity_type) {
    case "kg":
      return `${prescription.intensity_value}kg`;
    case "bodyweight":
      return "徒手";
    case "other":
      return prescription.intensity_text;
  }
}

/** 台北時間的各部分，例如 { year: "2026", month: "12", day: "22", hour: "10", minute: "15" } */
function taipeiParts(date: Date): Record<string, string> {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
}

/** 台北的今天，格式 YYYY-MM-DD */
export function taipeiToday(now = new Date()): string {
  const { year = "", month = "", day = "" } = taipeiParts(now);
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/** 台北時間的幾點幾分，例如 18:20 */
export function formatTime(now = new Date()): string {
  const { hour, minute } = taipeiParts(now);
  return `${hour}:${minute}`;
}

function shortDate(year: number, month: number, day: number, now: Date): string {
  const monthDay = `${month}/${day}`;
  return String(year) === taipeiParts(now).year ? monthDay : `${year}/${monthDay}`;
}

/** 今年顯示 12/21，其他年份顯示 2025/12/21 */
export function formatDate(isoDate: string, now = new Date()): string {
  const [year = 0, month = 0, day = 0] = isoDate.split("-").map(Number);
  return shortDate(year, month, day, now);
}

/** 台北時間，例如 12/22 10:15 */
export function formatDateTime(timestamp: string, now = new Date()): string {
  const { year, month, day, hour, minute } = taipeiParts(new Date(timestamp));
  return `${shortDate(Number(year), Number(month), Number(day), now)} ${hour}:${minute}`;
}
