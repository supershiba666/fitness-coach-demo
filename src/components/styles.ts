/** 共用的按鈕與輸入框樣式。可點擊區域至少 44px，輸入框字級 16px。 */
const button = "inline-flex min-h-11 items-center justify-center rounded-lg px-4 whitespace-nowrap disabled:opacity-60";

export const primaryButton = `${button} bg-brand text-white`;
export const secondaryButton = `${button} border border-brand bg-white text-brand`;
export const dangerButton = `${button} border border-danger bg-white text-danger`;
export const textButton = "inline-flex min-h-11 min-w-11 items-center px-1 text-brand underline underline-offset-4";

export const field =
  "min-h-11 w-full min-w-0 rounded-lg border border-line bg-white px-2 text-base aria-invalid:border-2 aria-invalid:border-danger";
