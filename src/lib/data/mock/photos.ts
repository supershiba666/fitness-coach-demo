/** 評估表示意圖。圖片由程式畫出，不是真人照片，也不佔儲存空間。 */

const PREFIX = "demo/";
const VIEWS = ["正面", "側面", "背面"] as const;

/** tilt 是身體傾斜的角度，讓每張圖略有不同 */
export function demoPhotoPath(viewIndex: number, tilt: number): string {
  return `${PREFIX}${viewIndex % VIEWS.length}/${tilt}`;
}

/** 不是示意圖的路徑時回傳 null */
export function demoPhotoUrl(storagePath: string): string | null {
  if (!storagePath.startsWith(PREFIX)) return null;
  const [viewIndex, tilt] = storagePath.slice(PREFIX.length).split("/").map(Number);
  const view = VIEWS[viewIndex ?? 0] ?? VIEWS[0];

  const body =
    view === "側面"
      ? `<circle cx="150" cy="92" r="26"/><path d="M148 118Q138 165 150 215L156 285 150 345h22M148 135L164 185 160 232"/>`
      : `<circle cx="150" cy="92" r="26"/><path d="M150 118V215M105 138H195M105 138L95 228M195 138L205 228M126 215H174M126 215L120 345M174 215L180 345"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400" width="300" height="400"><rect width="300" height="400" fill="#dbe5e1"/><path d="M150 40V360M40 350H260" stroke="#a9b7b1" stroke-dasharray="6 6"/><g transform="rotate(${tilt ?? 0} 150 345)" fill="none" stroke="#17463a" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">${body}</g><text x="150" y="388" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#17231f">示意圖（${view}）</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
